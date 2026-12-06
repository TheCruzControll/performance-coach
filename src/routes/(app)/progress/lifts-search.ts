/**
 * What All lifts' search says and matches by (spec v2/15 8): the text a lift's name is found by,
 * the count the status line announces, and the line for a search that finds none. Client-safe and
 * pure; only the detail route's Lifts page imports it.
 */
import type { Period } from '#lib/domain/analytics/period-names.ts';
import { PERIOD_WORDS } from './params.ts';

/** A name or a query as it is compared: without accents or case ('Ñ' and 'n', 'RDL' and 'rdl'). */
export const searchKey = (text: string): string =>
	text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();

/** The items whose name holds the query (trimmed, accents and case aside); all of them for none. */
export function filterLifts<T extends { name: string }>(items: readonly T[], query: string): T[] {
	const wanted = searchKey(query.trim());
	return wanted === '' ? [...items] : items.filter((item) => searchKey(item.name).includes(wanted));
}

/** The status line after each change: '7 lifts', '1 lift', 'No lifts'. */
export const liftCount = (n: number): string =>
	n === 0 ? 'No lifts' : `${n} ${n === 1 ? 'lift' : 'lifts'}`;

/** A search that found nothing: 'No lift called “squt” in the last 12 weeks', '… in everything you’ve logged'. */
export function noLiftCalled(query: string, period: Period): string {
	const over =
		period === 'all'
			? 'everything you’ve logged'
			: `the ${PERIOD_WORDS[period].line.toLowerCase()}`;
	return `No lift called “${query.trim()}” in ${over}`;
}
