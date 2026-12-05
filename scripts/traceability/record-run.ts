/**
 * Records a full CI run as scripts/traceability/full-run.ts, which the matrix reads so that a test
 * that failed in it proves nothing: `node scripts/traceability/record-run.ts <runId>`.
 *
 * Only a full run is recorded (`refusals`): the CI workflow, started by its schedule or by hand (a
 * pull request's or a push's run can be light and skip every e2e leg), ended in success or failure,
 * with every e2e leg run to the end. Through `gh`: the run's head and day and, when it failed, each
 * failed job's failed tests, from the list under "N failed" in Playwright's summary (a test that
 * failed and then passed on a retry is flaky, not failed, and is left out). A failed job with no
 * such list fails the script: it cannot say which tests failed, and recording none would let them
 * prove rows.
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as prettier from 'prettier';
import type { FullRun } from './types.ts';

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
	return why;
}

/** The record of a full run, or an error that says why the run is not one. */
export function recordRun(id: number, view: RunView, failedLog: () => string): FullRun {
	const why = refusals(view);
	if (why.length > 0) throw new Error(`run ${id} is not a full run: ${why.join('; ')}`);
	return {
		run: id,
		head: view.headSha.slice(0, 8),
		date: view.createdAt.slice(0, 10),
		failed: view.conclusion === 'success' ? [] : failedTests(failedLog())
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
	const run = recordRun(Number(id), view, () => gh('run', 'view', id, '--log-failed'));
	const source = [
		'/**',
		' * The last full CI run the matrix knows: a test that failed in it proves nothing.',
		' * Generated by `node scripts/traceability/record-run.ts <runId>`. Do not edit.',
		' */',
		"import type { FullRun } from './types.ts';",
		'',
		`export const FULL_RUN: FullRun = ${JSON.stringify(run)};`,
		''
	].join('\n');
	const options = await prettier.resolveConfig(OUT);
	writeFileSync(OUT, await prettier.format(source, { ...options, filepath: OUT }));
	console.log(`run ${run.run} on ${run.head} (${run.date}): ${run.failed.length} failed tests`);
}
