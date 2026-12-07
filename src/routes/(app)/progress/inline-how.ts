/**
 * How it's worked out on a view with no How page (InlineHow: Body weight's, v2/18 3.7), code-split
 * from Progress's precached leaf, which draws it on that one view alone, inside a closed
 * disclosure. The import below is the browser's only way to it, so neither it nor the chart's
 * table twin (ChartTable) is in the leaf's initial JS (docs/performance.md, "Room on Progress's
 * home").
 *
 * The server imports it too, before it renders a view (+page.server.ts), so the page it sends holds
 * How as before, readable without JavaScript; the browser keeps that markup as sent
 * (HowInPlace) and imports InlineHow only where it has none, or the screen's How changes
 * (ProgressScreen). Each side imports it once.
 */
import type { Component, ComponentProps } from 'svelte';
import type InlineHow from './InlineHow.svelte';

export type InlineHowProps = ComponentProps<typeof InlineHow>;

/**
 * What the screen draws in InlineHow's place until it has arrived: InlineHow's props, and HowInPlace's
 * own (InlineHow takes no notice of them).
 */
export interface HowBodyProps extends InlineHowProps {
	/** The import is on its way: a client-rendered HowInPlace, with no markup to keep, is busy. */
	waiting?: boolean;
	/** HowInPlace holds markup from the server (true), or nothing (false). */
	onserved?: (held: boolean) => void;
}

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

/** Imports that failed in this document, as PlainChart.load counts its own. */
let failures = 0;

/**
 * importHow, for the browser: a second failure while online reloads the page, as every lazy piece
 * of the repo does (PlainChart, TrendsLoader). Chromium keeps a failed module fetch for the
 * document's lifetime, so a retry cannot succeed, and a deploy may have removed the chunk. The
 * reload brings back the server's How. Resolves undefined on a failure.
 */
export async function fetchHow(): Promise<Component<InlineHowProps> | undefined> {
	const component = await importHow();
	if (!component && failures++ && navigator.onLine) location.reload();
	return component;
}

/** InlineHow once imported here (on the server, by the page's load), else undefined. */
export const settledHow = (): Component<InlineHowProps> | undefined => settled;
