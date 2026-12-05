/**
 * Records a full CI run as scripts/traceability/full-run.ts, which the matrix reads so that a test
 * that failed in it proves nothing, and an e2e test it did not pass proves nothing either:
 * `node scripts/traceability/record-run.ts <runId>`.
 *
 * Only a full run is recorded (`refusals`): the CI workflow, started by its schedule or by hand (a
 * pull request's or a push's run can be light and skip every e2e leg), ended in success or failure,
 * with a job for every leg a full run tests (`legsFor` in scripts/ci-legs.ts, by ci.yml's job name),
 * each run to the end, and its unit and integration jobs passed: they keep no per-test report, so
 * only a green job shows the vitest tests the rows cite passed. A manual run with the `evidence`
 * input runs only the failure-path files, so it lacks most legs and is refused.
 *
 * Through `gh`: the run's head and day and, when it failed, each failed job's failed tests, from
 * the list under "N failed" in Playwright's summary (a test that failed and then passed on a retry
 * is flaky, not failed, and is left out). A failed job with no such list fails the script: it
 * cannot say which tests failed, and recording none would let them prove rows. Then each leg's
 * artifact (`playwright-<run>-<group>-<engine>-<shard>`) for its Playwright JSON report
 * (test-results/report.json), from which it records how each e2e test the rows cite ended
 * (`e2eOutcomes`): passed in at least one project, skipped in every project that has it, failed,
 * or absent from every report.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as prettier from 'prettier';
import { legsFor, type Leg } from '../ci-legs.ts';
import { ROWS } from './rows/index.ts';
import type { E2eOutcome, FullRun, Requirement } from './types.ts';

const OUT = fileURLToPath(new URL('./full-run.ts', import.meta.url));

/** The fields `gh run view <id> --json` is asked for, and what it answers. */
export const RUN_FIELDS = 'event,workflowName,conclusion,headSha,createdAt,jobs';
export interface RunView {
	event: string;
	workflowName: string;
	/** Empty while the run is in progress. */
	conclusion: string;
	headSha: string;
	createdAt: string;
	jobs: readonly { name: string; conclusion: string }[];
}

/**
 * ci.yml's `e2e` job: the check a pull request requires, which runs on pull requests only, so every
 * full run skips it. It runs no test. Every other job named `E2E …` is a leg that runs tests.
 */
const PULL_REQUEST_GATE = 'E2E (iPhone viewport · Chromium + WebKit)';
const ENDED = ['success', 'failure'];

/** The legs every full run tests: a scheduled run's, which a manual one without `evidence` shares. */
export const FULL_LEGS: readonly Leg[] = legsFor('schedule');

/** A leg's job, as ci.yml's `e2e-legs` job names it from its matrix. */
export const legJob = (leg: Leg) => `E2E ${leg.group} · ${leg.engine} · ${leg.shard}/${leg.of}`;

/** A leg's artifact, as ci.yml's upload step names it. */
export const legArtifact = (run: number, leg: Leg) =>
	`playwright-${run}-${leg.group}-${leg.engine}-${leg.shard}`;

/**
 * ci.yml's unit and integration jobs (scripts/ci-workflow.test.ts holds their names). Each runs its
 * whole suite and keeps no per-test report, so a cited vitest test is shown to pass only by a green
 * job.
 */
export const VITEST_JOBS = ['Unit tests', 'Integration tests & query plans'] as const;

/** Why a run is not a full run the matrix can read; empty when it is one. */
export function refusals(view: RunView): string[] {
	const why: string[] = [];
	if (view.workflowName !== 'CI') why.push(`it is a run of "${view.workflowName}", not of CI`);
	if (view.event !== 'schedule' && view.event !== 'workflow_dispatch') {
		why.push(
			`it was started by ${view.event}, and only a scheduled or manual run is always full (a pull request's or a push's can skip the e2e legs)`
		);
	}
	if (!ENDED.includes(view.conclusion))
		why.push(`it ended ${view.conclusion || 'not yet'}, not in success or failure`);
	const legs = view.jobs.filter(
		(job) => job.name.startsWith('E2E ') && job.name !== PULL_REQUEST_GATE
	);
	if (legs.length === 0) why.push('it has no e2e leg, no job named "E2E …"');
	for (const leg of legs) {
		if (!ENDED.includes(leg.conclusion))
			why.push(
				`its leg "${leg.name}" ended ${leg.conclusion || 'not yet'}, so not all its tests ran`
			);
	}
	const names = new Set(view.jobs.map((job) => job.name));
	const missing = FULL_LEGS.map(legJob).filter((name) => !names.has(name));
	if (legs.length > 0 && missing.length > 0) {
		why.push(
			`it has no job for ${missing.length} of the ${FULL_LEGS.length} legs a full run tests (legsFor in scripts/ci-legs.ts), so their tests did not run: ${missing.map((name) => `"${name}"`).join(', ')}`
		);
	}
	for (const name of VITEST_JOBS) {
		const job = view.jobs.find((j) => j.name === name);
		if (job?.conclusion === 'success') continue;
		const ended = job ? `ended ${job.conclusion || 'not yet'}` : 'did not run';
		why.push(
			`its job "${name}" ${ended}: it keeps no per-test report, so only its success shows the tests the rows cite passed`
		);
	}
	return why;
}

/** An e2e test a row cites: its file and the words of its title, as the row writes them. */
export interface CitedTest {
	file: string;
	title: string;
}

/** Every e2e test the rows cite, once each. */
export function citedE2e(rows: readonly Requirement[]): CitedTest[] {
	const cited = new Map<string, CitedTest>();
	for (const row of rows) {
		for (const proof of row.proof) {
			if (proof.kind === 'e2e') cited.set(`${proof.file}\0${proof.title}`, proof);
		}
	}
	return [...cited.values()];
}

/** The fields of Playwright's JSON report (test-results/report.json) the recorder reads. */
export interface PlaywrightReport {
	suites: readonly ReportSuite[];
}
interface ReportSuite {
	title: string;
	specs?: readonly ReportSpec[];
	suites?: readonly ReportSuite[];
}
interface ReportSpec {
	title: string;
	/** Relative to playwright.config.ts's `testDir`, `e2e`. */
	file: string;
	/** One per project that has the test. */
	tests: readonly ReportTest[];
}
interface ReportTest {
	projectName: string;
	/** `passed` unless the test is declared to fail. */
	expectedStatus: string;
	/** `expected`, `unexpected`, `flaky` (failed, then passed on a retry) or `skipped`. */
	status: string;
	annotations: readonly { type: string; description?: string }[];
}

const squash = (text: string) => text.replace(/\s+/g, ' ').trim();

/**
 * How each cited e2e test ended across the run's reports, by file and cited title. A test matches
 * as the matrix finds a declared one (scripts/traceability.ts): its own title holds the cited
 * title's last part, and the describes around it hold the parts before, in order. A cited title
 * that matches several tests (a template's) passed when any of them passed in some project.
 */
export function e2eOutcomes(
	reports: readonly PlaywrightReport[],
	cited: readonly CitedTest[]
): FullRun['e2e'] {
	const ran: { file: string; within: readonly string[]; title: string; test: ReportTest }[] = [];
	const walk = (suite: ReportSuite, within: readonly string[]) => {
		for (const spec of suite.specs ?? []) {
			for (const test of spec.tests)
				ran.push({ file: `e2e/${spec.file}`, within, title: squash(spec.title), test });
		}
		for (const inner of suite.suites ?? []) walk(inner, [...within, squash(inner.title)]);
	};
	// A report's top suites are its spec files, titled by their paths: no describe.
	for (const report of reports) for (const file of report.suites) walk(file, []);

	const out: Record<string, Record<string, E2eOutcome>> = {};
	const sorted = [...cited].sort(
		(a, b) => a.file.localeCompare(b.file) || a.title.localeCompare(b.title)
	);
	for (const { file, title } of sorted) {
		const parts = title.split(' › ').map(squash);
		const own = parts.pop()!;
		const inside = (within: readonly string[]) => {
			let from = 0;
			for (const words of parts) {
				from = within.findIndex((d, i) => i >= from && d.includes(words)) + 1;
				if (from === 0) return false;
			}
			return true;
		};
		const tests = ran.filter((r) => r.file === file && r.title.includes(own) && inside(r.within));
		(out[file] ??= {})[title] = outcomeOf(tests.map((r) => r.test));
	}
	return out;
}

/** One cited test's outcome over every project's result for it. */
function outcomeOf(tests: readonly ReportTest[]): E2eOutcome {
	if (tests.length === 0) return 'absent';
	const passed = (t: ReportTest) =>
		t.expectedStatus === 'passed' && (t.status === 'expected' || t.status === 'flaky');
	if (tests.some(passed)) return 'passed';
	if (!tests.every((t) => t.status === 'skipped')) return 'failed';
	const projects = [...new Set(tests.map((t) => t.projectName))].sort();
	const reasons = [
		...new Set(
			tests.flatMap((t) =>
				t.annotations.flatMap((a) =>
					['skip', 'fixme'].includes(a.type) && a.description ? [`"${a.description}"`] : []
				)
			)
		)
	];
	return `skipped in ${projects.join(', ')}${reasons.length > 0 ? `: ${reasons.join(', ')}` : ''}`;
}

/** What the recorder reads beyond the run's jobs: each leg's report, and the tests the rows cite. */
export interface Evidence {
	/** One report per leg of FULL_LEGS, read once the run is known to be a full run. */
	reports: () => readonly PlaywrightReport[];
	cited: readonly CitedTest[];
}

/** The record of a full run, or an error that says why the run is not one. */
export function recordRun(
	id: number,
	view: RunView,
	failedLog: () => string,
	evidence: Evidence = { reports: () => [], cited: [] }
): FullRun {
	const why = refusals(view);
	if (why.length > 0) throw new Error(`run ${id} is not a full run: ${why.join('; ')}`);
	return {
		run: id,
		head: view.headSha.slice(0, 8),
		date: view.createdAt.slice(0, 10),
		failed: view.conclusion === 'success' ? [] : failedTests(failedLog()),
		e2e: e2eOutcomes(evidence.reports(), evidence.cited)
	};
}

/** The failed tests in `gh run view --log-failed` output, whose lines are `job\tstep\ttime text`. */
export function failedTests(log: string): FullRun['failed'] {
	const byJob = new Map<string, string[]>();
	for (const raw of log.split('\n')) {
		const [job, , rest] = raw.split('\t');
		if (rest === undefined) continue;
		byJob.set(job!, [...(byJob.get(job!) ?? []), rest.replace(/^\S+Z /, '')]);
	}
	const failed = new Map<string, { file: string; title: string }>();
	for (const [job, lines] of byJob) {
		let listing = false;
		let listed = false;
		for (const line of lines) {
			if (/^\s+\d+ failed\s*$/.test(line)) {
				listing = listed = true;
				continue;
			}
			const test = listing && /^\s+\[[^\]]+\] › (\S+?):\d+:\d+ › (.+?)\s*$/.exec(line);
			if (test) failed.set(`${test[1]}\0${test[2]}`, { file: test[1]!, title: test[2]! });
			else listing = false;
		}
		if (!listed) throw new Error(`${job}: failed, and its log has no Playwright "N failed" list`);
		// A failure in a serial file stops the tests after it, and Playwright only counts those.
		const unrun = lines.find((line) => /^\s+\d+ (did not run|interrupted)\s*$/.test(line));
		if (unrun) {
			throw new Error(
				`${job}: "${unrun.trim()}", and the log does not say which, so this run cannot say what passed. Record a run in which every test ran.`
			);
		}
	}
	return [...failed.values()].sort(
		(a, b) => a.file.localeCompare(b.file) || a.title.localeCompare(b.title)
	);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const id = process.argv[2] ?? '';
	if (!/^\d+$/.test(id)) {
		console.error('usage: node scripts/traceability/record-run.ts <runId>');
		process.exit(1);
	}
	const gh = (...args: string[]) =>
		execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 1 << 30 });
	const view = JSON.parse(gh('run', 'view', id, '--json', RUN_FIELDS)) as RunView;
	const dir = mkdtempSync(path.join(tmpdir(), `record-run-${id}-`));
	let run: FullRun;
	try {
		// Each leg's artifact, downloaded only once refusals has passed the run.
		const reports = () =>
			FULL_LEGS.map((leg) => {
				const name = legArtifact(Number(id), leg);
				gh('run', 'download', id, '-n', name, '-D', path.join(dir, name));
				const file = path.join(dir, name, 'test-results', 'report.json');
				if (!existsSync(file)) {
					throw new Error(
						`${legJob(leg)}: its artifact ${name} holds no test-results/report.json, so the run cannot say which tests passed`
					);
				}
				return JSON.parse(readFileSync(file, 'utf8')) as PlaywrightReport;
			});
		run = recordRun(Number(id), view, () => gh('run', 'view', id, '--log-failed'), {
			reports,
			cited: citedE2e(ROWS)
		});
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
	const source = [
		'/**',
		' * The last full CI run the matrix knows: a test that failed in it proves nothing, and an e2e',
		' * test proves a row only when it passed in some project of it.',
		' * Generated by `node scripts/traceability/record-run.ts <runId>`. Do not edit.',
		' */',
		"import type { FullRun } from './types.ts';",
		'',
		`export const FULL_RUN: FullRun = ${JSON.stringify(run)};`,
		''
	].join('\n');
	const options = await prettier.resolveConfig(OUT);
	writeFileSync(OUT, await prettier.format(source, { ...options, filepath: OUT }));
	const outcomes = Object.values(run.e2e).flatMap((tests) => Object.values(tests));
	const unpassed = outcomes.filter((outcome) => outcome !== 'passed').length;
	console.log(
		`run ${run.run} on ${run.head} (${run.date}): ${run.failed.length} failed tests; ${unpassed} of ${outcomes.length} cited e2e tests did not pass`
	);
}
