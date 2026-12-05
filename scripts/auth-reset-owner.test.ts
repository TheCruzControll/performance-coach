/**
 * `pnpm auth:reset-owner` deletes every credential of the owner, so it must only ever touch the
 * database it was explicitly pointed at. Without DATABASE_URL_UNPOOLED it refuses before
 * connecting anywhere (the `--confirm` and interactive-terminal refusals need a database to show
 * the plan first: tests/integration/auth/reset-owner-cli.test.ts). Where it connects is read as
 * pg reads the URL (scripts/backup/cli-support.ts databaseTarget), pinned in process with pg's
 * connect and query spied on.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { PassThrough } from 'node:stream';
import pg from 'pg';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { main, resetOwnerAuth, resetTarget } from './auth-reset-owner';
import { Refusal } from './backup/cli-support';

const root = new URL('../', import.meta.url);

describe('owner reset target', () => {
	it('is not read from .env by `pnpm auth:reset-owner`', () => {
		// .env (copied from .env.example) sets DATABASE_URL_UNPOOLED to the local dev database, so
		// loading it would hand the reset a target nobody named on the command line.
		const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8')) as {
			scripts: Record<string, string>;
		};
		expect(pkg.scripts['auth:reset-owner']).not.toMatch(/--env-file/);
	});

	it('is only ever DATABASE_URL_UNPOOLED, never DATABASE_URL or a local default', () => {
		const direct = 'postgres://u:p@ep-x.us-west-2.aws.neon.tech/neondb?sslmode=require';
		expect(resetTarget({ DATABASE_URL_UNPOOLED: direct })).toBe(direct);
		expect(resetTarget({ DATABASE_URL: 'postgres://u:p@pooler/neondb' })).toBeNull();
		expect(resetTarget({ DATABASE_URL_UNPOOLED: '  ' })).toBeNull();
		expect(resetTarget({})).toBeNull();
	});

	it('refuses to run without DATABASE_URL_UNPOOLED, before connecting to any database', () => {
		const result = spawnSync(process.execPath, ['scripts/auth-reset-owner.ts', '--confirm'], {
			cwd: root,
			// A configured app database is not enough (and is never reached: port 1 refuses).
			env: { PATH: process.env.PATH ?? '', DATABASE_URL: 'postgres://u:p@127.0.0.1:1/neondb' },
			input: '',
			encoding: 'utf8',
			timeout: 15_000
		});
		expect(result.status, result.stderr).toBe(2);
		expect(result.stderr).toContain('Refusing to run: set DATABASE_URL_UNPOOLED');
		expect(result.stdout).not.toContain('Database:');
		expect(result.stderr).not.toMatch(/ECONNREFUSED/);
	});
});

describe('owner reset reads its target where pg will connect', () => {
	let connect: ReturnType<typeof vi.spyOn>;
	let query: ReturnType<typeof vi.spyOn>;

	beforeEach(() => {
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});
		connect = vi.spyOn(pg.Client.prototype, 'connect').mockResolvedValue(undefined as never);
		query = vi
			.spyOn(pg.Client.prototype, 'query')
			.mockResolvedValue({ rows: [{ owner: null, passkeys: 1, sessions: 1, links: 0 }] } as never);
		vi.spyOn(pg.Client.prototype, 'end').mockResolvedValue(undefined as never);
	});

	afterEach(() => vi.restoreAllMocks());

	/** Runs the command in a terminal that types `answer`; returns its exit code and the prompt. */
	async function typed(url: string, answer: string) {
		const input = Object.assign(new PassThrough(), { isTTY: true });
		const output = new PassThrough();
		let prompt = '';
		output.on('data', (chunk: Buffer) => (prompt += chunk.toString()));
		const run = main(['--confirm'], { DATABASE_URL_UNPOOLED: url }, { input, output });
		input.end(`${answer}\n`);
		return { code: await run, prompt };
	}

	const statements = () => query.mock.calls.map((call: unknown[]) => String(call[0]).trim());

	it('asks for the database and the host pg connects to, not the URL text', async () => {
		const url = 'postgres://coach@[::1]:1/coach_dev';
		const wrong = await typed(url, 'coach_dev@[::1]');
		expect(wrong.prompt).toContain('Type the database name (coach_dev@::1) to continue: ');
		expect(wrong.code).toBe(1);
		expect(statements()).not.toContain('begin');

		const right = await typed(url, 'coach_dev@::1');
		expect(right.code).toBe(0);
		expect(statements()).toContain('begin');
	});

	it('refuses a URL whose own host is not the one pg would connect to, before connecting', async () => {
		const run = main(
			['--confirm'],
			{ DATABASE_URL_UNPOOLED: 'postgres://coach@localhost:1/coach_dev?host=db.example.test' },
			{ input: Object.assign(new PassThrough(), { isTTY: true }), output: new PassThrough() }
		);
		await expect(run).rejects.toThrow(Refusal);
		await expect(run).rejects.toThrow(
			'Refusing to run: DATABASE_URL_UNPOOLED names host "localhost" but would connect to "db.example.test"'
		);
		expect(connect).not.toHaveBeenCalled();
	});

	it('refuses that URL as the real command too, before connecting to any database', () => {
		// The host parameter names 127.0.0.1 port 1, which refuses: a connection attempt would say so.
		const result = spawnSync(process.execPath, ['scripts/auth-reset-owner.ts', '--confirm'], {
			cwd: root,
			env: {
				PATH: process.env.PATH ?? '',
				DATABASE_URL_UNPOOLED: 'postgres://u@localhost:1/neondb?host=127.0.0.1'
			},
			input: '',
			encoding: 'utf8',
			timeout: 15_000
		});
		expect(result.status, result.stderr).toBe(2);
		expect(result.stderr).toContain(
			'Refusing to run: DATABASE_URL_UNPOOLED names host "localhost" but would connect to "127.0.0.1"'
		);
		expect(result.stdout).not.toContain('Database:');
		expect(result.stderr).not.toMatch(/ECONNREFUSED/);
	});
});

describe('owner reset', () => {
	it('deletes every email sign-in link and counts them in the summary and the audit event', async () => {
		const statements: { text: string; values?: unknown[] }[] = [];
		const rowCounts: [RegExp, number][] = [
			[/^update auth_sessions/, 2],
			[/^delete from passkey_credentials$/, 3],
			[/^delete from recovery_codes$/, 10],
			[/^delete from email_sign_in_links$/, 4]
		];
		const client = {
			query: async (text: string, values?: unknown[]) => {
				statements.push({ text, values });
				const rows = /^select id, display_name/.test(text)
					? [{ id: 'owner-1', display_name: 'Niko Cruz' }]
					: [];
				const rowCount = rowCounts.find(([pattern]) => pattern.test(text.trim()))?.[1] ?? 0;
				return { rows, rowCount };
			}
		} as unknown as Parameters<typeof resetOwnerAuth>[0];

		expect(await resetOwnerAuth(client)).toEqual({
			ownerName: 'Niko Cruz',
			passkeys: 3,
			sessions: 2,
			recoveryCodes: 10,
			emailLinks: 4
		});
		const texts = statements.map((s) => s.text.trim());
		expect(texts).toContain('delete from email_sign_in_links');
		// Inside the one transaction, before the audit event that reports it.
		expect(texts[0]).toBe('begin');
		expect(texts.at(-1)).toBe('commit');
		const audit = statements.find((s) => s.text.includes("'owner.reset'"))!;
		expect(texts.indexOf('delete from email_sign_in_links')).toBeLessThan(
			texts.indexOf(audit.text.trim())
		);
		expect(JSON.parse(audit.values![1] as string)).toMatchObject({ emailLinks: 4 });
	});
});
