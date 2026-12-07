/**
 * Weigh-ins (`/progress/weight`) as the page is sent it (spec v2/18, 6 and 9.2): the owner's
 * weigh-ins grouped by calendar month, newest first, each a day and a weight in words, and the
 * link to older ones. Built on the server from listWeighIns; the page draws it with WeightRows and
 * formats nothing. Pure.
 */
import { DEFAULT_PERIOD, type Period } from '#lib/domain/analytics/period-names.ts';
import { TOLERANCE } from '#lib/domain/analytics/weight.ts';
import type { IsoDate } from '#lib/domain/calendar.ts';
import { BODY_WEIGHT_RANGE } from '#lib/domain/profile/catalog.ts';
import { WEIGH_INS_MAX_MONTHS, type WeighInsList } from '#lib/server/services/weight/read.ts';
import type { SheetWeight, WeighInGroup, WeighInsData } from '../screen.ts';
import { bodyWeightText, monthWords, SHOW_OLDER, weekdayDate } from '../weight-words.ts';
import { weightHref } from './weight.ts';

/** The months Weigh-ins shows first, and each Show older adds. */
export const WEIGH_INS_MONTHS = 3;

/** `?months=`: a whole number from 1 to 120, else three. */
export function parseMonths(value: string | null): number {
	if (value === null || !/^\d{1,3}$/.test(value)) return WEIGH_INS_MONTHS;
	const months = Number(value);
	return months >= 1 && months <= WEIGH_INS_MAX_MONTHS ? months : WEIGH_INS_MONTHS;
}

/** Weigh-ins' address: `months` shown, over the period its back link keeps; defaults left out. */
export function weighInsAddress(months: number, period: Period): string {
	const search = new URLSearchParams();
	if (months !== WEIGH_INS_MONTHS) search.set('months', String(months));
	if (period !== DEFAULT_PERIOD) search.set('period', period);
	const query = search.toString();
	return `/progress/weight${query ? `?${query}` : ''}`;
}

/** The weigh-ins by month, and what the sheets start from, for `months` shown over `period`. */
export function weighInsData(
	list: WeighInsList,
	months: number,
	period: Period,
	today: IsoDate
): WeighInsData {
	const groups: WeighInGroup[] = [];
	for (const entry of list.rows) {
		const month = entry.day.slice(0, 7);
		let group = groups.at(-1);
		if (group?.month !== month) {
			group = { month, label: monthWords(`${month}-01`, today), rows: [] };
			groups.push(group);
		}
		group.rows.push({
			kind: 'entry',
			id: entry.id,
			day: entry.day,
			weight: entry.weight,
			name: weekdayDate(entry.day),
			value: bodyWeightText(entry.weight, list.unit)
		});
	}
	const older: WeighInsData['older'] =
		list.older && months < WEIGH_INS_MAX_MONTHS
			? {
					kind: 'link',
					key: 'older',
					name: SHOW_OLDER,
					href: weighInsAddress(Math.min(WEIGH_INS_MAX_MONTHS, months + WEIGH_INS_MONTHS), period),
					quiet: true
				}
			: null;
	return {
		failed: false,
		back: weightHref(period),
		groups,
		older,
		weight: weightSheetStart(list)
	};
}

/** What the change sheet starts from: the weigh-ins shown (it never logs, so no more is needed). */
function weightSheetStart(list: WeighInsList): SheetWeight {
	return {
		unit: list.unit,
		today: list.today,
		range: BODY_WEIGHT_RANGE[list.unit]!,
		tolerance: TOLERANCE[list.unit],
		recent: list.rows
	};
}

/** The page when the read failed: the way back, and nothing to list. */
export const failedWeighIns = (period: Period): WeighInsData => ({
	failed: true,
	back: weightHref(period),
	groups: [],
	older: null,
	weight: null
});
