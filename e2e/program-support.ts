/**
 * Programs for the program screens' specs (`*.serial.e2e.ts`), before the generator lands: a
 * fixture program stored through the real store by the test-only route, at dates the server
 * computes from the owner's time zone, and a reset that leaves no M3 row behind.
 *
 * - Pin the browser to the zone the route records: `test.use({ timezoneId: PROGRAM_TZ })`.
 * - Use the dates seedProgram returns. Never compute a date in the browser or the spec: the
 *   server's today is the one the screens show, on any weekday and in any machine zone.
 */
import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { weekdayOf } from '../src/lib/domain/calendar';
import { checkWeek, type Violation } from '../src/lib/domain/programming/interference';
import { WEEKDAY_INFO } from '../src/lib/domain/weekdays';
import { createDatabase, createPool } from '../src/lib/server/db/client';
import { LOCAL_DATABASE_URLS } from '../src/lib/server/db/migrate';
import { createProgramsRepository } from '../src/lib/server/db/repositories/programs';
import { toStoredSessions } from '../src/lib/server/services/programs/mapping';
import type { ProgramFixture } from '../src/lib/server/test-support/program-fixtures';
import { longDate } from '../src/lib/ui/program/words';
import { query, SAME_ORIGIN } from './support';

/** A day's lines on Train (or a version's week): its sessions, or its rest line. */
export const dayLines = (page: Page, date: string) =>
	page.locator(`[data-testid="week-lines"] [data-date="${date}"]`);

/** A week line's day as the line shows it: 'Mon', or 'Today' on today's line. */
export const lineDay = (date: string, today: string) =>
	date === today ? 'Today' : WEEKDAY_INFO[weekdayOf(date)].short;

/** A week line's accessible name: the words it shows, in order, then the long date (WCAG 2.5.3):
 * 'Mon, Full body, 60 min, Monday 9 November'. */
export const lineName = (date: string, shown: readonly string[]) =>
	[...shown, longDate(date)].join(', ');

/** A session's line on Train by its title, optionally on a day. */
export const sessionLine = (page: Page, title: string, date?: string) =>
	(date ? dayLines(page, date) : page.getByTestId('session-card')).filter({ hasText: title });

/** Train's More sheet (a bottom sheet; from 1024 px the right-hand panel). */
export const moreSheet = (page: Page) => page.getByTestId('more-sheet');

/**
 * Open Train's More sheet and wait for it: the plan, history and tools (v2/07a2). Once open, a
 * second call leaves it open. More needs JavaScript: a tap that lands before Train hydrates does
 * nothing, so the tap is made again until the sheet shows.
 */
export async function openMore(page: Page) {
	const sheet = moreSheet(page);
	await expect(async () => {
		if (!(await sheet.isVisible())) await page.getByTestId('open-more').click({ timeout: 2_000 });
		await expect(sheet).toBeVisible({ timeout: 2_000 });
	}).toPass();
}

/** The visible part of a sheet's dialog: the phone's sheet, a desktop dialog or the panel. */
export const sheetPanel = (dialog: Locator) => dialog.locator('.sheet').first();

/**
 * From 1024 px, More and the week's note are the right-hand panel (BottomSheet `desktop="panel"`):
 * 496 px wide, as tall as the window, its right edge the window's.
 */
export async function expectRightPanel(dialog: Locator) {
	await expect(dialog).toBeVisible();
	const panel = sheetPanel(dialog);
	await expect
		.poll(() => panel.evaluate((el) => el.getAnimations().length), { message: 'opened' })
		.toBe(0);
	const [box, window] = [(await panel.boundingBox())!, (await dialog.boundingBox())!];
	expect(Math.abs(box.width - 31 * 16), `${box.width}px wide`).toBeLessThanOrEqual(1);
	expect(
		Math.abs(box.x + box.width - (window.x + window.width)),
		'its right edge is the window’s'
	).toBeLessThanOrEqual(1);
	expect(Math.abs(box.height - window.height), 'as tall as the window').toBeLessThanOrEqual(1);
}

/**
 * From 1024 px a session's edit opens over Change's right-hand panel as BottomSheet's dialog:
 * centred in the window, at most 32 rem wide, the panel still open under it (v2/08c).
 */
export async function expectDialogOverPanel(page: Page, dialog: Locator, panel: Locator) {
	await expect(dialog).toBeVisible();
	const sheet = sheetPanel(dialog).first();
	await expect
		.poll(() => sheet.evaluate((el) => el.getAnimations().length), { message: 'opened' })
		.toBe(0);
	const box = (await sheet.boundingBox())!;
	const width = await page.evaluate(() => document.documentElement.getBoundingClientRect().width);
	const off = box.x + box.width / 2 - width / 2;
	expect(Math.abs(off), `the dialog is ${off.toFixed(1)}px off the window's centre`).toBeLessThan(
		1.5
	);
	expect(box.width, 'at most 32rem wide').toBeLessThanOrEqual(32 * 16 + 1);
	await expect(panel).toBeVisible();
}

/** The owner's time zone in program specs: a zone with daylight saving, so neither UTC nor fixed. */
export const PROGRAM_TZ = 'Europe/London';

/** Where week 1 starts: the Monday of last, this or next week, by the server's today. */
export type ProgramStart = 'last_week' | 'this_week' | 'next_week';

export interface SeededSession {
	/** The session's path in version 1, e.g. `blocks.0.weeks.1.sessions.2`. */
	ref: string;
	/** What the session's URL carries (/train/session/<lineage>). */
	lineage: string;
	date: string;
	title: string;
}

export interface SeededProgram {
	programId: string;
	version: number;
	/** The owner's today, in PROGRAM_TZ, when the program was stored. */
	today: string;
	/** The Monday week 1 starts on. */
	weekStart: string;
	sessions: SeededSession[];
}

/**
 * The tables of M1 (auth, observability) and M2 (the training profile). Every other table is
 * M3's or later, and resetPrograms must empty it (program-support.serial.e2e.ts checks); the
 * exercise library keeps its catalogue rows. backup_runs is the backup run log, an operations
 * table like app_errors: no foreign key, so a reset keeps it. Listed by name, not read from a
 * schema file, so a new table is never mistaken for an old one.
 */
export const M1_M2_TABLES = [
	'app_errors',
	'auth_events',
	'auth_rate_limits',
	'auth_sessions',
	'backup_runs',
	'email_sign_in_links',
	'owners',
	'passkey_credentials',
	'recovery_codes',
	'used_setup_tokens',
	'web_vitals',
	'webauthn_challenges',
	'athlete_profiles',
	'body_weight_entries',
	'weight_goal_milestones',
	'weight_goals',
	'discipline_experience',
	'equipment_profiles',
	'exercise_preferences',
	'injuries',
	'muay_thai_profiles',
	'race_results',
	'running_profiles',
	'schedule_commitments',
	'schedules',
	'strength_baselines',
	'training_goal_events',
	'training_goals'
] as const;

/** The tables resetPrograms truncates: CASCADE takes every table with a foreign key to one. */
export const RESET_ROOTS = [
	'programs',
	'workouts',
	'recovery_notes',
	'training_audit',
	'coach_proposals',
	'weekly_reviews',
	'cycle_reviews',
	'sync_mutations',
	'coach_threads',
	'coach_messages',
	'agent_runs',
	'agent_model_calls',
	'agent_tool_calls',
	'coach_notes',
	'coach_memory_forgotten',
	'strength_week_rollups'
] as const;

/**
 * Remove every program, logged session, note, audit row, proposal and review, the sync ledger,
 * every coach conversation, run and note, the weeks summed from the log, and the owner's custom
 * exercises; the catalogue stays. TRUNCATE fires no row triggers, so the
 * history guards that refuse DELETE are not involved, and CASCADE reaches every table below these
 * roots. Only test code does this (scripts/history-guards.test.ts keeps TRUNCATE out of src/).
 */
export async function resetPrograms(): Promise<void> {
	await query(
		`truncate ${RESET_ROOTS.join(', ')} cascade;
		delete from exercises where owner_id is not null`
	);
}

/**
 * Start from no program, then store `fixture` with week 1 on `start`'s Monday in PROGRAM_TZ:
 * the dates and lineages of what was stored. Edits seed next_week (every session is ahead on any
 * weekday); Today uses the 'today' fixtures on this_week; 'one-week' on last_week is a finished
 * first block.
 */
export async function seedProgram(
	request: APIRequestContext,
	{ fixture, start }: { fixture: ProgramFixture; start: ProgramStart }
): Promise<SeededProgram> {
	await resetPrograms();
	const response = await request.post('/api/test-support/program', {
		headers: SAME_ORIGIN,
		data: { fixture, start, timeZone: PROGRAM_TZ }
	});
	expect(response.status(), `seeding '${fixture}' (${start})`).toBe(201);
	return (await response.json()) as SeededProgram;
}

/**
 * Review the block with lineage `blockLineage`: a live cycle review of it, stored as one written
 * before M6 is (its summary alone), so no review is due for it. For specs about what the screens
 * show once a block is reviewed; review-entry.serial.e2e.ts proves Review the block writes one.
 */
export async function storeBlockReview(programId: string, blockLineage: string): Promise<void> {
	await query(
		`insert into cycle_reviews (owner_id, program_id, block_lineage_id, snapshot, summary)
		select id, $1::uuid, $2::uuid, '{}'::jsonb, 'A finished block.' from owners`,
		[programId, blockLineage]
	);
}

/**
 * The interference rules the active program's current version breaks in the week that starts on
 * `weekStart`: domain checkWeek over that week as the store reads it back (the repository and
 * the services' row mapping), skipped sessions left out, as the move edit judges a week.
 */
export async function weekViolations(weekStart: string): Promise<Violation[]> {
	const pool = createPool(process.env.E2E_DATABASE_URL || LOCAL_DATABASE_URLS.e2e, { max: 1 });
	try {
		const repo = createProgramsRepository(createDatabase(pool));
		const [owner] = await query<{ id: string }>('select id from owners');
		const current = await repo.currentProgram(owner!.id);
		if (!current) throw new Error('weekViolations: there is no active program');
		const { weeks } = await repo.versionOutline(current.version.id);
		const week = weeks.find((w) => w.startsOn === weekStart);
		if (!week) throw new Error(`weekViolations: no planned week starts on ${weekStart}`);
		const sessions = toStoredSessions(await repo.weekSessions([week.id]));
		return checkWeek([...sessions.values()].filter((s) => s.status !== 'skipped'));
	} finally {
		await pool.end();
	}
}
