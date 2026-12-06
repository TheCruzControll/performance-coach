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
	detail = 'The week'
): { href: string; label: string } {
	return part === DETAIL
		? { href: reviewHref(key), label: 'Review' }
		: { href: partHref(key, DETAIL), label: detail };
}

/** The section a part opens: the part 'muay-thai' is the section 'muay_thai'. */
export const sectionOfPart = (part: string) => part.replace('-', '_');

/** The part that opens a section: the section 'muay_thai' is the part 'muay-thai'. */
export const partOfSection = (section: string) => section.replace('_', '-');
