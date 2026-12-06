/**
 * Progress → Consistency as one screen (spec v2/14, 6.5 and 7; was the General tab): the sessions
 * done of those due in one sentence, adherence a week as plain bars, the period's counts as rows
 * (done, skipped on purpose, missed, moved, off the plan), then How it's worked out with adherence,
 * sessions and this week so far. Built on the server from the general service's dashboard and its
 * shaper's output (general-data.ts), which stay the source of every number. A coach link to
 * General stored before v2/14f (`?view=general`) opens it (params.ts). ProgressScreen renders it.
 */
import { addDays, type IsoDate } from '#lib/domain/calendar.ts';
import type { GeneralDashboard } from '#lib/server/services/analytics/general.ts';
import type { BarChartData } from '#lib/ui/charts/bar-model.ts';
import { FURNITURE } from '#lib/ui/charts/palette.ts';
import { generalData } from '../general-data.ts';
import { VIEW_LABEL } from '../params.ts';
import * as words from '../progress-words.ts';
import type { FigureRow, ProgressScreen, ScreenChart, ScreenNumbers, Twin } from '../screen.ts';
import {
	contextLine,
	methodItem,
	num,
	numbersOf,
	row,
	spansYears,
	tileRow,
	trendsCaption,
	twin,
	UP_LEVEL_DOWN,
	viewState,
	weeksCounted,
	weeksSince
} from './parts.ts';

/** The period's counts as rows (6.5), Paper's four and the one the app counts besides. */
const COUNTS = [
	['completed', 'Done'],
	['skipped', 'Skipped on purpose'],
	['missed', 'Missed'],
	['moved', 'Moved to another day'],
	['extra', 'Off the plan']
] as const;

/** The month a week belongs to, as series.ts's byMonth groups it: the month of its Thursday. */
const monthOfWeek = (monday: IsoDate) => `${addDays(monday, 3).slice(0, 7)}-01`;

/** The Consistency view's screen from the general dashboard (in the profile's units). */
export function consistencyScreen(d: GeneralDashboard): ProgressScreen {
	const g = generalData(d);
	const { window: win } = d;
	const bucket = win.bucket;
	const a = d.adherence;
	const total = a.total;
	const due = total.completed + total.skipped + total.missed;
	const stage = g.stage;
	const history = stage === 'history';
	// The one answer to "is there a plan?" for the sentence, the rows, How and the chart: one in
	// these weeks or this one (general-data.ts noPlan).
	const planned = g.noPlan === null;

	// ---- The stage and its state (7): any workout counts, so its first day is the owner's first.
	const state = viewState('consistency', stage, win, d.firstActivity, () => {
		const now = a.inProgress;
		const sessions = d.sessions.inProgress.sessions;
		return [
			now.planned > 0
				? row({
						key: 'done-so-far',
						name: 'Done so far',
						value: `${now.completed} of ${now.planned}`,
						dataValue: now.completed
					})
				: row({
						key: 'sessions-so-far',
						name: 'Sessions so far',
						value: String(sessions),
						dataValue: sessions
					})
		];
	});

	// ---- The sentence (6.5): sessions done of due, and every week trained (each complete week since
	// the owner's first workout had a session, a week off at the period's start included); with
	// nothing due, the sessions a week over those weeks, and whether a plan is there to count.
	const trained = weeksSince(
		d.sessions.weeks.map((w) => ({ at: w.weekStart, value: w.sessions, inProgress: false })),
		win,
		d.firstActivity
	).complete;
	const sentence = words.consistencyStatement(
		{ completed: total.completed, due },
		trained.length > 0 && trained.every((w) => w.value > 0),
		{
			count: d.figures.sessions.value ?? 0,
			weeks: weeksCounted(win, d.firstActivity),
			planned
		}
	);

	// ---- The chart (6.5): adherence a week as plain bars, from the first week with something due;
	// a week with nothing due is a gap; its target band is How's (Q8: the latest complete week is
	// the highlighted one). Its ends are those weeks' own counts.
	const series = d.figures.adherence.series;
	const start = series.findIndex((p) => !p.inProgress && p.value !== null);
	const shown = start < 0 ? [] : series.slice(start);
	const judged = shown.filter((p) => !p.inProgress && p.value !== null);
	let chart: ScreenChart | null = null;
	let numbers: ScreenNumbers | null = null;
	if (history && planned && judged.length >= 2) {
		const title = bucket === 'week' ? 'Adherence a week' : 'Adherence by month';
		const data: BarChartData = {
			title,
			unit: '%',
			plain: true,
			slots: shown.map((p) => words.slotWords(p.at, bucket, p.inProgress)),
			series: [
				{
					key: 'adherence',
					label: 'Adherence',
					token: FURNITURE.muted,
					values: shown.map((p) =>
						p.value === null ? null : { value: p.value, text: num(p.value, 0) }
					)
				}
			]
		};
		/** A slot's counts: its week's, or its month's weeks added (the month of each one's Thursday). */
		const countsAt = (at: IsoDate) => {
			const weeks = a.weeks.filter((w) =>
				bucket === 'week' ? w.weekStart === at : monthOfWeek(w.weekStart) === at
			);
			const completed = weeks.reduce((n, w) => n + w.completed, 0);
			const done = weeks.reduce((n, w) => n + w.completed + w.skipped + w.missed, 0);
			return { completed, due: done, at };
		};
		const first = judged[0]!;
		const last = judged.at(-1)!;
		const latest = series.filter((p) => !p.inProgress).at(-1)?.at === last.at;
		chart = {
			body: 'bar',
			title,
			summary: g.adherence.chart.summary,
			...words.adherenceEnds(
				bucket,
				countsAt(first.at),
				{ ...countsAt(last.at), latest },
				spansYears(win)
			),
			data
		};
		// Every slot of the twin (the whole period's series, as its table lists them), each with its
		// own counts, 'done of due'. The week in progress counts only itself, a complete week its own
		// counts and a complete month its complete weeks (those whose Thursday is in it, byMonth's
		// grouping), as the chart's value counts them; a slot with nothing due is a gap.
		const withYear = spansYears(win);
		numbers = numbersOf({
			subject: 'adherence',
			bucket,
			withYear,
			slots: series.map((p) => {
				const counts = p.inProgress
					? [a.inProgress]
					: a.weeks.filter((w) =>
							bucket === 'week' ? w.weekStart === p.at : monthOfWeek(w.weekStart) === p.at
						);
				const done = counts.reduce((n, w) => n + w.completed, 0);
				const due = counts.reduce((n, w) => n + w.completed + w.skipped + w.missed, 0);
				return {
					at: p.at,
					inProgress: p.inProgress,
					value: p.value,
					text: p.value === null || due === 0 ? null : `${done} of ${due}`
				};
			})
		});
	}

	// ---- The rows (6.5), two columns: the period's counts; with no plan, the sessions off it alone.
	const rows: FigureRow[] = history
		? COUNTS.filter(([key]) => planned || key === 'extra').map(([key, name]) => {
				const n = total[key];
				return row({
					key: `adherence-${key}`,
					name,
					value: String(n),
					label: `${name}, ${n}`,
					dataValue: n,
					data: { key }
				});
			})
		: [];

	// ---- How it's worked out (6.5, 3.5).
	const method = [UP_LEVEL_DOWN, methodItem('adherence'), methodItem('sessions')];
	const figures = [
		...(planned ? [tileRow(g.adherence.tile, 'adherence', 'tile-adherence')] : []),
		tileRow(g.sessions.tile, 'sessions', 'tile-sessions')
	];
	const lines: { text: string; testid?: string }[] = [
		{
			text: contextLine(
				win,
				d.trendWindow,
				Boolean(g.adherence.tile.delta || g.sessions.tile.delta)
			),
			testid: 'consistency-context'
		},
		planned
			? { text: g.adherence.soFar, testid: 'adherence-so-far' }
			: { text: g.noPlan!, testid: 'general-no-plan' }
	];
	const twins: Twin[] = history
		? [
				...(planned ? [twin('chart-adherence', g.adherence.chart)] : []),
				twin('chart-sessions', g.sessions.chart)
			]
		: [];

	const statement = state ? state.statement : sentence;
	return {
		view: 'consistency',
		stage,
		label: VIEW_LABEL.consistency,
		statement,
		window: trendsCaption(g.window, statement, state !== null),
		chart,
		rows,
		rowsTestid: rows.length > 0 ? 'adherence-counts' : undefined,
		wide: false,
		recent: [],
		more: null,
		numbers,
		how: { method, figures, lines, twins },
		state
	};
}
