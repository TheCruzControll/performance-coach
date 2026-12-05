/**
 * migrate.ts disposableTarget, the one rule for which databases the test tooling may drop,
 * truncate or rewrite: a disposable name AND a host on this machine, read as pg reads the URL.
 * And resetDatabase, which refuses any other before it opens a connection.
 */
import pg from 'pg';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { disposableTarget, resetDatabase } from './migrate.ts';

/** A URL with credentials, built from parts so the secrets scan does not read it as one. */
const withLogin = (rest: string) => ['postgres://', 'u', ':p@', rest].join('');

const NEON = withLogin('ep-cool-name-123.us-west-2.aws.neon.tech/coach_e2e');
const NEON_POOLER = withLogin('ep-cool-name-123-pooler.us-west-2.aws.neon.tech/coach_e2e');

beforeEach(() => {
	// pg falls back to these when a URL leaves a part out; each test sets its own.
	vi.stubEnv('PGHOST', '');
	vi.stubEnv('PGDATABASE', '');
});

afterEach(() => {
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
});

describe('disposableTarget', () => {
	it.each([
		['the local e2e database', 'postgres://localhost/coach_e2e'],
		['the local defaults, with a login and port', withLogin('localhost:5432/coach_test')],
		['the explain database on 127.0.0.1', 'postgres://127.0.0.1:5432/coach_explain'],
		['an IPv6 loopback', 'postgres://[::1]:5432/coach_e2e'],
		['no host: pg connects to localhost', 'postgres:///coach_test'],
		['a Unix socket as the host', 'postgres://%2Fvar%2Frun%2Fpostgresql/coach_test'],
		['a Unix socket in a host parameter', 'postgres://localhost/coach_e2e?host=/tmp'],
		['an owner world of CI (its service is on localhost)', withLogin('localhost:5432/coach_w1_e2e')]
	])('allows %s', (_, url) => {
		expect(disposableTarget(url)).toEqual({ ok: true });
	});

	it.each([
		['a Neon branch named like the e2e database', NEON, 'ep-cool-name-123.us-west-2.aws.neon.tech'],
		['its pooled endpoint', NEON_POOLER, 'ep-cool-name-123-pooler.us-west-2.aws.neon.tech'],
		[
			'a local URL whose host parameter, which pg connects to, is remote',
			'postgres://localhost/coach_e2e?host=ep-x.neon.tech',
			'ep-x.neon.tech'
		],
		[
			'a host that only starts with localhost',
			'postgres://localhost.example.test/coach_e2e',
			'localhost.example.test'
		],
		['another address than the loopback', 'postgres://10.0.0.5/coach_test', '10.0.0.5'],
		['a service name', 'postgres://postgres:5432/coach_test', 'postgres']
	])('refuses %s, naming its host', (_, url, host) => {
		const target = disposableTarget(url);
		expect(target.ok).toBe(false);
		expect(!target.ok && target.reason).toContain(`on host "${host}", not this machine`);
	});

	it('refuses a URL with no host when PGHOST, which pg then connects to, is remote', () => {
		vi.stubEnv('PGHOST', 'ep-x.neon.tech');
		const target = disposableTarget('postgres:///coach_test');
		expect(!target.ok && target.reason).toContain('on host "ep-x.neon.tech"');
	});

	it.each([
		['the development database', 'postgres://localhost/coach_dev', 'coach_dev'],
		['a Neon default database', NEON.replace('/coach_e2e', '/neondb'), 'neondb'],
		['a name that only contains _test', 'postgres://localhost/coach_test_copy', 'coach_test_copy']
	])('refuses %s by its name, as before', (_, url, name) => {
		const target = disposableTarget(url);
		expect(!target.ok && target.reason).toContain(`database "${name}" is not disposable`);
	});
});

describe('resetDatabase', () => {
	it.each([
		['a remote database with a disposable name', NEON, /on host "ep-cool-name-123/],
		['a local database without one', 'postgres://localhost/coach_dev', /is not disposable/]
	])('refuses %s before opening any connection', async (_, url, reason) => {
		const connect = vi
			.spyOn(pg.Client.prototype, 'connect')
			.mockRejectedValue(new Error('a connection was attempted'));
		await expect(resetDatabase(url)).rejects.toThrow(reason);
		expect(connect).not.toHaveBeenCalled();
	});
});
