/**
 * The Playwright runs of CI's e2e job (.github/workflows/ci.yml, job `e2e-legs`), one job each.
 * legsFor picks them by event: a pull request or a push runs the PRD journeys on Chromium
 * (JOURNEYS_CHROMIUM). A scheduled or manual run runs every Chromium leg (CHROMIUM_LEGS) and the
 * journeys and the season's phone file on WebKit (NIGHTLY_WEBKIT), the only WebKit run in CI.
 *
 * A manual run with the `evidence` input (ci.yml's workflow_dispatch) runs only the failure paths
 * (FAILURE_PATHS) instead, keeping every test's trace, video and screenshot (EVIDENCE_LEGS).
 *
 * Performance is not tested in CI, by the owner's decision: the `alone` group (perf-*.e2e.ts) and
 * Lighthouse run locally only (`E2E_GROUP=alone pnpm test:e2e`, `pnpm lighthouse`).
 *
 * No imports, so CI runs it before `pnpm install`.
 */

export interface Leg {
	group: 'main' | 'serial' | 'alone' | 'exclusive';
	engine: 'chromium' | 'webkit';
	shard: number;
	of: number;
	/** The Playwright step's timeout. */
	minutes: number;
	/**
	 * A Playwright file filter: when set, the job runs only these specs, unsharded. Playwright reads
	 * it as a regular expression matched against each spec's path.
	 */
	only?: string;
	/**
	 * An evidence leg: Playwright runs with E2E_EVIDENCE=1 (every test keeps its trace, video and
	 * screenshot, playwright.config.ts) and the job keeps its artifact 90 days instead of 14.
	 */
	evidence?: true;
}

/**
 * The Chromium legs a scheduled or manual run tests, one entry per shard: every Chromium group
 * but `alone`. A leg's `minutes` is its Playwright step's timeout: 1.5 × the leg's slowest measured
 * run, at least 5 (scripts/e2e-timing.ts warns above the 15-minute ceiling). A leg nearing the
 * ceiling gains a shard (`of` up by one, plus an entry per new shard), never less coverage. Every
 * shard holds whole files, planned by measured seconds, or estimated ones for spec files the timing
 * table lacks (scripts/e2e-shards.ts).
 *
 * Shard counts: main 3 (its a11y files fill shard 1 by themselves, so they cannot share a shard);
 * serial 4 (each serial leg runs one worker per owner world, e2e/serial-workers.ts: 2 on
 * Chromium); exclusive 1, its own leg because a shard holding it would run every perf test first
 * (the exclusive project depends on the functional projects).
 *
 * serial·chromium gained its fourth shard when a shard of three took 13.4 of its 14 minutes (run
 * 47593164952). Its slowest shard now plans 432 s of specs: 9.1 minutes with the most a shard took
 * beyond its specs (114 s) in nine green full runs, 47587930030 to 47594535939, and 14 is
 * 1.5 × 9.1 rounded up.
 */
export const CHROMIUM_LEGS: readonly Leg[] = [
	{ group: 'main', engine: 'chromium', shard: 1, of: 3, minutes: 17 },
	{ group: 'main', engine: 'chromium', shard: 2, of: 3, minutes: 17 },
	{ group: 'main', engine: 'chromium', shard: 3, of: 3, minutes: 17 },
	{ group: 'serial', engine: 'chromium', shard: 1, of: 4, minutes: 14 },
	{ group: 'serial', engine: 'chromium', shard: 2, of: 4, minutes: 14 },
	{ group: 'serial', engine: 'chromium', shard: 3, of: 4, minutes: 14 },
	{ group: 'serial', engine: 'chromium', shard: 4, of: 4, minutes: 14 },
	{ group: 'exclusive', engine: 'chromium', shard: 1, of: 1, minutes: 5 }
];

/** The PRD journeys (e2e/journey-*.serial.e2e.ts) on Chromium: the run a pull request or a push gets. */
export const JOURNEYS_CHROMIUM: Leg = {
	group: 'serial',
	engine: 'chromium',
	shard: 1,
	of: 1,
	minutes: 15,
	only: 'e2e/journey-'
};

/**
 * The PRD journeys on WebKit: the iPhone's engine on its main paths. No run takes it as a leg of
 * its own any more (NIGHTLY_WEBKIT is the journeys and the season); an evidence run selects its
 * WebKit files by its filter (EVIDENCE_LEGS).
 */
export const JOURNEYS_WEBKIT: Leg = {
	group: 'serial',
	engine: 'webkit',
	shard: 1,
	of: 1,
	minutes: 15,
	only: 'e2e/journey-'
};

/** The season's phone file (e2e/season-story.ts), the one season file that runs on WebKit. */
export const SEASON_PHONE = 'e2e/season.serial.e2e.ts';

/**
 * The PRD journeys and the season on an iPhone: the only WebKit run in CI, in a scheduled or manual
 * run. The season's desktop twin (e2e/season-desktop.serial.e2e.ts) stays on Chromium, because
 * there is no desktop WebKit project (the one user's desktop browser is Chrome,
 * playwright.config.ts). The journeys' step measured 245 s (run 47643467510) and the season's
 * estimate on WebKit is 200 to 350 s, so the step takes 7.5 to 10 minutes. It is one leg, because
 * a second serial·webkit leg would share its artifact name (`playwright-<run>-serial-webkit-1`,
 * which scripts/e2e-timings.ts legOf parses).
 */
export const NIGHTLY_WEBKIT: Leg = {
	group: 'serial',
	engine: 'webkit',
	shard: 1,
	of: 1,
	minutes: 15,
	only: `(?:e2e/journey-|${fileFilter([SEASON_PHONE])})`
};

/**
 * The failure paths the owner asked to see driven, each with the spec files whose tests drive it
 * (whole files: they hold other tests too, which only adds evidence). An evidence run
 * (EVIDENCE_LEGS) runs exactly these files. Each file runs in the projects playwright.config.ts
 * already gives it: `*.serial.e2e.ts` in serial-chromium (iPhone, and 1440 × 900 for its
 * `test.use(DESKTOP)` blocks), `offline.e2e.ts` in iphone-chromium and desktop-chromium,
 * `auth.e2e.ts` in iphone-chromium, `*.desktop.e2e.ts` in desktop-chromium.
 */
export const FAILURE_PATHS: readonly { failure: string; files: readonly string[] }[] = [
	// PRD §9 and §18: a workout logged with the network off is kept, and syncs once, no duplicates.
	{
		failure: 'a whole workout logged offline, then synced',
		files: [
			'e2e/journey-offline.serial.e2e.ts',
			'e2e/workout-resume.serial.e2e.ts',
			'e2e/offline.e2e.ts'
		]
	},
	// PRD §9 and §18: never lose workout progress on refresh, Safari close or app switch.
	{ failure: 'the app killed mid-set', files: ['e2e/persistence-matrix.serial.e2e.ts'] },
	// PRD §9: restore the active workout; the server is the source of truth, with no duplicates.
	{
		failure: 'a second device taking over',
		files: ['e2e/workout-resume.serial.e2e.ts', 'e2e/workout-start.serial.e2e.ts']
	},
	// PRD §13: passkeys primary, with a secure recovery mechanism.
	{
		failure: 'a failed passkey and recovery',
		files: ['e2e/auth.e2e.ts', 'e2e/auth-screens.desktop.e2e.ts']
	},
	// PRD §4 and §11: the coach changes a program only through proposals, applied to the plan they
	// were made for.
	{
		failure: 'a stale proposal',
		files: [
			'e2e/review-next-week.serial.e2e.ts',
			'e2e/coach-proposal-decisions.serial.e2e.ts',
			'e2e/next-cycle.serial.e2e.ts'
		]
	},
	// PRD §4 and §12: the coach answers from structured training data, and refuses what it cannot
	// ground.
	{
		failure: 'coach messages it should refuse or cannot ground',
		files: ['e2e/coach-states.serial.e2e.ts', 'e2e/review-narrative.serial.e2e.ts']
	}
];

/**
 * A Playwright file filter that matches exactly these spec paths: Playwright reads a file filter as
 * a regular expression (flags `gi`) and tests it against each spec's absolute path.
 */
export function fileFilter(files: readonly string[]): string {
	if (files.length === 0) throw new Error('a file filter needs at least one file');
	return `(?:^|/)(?:${files.map((file) => file.replaceAll('.', '\\.')).join('|')})$`;
}

const SERIAL_SPEC = /\.serial\.e2e\.ts$/;
const failureFiles = [...new Set(FAILURE_PATHS.flatMap((path) => path.files))];

/** One unsharded evidence leg of `group` and `engine` over `files`; none when there are none. */
function evidenceLeg(
	group: 'main' | 'serial',
	engine: 'chromium' | 'webkit',
	files: readonly string[],
	minutes: number
): Leg[] {
	if (files.length === 0) return [];
	return [{ group, engine, shard: 1, of: 1, minutes, only: fileFilter(files), evidence: true }];
}

/**
 * The legs of an evidence run: the failure-path files on Chromium, the serial ones in a serial leg
 * (one owner world per worker, as every serial·chromium leg) and the rest in a main leg (iPhone and
 * desktop projects). On WebKit only the files CI already runs there, the PRD journeys
 * (JOURNEYS_WEBKIT). `minutes` is the measured time of their files (e2e/timings.json: about 150 s
 * of main and 300 s of serial on Chromium, 27 s of the journey on WebKit), with the build and the
 * recording on top.
 */
export const EVIDENCE_LEGS: readonly Leg[] = [
	...evidenceLeg(
		'main',
		'chromium',
		failureFiles.filter((file) => !SERIAL_SPEC.test(file)),
		12
	),
	...evidenceLeg(
		'serial',
		'chromium',
		failureFiles.filter((file) => SERIAL_SPEC.test(file)),
		15
	),
	...evidenceLeg(
		'serial',
		'webkit',
		failureFiles.filter((file) => SERIAL_SPEC.test(file) && file.includes(JOURNEYS_WEBKIT.only!)),
		10
	)
];

/**
 * The legs a run of this event tests. A scheduled or manual run tests every Chromium leg and, on
 * WebKit, the journeys and the season's phone file (NIGHTLY_WEBKIT); every other event (pull requests and pushes) runs the journeys on Chromium.
 * A manual run with `evidence` (ci.yml's workflow_dispatch input) runs EVIDENCE_LEGS alone; no
 * other event has the input, so it changes nothing there.
 *
 * Artifact names (`playwright-<run>-<group>-<engine>-<shard>`) stay unique within each run: the
 * journeys jobs and serial·chromium shard 1 never run in the same run (a pull request runs only the
 * journeys, a scheduled run runs serial·chromium and the WebKit leg), so no two of a run's
 * legs share a name. An evidence run's legs differ in group or engine.
 */
export function legsFor(event: string, evidence = false): Leg[] {
	if (event === 'workflow_dispatch' && evidence) return [...EVIDENCE_LEGS];
	return event === 'schedule' || event === 'workflow_dispatch'
		? [...CHROMIUM_LEGS, NIGHTLY_WEBKIT]
		: [JOURNEYS_CHROMIUM];
}
