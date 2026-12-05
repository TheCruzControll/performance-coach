/**
 * Migration + reset helpers shared by `scripts/db-*.ts`, the integration test global setup and
 * the Playwright global setup. Node runs it directly (type stripping) without a bundler, so it
 * depends only on npm packages and on modules imported with explicit .ts specifiers
 * (scripts/catalogue-node.test.ts runs it that way).
 */
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import ConnectionParameters from 'pg/lib/connection-parameters';
import { connectionConfig } from './connection.ts';
import { applyRuntimeGrants } from './runtime-grants.ts';
import { seedExerciseCatalogue, type CatalogueSeed } from './seed/exercises.ts';

/** Local defaults created by scripts/db-setup.sh. Never used in preview/production. */
export const LOCAL_DATABASE_URLS = {
	development: 'postgres://coach:coach@localhost:5432/coach_dev',
	test: 'postgres://coach:coach@localhost:5432/coach_test',
	e2e: 'postgres://coach:coach@localhost:5432/coach_e2e',
	/** `pnpm db:explain`'s scratch database, reset and loaded on every run. */
	explain: 'postgres://coach:coach@localhost:5432/coach_explain'
} as const;

export const MIGRATIONS_FOLDER = path.resolve(process.cwd(), 'drizzle');
export const MIGRATIONS_SCHEMA = 'drizzle';
export const MIGRATIONS_TABLE = '__drizzle_migrations';

/** Arbitrary constant key: serialises concurrent migrators (CI + deploy) on one database. */
const MIGRATION_LOCK_KEY = 727_001;

export function databaseName(url: string): string {
	return decodeURIComponent(new URL(url).pathname.replace(/^\//, ''));
}

export function redactUrl(url: string): string {
	const u = new URL(url);
	if (u.password) u.password = '***';
	return u.toString();
}

export interface MigrationRun<Library = CatalogueSeed> {
	applied: number;
	total: number;
	/** What the exercise catalogue seed changed; null when the seed was skipped. */
	library: Library;
}

export interface MigrateOptions {
	migrationsFolder?: string;
	/**
	 * Seed the exercise catalogue after migrating (the default). A restore target skips it: the
	 * backup brings its own catalogue rows, and the target must stay empty until they load.
	 */
	seed?: boolean;
}

/**
 * Apply all pending SQL migrations from ./drizzle using a direct (non-pooled) connection, then
 * re-applies the runtime role's grants (runtime-grants.ts; a role this login cannot create only
 * warns, and the migration still completes), then seeds the exercise catalogue under the same
 * lock, so every migrated database has the library the code was built with.
 */
export async function runMigrations(
	url: string,
	options?: MigrateOptions & { seed?: true }
): Promise<MigrationRun>;
export async function runMigrations(
	url: string,
	options: MigrateOptions & { seed: false }
): Promise<MigrationRun<null>>;
export async function runMigrations(
	url: string,
	options: MigrateOptions = {}
): Promise<MigrationRun<CatalogueSeed | null>> {
	const client = new pg.Client({
		...connectionConfig(url),
		application_name: 'performance-coach-migrate'
	});
	// A connection that drops between queries emits 'error' on the client, and with no listener
	// Node throws it as an uncaught exception (a production build on 2026-11-29). Listening leaves
	// the failure to the query in flight or the next one, which rejects on the dead connection.
	client.on('error', (err) => console.error('db:migrate: connection error:', err.message));
	await client.connect();
	try {
		await client.query('select pg_advisory_lock($1)', [MIGRATION_LOCK_KEY]);
		const before = await countApplied(client);
		await migrate(drizzle({ client }), {
			migrationsFolder: options.migrationsFolder ?? MIGRATIONS_FOLDER,
			migrationsSchema: MIGRATIONS_SCHEMA,
			migrationsTable: MIGRATIONS_TABLE
		});
		const total = await countApplied(client);
		await applyRuntimeGrants(client);
		const library = options.seed === false ? null : await seedExerciseCatalogue(client);
		return { applied: total - before, total, library };
	} finally {
		await client.query('select pg_advisory_unlock($1)', [MIGRATION_LOCK_KEY]).catch(() => {});
		await client.end();
	}
}

/** One journal entry as Drizzle records it once applied: `hash` and `createdAt` (its `when`). */
export interface JournalMigration {
	tag: string;
	hash: string;
	createdAt: number;
}

interface Journal {
	entries: { tag: string; when: number }[];
}

async function readJournal(folder: string): Promise<Journal> {
	return JSON.parse(await readFile(path.join(folder, 'meta', '_journal.json'), 'utf8')) as Journal;
}

/**
 * The checkout's migrations, oldest first, hashed by Drizzle's own reader, so each one equals
 * the row drizzle.__drizzle_migrations gets when it is applied.
 */
export async function journalMigrations(folder = MIGRATIONS_FOLDER): Promise<JournalMigration[]> {
	const { entries } = await readJournal(folder);
	return readMigrationFiles({ migrationsFolder: folder }).map((file, i) => ({
		tag: entries[i]!.tag,
		hash: file.hash,
		createdAt: file.folderMillis
	}));
}

/**
 * A new temporary migrations folder holding only the first `count` journal entries of `from`
 * and their SQL files, so runMigrations brings a database to exactly that point in history.
 * The caller removes it.
 */
export async function migrationsFolderUpTo(
	count: number,
	from = MIGRATIONS_FOLDER
): Promise<string> {
	const journal = await readJournal(from);
	if (!Number.isInteger(count) || count < 1 || count > journal.entries.length) {
		throw new RangeError(`No migration ${count}: the journal holds ${journal.entries.length}`);
	}
	const entries = journal.entries.slice(0, count);
	const folder = await mkdtemp(path.join(os.tmpdir(), 'coach-migrations-'));
	await mkdir(path.join(folder, 'meta'));
	for (const { tag } of entries) {
		await copyFile(path.join(from, `${tag}.sql`), path.join(folder, `${tag}.sql`));
	}
	await writeFile(
		path.join(folder, 'meta', '_journal.json'),
		JSON.stringify({ ...journal, entries }, null, '\t')
	);
	return folder;
}

async function countApplied(client: pg.Client): Promise<number> {
	const exists = await client.query<{ present: boolean }>(
		`select to_regclass($1) is not null as present`,
		[`${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE}`]
	);
	if (!exists.rows[0]?.present) return 0;
	const res = await client.query<{ n: string }>(
		`select count(*)::text as n from "${MIGRATIONS_SCHEMA}"."${MIGRATIONS_TABLE}"`
	);
	return Number(res.rows[0]?.n ?? 0);
}

/** The hosts a disposable database may be on: this machine's loopback. A Unix socket counts too. */
export const LOCAL_DATABASE_HOSTS: readonly string[] = ['localhost', '127.0.0.1', '::1'];

export type DisposableTarget = { ok: true } | { ok: false; reason: string };

/**
 * Whether the database at `url` is one the test tooling may drop, truncate or rewrite: its name
 * ends in `_test`, `_e2e` or `_explain`, and it is on this machine (LOCAL_DATABASE_HOSTS, or a
 * Unix socket: a host that is a path). A hosted database with such a name (a Neon branch named
 * `coach_e2e`) is refused, and there is no switch that allows one.
 *
 * Both are read as the driver reads them: pg's own ConnectionParameters (what `new pg.Client`
 * builds), on the connection string `connectionConfig(url)` gives it. So a `host` query parameter
 * wins over the URL's host, and a URL with no host takes PGHOST, else localhost, as the
 * connection would.
 */
export function disposableTarget(url: string): DisposableTarget {
	let target: ConnectionParameters;
	try {
		target = new ConnectionParameters(connectionConfig(url).connectionString);
	} catch (error) {
		return { ok: false, reason: `its URL cannot be read (${(error as Error).message})` };
	}
	const name = target.database ?? '';
	if (!/_(test|e2e|explain)$/.test(name)) {
		return {
			ok: false,
			reason: `database "${name}" is not disposable: only databases ending in _test, _e2e or _explain can be reset.`
		};
	}
	const host = target.host ?? '';
	if (!host.startsWith('/') && !LOCAL_DATABASE_HOSTS.includes(host)) {
		return {
			ok: false,
			reason:
				`database "${name}" is on host "${host}", not this machine: only a local Postgres ` +
				'(localhost, 127.0.0.1, ::1 or a Unix socket) can be reset. Point the URL at a local ' +
				'database (pnpm db:setup creates them).'
		};
	}
	return { ok: true };
}

/**
 * Drop everything in a disposable database and re-apply migrations. Refuses, before connecting,
 * any database disposableTarget refuses: one not named `*_test`, `*_e2e` or `*_explain`, or not
 * on this machine.
 */
export async function resetDatabase(url: string): Promise<MigrationRun> {
	const target = disposableTarget(url);
	if (!target.ok) throw new Error(`Refusing to reset: ${target.reason}`);
	const client = new pg.Client(connectionConfig(url));
	await client.connect();
	try {
		await client.query(`drop schema if exists "${MIGRATIONS_SCHEMA}" cascade`);
		await client.query('drop schema if exists public cascade');
		await client.query('create schema public');
	} finally {
		await client.end();
	}
	return runMigrations(url);
}
