/**
 * Progress → Muay Thai as one screen (spec v2/14, 6.3 and 7): classes a week and their effort in
 * one sentence, minutes a week as one plain line, the classes, the time on the mat, the hard
 * classes and the rounds as rows, then How it's worked out. Built on the server from the general
 * service's dashboard (read with `firstOf: 'muay_thai'`) and its shaper's output
 * (general-data.ts), which stay the source of every number. ProgressScreen renders it.
 */
import { byMonth } from '#lib/domain/analytics/series.ts';
import type { SeriesPoint } from '#lib/domain/analytics/types.ts';
import { HARD_RPE } from '#lib/domain/analytics/workload.ts';
import { DISCIPLINE_INFO, type Discipline } from '#lib/domain/profile/catalog.ts';
import type { GeneralDashboard } from '#lib/server/services/analytics/general.ts';
import { lineTable, type LineChartData } from '#lib/ui/charts/line-model.ts';
import { SERIES_TOKEN } from '#lib/ui/charts/palette.ts';
import { generalData } from '../general-data.ts';
import { VIEW_LABEL } from '../params.ts';
import * as words from '../progress-words.ts';
import type { FigureRow, ProgressScreen, ScreenChart, Twin } from '../screen.ts';
import {
	contextLine,
	methodItem,
	num,
	row,
	spansYears,
	tileRow,
	trendsCaption,
	UP_LEVEL_DOWN,
	viewState,
	weeksSince
} from './parts.ts';

/** A week's minutes of Muay Thai: its disciplines in the combat group added, a week without any 0. */
function minutesOf(byDiscipline: Partial<Record<Discipline, number | null>>): number {
	let seconds = 0;
	for (const [discipline, value] of Object.entries(byDiscipline) as [Discipline, number | null][])
		if (DISCIPLINE_INFO[discipline].tone === 'combat' && value !== null) seconds += value;
	return seconds / 60;
}

/** The Muay Thai view's screen from the general dashboard (read with `firstOf: 'muay_thai'`). */
export function muayThaiScreen(d: GeneralDashboard): ProgressScreen {
	const g = generalData(d);
	const { window: win } = d;
	const bucket = win.bucket;
	const rowHeader = bucket === 'month' ? 'Month' : 'Week';
	const mt = d.muayThai;
	const total = mt.total;
	const load = d.figures.muay_thai_load;

	// ---- The stage and its state (7): its own classes in the period's complete weeks, this week's
	// only, or none; an empty period after earlier classes says so of the period.
	const stage: ProgressScreen['stage'] = mt.weeks.some((w) => w.sessions > 0)
		? 'history'
		: mt.inProgress.sessions > 0
			? 'first_week'
			: 'new';
	const history = stage === 'history';
	const state = viewState('muay-thai', stage, win, d.firstOf, () => {
		const now = mt.inProgress;
		return [
			row({
				key: 'classes-so-far',
				name: 'Classes so far',
				value: String(now.sessions),
				dataValue: now.sessions
			}),
			...(now.minutes === null || now.minutes === 0
				? []
				: [
						row({
							key: 'mat-so-far',
							name: 'Time on the mat so far',
							value: words.hoursWords(now.minutes * 60),
							dataValue: now.minutes
						})
					])
		];
	});

	// ---- The sentence (6.3): classes a week, then the load's trend said as effort.
	const sentence = words.muayThaiStatement(
		words.classesWords(total.sessions, win.weeks?.count ?? 0),
		load.trend.result
	);

	// ---- The chart (6.3): the minutes a week, the training-time chart's Muay Thai part, as one line
	// from the first week with a class (D6: complete weeks only; this week is the twin's row).
	const weekly: SeriesPoint[] = [...d.time.weeks, d.time.inProgress].map((w) => ({
		at: w.weekStart,
		value: minutesOf(w.byDiscipline),
		inProgress: w.inProgress
	}));
	const points = bucket === 'month' ? byMonth(weekly) : weekly;
	const title = bucket === 'week' ? 'Muay Thai minutes a week' : 'Muay Thai minutes by month';
	const point = (value: number | null) => (value === null ? null : { value, text: num(value, 0) });
	const line = (shown: readonly SeriesPoint[], plain: boolean): LineChartData => ({
		title,
		unit: 'min',
		...(plain ? { plain: true } : {}),
		slots: shown.map((p) => words.slotWords(p.at, bucket, p.inProgress)),
		series: [
			{
				key: 'muay-thai',
				label: 'Muay Thai',
				token: SERIES_TOKEN.combat,
				points: shown.map((p) => point(p.value))
			}
		]
	});
	const classes = weeksSince(points);
	let chart: ScreenChart | null = null;
	if (history && classes.complete.length >= 2) {
		const first = classes.complete[0]!;
		const last = classes.complete.at(-1)!;
		chart = {
			body: 'line',
			title,
			summary: 'Minutes of Muay Thai each week, from the classes’ recorded durations.',
			...words.weeklyEnds(
				bucket,
				{ text: words.hoursWords(first.value * 60), at: first.at },
				words.hoursWords(last.value * 60),
				spansYears(win)
			),
			data: line(
				classes.points.filter((p) => !p.inProgress),
				true
			)
		};
	}

	// ---- The rows (6.3), two columns: the classes, the time on the mat, the hard ones, the rounds.
	const count = (key: string, name: string, value: string, n: number, label?: string) =>
		row({
			key: `mt-${key}`,
			testid: 'mt-count',
			name,
			value,
			label: label ?? `${name}, ${value}`,
			dataValue: n,
			data: { key }
		});
	const rows: FigureRow[] = history
		? [
				count('sessions', 'Classes', String(total.sessions), total.sessions),
				...(total.minutes === null
					? []
					: [
							count(
								'minutes',
								'Time on the mat',
								words.hoursWords(total.minutes * 60),
								total.minutes
							)
						]),
				count(
					'hard',
					'Hard classes',
					`${total.hard} of ${total.sessions}`,
					total.hard,
					`Hard classes, rated ${HARD_RPE} or more, ${total.hard} of ${total.sessions}`
				),
				...(total.rounds.total === null
					? []
					: [count('rounds', 'Rounds', String(total.rounds.total), total.rounds.total)])
			]
		: [];

	// ---- How it's worked out (6.3, 3.5).
	const method = [
		UP_LEVEL_DOWN,
		methodItem('muay_thai_load'),
		{ term: 'Hard classes', text: `Hard means a class you rated ${HARD_RPE} or more.` }
	];
	const tile = g.muayThai.tile;
	const twins: Twin[] = history
		? [
				{
					testid: 'chart-muay-thai',
					title,
					label: chart ? 'See the numbers' : `${title}, as numbers`,
					table: lineTable(line(points, false), rowHeader)
				}
			]
		: [];

	const statement = state ? state.statement : sentence;
	return {
		view: 'muay-thai',
		stage,
		label: VIEW_LABEL['muay-thai'],
		statement,
		window: trendsCaption(g.window, statement, state !== null),
		chart,
		rows,
		wide: false,
		recent: [],
		more: null,
		how: {
			method,
			figures: [tileRow(tile, 'muay-thai-load', 'tile-muay-thai')],
			lines: [
				{
					text: contextLine(win, d.trendWindow, Boolean(tile.delta)),
					testid: 'muay-thai-context'
				}
			],
			twins
		},
		state
	};
}
