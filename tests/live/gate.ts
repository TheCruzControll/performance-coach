/**
 * Whether the live coach suite runs, and against what (tests/live/coach.live.test.ts):
 * - live: LIVE_LLM=1 and a non-empty ANTHROPIC_API_KEY. Real calls to claude-opus-5-5, billed.
 * - dry: LIVE_LLM_DRY=1 (and not live). The same conversations against the MockProvider, to
 *   check the suite itself without a key or a bill.
 * - off: anything else. Every test is skipped and the test database is left alone.
 *
 * LIVE_REPEAT=<n> (default 1) runs each conversation n times and prints, per conversation, how
 * many runs passed and the assertion that failed in the others: whether the real model's answers
 * are stable enough to assert on.
 *
 * CI never sets either flag and never runs the `live` project (scripts/vite-config.test.ts).
 */
export type LiveMode = 'live' | 'dry' | 'off';

export function liveMode(env: Readonly<Record<string, string | undefined>>): LiveMode {
	if (env.LIVE_LLM === '1' && env.ANTHROPIC_API_KEY?.trim()) return 'live';
	if (env.LIVE_LLM_DRY === '1') return 'dry';
	return 'off';
}

/** How many times each conversation runs: LIVE_REPEAT, a whole number from 1, default 1. */
export function liveRepeat(env: Readonly<Record<string, string | undefined>>): number {
	const raw = env.LIVE_REPEAT?.trim();
	if (!raw) return 1;
	const n = Number(raw);
	if (!Number.isInteger(n) || n < 1) throw new RangeError(`LIVE_REPEAT must be 1 or more: ${raw}`);
	return n;
}

/**
 * Decision (owner can change it): the most one run of the suite may spend, in micro-dollars,
 * summed from every run's cap_cost_micros. Over it, the suite fails. LIVE_REPEAT=n allows n times
 * this. Estimate for the nine conversations (2026-12-04, from the dry run's recorded usage, whose
 * input is the real request's bytes at the real prices): input $0.28 over 28 model calls, plus a
 * fourth call for each §5 conversation ($0.03), plus about 800 output tokens a call at $20/M
 * ($0.50 over 31 calls): about $0.80. At 1,500 output tokens a call it is about $1.25, over the
 * cap; the first real run will tell (the suite prints its spend).
 */
export const LIVE_COST_CAP_MICROS = 1_000_000;
