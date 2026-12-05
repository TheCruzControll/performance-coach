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
 * The script prints `redacted` (the URL API's reading, so an empty user name cannot expose the
 * password) and hands `grantsUrl` to scripts/db-grants.ts through the environment as well.
 *
 * pg_restore is libpq, which reads things node-postgres ignores: `hostaddr`, `service`, several
 * hosts in one, and PGHOSTADDR, PGSERVICE and ~/.pg_service.conf. So the URL may carry no query
 * parameter but sslmode and channel_binding, the host may not list several, and the database name
 * may not be one libpq would read as a connection string. The script then clears every PG*
 * variable for pg_restore and passes it --host, --port, --username and --dbname from here.
 *
 * TLS: a target on this machine keeps the URL's sslmode as written. Any other target is restored
 * over TLS with the server's certificate and host name checked: sslmode=disable, allow and prefer
 * (each can connect without TLS) are refused, and every other case (no sslmode, require,
 * verify-ca, verify-full) connects with sslmode=verify-full and sslrootcert=system, the system's
 * trusted CA roots (libpq 16+; Neon's certificates chain to a public root). Without
 * sslrootcert=system, verify-full would need ~/.postgresql/root.crt. channel_binding passes on as
 * the URL gives it. The grants step gets the same URL with sslmode=verify-full, which pg (Node's
 * CA roots) verifies as libpq does.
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

/** The sslmodes that can connect without TLS: refused for a target that is not on this machine. */
const PLAINTEXT_SSLMODES: readonly string[] = ['disable', 'allow', 'prefer'];

const LABEL = 'the target';

export interface PgRestoreTarget {
	host: string;
	port: number;
	database: string;
	/** The role pg would log in as: the URL's, else PGUSER, else the OS user. */
	user: string;
	/** The URL's password, else PGPASSWORD; '' for none (libpq then reads ~/.pgpass). */
	password: string;
	/** As the URL gives it for a local target; always verify-full for any other. */
	sslmode: string;
	/** 'system' (the system's CA roots) for a target that is not local; '' for a local one. */
	sslrootcert: string;
	channelBinding: string;
	/** On this machine (localhost, 127.0.0.1, ::1 or a Unix socket): only then may --yes skip typing. */
	local: boolean;
	/** A scratch name backup:restore --force may reset (forceAllowed). */
	scratch: boolean;
	/** What the operator types: `<database>@<host>`, or `overwrite <database>@<host>` for any other name. */
	confirmation: string;
	/** The URL, password and credential-like query values redacted by the URL API: safe to print. */
	redacted: string;
	/** The URL the grants step connects with: as given for a local target, sslmode=verify-full otherwise. */
	grantsUrl: string;
}

/** The order the fields are printed in, NUL-separated. */
export const FIELDS = [
	'host',
	'port',
	'database',
	'user',
	'password',
	'sslmode',
	'sslrootcert',
	'channelBinding',
	'local',
	'scratch',
	'confirmation',
	'redacted',
	'grantsUrl'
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
	const local = isLocalHost(target.host);
	if (!local && PLAINTEXT_SSLMODES.includes(passed.sslmode)) {
		throw new Refusal(
			`Refusing to run: ${LABEL} sets sslmode=${passed.sslmode}, which can connect to ${target.host} ` +
				'without TLS and send the password and the data in the clear. A target that is not on this ' +
				'machine is restored over TLS with its certificate and host name checked (verify-full): ' +
				'use sslmode=require or verify-full, or leave sslmode out.'
		);
	}
	let grantsUrl = url;
	if (!local) {
		const verified = new URL(url);
		verified.searchParams.set('sslmode', 'verify-full');
		grantsUrl = verified.toString();
	}
	// Where it connects is connection-target.ts's alone; only the password is read here, as pg
	// reads it.
	const { port, user } = connectionTarget(url);
	const credentials = new ConnectionParameters(connectionConfig(url).connectionString);
	const scratch = forceAllowed(target.name);
	return {
		host: target.host,
		port,
		database: target.name,
		user,
		password: typeof credentials.password === 'string' ? credentials.password : '',
		sslmode: local ? passed.sslmode : 'verify-full',
		sslrootcert: local ? '' : 'system',
		channelBinding: passed.channel_binding,
		local,
		scratch,
		confirmation: scratch ? target.confirmation : `overwrite ${target.confirmation}`,
		redacted: target.redacted,
		grantsUrl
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
