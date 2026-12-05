/**
 * connection-target.ts: where a database URL connects, read as pg reads it, the one answer every
 * "is this database on this machine" decision uses (migrate.ts disposableTarget, the backup
 * commands' databaseTarget).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { connectionTarget, isLocalHost } from './connection-target.ts';

/** A URL with credentials, built from parts so the secrets scan does not read it as one. */
const withLogin = (rest: string) => ['postgres://', 'u', ':p@', rest].join('');

beforeEach(() => {
	// pg falls back to these when a URL leaves a part out; each test sets its own.
	vi.stubEnv('PGHOST', '');
	vi.stubEnv('PGPORT', '');
	vi.stubEnv('PGDATABASE', '');
});

afterEach(() => {
	vi.unstubAllEnvs();
});

describe('connectionTarget', () => {
	it.each([
		[
			'a hosted URL, as written',
			withLogin('ep-x.us-west-2.aws.neon.tech:6543/neondb?sslmode=require'),
			{ host: 'ep-x.us-west-2.aws.neon.tech', port: 6543, database: 'neondb' },
			'ep-x.us-west-2.aws.neon.tech'
		],
		[
			'a host query parameter, which wins over the URL host',
			'postgres://localhost/restore_x?host=db.example.test',
			{ host: 'db.example.test', port: 5432, database: 'restore_x' },
			'localhost'
		],
		[
			'a port query parameter, which wins over the URL port',
			'postgres://localhost:5432/coach_test?port=6000',
			{ host: 'localhost', port: 6000, database: 'coach_test' },
			'localhost'
		],
		[
			'no host and no PGHOST: localhost',
			'postgres:///coach_test',
			{ host: 'localhost', port: 5432, database: 'coach_test' },
			''
		],
		[
			'a percent-encoded Unix socket as the host',
			'postgres://%2Fvar%2Frun%2Fpostgresql/coach_test',
			{ host: '/var/run/postgresql', port: 5432, database: 'coach_test' },
			'/var/run/postgresql'
		],
		[
			'a Unix socket in a host parameter',
			'postgres://localhost/coach_e2e?host=/tmp',
			{ host: '/tmp', port: 5432, database: 'coach_e2e' },
			'localhost'
		],
		[
			"pg's socket: form",
			'socket:/tmp?db=coach_test',
			{ host: '/tmp', port: 5432, database: 'coach_test' },
			'/tmp'
		],
		[
			'an IPv6 loopback, without its brackets',
			'postgres://[::1]:5433/coach_e2e',
			{ host: '::1', port: 5433, database: 'coach_e2e' },
			'::1'
		],
		[
			'a percent-encoded host name',
			'postgres://local%68ost/scratch_a',
			{ host: 'localhost', port: 5432, database: 'scratch_a' },
			'localhost'
		],
		[
			'a percent-encoded database name',
			withLogin('db.example.test/neon%5Fdb'),
			{ host: 'db.example.test', port: 5432, database: 'neon_db' },
			'db.example.test'
		]
	])('reads %s', (_, url, where, urlHost) => {
		expect(connectionTarget(url)).toEqual({ ...where, urlHost });
	});

	it('takes PGHOST, PGPORT and PGDATABASE for the parts a URL leaves out, as pg does', () => {
		vi.stubEnv('PGHOST', 'ep-x.neon.tech');
		vi.stubEnv('PGPORT', '6432');
		vi.stubEnv('PGDATABASE', 'neondb');
		expect(connectionTarget('postgres://')).toEqual({
			host: 'ep-x.neon.tech',
			port: 6432,
			database: 'neondb',
			urlHost: ''
		});
		// A URL that names its own host keeps it: PGHOST is only a fallback.
		expect(connectionTarget('postgres://localhost/coach_test').host).toBe('localhost');
	});
});

describe('isLocalHost', () => {
	it.each(['localhost', '127.0.0.1', '::1', '/tmp', '/var/run/postgresql'])(
		'counts %s as this machine',
		(host) => expect(isLocalHost(host)).toBe(true)
	);

	it.each(['[::1]', 'localhost.example.test', '10.0.0.5', 'postgres', 'ep-x.neon.tech', ''])(
		'does not count %s',
		(host) => expect(isLocalHost(host)).toBe(false)
	);
});
