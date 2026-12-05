/**
 * Whether the live coach suite runs, and against what (tests/live/coach.live.test.ts):
 * - live: LIVE_LLM=1 and a non-empty ANTHROPIC_API_KEY. Real calls to claude-opus-5-5, billed.
 * - dry: LIVE_LLM_DRY=1 (and not live). The same conversations against the MockProvider, to
 *   check the suite itself without a key or a bill.
 * - off: anything else. Every test is skipped and the test database is left alone.
 * LIVE_LLM=1 without a key throws: a live run that skipped everything would exit 0 and look done.
 *
 * LIVE_REPEAT=<n> (default 1) runs the whole set of conversations n times, each pass on a fresh
 * owner and a fresh seed, and prints, per conversation, how many passes it passed and the
 * assertion that failed in the others: whether the real model's answers are stable enough to
 * assert on.
 *
 * LIVE_COST_CAP_USD=<dollars> (default 1) is the most one pass may spend: a pass stops sending once
 * it has spent it, and the next pass starts with the whole amount again.
 *
 * CI never sets either flag and never runs the `live` project (scripts/vite-config.test.ts).
 */
export type LiveMode = 'live' | 'dry' | 'off';

type Env = Readonly<Record<string, string | undefined>>;

export function liveMode(env: Env): LiveMode {
	if (env.LIVE_LLM === '1') {
		if (env.ANTHROPIC_API_KEY?.trim()) return 'live';
		throw new Error(
			'LIVE_LLM=1 asks for the real model, but ANTHROPIC_API_KEY is missing or empty: set it to a key of your own, or use LIVE_LLM_DRY=1 to run on the mock.'
		);
	}
	if (env.LIVE_LLM_DRY === '1') return 'dry';
	return 'off';
}

/** How many passes of the conversations run: LIVE_REPEAT, a whole number from 1, default 1. */
export function liveRepeat(env: Env): number {
	const raw = env.LIVE_REPEAT?.trim();
	if (!raw) return 1;
	const n = Number(raw);
	if (!Number.isInteger(n) || n < 1) throw new RangeError(`LIVE_REPEAT must be 1 or more: ${raw}`);
	return n;
}

/**
 * The most one pass of the suite may spend, in micro-dollars, summed from every run's
 * cap_cost_micros: LIVE_COST_CAP_USD, default 1. The owner decides the spend. Estimate for one
 * pass of the nine conversations (2026-12-04, from the dry run's recorded usage, whose input is
 * the real request's bytes at the real prices): input $0.28 over 28 model calls, plus a fourth
 * call for each §5 conversation ($0.03), plus about 800 output tokens a call at $20/M ($0.50 over
 * 31 calls): about $0.80. At 1,500 output tokens a call it is about $1.25, over the default; the
 * §5 conversations run first in each pass, so a pass that runs out cuts the older six instead.
 */
export function liveCostCapMicros(env: Env): number {
	const raw = env.LIVE_COST_CAP_USD?.trim();
	if (!raw) return 1_000_000;
	const dollars = Number(raw);
	if (!Number.isFinite(dollars) || dollars <= 0)
		throw new RangeError(`LIVE_COST_CAP_USD must be a number of dollars above 0: ${raw}`);
	return Math.round(dollars * 1_000_000);
}

const dollars = (micros: number) => `$${(micros / 1_000_000).toFixed(4)}`;

/** The failure when `spent` passes `cap`: in words, naming the variable that raises it. */
export const overCap = (spent: number, cap: number, what: string) =>
	`The spending cap is reached: ${what} has spent ${dollars(spent)} of the ${dollars(cap)} it may, so nothing more is sent to the model. LIVE_COST_CAP_USD sets the dollars a pass may spend (default 1); raise it to allow more.`;
