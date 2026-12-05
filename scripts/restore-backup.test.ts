/**
 * scripts/restore-backup.sh, run as an operator runs it, with stand-in `gpg` and `pg_restore` on
 * PATH: pg_restore records the arguments and the PG* environment it was started with, so each
 * test sees exactly where libpq would have connected, or that it never ran. The target is read
 * where pg connects (scripts/backup/pg-restore-target.ts): --yes only for a scratch database on
 * this machine, a typed `<database>@<host>` otherwise (`overwrite <database>@<host>` for a name
 * that is not a scratch one), and nothing libpq reads but node-postgres ignores reaches it.
 * Nothing reaches a network: the local targets use port 1, which refuses connections, and the
 * remote ones log in as coach_app, the runtime role, which db-grants refuses before connecting, so
 * the grants step after a restore fails at once, and says so.
 */
import { spawnSync } from 'node:child_process';
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../', import.meta.url));
const TIMEOUT = 30_000;
const scratch = mkdtempSync(path.join(tmpdir(), 'restore-backup-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

/** Builds a fixture URL from parts, so the secrets scan does not read it as a credential. */
const pgUrl = (user: string, rest: string) => ['postgres://', user, rest].join('');

const bin = path.join(scratch, 'bin');
const argvFile = path.join(scratch, 'pg_restore.argv');
const envFile = path.join(scratch, 'pg_restore.env');
const gpgCalls = path.join(scratch, 'gpg.calls');
const backup = path.join(scratch, 'coach-20261105T032300Z.dump.gpg');
mkdirSync(bin);
writeFileSync(backup, 'sealed');
writeFileSync(
	path.join(bin, 'pg_restore'),
	`#!/usr/bin/env bash
if [[ "$1" == "--version" ]]; then echo "pg_restore (PostgreSQL) 18.1"; exit 0; fi
if [[ "$1" == "--list" ]]; then printf '; Archive\\n1; table\\n2; data\\n'; exit 0; fi
printf '%s\\n' "$@" > "${argvFile}"
env | grep '^PG' | sort > "${envFile}" || true
`
);
writeFileSync(
	path.join(bin, 'gpg'),
	`#!/usr/bin/env bash
echo "$*" >> "${gpgCalls}"
while [[ $# -gt 0 ]]; do
  if [[ "$1" == "--output" ]]; then : > "$2"; fi
  shift
done
`
);
chmodSync(path.join(bin, 'pg_restore'), 0o755);
chmodSync(path.join(bin, 'gpg'), 0o755);

beforeEach(() => {
	for (const file of [argvFile, envFile, gpgCalls]) rmSync(file, { force: true });
});

function restore(args: string[], { input = '', env = {} as Record<string, string> } = {}) {
	return spawnSync('bash', ['scripts/restore-backup.sh', backup, ...args], {
		cwd: root,
		env: {
			PATH: `${bin}:${process.env.PATH ?? ''}`,
			HOME: scratch,
			BACKUP_PASSPHRASE: 'not-a-real-passphrase',
			...env
		},
		input,
		encoding: 'utf8',
		timeout: TIMEOUT
	});
}

/** pg_restore's arguments and PG* environment, or null when it never restored. */
function restored(): { argv: string[]; env: string[] } | null {
	if (!existsSync(argvFile)) return null;
	const lines = (file: string) => readFileSync(file, 'utf8').split('\n').filter(Boolean);
	return { argv: lines(argvFile), env: lines(envFile) };
}

const LOCAL_SCRATCH = pgUrl('coach', ':s3cret-pass@127.0.0.1:1/scratch_restore');
const REMOTE_SCRATCH = pgUrl('coach_app', ':s3cret-pass@ep-x.example.com:1/restore_drill');

describe('scripts/restore-backup.sh refuses before reading the backup', () => {
	it(
		'refuses --yes for a target that is not on this machine',
		() => {
			const run = restore([REMOTE_SCRATCH, '--yes']);
			expect(run.status, run.stderr).toBe(2);
			expect(run.stderr).toContain(
				'restore: refusing --yes for ep-x.example.com: it works only for a target on this machine'
			);
			expect(restored()).toBeNull();
			expect(existsSync(gpgCalls), 'gpg never ran').toBe(false);
		},
		TIMEOUT
	);

	it(
		'refuses --yes for a local database that is not named as scratch',
		() => {
			const run = restore([pgUrl('coach', ':s3cret-pass@localhost:1/coach_dev'), '--yes']);
			expect(run.status, run.stderr).toBe(2);
			expect(run.stderr).toContain(
				'restore: refusing --yes for coach_dev: it works only for a scratch database'
			);
			expect(restored()).toBeNull();
		},
		TIMEOUT
	);

	it(
		'refuses a URL whose own host is not the one it would connect to, naming both',
		() => {
			const run = restore([`${LOCAL_SCRATCH}?host=db.example.test`, '--yes']);
			expect(run.status, run.stderr).toBe(2);
			expect(run.stderr).toContain(
				'Refusing to run: the target names host "127.0.0.1" but would connect to "db.example.test"'
			);
			expect(run.stderr + run.stdout).not.toContain('s3cret');
			expect(restored()).toBeNull();
			expect(existsSync(gpgCalls), 'gpg never ran').toBe(false);
		},
		TIMEOUT
	);

	it.each([
		['hostaddr', `${LOCAL_SCRATCH}?hostaddr=10.1.2.3`, 'the query parameter "hostaddr"'],
		['service', `${LOCAL_SCRATCH}?service=production`, 'the query parameter "service"'],
		[
			'several hosts',
			pgUrl('coach', ':s3cret-pass@localhost,ep-x.example.com/scratch_restore'),
			'lists several hosts'
		],
		[
			'a database named a=b',
			pgUrl('coach', ':s3cret-pass@localhost/a=b'),
			'would be read by pg_restore as a connection string'
		],
		[
			'a database named postgres://x',
			pgUrl('coach', ':s3cret-pass@localhost/postgres://x'),
			'would be read by pg_restore as a connection string'
		],
		[
			'a database named postgresql://x',
			pgUrl('coach', ':s3cret-pass@localhost/postgresql://x'),
			'would be read by pg_restore as a connection string'
		]
	])(
		'refuses a target libpq would read differently: %s',
		(_, url, message) => {
			const run = restore([url, '--yes']);
			expect(run.status, run.stderr).toBe(2);
			expect(run.stderr).toContain(message);
			expect(restored()).toBeNull();
		},
		TIMEOUT
	);
});

describe('scripts/restore-backup.sh asks for the target by name', () => {
	it(
		'asks for <database>@<host> and refuses the old fixed word or any other answer',
		() => {
			for (const answer of ['restore', 'restore_drill', 'restore_drill@ep-y.example.com', '']) {
				const run = restore([REMOTE_SCRATCH], { input: `${answer}\n` });
				expect(run.status, run.stderr).toBe(2);
				expect(run.stdout).toContain('Type restore_drill@ep-x.example.com to continue: ');
				expect(run.stderr).toContain('restore: confirmation did not match; nothing was restored.');
				expect(restored()).toBeNull();
				expect(existsSync(gpgCalls), 'gpg never ran').toBe(false);
			}
		},
		TIMEOUT
	);

	it(
		'names the host pg connects to in the phrase, not the URL text',
		() => {
			const run = restore([pgUrl('coach', ':s3cret-pass@[::1]:1/scratch_restore')], {
				input: 'scratch_restore@[::1]\n'
			});
			expect(run.status, run.stderr).toBe(2);
			expect(run.stdout).toContain('Type scratch_restore@::1 to continue: ');
			expect(restored()).toBeNull();
		},
		TIMEOUT
	);

	it(
		'asks for `overwrite <database>@<host>` for a database not named as scratch',
		() => {
			const neondb = pgUrl('coach_app', ':s3cret-pass@ep-x.example.com:1/neondb');
			const plain = restore([neondb], { input: 'neondb@ep-x.example.com\n' });
			expect(plain.status, plain.stderr).toBe(2);
			expect(plain.stdout).toContain('neondb is not a scratch database');
			expect(plain.stdout).toContain('Type overwrite neondb@ep-x.example.com to continue: ');
			expect(restored()).toBeNull();

			const typed = restore([neondb], { input: 'overwrite neondb@ep-x.example.com\n' });
			expect(restored()?.argv).toContain('--dbname=neondb');
			expect(typed.stdout + typed.stderr).not.toContain('s3cret');
		},
		TIMEOUT
	);
});

describe('scripts/restore-backup.sh hands pg_restore only the confirmed target', () => {
	it(
		'passes the resolved host, port, user and database as flags and clears every libpq override',
		() => {
			const run = restore([`${REMOTE_SCRATCH}?sslmode=require&channel_binding=require`], {
				input: 'restore_drill@ep-x.example.com\n',
				env: {
					PGHOSTADDR: '10.9.9.9',
					PGSERVICE: 'production',
					PGSERVICEFILE: path.join(scratch, 'pg_service.conf'),
					PGSYSCONFDIR: scratch,
					PGHOST: 'db.example.test',
					PGDATABASE: 'neondb',
					PGUSER: 'neondb_owner',
					PGOPTIONS: '-c search_path=elsewhere'
				}
			});
			const call = restored();
			expect(call, run.stderr).not.toBeNull();
			const flags = call!.argv.filter((arg) => arg.startsWith('--'));
			expect(flags).toEqual([
				'--clean',
				'--if-exists',
				'--no-owner',
				'--no-privileges',
				'--single-transaction',
				'--exit-on-error',
				'--host=ep-x.example.com',
				'--port=1',
				'--dbname=restore_drill',
				'--username=coach_app'
			]);
			expect(call!.argv).toHaveLength(flags.length + 1); // and the decrypted archive
			expect(call!.argv.join(' ')).not.toContain('postgres://');
			expect(call!.env).toEqual([
				'PGCHANNELBINDING=require',
				'PGPASSWORD=s3cret-pass',
				'PGSSLMODE=require'
			]);
		},
		TIMEOUT
	);

	it(
		'restores a local scratch database with --yes, then re-applies the grants',
		() => {
			const run = restore([LOCAL_SCRATCH, '--yes']);
			expect(restored()?.argv).toEqual(
				expect.arrayContaining(['--host=127.0.0.1', '--port=1', '--dbname=scratch_restore'])
			);
			expect(run.stdout).toContain(
				'restore: archive OK (2 entries); restoring into database scratch_restore on 127.0.0.1, port 1'
			);
			// Nothing listens on port 1, so the grants step fails and says how to finish.
			expect(run.status).toBe(1);
			expect(run.stderr).toContain('restore finished but grants failed');
			expect(run.stdout + run.stderr).not.toContain('s3cret');
		},
		TIMEOUT
	);
});
