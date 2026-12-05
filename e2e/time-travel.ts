/**
 * Moves the owner's world forward in time, for journeys that span weeks: every stored date and
 * timestamp moves `days` back, so to the app (whose clocks all stay real: Node's, Postgres' and
 * the browser's) that many days have passed. Whole weeks only, so every weekday holds.
 *
 * - It rewrites history, which the database refuses by trigger, so the shift switches the tables'
 *   own triggers off inside its one transaction and back on before it commits.
 * - Timestamps move by exactly `days` × 24 hours (the transaction runs in UTC), as the JSON values
 *   do, so a stored time and its copy in a snapshot stay equal. Across a daylight-saving change
 *   a local time moves by an hour.
 * - Each column moves in two steps, far out and back, so a unique day per owner (one weigh-in a
 *   day, one review a week) never meets a row the same statement has not moved yet.
 * - The sign-in, rate limits, telemetry and the exercise catalogue keep the real clock.
 * - The browser's IndexedDB is not moved: travel when no workout is in progress, then reload.
 * - A column of a time type it does not move (a time without a zone, an interval, a range, an
 *   array of dates) fails it, unless its table keeps the real clock (unmovedColumns).
 * For a disposable database only: it refuses any database whose name does not end in `_e2e`.
 */
import pg from 'pg';
import { LOCAL_DATABASE_URLS } from '../src/lib/server/db/migrate';

/** Tables whose times belong to the real clock: sign-in, sessions, limits, telemetry, the catalogue. */
const REAL_TIME =
	/^(auth_|webauthn_|passkey_|recovery_codes$|used_setup_tokens$|email_sign_in_links$|owners$|app_errors$|web_vitals$|backup_runs$|exercises$)/;

/** A date, or a timestamp with its zone ('Z' or an offset): the date part is what moves. */
const ISO = /^(\d{4}-\d{2}-\d{2})(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2}))?$/;
const DAY_MS = 86_400_000;
/** The far step of the two-step move: past any date a row holds, and whole weeks (a review's week starts on a Monday, by check). */
const FAR_DAYS = 7 * 14_000;

export interface Travelled {
	days: number;
	tables: number;
	columns: number;
	rows: number;
	jsonValues: number;
	/** Text columns holding ISO dates, which the shift leaves alone: `table.column` → count. */
	textDates: Record<string, number>;
}

/**
 * `value` moved `days` back when it is an ISO date or a zoned timestamp, else null. A fixed
 * offset keeps its offset, so moving the date part alone moves the instant by whole days.
 */
export function shiftString(value: string, days: number): string | null {
	const match = ISO.exec(value);
	if (!match) return null;
	const day = new Date(Date.parse(`${match[1]}T00:00:00Z`) - days * DAY_MS);
	if (Number.isNaN(day.getTime())) return null;
	return day.toISOString().slice(0, 10) + (match[2] ?? '');
}

/** Shifts every ISO date and zoned timestamp in a JSON value, keys included. Returns the count. */
export function shiftJson(value: unknown, days: number): { value: unknown; count: number } {
	if (typeof value === 'string') {
		const shifted = shiftString(value, days);
		return shifted === null ? { value, count: 0 } : { value: shifted, count: 1 };
	}
	if (Array.isArray(value)) {
		let count = 0;
		const out = value.map((item) => {
			const next = shiftJson(item, days);
			count += next.count;
			return next.value;
		});
		return { value: out, count };
	}
	if (value && typeof value === 'object') {
		let count = 0;
		const out: Record<string, unknown> = {};
		for (const [key, item] of Object.entries(value)) {
			const nextKey = shiftString(key, days);
			const next = shiftJson(item, days);
			count += next.count + (nextKey === null ? 0 : 1);
			out[nextKey ?? key] = next.value;
		}
		return { value: out, count };
	}
	return { value, count: 0 };
}

export interface Column {
	table_name: string;
	column_name: string;
	data_type: string;
	/** The type's own name: an array's is its element's with a leading `_` (`_date`). */
	udt_name: string;
}

/** The column types the shift moves, or reads for dates it leaves alone (text). */
const SHIFTED = ['date', 'timestamp with time zone', 'jsonb', 'json', 'text'];
/** Types that hold a day, a time or a span of them, which the shift does not move. */
const UNMOVED = /^(timestamp without time zone|interval|(date|ts|tstz)(multi)?range)$/;
/** The same as an array's element (`_date`, `_timestamptz`, …). */
const UNMOVED_ELEMENT = /^_(date|timestamp|timestamptz|interval|(date|ts|tstz)(multi)?range)$/;

/**
 * The owner-time columns travel() would leave behind, as `table.column (type)`: a time without
 * a zone, an interval, a range or an array of dates. A new one fails travel() instead of
 * keeping last week's value while every other date moves.
 */
export function unmovedColumns(columns: readonly Column[]): string[] {
	return columns
		.filter((c) => !REAL_TIME.test(c.table_name))
		.filter(
			(c) =>
				UNMOVED.test(c.data_type) || (c.data_type === 'ARRAY' && UNMOVED_ELEMENT.test(c.udt_name))
		)
		.map(
			(c) =>
				`${c.table_name}.${c.column_name} (${c.data_type === 'ARRAY' ? c.udt_name : c.data_type})`
		);
}

/** `column` moved by `days` (negative: back), as a SET clause. */
const moved = (column: Column, days: number) =>
	column.data_type === 'date'
		? `"${column.column_name}" = "${column.column_name}" + (${days})`
		: `"${column.column_name}" = "${column.column_name}" + interval '${days} days'`;

export async function travel(days: number): Promise<Travelled> {
	if (!Number.isInteger(days) || days <= 0 || days % 7 !== 0) {
		throw new Error(`travel(${days}): whole weeks only, so weekdays hold`);
	}
	const client = new pg.Client({
		connectionString: process.env.E2E_DATABASE_URL || LOCAL_DATABASE_URLS.e2e
	});
	await client.connect();
	try {
		const { rows: named } = await client.query<{ name: string }>(
			'select current_database() as name'
		);
		if (!named[0]?.name.endsWith('_e2e')) {
			throw new Error(`travel: refusing database "${named[0]?.name}"`);
		}
		await client.query('begin');
		try {
			const result = await shiftAll(client, days);
			await client.query('commit');
			return result;
		} catch (error) {
			await client.query('rollback');
			throw error;
		}
	} finally {
		await client.end();
	}
}

/** Every owner-time column and JSON value moved `days` back, inside the caller's transaction. */
async function shiftAll(client: pg.Client, days: number): Promise<Travelled> {
	await client.query(`set local time zone 'UTC'`);
	const all = (
		await client.query<Column>(
			`select c.table_name, c.column_name, c.data_type, c.udt_name
			   from information_schema.columns c
			   join information_schema.tables t using (table_schema, table_name)
			  where c.table_schema = 'public' and t.table_type = 'BASE TABLE'
			    and c.is_generated = 'NEVER'
			  order by c.table_name, c.ordinal_position`
		)
	).rows;
	const unmoved = unmovedColumns(all);
	if (unmoved.length > 0) {
		throw new Error(
			`travel: ${unmoved.join(', ')} would keep last week's time: move it in shiftAll, or name its table in REAL_TIME`
		);
	}
	const columns = all.filter(
		(column) => SHIFTED.includes(column.data_type) && !REAL_TIME.test(column.table_name)
	);
	const result: Travelled = { days, tables: 0, columns: 0, rows: 0, jsonValues: 0, textDates: {} };

	for (const table of [...new Set(columns.map((column) => column.table_name))]) {
		const own = columns.filter((column) => column.table_name === table);
		const times = own.filter((c) => c.data_type === 'date' || c.data_type.startsWith('timestamp'));
		for (const column of own.filter((c) => c.data_type === 'text')) {
			const { rows } = await client.query<{ n: string }>(
				`select count(*) as n from "${table}" where "${column.column_name}" ~ '^\\d{4}-\\d{2}-\\d{2}'`
			);
			if (Number(rows[0]?.n) > 0)
				result.textDates[`${table}.${column.column_name}`] = Number(rows[0]!.n);
		}
		const updates: { text: string; values: unknown[] }[] = [];
		for (const column of own.filter((c) => c.data_type.startsWith('json'))) {
			const { rows } = await client.query<{ ctid: string; value: unknown }>(
				`select ctid::text as ctid, "${column.column_name}" as value from "${table}"
				  where "${column.column_name}" is not null`
			);
			for (const row of rows) {
				const next = shiftJson(row.value, days);
				if (next.count === 0) continue;
				result.jsonValues += next.count;
				updates.push({
					text: `update "${table}" set "${column.column_name}" = $1::${column.data_type} where ctid = $2::tid`,
					values: [JSON.stringify(next.value), row.ctid]
				});
			}
		}
		if (times.length === 0 && updates.length === 0) continue;
		result.tables += 1;
		result.columns += times.length;
		await client.query(`alter table "${table}" disable trigger user`);
		// JSON first: its rows are addressed by ctid, which the column updates below change.
		for (const update of updates) await client.query(update.text, update.values);
		if (times.length > 0) {
			const out = await client.query(
				`update "${table}" set ${times.map((c) => moved(c, -(days + FAR_DAYS))).join(', ')}`
			);
			await client.query(
				`update "${table}" set ${times.map((c) => moved(c, FAR_DAYS)).join(', ')}`
			);
			result.rows += out.rowCount ?? 0;
		}
		await client.query(`alter table "${table}" enable trigger user`);
	}
	return result;
}
