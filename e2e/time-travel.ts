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
 * - A row's JSON columns move in one UPDATE, addressed by the ctid read before any row of its
 *   table changes (jsonRowUpdate), and each must touch exactly one row: an update gives the row a
 *   new ctid, so a second statement for its next column would match none.
 * - The sign-in, rate limits, telemetry and the exercise catalogue keep the real clock.
 * - The browser's IndexedDB is not moved: travel when no workout is in progress, then reload.
 * - A column of a time type it does not move (a time without a zone, an interval, a range, an
 *   array of dates) fails it, unless its table keeps the real clock (unmovedColumns).
 * - A review's inputs digest hashes each fact's updated_at (domain/programming/review/digest.ts),
 *   which the shift moves as no passing week does: nothing was edited, yet the digest would
 *   differ and every review read as out of date. So each live weekly and cycle review that was up
 *   to date before the shift is stamped with the digest the review services judge it by after it
 *   (weeklyDigestNow, cycleDigestNow), in the same transaction; one already out of date stays so.
 * - An open re-plan's shapeDigest hashes the plan's dates, which the shift moves. Every check that
 *   compares it compares the re-plan's `from` first (applyReplan, replanChanges), and a real week
 *   moves that out of date just the same: start passed, or preview it again. But a deload re-plan
 *   is not checked on its shape, only on its input fingerprint, which hashes the goals' dates: one
 *   left open across a travel would read 'profile changed' where a real week leaves it. So travel
 *   refuses while a re-plan is open.
 * For a disposable database only: before connecting it refuses any database disposableTarget
 * refuses (not on this machine, or not named as disposable), and once connected any whose name
 * does not end in `_e2e`.
 */
import pg from 'pg';
import { connectionConfig } from '../src/lib/server/db/connection';
import { disposableTarget, LOCAL_DATABASE_URLS } from '../src/lib/server/db/migrate';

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
	/** Live reviews stamped with the digest the moved facts give them. */
	reviews: number;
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
	const url = process.env.E2E_DATABASE_URL || LOCAL_DATABASE_URLS.e2e;
	const target = disposableTarget(url);
	if (!target.ok) throw new Error(`travel: refusing before connecting: ${target.reason}`);
	const client = new pg.Client(connectionConfig(url));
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
			await client.query(`set local time zone 'UTC'`);
			const { rows: open } = await client.query<{ n: number }>(
				`select count(*)::int as n from coach_proposals where kind = 'replan' and status = 'proposed'`
			);
			if (open[0]!.n > 0) {
				throw new Error(
					'travel: a re-plan is open, and its input fingerprint hashes dates the shift moves: decide it first'
				);
			}
			const before = await reviewDigests(client);
			const result = await shiftSchema(client, days);
			result.reviews = await restamp(client, before, await reviewDigests(client));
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

/** A live review's inputs digest: the one stored, and the one the services judge it by now. */
interface ReviewDigest {
	table: 'weekly_reviews' | 'cycle_reviews';
	id: string;
	stored: string | null;
	now: string | null;
}

/**
 * Every live review's digests, read with the services' own functions on `client`'s transaction.
 * The services load only here, so the shift's own tests never import them.
 */
async function reviewDigests(client: pg.Client): Promise<ReviewDigest[]> {
	const [{ drizzle }, schema, reviews] = await Promise.all([
		import('drizzle-orm/node-postgres'),
		import('../src/lib/server/db/schema'),
		import('../src/lib/server/services/reviews')
	]);
	const db = drizzle({ client, schema });
	const out: ReviewDigest[] = [];
	const { rows: weekly } = await client.query<{
		id: string;
		owner: string;
		week: string;
		stored: string | null;
	}>(
		`select id::text, owner_id::text as owner, week_starts_on::text as week, inputs_digest as stored
		   from weekly_reviews where superseded_at is null order by id`
	);
	for (const r of weekly) {
		const now = await reviews.weeklyDigestNow(r.owner, r.week, { db });
		out.push({ table: 'weekly_reviews', id: r.id, stored: r.stored, now });
	}
	const { rows: cycle } = await client.query<{
		id: string;
		owner: string;
		programId: string;
		blockLineage: string;
		stored: string | null;
	}>(
		`select id::text, owner_id::text as owner, program_id::text as "programId",
		        block_lineage_id::text as "blockLineage", inputs_digest as stored
		   from cycle_reviews where superseded_at is null order by id`
	);
	for (const r of cycle) {
		const now = await reviews.cycleDigestNow(r.owner, r, { db });
		out.push({ table: 'cycle_reviews', id: r.id, stored: r.stored, now });
	}
	return out;
}

/**
 * Each review that was up to date `before` the shift, stamped with its digest `after` it, in the
 * column and its snapshot's copy; one already out of date stays so. Returns how many it stamped.
 */
async function restamp(
	client: pg.Client,
	before: readonly ReviewDigest[],
	after: readonly ReviewDigest[]
): Promise<number> {
	let stamped = 0;
	for (const was of before) {
		if (was.stored === null || was.now !== was.stored) continue;
		const now = after.find((r) => r.table === was.table && r.id === was.id)?.now ?? null;
		if (now === null || now === was.stored) continue;
		await client.query(`alter table "${was.table}" disable trigger user`);
		const out = await client.query(
			`update "${was.table}"
			    set inputs_digest = $1,
			        snapshot = case when snapshot ? 'inputsDigest'
			                        then jsonb_set(snapshot, '{inputsDigest}', to_jsonb($1::text))
			                        else snapshot end
			  where id = $2::uuid`,
			[now, was.id]
		);
		await client.query(`alter table "${was.table}" enable trigger user`);
		if (out.rowCount !== 1) throw new Error(`travel: ${was.table} ${was.id} was not stamped`);
		stamped += 1;
	}
	return stamped;
}

/** A JSON column of a table, as the shift reads it. */
type JsonColumn = Pick<Column, 'column_name' | 'data_type'>;

/**
 * One UPDATE of the row at `row.ctid` in `table` (already quoted) that sets each of `columns` whose
 * value holds a date, moved `days` back; null when none does. Every changed column of the row goes
 * in the one statement: an update gives the row a new ctid, so a second statement addressed by the
 * ctid read before it would match no row.
 */
export function jsonRowUpdate(
	table: string,
	columns: readonly JsonColumn[],
	row: Record<string, unknown> & { ctid: string },
	days: number
): { text: string; values: unknown[]; count: number } | null {
	const sets: string[] = [];
	const values: unknown[] = [];
	let count = 0;
	for (const column of columns) {
		if (row[column.column_name] === null || row[column.column_name] === undefined) continue;
		const next = shiftJson(row[column.column_name], days);
		if (next.count === 0) continue;
		count += next.count;
		values.push(JSON.stringify(next.value));
		sets.push(`"${column.column_name}" = $${values.length}::${column.data_type}`);
	}
	if (sets.length === 0) return null;
	values.push(row.ctid);
	return {
		text: `update ${table} set ${sets.join(', ')} where ctid = $${values.length}::tid`,
		values,
		count
	};
}

/**
 * Every owner-time column and JSON value of `schema`'s tables moved `days` back, inside the
 * caller's transaction, which runs in UTC. travel() moves `public`; a test moves a schema of its
 * own.
 */
export async function shiftSchema(
	client: pg.Client,
	days: number,
	schema = 'public'
): Promise<Travelled> {
	const all = (
		await client.query<Column>(
			`select c.table_name, c.column_name, c.data_type, c.udt_name
			   from information_schema.columns c
			   join information_schema.tables t using (table_schema, table_name)
			  where c.table_schema = $1 and t.table_type = 'BASE TABLE'
			    and c.is_generated = 'NEVER'
			  order by c.table_name, c.ordinal_position`,
			[schema]
		)
	).rows;
	const unmoved = unmovedColumns(all);
	if (unmoved.length > 0) {
		throw new Error(
			`travel: ${unmoved.join(', ')} would keep last week's time: move it in shiftSchema, or name its table in REAL_TIME`
		);
	}
	const columns = all.filter(
		(column) => SHIFTED.includes(column.data_type) && !REAL_TIME.test(column.table_name)
	);
	const result: Travelled = {
		days,
		tables: 0,
		columns: 0,
		rows: 0,
		jsonValues: 0,
		textDates: {},
		reviews: 0
	};

	for (const table of [...new Set(columns.map((column) => column.table_name))]) {
		const ref = `"${schema}"."${table}"`;
		const own = columns.filter((column) => column.table_name === table);
		const times = own.filter((c) => c.data_type === 'date' || c.data_type.startsWith('timestamp'));
		for (const column of own.filter((c) => c.data_type === 'text')) {
			const { rows } = await client.query<{ n: string }>(
				`select count(*) as n from ${ref} where "${column.column_name}" ~ '^\\d{4}-\\d{2}-\\d{2}'`
			);
			if (Number(rows[0]?.n) > 0)
				result.textDates[`${table}.${column.column_name}`] = Number(rows[0]!.n);
		}
		const json = own.filter((c) => c.data_type.startsWith('json'));
		const updates: NonNullable<ReturnType<typeof jsonRowUpdate>>[] = [];
		if (json.length > 0) {
			// Every row's ctid is read before any of the table's rows is updated.
			const { rows } = await client.query<Record<string, unknown> & { ctid: string }>(
				`select ctid::text as ctid, ${json.map((c) => `"${c.column_name}"`).join(', ')}
				   from ${ref} where ${json.map((c) => `"${c.column_name}" is not null`).join(' or ')}`
			);
			for (const row of rows) {
				const update = jsonRowUpdate(ref, json, row, days);
				if (update) updates.push(update);
			}
		}
		if (times.length === 0 && updates.length === 0) continue;
		result.tables += 1;
		result.columns += times.length;
		await client.query(`alter table ${ref} disable trigger user`);
		// JSON first: its rows are addressed by ctid, which the column updates below change.
		for (const update of updates) {
			const out = await client.query(update.text, update.values);
			if (out.rowCount !== 1) {
				throw new Error(`travel: ${table}'s JSON update touched ${out.rowCount} rows, not 1`);
			}
			result.jsonValues += update.count;
		}
		if (times.length > 0) {
			const out = await client.query(
				`update ${ref} set ${times.map((c) => moved(c, -(days + FAR_DAYS))).join(', ')}`
			);
			await client.query(`update ${ref} set ${times.map((c) => moved(c, FAR_DAYS)).join(', ')}`);
			result.rows += out.rowCount ?? 0;
		}
		await client.query(`alter table ${ref} enable trigger user`);
	}
	return result;
}
