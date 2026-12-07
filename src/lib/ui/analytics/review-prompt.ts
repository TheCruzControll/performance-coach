/**
 * What a review prompt shows, composed on the server (routes/(app)/progress/review-prompt.server.ts)
 * so no component ships the words: a week or a block to review with the form that creates it, or the
 * review once it exists. Today reads it (its block day and its one line); Progress's home reads the
 * Reviews row's answer from it and, for a block's review, `ready`: the whole screen once (v2/17h).
 */

/** A finished block's review as Progress's home offers it, once (review-words.ts readyWords). */
export interface ReviewReady {
	/** The cycle review's id: the screen's 'Read the review' opens `c-<id>`. */
	id: string;
	/** The block's lineage id: what `pc-review-seen` holds once the screen has been dealt with. */
	lineage: string;
	/** 'Base is finished. Your review is ready'. */
	statement: string;
	/** 'Four weeks, 23 of 24 sessions. Here’s what it built, and what I’d change for Build'. */
	lead: string;
}

export interface ReviewPromptView {
	kind: 'weekly' | 'cycle';
	/** due: not reviewed yet, and reviewable now; reviewed: its review exists. */
	state: 'due' | 'reviewed';
	/** 'Your week in review is ready', 'Block complete — review it and plan the next', … */
	title: string;
	/** The dates it covers and what the review holds, or the stored review's summary. */
	summary: string;
	/** reviewed: the review's page; null while it is due. */
	href: string | null;
	/** due: the reviews screen's create action and the fields it posts; null once reviewed. */
	create: { action: string; fields: Record<string, string> } | null;
	/** What a refusal (409, not reviewable yet) says, before the day it will be ready. */
	notReady: string;
	/** reviewed, a block's: the review as the home's full screen (P1); set whatever the cookie says, the home's load applies it. */
	ready?: ReviewReady;
}
