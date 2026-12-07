/**
 * How it's worked out on a view with no How page (InlineHow: Body weight's, v2/18 3.7), code-split
 * from Progress's precached leaf, which draws it on that one view alone, inside a closed
 * disclosure. The import below is the browser's only way to it, so neither it nor the chart's
 * table twin (ChartTable) is in the leaf's initial JS (docs/performance.md, "Room on Progress's
 * home").
 *
 * The server imports it too, before it renders a view (+page.server.ts), so the page it sends holds
 * How as before, readable without JavaScript; the browser keeps that markup as sent
 * (HowInPlace) until its own import has arrived (ProgressScreen). Each side imports it once.
 */
import type { Component, ComponentProps } from 'svelte';
import type InlineHow from './InlineHow.svelte';

export type InlineHowProps = ComponentProps<typeof InlineHow>;

let settled: Component<InlineHowProps> | undefined;

/**
 * Import InlineHow, once, and return it. Never rejects: a failed import (offline, or a chunk gone
 * after a deploy) returns undefined, and the next call imports again.
 */
export async function importHow(): Promise<Component<InlineHowProps> | undefined> {
	try {
		settled ??= (await import('./InlineHow.svelte')).default;
	} catch {
		// Tried again on the next call: the screen asks again when How is opened.
	}
	return settled;
}

/** InlineHow once imported here (on the server, by the page's load), else undefined. */
export const settledHow = (): Component<InlineHowProps> | undefined => settled;
