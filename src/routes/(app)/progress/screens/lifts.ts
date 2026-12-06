/**
 * Progress → Strength → All lifts (spec v2/15 8): every lift of the period and this week as a row,
 * alphabetical, each a link to its page, with one search the page filters them by. Built on the
 * server from the strength dashboard's `allLifts` (getStrengthDashboard, asked for by this page
 * alone), and the one place a lift's row says its change: the Strength view's key lifts say it by
 * `liftChange` too, so a lift reads the same on both pages. Server-only, pure.
 */
import type { TrendResult } from '#lib/domain/analytics/trend.ts';
import { cleanFloat, convertWeight, roundEstimate } from '#lib/domain/units.ts';
import type { DisplayUnits } from '#lib/server/services/analytics/format.ts';
import type {
	AllLift,
	ShownPoint,
	StrengthDashboard
} from '#lib/server/services/analytics/strength.ts';
import { periodQuery } from '../detail.ts';
import * as words from '../progress-words.ts';
import type { FigureRow, LiftsPage, ScreenState } from '../screen.ts';
import { row } from './parts.ts';

/** A complete week's estimate, as the lift's chart shows it (in the owner's unit). */
export interface Estimate {
	at: string;
	value: number;
	text: string;
}

/**
 * A lift's complete estimates as its chart shows them: the week in progress and the gaps left
 * out, each estimate rounded in the owner's unit, as the Strength view's chart plots it.
 */
export function estimatesOf(series: readonly ShownPoint[], units: DisplayUnits): Estimate[] {
	return series.flatMap((point) =>
		!point.inProgress && point.value !== null
			? [
					{
						at: point.at,
						value: roundEstimate(convertWeight(point.value, 'kg', units.weight), units.weight),
						text: point.text ?? ''
					}
				]
			: []
	);
}

/** The chart's change: its last complete estimate less its first, as shown; null with fewer than one. */
export function estimateChange(done: readonly Pick<Estimate, 'value'>[]): number | null {
	const [first, last] = [done[0], done.at(-1)];
	return first && last ? cleanFloat(last.value - first.value, 2) : null;
}

/**
 * What a lift's row says of its change, and how its name says it (6.1): the chart's change when
 * the verdict is a real trend and the change goes the trend's way ('+7.5', 'up 7.5 kg'), else the
 * verdict as a word ('level', 'too soon').
 */
export function liftChange(a: {
	/** The chart's change (estimateChange). */
	change: number | null;
	trend: TrendResult;
	units: DisplayUnits;
}): { column: string | null; spoken: string | null } {
	const { change, trend, units } = a;
	const real =
		trend.verdict === 'real_trend' &&
		change !== null &&
		Math.sign(change) === (trend.direction === 'up' ? 1 : -1);
	const delta =
		real && change !== null
			? { value: change, text: words.weightText(Math.abs(change), units.weight) }
			: null;
	const said = { delta, trend, flat: 'level' as const };
	return { column: words.changeWords(said), spoken: words.spokenChange(said) };
}

/** A lift's page, from its row: `?from=lifts` says where the way back goes, then the period. */
const liftHref = (id: string, period: StrengthDashboard['window']['period']) =>
	`/progress/exercises/${id}?from=lifts${period === '12w' ? '' : `&period=${period}`}`;

/** The lifts' page address over a period: /progress/strength/lifts?period=all. */
const liftsHref = (period: StrengthDashboard['window']['period']) =>
	`/progress/strength/lifts${periodQuery(period)}`;

/** What the page says with no lift in the period, after lifting before it (7, S3 in the lifts' words). */
export const liftsEmpty = (period: StrengthDashboard['window']['period']) => ({
	statement: words.viewEmptyPeriod('No lifts', period),
	lead: 'Your earlier lifts are still here.'
});

/**
 * All lifts' page. Every lift of the period and this week is a row, alphabetical, with a search:
 * a lift that gives estimates says its best and its change as a key lift's row does, a lift done
 * without a load says its sessions in the period. The view in a state (never lifted, its first
 * week) says its own words and has no search, with this week's lifts under its lead; a period
 * with no lift after lifting before it says so, offers the next longer one and lists this week's.
 */
export function liftsPage(
	d: StrengthDashboard,
	allLifts: readonly AllLift[],
	state: ScreenState | null
): LiftsPage {
	const { units, window } = d;
	const { period } = window;
	const key = new Set(d.keyLifts.map((lift) => lift.exerciseId));
	const rows: FigureRow[] = allLifts
		.map(({ exerciseId, name, sessions, figure }): FigureRow => {
			const href = liftHref(exerciseId, period);
			// A lift done without a load has no figure and says its sessions (Q6).
			if (!figure) {
				const said = `${sessions} ${sessions === 1 ? 'session' : 'sessions'}`;
				return row({
					key: `lift-${exerciseId}`,
					testid: 'other-lift',
					name,
					value: said,
					label: `${name}, ${said} in these weeks`,
					href,
					data: { exercise: exerciseId }
				});
			}
			// A lift that gives estimates reads as Strength's row does (liftRow), with or without a
			// value in the period: one with too few estimates there says "no estimate yet".
			const best = figure.value;
			const change = estimateChange(estimatesOf(figure.series, units));
			const { column, spoken } = liftChange({ change, trend: figure.trend.result, units });
			return row({
				key: `lift-${exerciseId}`,
				testid: key.has(exerciseId) ? 'key-lift' : 'other-lift',
				...(key.has(exerciseId) && { valueTestid: 'best-e1rm' }),
				name,
				value: best?.text ?? null,
				change: column,
				label: [name, best ? `best ${best.text}` : 'no estimate yet', spoken]
					.filter(Boolean)
					.join(', '),
				href,
				dataValue: best?.value ?? null,
				data: { exercise: exerciseId }
			});
		})
		.sort((a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key));

	// A view in a state says its own words and has no search, and its period's lifts, if any, are
	// this week's: they come under its lead. An empty period says it in the lifts' words and offers
	// the next longer period here.
	const listed = state?.kind === 'new' ? [] : rows;
	if (state && state.kind !== 'empty_period')
		return {
			kind: 'none',
			statement: state.statement,
			lead: state.lead,
			longer: null,
			rows: listed
		};
	if (state || rows.length === 0) {
		const next = words.longerPeriod(period);
		const longer = next ? { label: words.lookBackLabel(next), href: liftsHref(next) } : null;
		return { kind: 'none', ...liftsEmpty(period), longer, rows: listed };
	}
	return {
		kind: 'lifts',
		rows,
		lookBack:
			period === 'all' ? null : { label: words.lookBackLabel('all'), href: liftsHref('all') }
	};
}
