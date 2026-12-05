/**
 * e2e/support.ts query, the one door the specs' resets (resetPrograms' TRUNCATE,
 * resetTrainingProfile's DELETEs) go through to the e2e database: it refuses, before connecting,
 * a database migrate.ts disposableTarget refuses.
 */
import pg from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetPrograms } from '../e2e/program-support.ts';
import { query } from '../e2e/support.ts';

afterEach(() => {
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
});

describe('query', () => {
	it.each([
		[
			'a remote database named like the e2e one',
			['postgres://', 'u', ':p@', 'ep-cool-name-123-pooler.us-west-2.aws.neon.tech/coach_e2e'].join(
				''
			),
			/on host "ep-cool-name-123-pooler\.us-west-2\.aws\.neon\.tech", not this machine/
		],
		['a local database that is not disposable', 'postgres://localhost/coach_dev', /not disposable/]
	])(
		'refuses %s before opening any connection, and so does resetPrograms',
		async (_, url, reason) => {
			vi.stubEnv('E2E_DATABASE_URL', url);
			vi.stubEnv('PGHOST', '');
			const connect = vi
				.spyOn(pg.Client.prototype, 'connect')
				.mockRejectedValue(new Error('a connection was attempted'));
			await expect(query('select 1')).rejects.toThrow(reason);
			await expect(resetPrograms()).rejects.toThrow(reason);
			expect(connect).not.toHaveBeenCalled();
		}
	);
});
