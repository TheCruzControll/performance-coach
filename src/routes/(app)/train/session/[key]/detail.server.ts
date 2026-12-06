/**
 * What the session screen renders on the server: one planned session of the active program by
 * its lineage (the key in /train/session/<lineage>, which every later version keeps), in words,
 * in the owner's units. Kept out of +page.server.ts so integration tests can run it with an
 * unreachable database.
 *
 * - `?v=n` reads version n: an older one is shown read-only, with the way to the current one.
 * - A malformed or unknown key or version is the 404 page in the shell. The route has no param
 *   matcher, which would cost every route JavaScript (docs/performance.md).
 * - It fails soft: a read that fails is recorded as a server error (kind 'load') and the screen
 *   shows its designed error with Retry, inside the shell, instead of the 500 page.
 * - The current version's session carries its edits: the days Move offers (getMoveTargets),
 *   from the owner's today (ownerToday's rule, on the profile the load reads), or why it can no
 *   longer change. An older version has none, being read-only.
 * - A session that can still change carries what Adjust steps (adjustValues): its set
 *   prescriptions, run segments or length and RPE, as stored, paces in the owner's unit.
 * - The current version's session carries its way into the workout (start-link.ts): Start
 *   workout, or Done · View to its newest workout's History detail; none once skipped. The screen
 *   swaps in Resume when it is the workout in progress on the device.
 * - A run's segments read their effort in the owner's heart-rate zones, 'Zone 2 · 134–148 bpm',
 *   from the running profile's heart rates through heartRateZones; 'Zone 2' with none told.
 * - A strength session that can still change also streams what Swap offers for each exercise
 *   (`swaps`, alternativesForExercises): the screen renders without waiting for it. A failure
 *   there is recorded and streams null, which the Swap sheet shows with Retry.
 * - Instrument v2's words (v2/08, session-words.ts), from the owner's today read once: the line
 *   under the title (`when`, `whenParts`), with how long a done session's workout took
 *   (completedWorkouts); each exercise's row, summary and detail; a run's or a class's rows; and,
 *   while the session can change, Change's titles and its question for the coach.
 * - The current version's session carries its week (`week`, v2/08c), which a desk shows beside it:
 *   Train's top line, title, what is done and lines, from the current program and the week that
 *   holds the session's day (getCurrentProgram, getTrainingWeek). An older version has none. It
 *   fails soft on its own: a read that fails is recorded (load 'session-week') and the week is
 *   null, so the screen is one column.
 * - Once the session and today are read, what depends only on them (the zones, the edits, the
 *   done workout and the week) is read together on the pool, each on a connection of its own. On
 *   a transaction or one client (readsTogether) they are read one at a time, in that order.
 */
import { error } from '@sveltejs/kit';
import type { IsoDate } from '#lib/domain/calendar.ts';
import { localDay } from '#lib/domain/dates.ts';
import type { DisciplineTone } from '#lib/domain/profile/catalog.ts';
import type { AthleteProfile } from '#lib/domain/profile/types.ts';
import { heartRateZones } from '#lib/domain/programming/paces.ts';
import { describeSegments, type RunStep } from '#lib/domain/training/describe.ts';
import type { SessionKind } from '#lib/domain/training/types.ts';
import { sessionTone, type SessionStatus } from '#lib/domain/training/vocabulary.ts';
import { recordServerError, type ServerErrorInput } from '#lib/server/services/errors.ts';
import { getAthleteProfile, getHeartRate } from '#lib/server/services/profile/index.ts';
import { completedWorkouts } from '#lib/server/services/workouts/history.ts';
import {
	alternativesForExercises,
	getCurrentProgram,
	getMoveTargets,
	getPlannedSession,
	getTrainingWeek,
	type PlannedSession,
	type SessionExercise
} from '#lib/server/services/programs/index.ts';
import {
	readsTogether,
	TrainingNotFoundError,
	type TrainingDeps
} from '#lib/server/services/training/shared.ts';
import {
	adjustValues,
	BASELINE_CALLOUT,
	changeWords,
	detailsView,
	disciplineWords,
	EDITS_LOCKED,
	exerciseViews,
	exerciseWords,
	moveOption,
	sessionRows,
	sessionWeek,
	sessionWhen,
	stepsInZones,
	SWAPPED_ONCE,
	whenText,
	type AdjustValues,
	type BaselineCallout,
	type ChangeWords,
	type DetailsView,
	type SessionEdits,
	type SessionExerciseView,
	type SessionRow,
	type SessionWeekView,
	type SwapOptions,
	type WhenPart,
	type ZoneBands
} from '#lib/ui/program/session-words.ts';
import { startLink, type StartLink } from '#lib/ui/program/start-link.ts';
import { statusWords } from '#lib/ui/program/words.ts';

/**
 * A version number in ?v: a whole number from 1, as History links to it. Decision (m3 plan):
 * anything else names no version, so it is not found, as an unknown version is.
 */
const VERSION_PARAM = /^[1-9]\d{0,9}$/;

export const SESSION_ERROR = {
	title: 'Couldn’t load this session',
	description: 'Your plan is safe. Check your connection, then try again.'
} as const;

export interface SessionScreen {
	lineage: string;
	title: string;
	/** The day it is planned on: on the owner's today, its Start leads (amber). */
	date: IsoDate;
	/** The owner's today, which the line under the title reads. */
	today: IsoDate;
	/** The line under the title: 'Sunday · Morning · five exercises · about 50 min' (sessionWhen). */
	when: string;
	/** `when` in its parts, the status part ('moved from Mon', 'skipped', 'done in 58 min') marked. */
	whenParts: WhenPart[];
	kind: SessionKind;
	/** 'Strength', 'Intervals', 'Muay Thai · Class'. */
	discipline: string;
	tone: DisciplineTone;
	status: SessionStatus;
	/** 'Skipped', 'Moved from Mon', 'Done'; none while planned. */
	statusWords: string | null;
	/** Start workout or Done · View on the current version; null on an older one or once skipped. */
	start: StartLink | null;
	/** A strength session in a baseline week: how to find each lift's starting point. */
	baseline: BaselineCallout | null;
	/** An older version: its number, and whether the current version still has the session. */
	older: { number: number; inCurrent: boolean } | null;
	details: DetailsView;
	/** A strength session's exercises; none for the other kinds. */
	exercises: SessionExerciseView[];
	/** A run's steps; none for the other kinds. */
	steps: RunStep[];
	/** A run's or a class's rows (sessionRows); none for strength; 'It was' once skipped. */
	rows: SessionRow[];
	instructions: string | null;
	notes: string | null;
	/** Its edits; none on an older version, which is read-only. */
	edits: SessionEdits | null;
	/** What Adjust steps while the session can still change; otherwise null. */
	adjust: AdjustValues | null;
	/** Change's titles and its question for the coach while the session can change; else null. */
	change: ChangeWords | null;
	/**
	 * Streamed: what Swap offers for each exercise, or null if it could not be read. Null in
	 * place of the promise when nothing can be swapped: not a strength session, or no edits.
	 */
	swaps: Promise<SwapOptions | null> | null;
	/**
	 * The session's week, which a desk shows beside it (v2/08c): null on an older version, and
	 * when its read failed.
	 */
	week: SessionWeekView | null;
}

export type SessionDetailData =
	({ state: 'session' } & SessionScreen) | { state: 'error'; error: typeof SESSION_ERROR };

export interface SessionRequest {
	/** The route's key: a session's lineage, if well formed. */
	key: string;
	/** The ?v parameter as given. */
	version: string | null;
	/** When the request came in: the owner's today, in their time zone, follows from it. */
	now: Date;
	/** What a recorded failure carries: the request's id, method, path, route and app version. */
	origin: Pick<ServerErrorInput, 'requestId' | 'method' | 'path' | 'routeId' | 'appVersion'>;
}

export interface SessionLoadDeps extends Pick<TrainingDeps, 'db'> {
	/** Where a failure is recorded (app_errors): the app's database unless given. */
	errorsDb?: TrainingDeps['db'];
	/** The session's week read (weekOf), from `db` unless given its own (a test's fault). */
	week?: Pick<TrainingDeps, 'db'>;
}

/** What the session's words read beyond the session: today, and a done workout's length. */
interface ScreenContext {
	today: IsoDate;
	zones: ZoneBands | null;
	/** The completed workout's length in seconds; null when unknown or not done. */
	seconds: number | null;
}

/** The session in words, in the owner's units. */
function screenOf(
	session: PlannedSession,
	{ weightUnit, distanceUnit }: Pick<AthleteProfile, 'weightUnit' | 'distanceUnit'>,
	{ today, zones, seconds }: ScreenContext
): Omit<SessionScreen, 'edits' | 'adjust' | 'swaps' | 'start' | 'change' | 'week'> {
	const { version, week } = session;
	const baseline = week.kind === 'baseline';
	const whenParts = sessionWhen(session, { today, baseline, seconds });
	return {
		lineage: session.lineage,
		title: session.title,
		date: session.date,
		today,
		when: whenText(whenParts),
		whenParts,
		kind: session.kind,
		discipline: disciplineWords(session),
		tone: sessionTone(session.type),
		status: session.status,
		statusWords: statusWords(session),
		baseline: baseline && session.kind === 'strength' ? BASELINE_CALLOUT : null,
		older: version.current ? null : { number: version.number, inCurrent: session.inCurrentVersion },
		details: detailsView(session),
		// A from_e1rm load reads as its basis until a logged week 1 gives the estimate: no
		// estimate is passed, so describe never invents one (describe.ts).
		exercises:
			session.kind === 'strength'
				? exerciseViews(session.exercises, { unit: weightUnit, oneRepMaxKg: null }).map(
						(view, i): SessionExerciseView => {
							const planned = session.exercises[i]!;
							const once = planned.substitutionReason === 'situational';
							return {
								...view,
								...exerciseWords(planned, { unit: weightUnit, oneRepMaxKg: null, baseline }),
								lineage: planned.lineage,
								swapped: once ? SWAPPED_ONCE : null
							};
						}
					)
				: [],
		steps:
			session.kind === 'run'
				? stepsInZones(
						describeSegments(session.segments, { distanceUnit }),
						session.segments,
						zones
					)
				: [],
		rows: sessionRows(session, { baseline, distanceUnit, zones }),
		instructions: session.instructions,
		notes: session.notes ?? (session.kind === 'other' ? session.details.notes : null)
	};
}

/** The owner's heart-rate zones in bpm; null with none told, or rates that cannot all be right. */
async function zonesOf(ownerId: string, db: TrainingDeps['db']): Promise<ZoneBands | null> {
	const hr = await getHeartRate(ownerId, { db });
	if (!hr) return null;
	const rates = { maxHr: hr.max, restingHr: hr.resting, thresholdHr: hr.threshold };
	return heartRateZones(rates)?.zones ?? null;
}

/**
 * The current version's edits on the owner's today: Move's days for a session dated today or
 * later, as the edit services allow it; otherwise why it stays as it is.
 */
async function editsOf(
	ownerId: string,
	session: PlannedSession,
	today: IsoDate,
	db: TrainingDeps['db']
): Promise<SessionEdits> {
	const locked =
		session.status === 'completed'
			? EDITS_LOCKED.completed
			: session.status === 'skipped'
				? EDITS_LOCKED.skipped
				: session.date < today
					? EDITS_LOCKED.passed
					: null;
	const moveTo = locked ? [] : await getMoveTargets(ownerId, session.lineage, today, { db });
	return { version: session.version.number, locked, moveTo: moveTo.map(moveOption) };
}

/** A completed session's newest workout: its client id and how long it took; null otherwise. */
async function doneOf(
	ownerId: string,
	session: PlannedSession,
	db: TrainingDeps['db']
): Promise<{ id: string; seconds: number | null } | null> {
	if (session.status !== 'completed') return null;
	const found = await completedWorkouts(ownerId, [session.lineage], { db });
	return found[session.lineage] ?? null;
}

/**
 * The session's week in Train's words (sessionWeek): the current program and the week that holds
 * the session's day, read together on a pool. Null when either is gone (an archive meanwhile);
 * null too, with the failure recorded, when a read fails, so the screen loads without it.
 */
async function weekOf(
	ownerId: string,
	session: PlannedSession,
	today: IsoDate,
	origin: SessionRequest['origin'],
	{ db, errorsDb }: SessionLoadDeps
): Promise<SessionWeekView | null> {
	try {
		const program = () => getCurrentProgram(ownerId, today, { db });
		const week = () => getTrainingWeek(ownerId, { date: session.date }, {}, { db });
		const [current, shown] = readsTogether(db)
			? await Promise.all([program(), week()])
			: [await program(), await week()];
		return current && shown?.planned ? sessionWeek(current, shown, today) : null;
	} catch (err) {
		await recordServerError(
			{ error: err, kind: 'load', status: 500, ...origin, context: { load: 'session-week' } },
			{ db: errorsDb }
		);
		return null;
	}
}

/**
 * What Swap offers for each of `exercises`, as the sheet needs it (no catalogue row), or null,
 * with the failure recorded, when it cannot be read.
 */
async function swapOptions(
	ownerId: string,
	exercises: readonly SessionExercise[],
	origin: SessionRequest['origin'],
	{ db, errorsDb }: SessionLoadDeps
): Promise<SwapOptions | null> {
	try {
		const found = await alternativesForExercises(ownerId, exercises, { db });
		const options: SwapOptions = {};
		for (const [lineage, { alternatives, blocked }] of found) {
			options[lineage] = {
				alternatives: alternatives.map(({ id, name, reason }) => ({ id, name, reason })),
				blocked
			};
		}
		return options;
	} catch (err) {
		await recordServerError(
			{ error: err, kind: 'load', status: 500, ...origin, context: { load: 'session-swaps' } },
			{ db: errorsDb }
		);
		return null;
	}
}

export async function loadSessionDetail(
	ownerId: string,
	{ key, version, now, origin }: SessionRequest,
	{ db, errorsDb, week: weekDeps }: SessionLoadDeps = {}
): Promise<SessionDetailData> {
	if (version !== null && !VERSION_PARAM.test(version)) error(404, 'Not found');
	try {
		const asked = version === null ? undefined : Number(version);
		const session = await getPlannedSession(ownerId, key, { version: asked }, { db });
		const profile = await getAthleteProfile(ownerId, { db });
		// The owner's today, as ownerToday reads it, from the profile already read.
		const today = localDay(now, profile.timeZone);
		const current = session.version.current;
		const zonesRead = async () => (session.kind === 'run' ? zonesOf(ownerId, db) : null);
		const editsRead = async () => (current ? editsOf(ownerId, session, today, db) : null);
		const doneRead = () => doneOf(ownerId, session, db);
		const weekDb = weekDeps?.db ?? db;
		const weekRead = async () =>
			current ? weekOf(ownerId, session, today, origin, { db: weekDb, errorsDb }) : null;
		// Together only when every executor they read is a pool: a transaction or one client runs
		// one statement at a time, so there they are read in turn, in this order.
		const together = [db, errorsDb, weekDeps?.db].every((on) => !on || readsTogether(on));
		const [zones, edits, done, week] = together
			? await Promise.all([zonesRead(), editsRead(), doneRead(), weekRead()])
			: [await zonesRead(), await editsRead(), await doneRead(), await weekRead()];
		// Start workout, or Done · View to the workout a completed one opens (start-link.ts).
		const start = edits ? startLink(session, done?.id) : null;
		// Started last, once the load's own reads are done: it runs while the screen streams.
		const swaps =
			edits && !edits.locked && session.kind === 'strength'
				? swapOptions(ownerId, session.exercises, origin, { db, errorsDb })
				: null;
		const adjust = edits && !edits.locked ? adjustValues(session, profile) : null;
		const change = edits && !edits.locked ? changeWords(session, today) : null;
		const words = screenOf(session, profile, { today, zones, seconds: done?.seconds ?? null });
		return { state: 'session', ...words, start, edits, adjust, change, swaps, week };
	} catch (err) {
		if (err instanceof TrainingNotFoundError) error(404, 'Not found');
		await recordServerError(
			{ error: err, kind: 'load', status: 500, ...origin, context: { load: 'session' } },
			{ db: errorsDb }
		);
		return { state: 'error', error: SESSION_ERROR };
	}
}
