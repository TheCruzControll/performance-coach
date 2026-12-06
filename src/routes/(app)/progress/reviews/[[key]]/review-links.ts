/**
 * Where a review and its parts are (spec v2/17, 9.1): a part is the same route with `?part=<id>`,
 * so a link between a review and its parts is a query on its own path. Pure, and importable by the
 * browser: no server module. The part's ids and what each says are review-words.ts's, on the server.
 */
import { resolve } from '$app/paths';

/** A review's own address, `/progress/reviews/w-2026-11-09`. */
export const reviewHref = (key: string) => resolve('/(app)/progress/reviews/[[key]]', { key });

/** One part of a review, `/progress/reviews/w-2026-11-09?part=sessions`. */
export const partHref = (key: string, part: string) => `${reviewHref(key)}?part=${part}`;

/**
 * What the owner picked for the next block, which travels in the URL (spec v2/17, 9.8): the
 * exercises to keep instead of rotating them (`?keep=<id>`, repeatable) and where the easier week
 * goes (`?deload=first|last|none`; none given is as planned). The Start form posts them as hidden
 * inputs, so a pick works without JavaScript and leaves with the review. A pick replaces the page's
 * history entry (replaceState), so the entries behind it do not hold it: the in-app way back carries
 * the picks, but the browser's Back does not. What Start will post is therefore said above it
 * (`pickWords`), where a pick that Back dropped is seen.
 */
export interface Choices {
	keep: string[];
	deload: 'first' | 'last' | 'none' | null;
}

export const NO_CHOICES: Choices = { keep: [], deload: null };

/** What a block review offers to override: the exercises it would rotate and the deload's moves. */
export interface Offered {
	keep: readonly string[];
	deload: readonly string[];
}

/** The picks in a URL's query, an id or a value the review does not offer dropped. */
export function choicesIn(query: URLSearchParams, offered: Offered): Choices {
	const keep = [...new Set(query.getAll('keep'))].filter((id) => offered.keep.includes(id));
	const deload = query.get('deload');
	return {
		keep,
		deload:
			deload === 'first' || deload === 'last' || deload === 'none'
				? offered.deload.includes(deload)
					? deload
					: null
				: null
	};
}

/** `href` carrying the picks (`keep` each, then `deload`); as it is with none. */
export function withChoices(href: string, { keep, deload }: Choices): string {
	if (keep.length === 0 && deload === null) return href;
	const [path = '', query = ''] = href.split('?');
	const params = new URLSearchParams(query);
	for (const id of keep) params.append('keep', id);
	if (deload) params.set('deload', deload);
	return `${path}?${params}`;
}

/**
 * What the picks say above Start (spec v2/17 9.8), the words of what it will post: 'Keeping Bench
 * press, Squat · Easier week: Skipped'. `kept` is the names of the exercises kept, `easier` the
 * easier week's place as its row says it ('Week 1', 'Skipped'); null with nothing picked.
 */
export function pickWords(kept: readonly string[], easier: string | null): string | null {
	const words = [
		...(kept.length ? [`Keeping ${kept.join(', ')}`] : []),
		...(easier ? [`Easier week: ${easier}`] : [])
	];
	return words.length ? words.join(' · ') : null;
}

/** The picks with the exercise `id` kept, or, when it was, left to rotate again. */
export const toggledKeep = (choices: Choices, id: string): Choices => ({
	...choices,
	keep: choices.keep.includes(id) ? choices.keep.filter((k) => k !== id) : [...choices.keep, id]
});

/** The picks with the easier week moved or skipped (`null`: as planned). */
export const withDeload = (choices: Choices, deload: Choices['deload']): Choices => ({
	...choices,
	deload
});

/** The part that lists a review's sections: every other part of the review leads back to it. */
export const DETAIL = 'detail';

/**
 * What a review's detail is called as a way back from one of its sections: 'The week' for a weekly
 * review, the block's name for a block's ('Base'; its title with none).
 */
export const detailLabel = (
	review: { kind: 'weekly' } | { kind: 'cycle'; name: string | null; title: string }
) => (review.kind === 'weekly' ? 'The week' : review.name?.trim() || review.title);

/**
 * Where a part's back link goes, and what it says: the detail leads back to the review (`Review`),
 * every other part to the detail, named `detail` (`The week`, or the block's name, 9.1's table).
 */
export function backOf(
	key: string,
	part: string,
	detail = 'The week',
	choices: Choices = NO_CHOICES
): { href: string; label: string } {
	return part === DETAIL || part === 'next'
		? { href: withChoices(reviewHref(key), choices), label: 'Review' }
		: { href: withChoices(partHref(key, DETAIL), choices), label: detail };
}

/** The section a part opens: the part 'muay-thai' is the section 'muay_thai'. */
export const sectionOfPart = (part: string) => part.replace('-', '_');

/** The part that opens a section: the section 'muay_thai' is the part 'muay-thai'. */
export const partOfSection = (section: string) => section.replace('_', '-');
