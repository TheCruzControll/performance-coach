/**
 * e2e/global-setup.ts in each target mode (e2e/projects.ts e2eMode), with the database, build and
 * server faked: a deployed run touches no database and keeps the setup token it was given; an
 * external-local run resets and mints but starts nothing; a local-deployed run migrates without a
 * reset, refuses a database with no owner, and starts the build with test routes off; with
 * E2E_DEPLOYED_JOURNEY=1 it resets and mints instead, and serves the build as a set-up preview.
 * With E2E_TLS=1 the server listens on a free internal port behind the TLS proxy, which serves
 * E2E_PORT.
 * A serial CI leg resets a database, copies the build and starts a server for each owner world.
 * Every mode that touches a database refuses, before touching any, one that is not a local
 * disposable database (migrate.ts disposableTarget), the admin server that creates worlds included.
 */
import { createHash } from 'node:crypto';
import { EventEmitter, once } from 'node:events';
import { createServer, type AddressInfo } from 'node:net';
import type { ChildProcess } from 'node:child_process';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	AUTH_DIR,
	E2E_BACKUP_DIR,
	E2E_DATABASE_URL,
	portTaken,
	runGlobalSetup,
	type SetupEffects
} from '../e2e/global-setup.ts';
import { SERIAL_WORKERS } from '../e2e/serial-workers.ts';
import { world, worlds } from '../e2e/worlds.ts';

const BASE_URL = 'http://localhost:5999';
const TLS_URL = 'https://localhost:5999';
const INTERNAL_PORT = 41234;

/** Fakes that record every call; the server becomes healthy once spawned. */
function fakes({
	owner = true,
	proxyFails = false,
	portBusy = false
}: { owner?: boolean; proxyFails?: boolean; portBusy?: boolean } = {}) {
	const calls: string[] = [];
	const polled: string[] = [];
	let spawned: NodeJS.ProcessEnv | undefined;
	const spawnedEnvs: NodeJS.ProcessEnv[] = [];
	const spawnedFiles: { build: string; log: string }[] = [];
	const makeServer = () => {
		const child = Object.assign(new EventEmitter(), {
			exitCode: null as number | null,
			kill: vi.fn(() => {
				// As a real child: the exit event comes after kill() returns.
				setImmediate(() => {
					child.exitCode = 0;
					child.emit('exit', 0);
				});
				return true;
			})
		});
		return child;
	};
	/** The first server spawned; each later spawn (another owner world's) gets one of its own. */
	const server = makeServer();
	const servers: ReturnType<typeof makeServer>[] = [];
	const io: SetupEffects = {
		reset: vi.fn(async (url: string) => calls.push(`reset ${url}`)),
		ensureDatabase: vi.fn(async (url: string) => calls.push(`ensure ${url}`)),
		deriveBuild: vi.fn(
			(from: string, to: string, fromOrigin: string, toOrigin: string) =>
				void calls.push(`derive ${from} (${fromOrigin}) → ${to} (${toOrigin})`)
		),
		migrate: vi.fn(async (url: string) => calls.push(`migrate ${url}`)),
		hasOwner: vi.fn(async (url: string) => {
			calls.push(`hasOwner ${url}`);
			return owner;
		}),
		build: vi.fn((url: string) => void calls.push(`build ${url}`)),
		spawnServer: vi.fn((env: NodeJS.ProcessEnv, files: { build: string; log: string }) => {
			calls.push('spawn');
			spawned ??= env;
			spawnedEnvs.push(env);
			spawnedFiles.push({ build: files.build, log: files.log });
			const child = servers.length === 0 ? server : makeServer();
			servers.push(child);
			return child as unknown as ChildProcess;
		}),
		isUp: vi.fn(async (url: string) => {
			polled.push(url);
			return spawned !== undefined;
		}),
		freshDir: vi.fn((dir: string) => void calls.push(`fresh ${dir}`)),
		portTaken: vi.fn(async (port: number) => {
			calls.push(`portTaken ${port}`);
			return portBusy;
		}),
		freePort: vi.fn(async () => INTERNAL_PORT),
		startTlsProxy: vi.fn(async (port: number, target: string) => {
			calls.push(`proxy ${port} → ${target}`);
			if (proxyFails) throw new Error('port in use');
			return async () => void calls.push('proxy closed');
		})
	};
	return {
		io,
		calls,
		polled,
		server,
		servers,
		spawnedEnv: () => spawned,
		spawnedEnvs,
		spawnedFiles
	};
}

describe('global setup modes', () => {
	it('deployed: touches no database, builds and starts nothing, keeps a provided token', async () => {
		const { io, calls } = fakes();
		const env: NodeJS.ProcessEnv = {
			E2E_BASE_URL: 'https://coach.example.com',
			E2E_SETUP_TOKEN: 'given-token'
		};
		expect(await runGlobalSetup('https://coach.example.com', env, io)).toBeUndefined();
		expect(calls).toEqual([]);
		expect(env.E2E_SETUP_TOKEN).toBe('given-token');
	});

	it('external-local: resets the database and mints a token, but starts nothing', async () => {
		const { io, calls } = fakes();
		const env: NodeJS.ProcessEnv = { E2E_BASE_URL: BASE_URL, E2E_TEST_AUTH: '1' };
		expect(await runGlobalSetup(BASE_URL, env, io)).toBeUndefined();
		expect(calls).toEqual([`reset ${E2E_DATABASE_URL}`, `fresh ${AUTH_DIR}`]);
		expect(env.E2E_SETUP_TOKEN).toMatch(/\S{20,}/);
	});

	it('local: resets, mints, builds and starts the server with test routes and the token hash', async () => {
		const { io, calls, spawnedEnv } = fakes();
		const env: NodeJS.ProcessEnv = {};
		const teardown = await runGlobalSetup(BASE_URL, env, io);
		expect(calls).toEqual([
			`reset ${E2E_DATABASE_URL}`,
			`fresh ${AUTH_DIR}`,
			`build ${BASE_URL}`,
			`fresh ${E2E_BACKUP_DIR}`,
			'spawn'
		]);
		expect(spawnedEnv()).toMatchObject({
			NODE_ENV: 'production',
			APP_ENV: 'test',
			ENABLE_TEST_ROUTES: 'true',
			OWNER_SETUP_TOKEN_HASH: expect.stringMatching(/^[0-9a-f]{64}$/),
			PORT: '5999',
			ORIGIN: BASE_URL,
			DATABASE_URL: E2E_DATABASE_URL
		});
		expect(env.E2E_SETUP_TOKEN).toBeTruthy();
		expect(spawnedEnv()!.CRON_SECRET).toBe(env.E2E_CRON_SECRET);
		expect(env.E2E_CRON_SECRET).toBeTruthy();
		await teardown!();
	});

	it('local-deployed: migrates without a reset and starts the build with test routes off', async () => {
		const { io, calls, server, spawnedEnv } = fakes();
		// Inherited switches must not leak into the server either.
		const env: NodeJS.ProcessEnv = {
			E2E_DEPLOYED_LOCAL: '1',
			ENABLE_TEST_ROUTES: 'true',
			OWNER_SETUP_TOKEN_HASH: 'a'.repeat(64),
			APP_ENV: 'test',
			CRON_SECRET: 'shell-cron',
			BACKUP_ENCRYPTION_KEY: 'shell-key',
			BACKUP_DIR: '/tmp/shell-backups',
			LIFECYCLE_STRICT: '1'
		};
		const teardown = await runGlobalSetup(BASE_URL, env, io);
		expect(calls).toEqual([
			`migrate ${E2E_DATABASE_URL}`,
			`hasOwner ${E2E_DATABASE_URL}`,
			`build ${BASE_URL}`,
			'spawn'
		]);
		expect(io.reset).not.toHaveBeenCalled();
		const serverEnv = spawnedEnv()!;
		expect(serverEnv).not.toHaveProperty('ENABLE_TEST_ROUTES');
		expect(serverEnv).not.toHaveProperty('OWNER_SETUP_TOKEN_HASH');
		for (const name of ['CRON_SECRET', 'BACKUP_ENCRYPTION_KEY', 'BACKUP_DIR', 'LIFECYCLE_STRICT']) {
			expect(serverEnv).not.toHaveProperty(name);
		}
		expect(serverEnv).toMatchObject({
			NODE_ENV: 'production',
			APP_ENV: 'production',
			ORIGIN: BASE_URL,
			DATABASE_URL: E2E_DATABASE_URL
		});
		expect(env.E2E_SETUP_TOKEN).toBeUndefined();
		await teardown!();
		expect(server.kill).toHaveBeenCalledWith('SIGTERM');
	});

	it('local-deployed with E2E_DEPLOYED_JOURNEY=1: resets and mints, and serves the build as a set-up preview, test routes off', async () => {
		const { io, calls, spawnedEnv } = fakes({ owner: false });
		const env: NodeJS.ProcessEnv = {
			E2E_DEPLOYED_LOCAL: '1',
			E2E_DEPLOYED_JOURNEY: '1',
			E2E_TLS: '1',
			ENABLE_TEST_ROUTES: 'true',
			CRON_SECRET: 'shell-cron',
			LIFECYCLE_STRICT: '1'
		};
		const teardown = await runGlobalSetup(TLS_URL, env, io);
		// An empty database, as a new preview's: no owner is looked for, none is needed.
		expect(calls).toEqual([
			`reset ${E2E_DATABASE_URL}`,
			`fresh ${AUTH_DIR}`,
			'portTaken 5999',
			`build ${TLS_URL}`,
			'spawn',
			`proxy 5999 → http://127.0.0.1:${INTERNAL_PORT}`
		]);
		expect(io.hasOwner).not.toHaveBeenCalled();
		const serverEnv = spawnedEnv()!;
		for (const name of ['ENABLE_TEST_ROUTES', 'CRON_SECRET', 'BACKUP_DIR', 'LIFECYCLE_STRICT']) {
			expect(serverEnv).not.toHaveProperty(name);
		}
		expect(serverEnv).toMatchObject({
			NODE_ENV: 'production',
			APP_ENV: 'preview',
			VERCEL_URL: 'localhost',
			ORIGIN: TLS_URL,
			DATABASE_URL: E2E_DATABASE_URL,
			OWNER_SETUP_TOKEN_HASH: expect.stringMatching(/^[0-9a-f]{64}$/)
		});
		// The spec sets the owner up with the token whose hash the server holds.
		expect(env.E2E_SETUP_TOKEN).toMatch(/\S{20,}/);
		expect(createHash('sha256').update(env.E2E_SETUP_TOKEN!).digest('hex')).toBe(
			serverEnv.OWNER_SETUP_TOKEN_HASH
		);
		await teardown!();
	});

	it('local-deployed with E2E_DEPLOYED_JOURNEY=1 but no E2E_TLS: refused before touching anything', async () => {
		const { io, calls } = fakes();
		await expect(
			runGlobalSetup(BASE_URL, { E2E_DEPLOYED_LOCAL: '1', E2E_DEPLOYED_JOURNEY: '1' }, io)
		).rejects.toThrow(/set E2E_TLS=1/);
		expect(calls).toEqual([]);
	});

	it('local-deployed: E2E_SKIP_BUILD=1 starts the existing build', async () => {
		const { io, calls } = fakes();
		const teardown = await runGlobalSetup(
			BASE_URL,
			{ E2E_DEPLOYED_LOCAL: '1', E2E_SKIP_BUILD: '1' },
			io
		);
		expect(calls).not.toContain(`build ${BASE_URL}`);
		expect(calls.at(-1)).toBe('spawn');
		await teardown!();
	});

	it('local-deployed: refuses a remote E2E_DATABASE_URL before migrating it', async () => {
		vi.stubEnv('PGHOST', '');
		vi.stubEnv('E2E_DATABASE_URL', 'postgres://coach@db.example.test/coach_e2e');
		vi.resetModules();
		try {
			const setup = await import('../e2e/global-setup.ts');
			const { io, calls } = fakes();
			await expect(setup.runGlobalSetup(BASE_URL, { E2E_DEPLOYED_LOCAL: '1' }, io)).rejects.toThrow(
				/refusing to set up the e2e databases: database "coach_e2e" is on host "db\.example\.test"/
			);
			expect(calls).toEqual([]);
		} finally {
			vi.unstubAllEnvs();
			vi.resetModules();
		}
	});

	it('local-deployed: refuses a database with no owner, before building or starting anything', async () => {
		const { io, calls } = fakes({ owner: false });
		await expect(runGlobalSetup(BASE_URL, { E2E_DEPLOYED_LOCAL: '1' }, io)).rejects.toThrow(
			/has no owner/
		);
		expect(calls).toEqual([`migrate ${E2E_DATABASE_URL}`, `hasOwner ${E2E_DATABASE_URL}`]);
	});

	it('local with E2E_TLS=1: the server on a free port with the https origin, the proxy on E2E_PORT', async () => {
		const { io, calls, polled, server, spawnedEnv } = fakes();
		const teardown = await runGlobalSetup(TLS_URL, { E2E_TLS: '1' }, io);
		expect(calls).toEqual([
			`reset ${E2E_DATABASE_URL}`,
			`fresh ${AUTH_DIR}`,
			'portTaken 5999',
			`build ${TLS_URL}`,
			`fresh ${E2E_BACKUP_DIR}`,
			'spawn',
			`proxy 5999 → http://127.0.0.1:${INTERNAL_PORT}`
		]);
		expect(spawnedEnv()).toMatchObject({
			PORT: String(INTERNAL_PORT),
			ORIGIN: TLS_URL,
			ENABLE_TEST_ROUTES: 'true'
		});
		// Healthy means the server itself answered, before the proxy existed.
		expect(polled.at(-1)).toBe(`http://127.0.0.1:${INTERNAL_PORT}/api/health`);
		await teardown!();
		expect(calls.at(-1)).toBe('proxy closed');
		expect(server.kill).toHaveBeenCalledWith('SIGTERM');
	});

	it('local-deployed with E2E_TLS=1: the same proxy in front of the build with test routes off', async () => {
		const { io, calls, spawnedEnv } = fakes();
		const teardown = await runGlobalSetup(TLS_URL, { E2E_DEPLOYED_LOCAL: '1', E2E_TLS: '1' }, io);
		expect(calls.slice(-2)).toEqual(['spawn', `proxy 5999 → http://127.0.0.1:${INTERNAL_PORT}`]);
		expect(spawnedEnv()).toMatchObject({ PORT: String(INTERNAL_PORT), ORIGIN: TLS_URL });
		expect(spawnedEnv()).not.toHaveProperty('ENABLE_TEST_ROUTES');
		await teardown!();
	});

	it('without E2E_TLS: no proxy, the server on E2E_PORT itself', async () => {
		const { io } = fakes();
		const teardown = await runGlobalSetup(BASE_URL, {}, io);
		expect(io.startTlsProxy).not.toHaveBeenCalled();
		expect(io.freePort).not.toHaveBeenCalled();
		await teardown!();
	});

	it('E2E_TLS=1: a busy E2E_PORT is refused before the build, by a TCP probe', async () => {
		const { io, calls } = fakes({ portBusy: true });
		await expect(runGlobalSetup(TLS_URL, { E2E_TLS: '1' }, io)).rejects.toThrow(/already serving/);
		expect(calls.at(-1)).toBe('portTaken 5999');
		expect(io.build).not.toHaveBeenCalled();
	});

	it('E2E_TLS=1: a proxy that cannot start stops the server it fronts', async () => {
		const { io, server } = fakes({ proxyFails: true });
		await expect(runGlobalSetup(TLS_URL, { E2E_TLS: '1' }, io)).rejects.toThrow(/port in use/);
		expect(server.kill).toHaveBeenCalledWith('SIGKILL');
	});
});

describe('global setup for a serial·chromium CI leg (owner worlds, e2e/worlds.ts)', () => {
	const serialLeg = (): NodeJS.ProcessEnv => ({
		CI: '1',
		E2E_GROUP: 'serial',
		E2E_ENGINE: 'chromium',
		E2E_PORT: '5999',
		E2E_DATABASE_URL
	});

	it('resets a database, copies the build and starts a server for every world', async () => {
		const { io, calls, polled, servers, spawnedEnvs, spawnedFiles } = fakes();
		const env = serialLeg();
		const other = world(1, env);
		expect(worlds(env)).toHaveLength(SERIAL_WORKERS.chromium);
		expect(other.origin).toBe('http://localhost:6000');
		expect(other.databaseUrl).toMatch(/_w1_e2e$/);
		const teardown = await runGlobalSetup(BASE_URL, env, io);
		expect(calls).toEqual([
			`reset ${E2E_DATABASE_URL}`,
			`ensure ${other.databaseUrl}`,
			`reset ${other.databaseUrl}`,
			`fresh ${AUTH_DIR}`,
			`build ${BASE_URL}`,
			`derive build (${BASE_URL}) → build-w1 (${other.origin})`,
			`fresh ${E2E_BACKUP_DIR}`,
			`fresh ${E2E_BACKUP_DIR}-w1`,
			'spawn',
			'spawn'
		]);
		// Nothing was serving either port before, and both servers answered after.
		expect(polled).toEqual(
			expect.arrayContaining([`${BASE_URL}/api/health`, `${other.origin}/api/health`])
		);
		expect(spawnedFiles).toEqual([
			{ build: 'build', log: '.e2e-server.log' },
			{ build: 'build-w1', log: '.e2e-server-w1.log' }
		]);
		const [zero, one] = spawnedEnvs;
		expect(zero).toMatchObject({
			PORT: '5999',
			ORIGIN: BASE_URL,
			DATABASE_URL: E2E_DATABASE_URL,
			BACKUP_DIR: E2E_BACKUP_DIR
		});
		expect(one).toMatchObject({
			PORT: '6000',
			ORIGIN: other.origin,
			DATABASE_URL: other.databaseUrl,
			DATABASE_URL_UNPOOLED: other.databaseUrl,
			BACKUP_DIR: `${E2E_BACKUP_DIR}-w1`,
			ENABLE_TEST_ROUTES: 'true',
			OWNER_SETUP_TOKEN_HASH: zero!.OWNER_SETUP_TOKEN_HASH,
			CRON_SECRET: zero!.CRON_SECRET
		});
		await teardown!();
		for (const child of servers) expect(child.kill).toHaveBeenCalledWith('SIGTERM');
	});

	it('E2E_SKIP_BUILD=1 copies the existing build for the other worlds', async () => {
		const { io, calls } = fakes();
		const teardown = await runGlobalSetup(BASE_URL, { ...serialLeg(), E2E_SKIP_BUILD: '1' }, io);
		expect(calls).not.toContain(`build ${BASE_URL}`);
		expect(calls).toContain(`derive build (${BASE_URL}) → build-w1 (http://localhost:6000)`);
		await teardown!();
	});

	describe('refuses a world database not on this machine before any database is created or reset', () => {
		afterEach(() => vi.unstubAllEnvs());

		it.each([
			[
				'another world on a remote server',
				{ E2E_WORLD0_DATABASE_URL: 'postgres://coach@db.example.test/coach_e2e' }
			],
			[
				'an admin connection (PGADMIN_URL) on a remote server',
				{ PGADMIN_URL: 'postgres://postgres@db.example.test/postgres' }
			],
			[
				'an admin connection whose host parameter is remote',
				{ PGADMIN_URL: 'postgres://postgres@localhost/postgres?host=db.example.test' }
			]
		])('%s', async (_, extra) => {
			vi.stubEnv('PGHOST', '');
			const { io, calls } = fakes();
			await expect(runGlobalSetup(BASE_URL, { ...serialLeg(), ...extra }, io)).rejects.toThrow(
				/refusing to set up the e2e databases: database "coach_w1_e2e" is on host "db\.example\.test"/
			);
			expect(calls).toEqual([]);
			expect(io.ensureDatabase).not.toHaveBeenCalled();
		});
	});

	it('refuses the modes that start no plain-HTTP servers, before touching anything', async () => {
		for (const extra of [{ E2E_TLS: '1' }, { E2E_DEPLOYED_LOCAL: '1' }]) {
			const { io, calls } = fakes();
			await expect(runGlobalSetup(BASE_URL, { ...serialLeg(), ...extra }, io)).rejects.toThrow(
				/local mode only/
			);
			expect(calls).toEqual([]);
		}
	});
});

describe('portTaken', () => {
	it('sees a server on either loopback, since the proxy listens on both', async () => {
		for (const host of ['127.0.0.1', '::1']) {
			const server = createServer().listen(0, host);
			try {
				await once(server, 'listening');
			} catch (error) {
				// Some containers have no IPv6 loopback; there is nothing to probe on it.
				if ((error as NodeJS.ErrnoException).code === 'EADDRNOTAVAIL') continue;
				throw error;
			}
			const { port } = server.address() as AddressInfo;
			try {
				expect(await portTaken(port), host).toBe(true);
			} finally {
				server.close();
				await once(server, 'close');
			}
			expect(await portTaken(port), `${host} after close`).toBe(false);
		}
	});
});
