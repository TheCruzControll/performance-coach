/**
 * Where scripts/restore-backup.sh may run `pg_restore --clean`, read once by the same resolver as
 * every other operator command (databaseTarget, connection-target.ts), and handed to pg_restore
 * as explicit, already-resolved parameters, so libpq cannot reach a database other than the one
 * the operator confirmed.
 *
 *   RESTORE_TARGET_URL="$target" node scripts/backup/pg-restore-target.ts
 *
 * The URL comes through the environment, so its password is never on a command line. The output
 * is NUL-separated, in FIELDS order. A refusal prints its reason (never the URL) and exits 2.
 *
 * pg_restore is libpq, which reads things node-postgres ignores: `hostaddr`, `service`, several
 * hosts in one, and PGHOSTADDR, PGSERVICE and ~/.pg_service.conf. So the URL may carry no query
 * parameter but sslmode and channel_binding, the host may not list several, and the database name
 * may not be one libpq would read as a connection string. The script then clears every PG*
 * variable for pg_restore and passes it --host, --port, --username and --dbname from here.
 */
import ConnectionParameters from 'pg/lib/connection-parameters';
import { connectionConfig } from '../../src/lib/server/db/connection.ts';
import { connectionTarget, isLocalHost } from '../../src/lib/server/db/connection-target.ts';
import { forceAllowed } from '../backup-restore.ts';
import { Refusal, databaseTarget, isEntry, runCommand } from './cli-support.ts';

/** The query parameters passed on to pg_restore (as PGSSLMODE and PGCHANNELBINDING). */
const PASSED_ON = {
	sslmode: ['disable', 'allow', 'prefer', 'require', 'verify-ca', 'verify-full'],
	channel_binding: ['disable', 'prefer', 'require']
} as const;

const LABEL = 'the target';

export interface PgRestoreTarget {
	host: string;
	port: number;
	database: string;
	/** The role pg would log in as: the URL's, else PGUSER, else the OS user. */
	user: string;
	/** The URL's password, else PGPASSWORD; '' for none (libpq then reads ~/.pgpass). */
	password: string;
	sslmode: string;
	channelBinding: string;
	/** On this machine (localhost, 127.0.0.1, ::1 or a Unix socket): only then may --yes skip typing. */
	local: boolean;
	/** A scratch name backup:restore --force may reset (forceAllowed). */
	scratch: boolean;
	/** What the operator types: `<database>@<host>`, or `overwrite <database>@<host>` for any other name. */
	confirmation: string;
}

/** The order the fields are printed in, NUL-separated. */
export const FIELDS = [
	'host',
	'port',
	'database',
	'user',
	'password',
	'sslmode',
	'channelBinding',
	'local',
	'scratch',
	'confirmation'
] as const satisfies readonly (keyof PgRestoreTarget)[];

/** The target pg_restore may be given for `url`, or a Refusal that never repeats the URL. */
export function pgRestoreTarget(url: string): PgRestoreTarget {
	const target = databaseTarget(url, LABEL);
	const params = new URL(url).searchParams;
	const passed: Record<keyof typeof PASSED_ON, string> = { sslmode: '', channel_binding: '' };
	for (const name of new Set(params.keys())) {
		if (!(name in PASSED_ON)) {
			throw new Refusal(
				`Refusing to run: ${LABEL} carries the query parameter "${name}", which pg_restore (libpq) ` +
					'could read differently from this check. Only sslmode and channel_binding are passed on.'
			);
		}
		const key = name as keyof typeof PASSED_ON;
		const values = params.getAll(name);
		if (values.length > 1 || !(PASSED_ON[key] as readonly string[]).includes(values[0]!)) {
			throw new Refusal(`Refusing to run: ${LABEL} has an invalid ${name}.`);
		}
		passed[key] = values[0]!;
	}
	if (target.host.includes(',')) {
		throw new Refusal(`Refusing to run: ${LABEL} lists several hosts. Name the one host.`);
	}
	if (/^postgres(ql)?:\/\//.test(target.name) || target.name.includes('=')) {
		throw new Refusal(
			`Refusing to run: ${LABEL}'s database name would be read by pg_restore as a connection string.`
		);
	}
	// Where it connects is connection-target.ts's alone; only the credentials are read here, as pg
	// reads them.
	const { port } = connectionTarget(url);
	const credentials = new ConnectionParameters(connectionConfig(url).connectionString);
	const scratch = forceAllowed(target.name);
	return {
		host: target.host,
		port,
		database: target.name,
		user: credentials.user ?? '',
		password: typeof credentials.password === 'string' ? credentials.password : '',
		sslmode: passed.sslmode,
		channelBinding: passed.channel_binding,
		local: isLocalHost(target.host),
		scratch,
		confirmation: scratch ? target.confirmation : `overwrite ${target.confirmation}`
	};
}

/** The fields as the script reads them: NUL-separated, booleans as yes or no. */
export function serialize(target: PgRestoreTarget): string {
	return FIELDS.map((field) => {
		const value = target[field];
		const text = typeof value === 'boolean' ? (value ? 'yes' : 'no') : String(value);
		if (text.includes('\0')) throw new Refusal(`Refusing to run: ${LABEL} holds a NUL character.`);
		return `${text}\0`;
	}).join('');
}

if (isEntry(import.meta.url)) {
	await runCommand(async () => {
		const url = process.env.RESTORE_TARGET_URL;
		if (!url) throw new Refusal('Refusing to run: set RESTORE_TARGET_URL.');
		process.stdout.write(serialize(pgRestoreTarget(url)));
		return 0;
	});
}
