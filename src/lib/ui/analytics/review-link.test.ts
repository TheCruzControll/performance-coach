/**
 * Links into Reviews turn preloading off, since the reviews load writes (review-link.ts): the helper
 * says so for the list, a review and a part of one, and for nothing else; and the places that draw
 * such links carry it.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { reviewLinkPreload } from './review-link';

describe('reviewLinkPreload', () => {
	it.each([
		'/progress/reviews',
		'/progress/reviews/',
		'/progress/reviews/w-2026-11-23',
		'/progress/reviews/c-4f2?part=sessions',
		'/progress/reviews?x=1',
		'/progress/reviews#top'
	])('is off for %s', (href) => {
		expect(reviewLinkPreload(href)).toBe('off');
	});

	it.each(['/progress', '/progress/workouts', '/progress/reviewsx', '/train', '', null, undefined])(
		'is left alone for %s',
		(href) => {
			expect(reviewLinkPreload(href)).toBeUndefined();
		}
	);
});

describe('the links into Reviews', () => {
	const source = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
	it.each([
		['Today’s review line', '../../../routes/(app)/today/panels/Program.svelte'],
		['Progress’s Reviews row', '../../../routes/(app)/progress/ProgressList.svelte'],
		['Train’s review links', '../../../routes/(app)/train/+page.svelte'],
		['Train’s week note links', '../../../routes/(app)/train/WeekNoteSheet.svelte'],
		['the list’s rows', '../../../routes/(app)/progress/reviews/[[key]]/ReviewList.svelte'],
		[
			'a block review’s way back to the list',
			'../../../routes/(app)/progress/reviews/[[key]]/CycleReview.svelte'
		],
		[
			'a weekly review’s way back to the list',
			'../../../routes/(app)/progress/reviews/[[key]]/WeeklyReview.svelte'
		],
		['the next block’s Not now', '../../../routes/(app)/progress/reviews/[[key]]/NextBlock.svelte'],
		['a proposal’s card in the coach', '../coach/ProposalCard.svelte'],
		['a proposal’s own page', '../../../routes/(app)/coach/proposals/[[id]]/Detail.svelte'],
		['a coach answer’s source rows', '../coach/SourcesSheet.svelte'],
		['a coach answer’s links', '../coach/RichText.svelte'],
		['the finished block’s Read the review', '../../../routes/(app)/progress/ReviewReady.svelte']
	])('%s say data-sveltekit-preload-data off', (_, path) => {
		expect(source(path)).toMatch(/data-sveltekit-preload-data=(\{reviewLinkPreload\(|"off")/);
	});
	it.each([
		['the next week’s rows into Reviews (a cycle review)', 'next-week-facts.ts'],
		['the next block’s row into the plan (a block review)', 'next-block-facts.ts']
	])('%s are composed with it, on the server', (_, file) => {
		expect(source(`../../../routes/(app)/progress/reviews/[[key]]/${file}`)).toMatch(
			/preload: reviewLinkPreload\(href\)/
		);
	});
});
