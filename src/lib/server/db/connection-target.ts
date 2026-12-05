/**
 * Where a database URL connects, read once, the way the `pg` driver reads it: pg's own
 * ConnectionParameters (what `new pg.Client` builds) on the connection string
 * `connectionConfig(url)` gives it. Every "is this database on this machine" decision reads it:
 * the test resets (migrate.ts disposableTarget) and the backup operator commands
 * (scripts/backup/cli-support.ts databaseTarget). So does "is this the runtime role"
 * (runtime-grants.ts isRuntimeRoleUrl), which reads the user from here.
 *
 * Node runs it directly (type stripping) without a bundler, so it depends only on npm packages
 * and on modules imported with explicit .ts specifiers.
 */
import ConnectionParameters from 'pg/lib/connection-parameters';
import { connectionConfig } from './connection.ts';

/** This machine's loopback, as pg names a host (an IPv6 address without its brackets). */
export const LOCAL_DATABASE_HOSTS: readonly string[] = ['localhost', '127.0.0.1', '::1'];

export interface ConnectionTarget {
	/**
	 * The host pg connects to: a `host` query parameter, else the URL's host, else PGHOST, else
	 * localhost. A path is a Unix socket's directory.
	 */
	host: string;
	/** The port: a `port` query parameter, else the URL's, else PGPORT, else 5432. */
	port: number;
	/** The database pg opens: the URL's path, else PGDATABASE, else the user's name. */
	database: string;
	/**
	 * The host the URL itself names, decoded as pg decodes it (IPv6 without brackets,
	 * percent-decoded), or '' when it names none. It differs from `host` when a `host` query
	 * parameter overrides it, or when PGHOST or the default fills it in.
	 */
	urlHost: string;
	/**
	 * The role pg logs in as: a `user` query parameter, else the URL's user name, else PGUSER, else
	 * the operating system user.
	 */
	user: string;
}

/**
 * The host, port, database and user pg will connect with for `url`, and the host the URL itself
 * names. Throws, as pg would, on a connection string pg cannot read.
 */
export function connectionTarget(url: string): ConnectionTarget {
	const { connectionString } = connectionConfig(url);
	const target = new ConnectionParameters(connectionString);
	const host = target.host ?? '';
	return {
		host,
		port: target.port ?? Number.NaN,
		database: target.database ?? '',
		urlHost: hostInUrl(connectionString, host),
		user: target.user ?? ''
	};
}

/** Whether `host` (as connectionTarget resolves it) is this machine: the loopback or a socket. */
export function isLocalHost(host: string): boolean {
	return host.startsWith('/') || LOCAL_DATABASE_HOSTS.includes(host);
}

/** The host `connectionString` names itself, before any query parameter or environment variable. */
function hostInUrl(connectionString: string, resolved: string): string {
	// pg's other two forms name their socket in the string itself: `/dir dbname` and `socket:/dir`.
	if (connectionString.startsWith('/') || connectionString.startsWith('socket:')) return resolved;
	let parsed: URL;
	try {
		parsed = new URL(connectionString);
	} catch {
		return ''; // pg then reads it with a dummy host, so the URL names none
	}
	try {
		return decodeURIComponent(parsed.hostname.replace(/^\[(.+)\]$/, '$1'));
	} catch {
		return parsed.hostname;
	}
}
