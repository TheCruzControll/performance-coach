/**
 * The traceability matrix's rows: one per requirement in docs/product-requirements.md and one per
 * numbered acceptance criterion in docs/acceptance-criteria.md. Data only. scripts/traceability.ts checks
 * the rows against the PRD and the repository and renders docs/traceability.md.
 */

/** How the owner meets the requirement, which sets the proof a row needs (PROOF_FOR). */
export type Surface =
	/** Something the owner sees or does on a screen: needs a Playwright test. */
	| 'screen'
	/** Something the coach does in a turn: needs a turn run through the agent loop. */
	| 'coach'
	/** A property of the data, the server or the build, with no screen of its own. */
	| 'system'
	/** How the project is run or documented: needs a record in the repository. */
	| 'process';

/**
 * A test by its file and words of its title. The words must be in the title of a test the file
 * declares (scripts/traceability/test-titles.ts), not a describe's and not a skipped test's. To
 * name the describe too, write its words first: `describe words › test words`.
 */
export interface TestProof {
	kind: 'e2e' | 'integration' | 'unit' | 'live';
	file: string;
	title: string;
}

/** A model check: the spec or the script that runs it. */
export interface ModelProof {
	kind: 'model';
	file: string;
}

/** A measured number or a written record: the doc, and words in it that state the result. */
export interface RecordProof {
	kind: 'measured' | 'record';
	file: string;
	text: string;
}

export type Proof = TestProof | ModelProof | RecordProof;

/** Why a row is not proven, what would prove it, and who can do that. */
export interface RowGap {
	why: string;
	closes: string;
	/** `owner`: a device, a secret or a sign-off. `decision`: a product call no test can settle. */
	who: 'agent' | 'owner' | 'decision';
}

export interface Requirement {
	/** `<section>.<n>` for a PRD row (`7.3`), `M<n>.<criterion>` for a milestone criterion. */
	id: string;
	/** The source's own words, copied exactly; line breaks and runs of spaces do not matter. */
	quote: string;
	surface: Surface;
	/**
	 * What meets it: a path that exists, or `tool:<name>` for a coach tool. Empty when nothing
	 * does, which makes the row `missing` and needs a gap.
	 */
	meets: readonly string[];
	proof: readonly Proof[];
	/**
	 * Rows this one cannot be proven without: a milestone's row rests on its criteria's rows. A row
	 * with no gap fails while a row it rests on has one.
	 */
	rests?: readonly string[];
	/**
	 * The row that quotes the same words from another surface (what the coach does, what the
	 * screen shows). Each names the other. Any other two rows with one quote are a copy.
	 */
	twin?: string;
	/**
	 * Present when the row is not proven. Strict mode allows none. The check also gives a row a gap
	 * of its own when the recorded full run did not pass an e2e test it cites (scripts/traceability.ts
	 * `judged`).
	 */
	gap?: RowGap;
}

export type Status = 'proven' | 'unproven' | 'missing';

/** The kinds of proof that can prove a row of each surface. A row needs at least one of them. */
export const PROOF_FOR: Record<Surface, readonly Proof['kind'][]> = {
	screen: ['e2e'],
	coach: ['e2e', 'integration', 'live'],
	system: ['e2e', 'integration', 'unit', 'model', 'measured'],
	process: ['record', 'measured', 'unit']
};

/**
 * PRD words that ask for nothing: a lead-in ("Example questions:") or a note, of at most 15 words.
 * Its quote, like a row's, occurs once in its section, and covers only the words it quotes. The
 * connectors ("and", "e.g.") need no entry: scripts/traceability.ts's CONNECTORS.
 */
export interface Context {
	/** The PRD section, `4`. */
	section: string;
	quote: string;
	why: string;
}

/**
 * How a cited e2e test ended across a full run's Playwright reports, one per leg:
 * - `passed` in at least one project (a retry that passed counts, as Playwright's flaky does);
 * - `skipped in <projects>: <reasons>` when every project that has it skipped it, at its
 *   declaration or at run time (`test.skip(browserName === 'chromium')`, a weekday);
 * - `failed` when it ran and passed in no project;
 * - `absent` when no report holds it: no leg ran it.
 */
export type E2eOutcome = 'passed' | 'failed' | 'absent' | `skipped in ${string}`;

/**
 * The last full CI run (scripts/traceability/full-run.ts, written by record-run.ts): a test that
 * failed in it proves nothing until a later full run passes it, and an e2e test proves a row only
 * when the run passed it.
 */
export interface FullRun {
	run: number;
	/** The commit it ran on, abbreviated. */
	head: string;
	/** The day it started, `2026-12-04`. */
	date: string;
	/** Each failed test: its file, and its title path as the runner prints it (`describe › test`). */
	failed: readonly { file: string; title: string }[];
	/**
	 * Each e2e test the rows cited when the run was recorded, by its file and its title as cited:
	 * how it ended in the run. A cited test the record does not hold proves nothing.
	 */
	e2e: Readonly<Record<string, Readonly<Record<string, E2eOutcome>>>>;
}
