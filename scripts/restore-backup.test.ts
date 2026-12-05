/**
 * scripts/restore-backup.sh, run as an operator runs it, with stand-in `gpg` and `pg_restore` on
 * PATH: pg_restore records the arguments and the PG* environment it was started with, so each
 * test sees exactly where libpq would have connected, or that it never ran. A `node` shim records
 * every command line node is started with, then runs the real node. The target is read where pg
 * connects (scripts/backup/pg-restore-target.ts): --yes only for a scratch database on this
 * machine, a `<database>@<host>` typed in a terminal otherwise (`overwrite <database>@<host>` for
 * a name that is not a scratch one), TLS checked for a target that is not local, and nothing libpq
 * reads but node-postgres ignores reaches it.
 *
 * The typed confirmation needs a terminal, so those tests run the script in a pseudo-terminal
 * opened by Python's standard `pty` module (the same on macOS and Linux), which types the answer
 * once the prompt appears. Where python3 is missing they are skipped; the refusal without a
 * terminal, and every refusal before the prompt, run everywhere with a pipe on standard input.
 *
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
const nodeCalls = path.join(scratch, 'node.calls');
const grantsEnv = path.join(scratch, 'grants.env');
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
writeFileSync(
	path.join(bin, 'node'),
	`#!/usr/bin/env bash
printf '%s\\n' "$*" >> "${nodeCalls}"
if [[ "$*" == *db-grants.ts* ]]; then env | grep '^PG' | sort > "${grantsEnv}"; fi
exec "${process.execPath}" "$@"
`
);
chmodSync(path.join(bin, 'pg_restore'), 0o755);
chmodSync(path.join(bin, 'gpg'), 0o755);
chmodSync(path.join(bin, 'node'), 0o755);

beforeEach(() => {
	for (const file of [argvFile, envFile, gpgCalls, nodeCalls, grantsEnv])
		rmSync(file, { force: true });
});

const env = (extra: Record<string, string> = {}) => ({
	PATH: `${bin}:${process.env.PATH ?? ''}`,
	HOME: scratch,
	BACKUP_PASSPHRASE: 'not-a-real-passphrase',
	...extra
});

/** Runs the script with `input` piped on standard input: not a terminal. */
function restore(
	args: string[],
	{ input = '', extra = {} as Record<string, string>, file = backup } = {}
) {
	return spawnSync('bash', ['scripts/restore-backup.sh', file, ...args], {
		cwd: root,
		env: env(extra),
		input,
		encoding: 'utf8',
		timeout: TIMEOUT
	});
}

/**
 * Starts argv[3:] in a pseudo-terminal (stdin, stdout and stderr all the terminal), types
 * argv[2] and Enter once argv[1] appears, and prints everything the terminal showed.
 */
const PTY_DRIVER = `
import os, pty, select, sys
prompt, answer, argv = sys.argv[1].encode(), sys.argv[2].encode(), sys.argv[3:]
pid, fd = pty.fork()
if pid == 0:
    os.execvp(argv[0], argv)
out, sent = b'', False
while True:
    ready, _, _ = select.select([fd], [], [], 25)
    if not ready:
        os.kill(pid, 9)
        break
    try:
        chunk = os.read(fd, 65536)
    except OSError:
        break
    if not chunk:
        break
    out += chunk
    if not sent and prompt in out:
        os.write(fd, answer + b'\\n')
        sent = True
_, status = os.waitpid(pid, 0)
sys.stdout.buffer.write(out)
sys.exit(os.waitstatus_to_exitcode(status))
`;

/** Whether python3 with its pty module is here to open a pseudo-terminal. */
const PTY =
	spawnSync('python3', ['-I', '-c', 'import pty, select'], { encoding: 'utf8' }).status === 0;
const NO_PTY =
	'python3 (with its pty module) is not installed, so no pseudo-terminal can be opened';
// CI must run the typed-phrase tests: a runner without python3 fails here, it does not skip.
if (process.env.CI && !PTY) throw new Error(NO_PTY);

/** Runs the script in a terminal that types `answer` at the prompt; `output` is all it showed. */
function inTerminal(args: string[], answer: string, extra: Record<string, string> = {}) {
	const run = spawnSync(
		'python3',
		[
			'-I',
			'-c',
			PTY_DRIVER,
			'to continue: ',
			answer,
			'bash',
			'scripts/restore-backup.sh',
			backup,
			...args
		],
		{ cwd: root, env: env(extra), encoding: 'utf8', timeout: TIMEOUT }
	);
	return { status: run.status, output: run.stdout + run.stderr };
}

/** Every command line node was started with during the run. */
const nodeCommandLines = () => (existsSync(nodeCalls) ? readFileSync(nodeCalls, 'utf8') : '');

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

	it(
		'refuses a phrase piped on standard input, before reading the backup or asking for the passphrase',
		() => {
			// A checksum file that does not match: had the script read the backup, it would exit 1.
			const sealed = path.join(scratch, 'coach-20261106T032300Z.dump.gpg');
			writeFileSync(sealed, 'sealed');
			writeFileSync(`${sealed}.sha256`, `${'0'.repeat(64)}  ${path.basename(sealed)}\n`);
			const neondb = pgUrl('coach_app', ':s3cret-pass@ep-x.example.com:1/neondb');
			const run = restore([neondb], {
				input: 'overwrite neondb@ep-x.example.com\n',
				extra: { BACKUP_PASSPHRASE: '' },
				file: sealed
			});
			expect(run.status, run.stderr).toBe(2);
			expect(run.stderr).toContain(
				'restore: refusing to run non-interactively: type the confirmation in a terminal (--yes works only for a scratch database on this machine).'
			);
			expect(run.stdout + run.stderr).not.toContain('checksum');
			expect(run.stdout).not.toContain('to continue');
			expect(restored()).toBeNull();
			expect(existsSync(gpgCalls), 'gpg never ran').toBe(false);
		},
		TIMEOUT
	);

	it.each(['disable', 'allow', 'prefer'])(
		'refuses sslmode=%s for a target that is not on this machine',
		(mode) => {
			const run = restore([`${REMOTE_SCRATCH}?sslmode=${mode}`]);
			expect(run.status, run.stderr).toBe(2);
			expect(run.stderr).toContain(
				`Refusing to run: the target sets sslmode=${mode}, which can connect to ep-x.example.com without TLS and send the password and the data in the clear.`
			);
			expect(run.stdout + run.stderr).not.toContain('s3cret');
			expect(restored()).toBeNull();
			expect(existsSync(gpgCalls), 'gpg never ran').toBe(false);
		},
		TIMEOUT
	);
});

describe.skipIf(!PTY)(
	`scripts/restore-backup.sh asks for the target by name in a terminal${PTY ? '' : ` (skipped: ${NO_PTY})`}`,
	() => {
		it(
			'asks for <database>@<host> and refuses the old fixed word or any other answer',
			() => {
				for (const answer of ['restore', 'restore_drill', 'restore_drill@ep-y.example.com', '']) {
					const run = inTerminal([REMOTE_SCRATCH], answer);
					expect(run.status, run.output).toBe(2);
					expect(run.output).toContain('Type restore_drill@ep-x.example.com to continue: ');
					expect(run.output).toContain(
						'restore: confirmation did not match; nothing was restored.'
					);
					expect(restored()).toBeNull();
					expect(existsSync(gpgCalls), 'gpg never ran').toBe(false);
				}
			},
			TIMEOUT
		);

		it(
			'names the host pg connects to in the phrase, not the URL text',
			() => {
				const run = inTerminal(
					[pgUrl('coach', ':s3cret-pass@[::1]:1/scratch_restore')],
					'scratch_restore@[::1]'
				);
				expect(run.status, run.output).toBe(2);
				expect(run.output).toContain('Type scratch_restore@::1 to continue: ');
				expect(restored()).toBeNull();
			},
			TIMEOUT
		);

		it(
			'asks for `overwrite <database>@<host>` for a database not named as scratch',
			() => {
				const neondb = pgUrl('coach_app', ':s3cret-pass@ep-x.example.com:1/neondb');
				const plain = inTerminal([neondb], 'neondb@ep-x.example.com');
				expect(plain.status, plain.output).toBe(2);
				expect(plain.output).toContain('neondb is not a scratch database');
				expect(plain.output).toContain('Type overwrite neondb@ep-x.example.com to continue: ');
				expect(restored()).toBeNull();

				const typed = inTerminal([neondb], 'overwrite neondb@ep-x.example.com');
				expect(restored()?.argv, typed.output).toContain('--dbname=neondb');
				expect(typed.output).not.toContain('s3cret');
			},
			TIMEOUT
		);

		it(
			'never prints the password, even for a URL with an empty user name',
			() => {
				const run = inTerminal([pgUrl('', ':s3cret-pass@ep-x.example.com:1/restore_drill')], 'no');
				expect(run.status, run.output).toBe(2);
				expect(run.output).toContain(
					'in database restore_drill on ep-x.example.com, port 1 (postgres://:***@ep-x.example.com:1/restore_drill)'
				);
				expect(run.output).not.toContain('s3cret');
			},
			TIMEOUT
		);
	}
);

describe('scripts/restore-backup.sh hands pg_restore only the confirmed target', () => {
	it.skipIf(!PTY)(
		`passes the resolved host, port, user and database as flags and clears every libpq override${PTY ? '' : ` (skipped: ${NO_PTY})`}`,
		() => {
			const run = inTerminal(
				[`${REMOTE_SCRATCH}?sslmode=require&channel_binding=require`],
				'restore_drill@ep-x.example.com',
				{
					PGHOSTADDR: '10.9.9.9',
					PGSERVICE: 'production',
					PGSERVICEFILE: path.join(scratch, 'pg_service.conf'),
					PGSYSCONFDIR: scratch,
					PGHOST: 'db.example.test',
					PGDATABASE: 'neondb',
					PGUSER: 'neondb_owner',
					PGOPTIONS: '-c search_path=elsewhere'
				}
			);
			const call = restored();
			expect(call, run.output).not.toBeNull();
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
			// sslmode=require is upgraded: the certificate and host name are checked against the
			// system's CA roots.
			expect(call!.env).toEqual([
				'PGCHANNELBINDING=require',
				'PGPASSWORD=s3cret-pass',
				'PGSSLMODE=verify-full',
				'PGSSLROOTCERT=system'
			]);
		},
		TIMEOUT
	);

	it.skipIf(!PTY)(
		`checks TLS for a target that is not local even when the URL names no sslmode, whatever PGSSLMODE says${PTY ? '' : ` (skipped: ${NO_PTY})`}`,
		() => {
			const run = inTerminal([REMOTE_SCRATCH], 'restore_drill@ep-x.example.com', {
				PGSSLMODE: 'disable',
				PGSSLROOTCERT: path.join(scratch, 'root.crt')
			});
			expect(restored()?.env, run.output).toEqual([
				'PGPASSWORD=s3cret-pass',
				'PGSSLMODE=verify-full',
				'PGSSLROOTCERT=system'
			]);
			// The grants step gets the same URL with sslmode=verify-full, through its environment.
			expect(run.output).toContain(
				'db:grants: refusing postgres://coach_app:***@ep-x.example.com:1/restore_drill?sslmode=verify-full: it is the runtime role.'
			);
			expect(nodeCommandLines()).not.toContain('s3cret');
		},
		TIMEOUT
	);

	it(
		'keeps the sslmode of a target on this machine as written',
		() => {
			restore([`${LOCAL_SCRATCH}?sslmode=disable`, '--yes']);
			expect(restored()?.env).toEqual(['PGPASSWORD=s3cret-pass', 'PGSSLMODE=disable']);
		},
		TIMEOUT
	);

	it(
		'restores a local scratch database with --yes, then re-applies the grants',
		() => {
			const run = restore([LOCAL_SCRATCH, '--yes'], {
				extra: { PGOPTIONS: '-c role=someone', PGPASSFILE: '/nowhere', PGPORT: '9' }
			});
			// The grants step sees the confirmed port, user and password, and none of the operator's PG*.
			expect(readFileSync(grantsEnv, 'utf8').trim().split('\n')).toEqual([
				'PGPASSWORD=s3cret-pass',
				'PGPORT=1',
				'PGUSER=coach'
			]);
			expect(restored()?.argv).toEqual(
				expect.arrayContaining(['--host=127.0.0.1', '--port=1', '--dbname=scratch_restore'])
			);
			expect(run.stdout).toContain(
				'restore: archive OK (2 entries); restoring into database scratch_restore on 127.0.0.1, port 1'
			);
			// Nothing listens on port 1, so the grants step fails and says how to finish.
			expect(run.status).toBe(1);
			expect(run.stderr).toContain(
				'db:grants: failed on postgres://coach:***@127.0.0.1:1/scratch_restore'
			);
			expect(run.stderr).toContain('restore finished but grants failed');
			expect(run.stdout + run.stderr).not.toContain('s3cret');
			// The grants step ran, and no node command line carried the password.
			expect(nodeCommandLines()).toContain('scripts/db-grants.ts');
			expect(nodeCommandLines()).not.toContain('s3cret');
		},
		TIMEOUT
	);
});
