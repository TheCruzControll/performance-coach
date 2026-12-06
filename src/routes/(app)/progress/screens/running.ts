/**
 * Progress → Running as one screen (spec v2/14, 6.2 and 7): its sentence, weekly distance as plain
 * bars, the long run, the paces and runs a week as rows, then Look closer (best efforts and races,
 * heart rate, pace by run type) and How it's worked out. Built on the server from the running
 * service's dashboard and its shaper's output (running-data.ts), which stay the source of every
 * number. ProgressScreen renders it.
 */
import { METRICS, type MetricId } from '#lib/domain/analytics/metrics.ts';
import { SESSION_TYPE_LABEL, type SessionType } from '#lib/domain/training/vocabulary.ts';
import { convertPace, fromMetres, NBSP } from '#lib/domain/units.ts';
import { formatIn } from '#lib/server/services/analytics/format.ts';
import { PACE_METRIC, type RunningDashboard } from '#lib/server/services/analytics/running.ts';
import type { BarChartData } from '#lib/ui/charts/bar-model.ts';
import { SERIES_TOKEN } from '#lib/ui/charts/palette.ts';
import { progressQuery } from '../params.ts';
import * as words from '../progress-words.ts';
import { PACE_METHOD, runningData } from '../running-data.ts';
import type {
	Closer,
	FigureRow,
	ProgressScreen,
	ScreenChart,
	ScreenState,
	Twin
} from '../screen.ts';
import {
	contextLine,
	methodItem,
	num,
	row,
	spansYears,
	tileRow,
	trainedBefore,
	trendsCaption,
	UP_LEVEL_DOWN,
	verdictWindowOf,
	weeksSince
} from './parts.ts';

/** The most rows a view draws (3); past it, the paces after the third go under Pace by run type. */
export const MAX_ROWS = 5;
const PACES_IN_ROWS = 3;

/** The run types whose pace is a row, in this order (6.2): easy, tempo, interval, long run. */
const ROW_TYPES: readonly SessionType[] = ['easy_run', 'tempo_run', 'interval_run', 'long_run'];

/** The Running view's screen from the running dashboard (in the profile's units). */
export function runningScreen(d: RunningDashboard): ProgressScreen {
	const r = runningData(d);
	const { window: win, units } = d;
	const period = win.period;
	const unit = units.distance;
	const fmt = formatIn(units);
	const verdictWindow = verdictWindowOf(d.trendWindow);
	const m = d.mileage;

	// ---- The paces: each run type with its metric (if any), its pace and its change.
	const paces = d.pace.map((t, i) => {
		const view = r.pace.types[i]!;
		const metric: MetricId | undefined = PACE_METRIC[t.sessionType];
		const name = metric ? METRICS[metric].label : `${SESSION_TYPE_LABEL[t.sessionType]} pace`;
		// The comparison per km or mile, in the owner's unit, positive when slower.
		const delta = t.kpi?.delta ?? null;
		const seconds = delta === null ? null : convertPace(delta, 'km', unit);
		const { change, spoken } = words.paceChange(seconds, t.trend?.result ?? null);
		return { t, view, name, change, spoken };
	});
	type Pace = (typeof paces)[number];
	const inRows = ROW_TYPES.flatMap((type) =>
		paces.filter((p) => p.t.sessionType === type && p.t.period !== null)
	);

	// ---- The sentence (6.2): the distance, then the first pace of easy, tempo, interval and
	// long run with a real trend.
	// The mean week the sentence says: the service's, unless weeks before the first run were left
	// out of the chart, then the mean over the weeks the chart counts (as the home's).
	const run = weeksSince(m.points);
	const week =
		run.trimmed && run.mean !== null ? fmt(METRICS.mileage, run.mean, 'value') : m.mean?.text;
	const moving = inRows.find((p) => p.t.trend?.result.verdict === 'real_trend');
	const movingTrend = moving?.t.trend?.result;
	const sentence = week
		? words.runningStatement(
				{ trend: m.trend.result, shown: week },
				moving && movingTrend?.verdict === 'real_trend'
					? { name: moving.name, better: movingTrend.good === true }
					: null,
				verdictWindow
			)
		: words.VIEW_STATE.running.new.statement;

	// ---- The stage and its state (7): an empty period after earlier training, or none ever.
	let state: ScreenState | null = null;
	if (r.stage === 'new' && trainedBefore(win, d.firstActivity)) {
		const next = words.longerPeriod(period);
		state = {
			kind: 'empty_period',
			statement: words.viewEmptyPeriod(words.VIEW_STATE.running.none, period),
			lead: 'Your earlier training is still here.',
			rows: [],
			longer: next
				? {
						label: words.lookBackLabel(next),
						href: `/progress${progressQuery({ view: 'running', period: next })}`
					}
				: null,
			testid: 'running-intro'
		};
	} else if (r.stage === 'new') {
		state = {
			kind: 'new',
			...words.VIEW_STATE.running.new,
			rows: [],
			longer: null,
			testid: 'running-intro'
		};
	} else if (r.stage === 'first_week') {
		const metres = m.soFar.value ?? 0;
		const runs = m.inProgress.runs;
		state = {
			kind: 'first_week',
			statement: words.VIEW_STATE.running.firstWeek,
			lead: words.HOME_STATE.firstWeek.lead,
			rows: [
				row({
					key: 'distance-so-far',
					name: 'Distance so far',
					value: fmt(METRICS.mileage, metres, 'value'),
					dataValue: metres
				}),
				row({ key: 'runs-so-far', name: 'Runs so far', value: String(runs), dataValue: runs })
			],
			longer: null,
			testid: 'running-intro'
		};
	}
	const history = r.stage === 'history';

	// ---- The chart (6.2, 4.2.2): weekly distance as plain bars, the plan left to the twin.
	let chart: ScreenChart | null = null;
	if (history && run.complete.length >= 2) {
		const bucket = win.bucket;
		const title = bucket === 'week' ? 'Weekly distance' : 'Distance by month';
		const data: BarChartData = {
			title,
			unit,
			plain: true,
			slots: run.points.map((p) => words.slotWords(p.at, bucket, p.inProgress)),
			series: [
				{
					key: 'mileage',
					label: 'Distance',
					token: SERIES_TOKEN.running,
					values: run.points.map((p) =>
						p.value === null
							? null
							: { value: fromMetres(p.value, unit), text: num(fromMetres(p.value, unit), 1) }
					)
				}
			]
		};
		const first = run.complete[0]!;
		const last = run.complete.at(-1)!;
		chart = {
			body: 'bar',
			title,
			summary: METRICS.mileage.method,
			...words.weeklyEnds(
				bucket,
				{ text: fmt(METRICS.mileage, first.value, 'value'), at: first.at },
				fmt(METRICS.mileage, last.value, 'value'),
				spansYears(win)
			),
			data
		};
	}

	// ---- The rows (6.2): the long run, the paces, runs a week; at most five.
	const paceRow = (p: Pace, kept: boolean): FigureRow => {
		const value = p.t.period ? words.paceWords(p.t.period.text) : null;
		return row({
			key: `pace-${p.t.sessionType}`,
			// The kept hooks are on a type's first row only, so each is found once.
			...(kept ? { testid: 'pace-type', valueTestid: 'pace' } : {}),
			name: p.name,
			value,
			change: p.change,
			label: [p.name, value ?? 'no pace yet', p.spoken].filter(Boolean).join(', '),
			dataValue: p.t.period?.value ?? null,
			data: { type: p.t.sessionType },
			notes: p.view.verdict ? [{ text: words.measureWords(p.t.trend!.result, verdictWindow) }] : []
		});
	};
	const longest = m.longestRun;
	const longChange = { delta: null, trend: d.longRuns.trend.result, flat: 'steady' as const };
	const longRow = row({
		key: 'long-run',
		valueTestid: 'longest-run',
		name: 'Long run',
		value: longest?.text ?? null,
		change: words.changeWords(longChange),
		label: ['Long run', longest?.text ?? 'none yet', words.spokenChange(longChange)]
			.filter(Boolean)
			.join(', '),
		dataValue: longest?.value ?? null
	});
	const frequency = r.frequency.tile;
	const runsDelta =
		d.frequency.kpi.delta === null
			? null
			: {
					value: d.frequency.kpi.delta,
					text: fmt(METRICS.run_frequency, Math.abs(d.frequency.kpi.delta), 'delta')
				};
	const runsChange = { delta: runsDelta, trend: d.frequency.trend.result, flat: 'steady' as const };
	const runsValue = frequency.value === null ? null : words.bare(frequency.value);
	const runsRow = row({
		key: 'runs-a-week',
		name: 'Runs a week',
		value: runsValue,
		change: words.changeWords(runsChange),
		label: ['Runs a week', runsValue ?? 'none yet', words.spokenChange(runsChange)]
			.filter(Boolean)
			.join(', '),
		dataValue: frequency.canonical
	});
	const shownPaces = 1 + inRows.length + 1 > MAX_ROWS ? inRows.slice(0, PACES_IN_ROWS) : inRows;
	const rows = history ? [longRow, ...shownPaces.map((p) => paceRow(p, true)), runsRow] : [];

	/** A table twin of one of the shaper's charts: '{title}, as numbers' unless labelled. */
	const twin = (
		testid: string,
		c: { title: string; table: Twin['table'] },
		label = `${c.title}, as numbers`
	): Twin => ({ testid, title: c.title, label, table: c.table });

	// ---- Look closer (6.2).
	const closers: Closer[] = [];
	// Pace by run type: every type, when one of them has no row. Each type's pace twin is drawn
	// once: there when it is listed, else in How.
	const rowed = new Set(shownPaces.map((p) => p.t.sessionType));
	const pacesCloser = history && paces.some((p) => !rowed.has(p.t.sessionType));
	const paceTwins = paces.map((p) => twin('chart-pace', p.view.chart));
	const closer = (
		c: Omit<Closer, 'rows' | 'lines' | 'links' | 'twins'> & Partial<Closer>
	): Closer => ({
		rows: [],
		lines: [],
		links: [],
		twins: [],
		...c
	});
	// Best efforts and races: on a history, and whenever there is one (a reported race before a
	// first run too), as the old view listed them.
	if (history || r.efforts.length > 0) {
		const newest = d.efforts
			.flatMap((x) =>
				[...(x.best ? [x.best] : []), ...x.reported].map((e) => ({ label: x.label, e }))
			)
			.filter(({ e }) => e.day !== null)
			.sort((a, b) => (a.e.day! < b.e.day! ? 1 : a.e.day! > b.e.day! ? -1 : 0))[0];
		closers.push(
			closer({
				key: 'efforts',
				title: 'Best efforts and races',
				answer: words.effortAnswer(newest ? { label: newest.label, time: newest.e.time } : null),
				testid: 'running-efforts',
				rows: r.efforts.map((effort) =>
					row({
						key: `effort-${effort.key}`,
						testid: 'effort',
						name: effort.title,
						value: effort.time,
						dataValue: effort.seconds,
						data: { label: effort.label },
						notes: [{ text: effort.subtitle }]
					})
				),
				lines:
					r.efforts.length === 0
						? [{ text: 'No race in these weeks. Log one as a run and it shows here.' }]
						: []
			})
		);
	}
	if (history) {
		const hr = r.heartRate;
		closers.push(
			closer({
				key: 'heart-rate',
				title: 'Heart rate',
				answer: words.heartRateAnswer(
					hr.tracked,
					d.heartRate.byType.map((h) => ({
						type: SESSION_TYPE_LABEL[h.sessionType],
						easy: h.sessionType === 'easy_run',
						bpm: h.avgHr === null ? null : `${num(h.avgHr, 0)}${NBSP}bpm`
					}))
				),
				testid: 'running-hr',
				rows: d.heartRate.byType.map((h) =>
					row({
						key: `hr-${h.sessionType}`,
						name: SESSION_TYPE_LABEL[h.sessionType],
						value: h.avgHr === null ? null : `${num(h.avgHr, 0)}${NBSP}bpm`,
						dataValue: h.avgHr,
						notes: h.availability.ready
							? []
							: [
									{
										text: `Available after ${h.availability.need} ${h.availability.unit} · ${h.availability.have} so far`
									}
								]
					})
				),
				lines: hr.tracked ? [] : [{ text: hr.text, testid: 'hr-hint' }]
			})
		);
		if (pacesCloser)
			closers.push(
				closer({
					key: 'paces',
					title: 'Pace by run type',
					answer: null,
					rows: paces.map((p) => paceRow(p, !rowed.has(p.t.sessionType))),
					wide: true,
					twins: paceTwins
				})
			);
	}

	// ---- How it's worked out (6.2, 3.5).
	const method = [
		UP_LEVEL_DOWN,
		methodItem('mileage'),
		methodItem('pace_easy', 'Pace', `${PACE_METHOD} Shown in ${r.pace.axis}`, 'running-pace'),
		methodItem('long_run'),
		methodItem('run_frequency')
	];
	const figures = [
		tileRow(r.mileage.tile, 'mileage', 'tile-mileage'),
		tileRow(r.frequency.tile, 'runs', 'tile-runs')
	];
	const lines: { text: string; testid?: string }[] = [
		{
			text: contextLine(win, d.trendWindow, Boolean(r.mileage.tile.delta)),
			testid: 'running-context'
		}
	];
	if (r.longRuns.jumps.length > 0)
		lines.push({
			text: `Long-run jumps: ${r.longRuns.jumps.join('; ')}`,
			testid: 'long-run-jumps'
		});
	if (m.weeks.some((w) => w.plannedByTime > 0))
		lines.push({ text: 'Runs planned by time aren’t in the planned distance' });
	// "See the numbers" once a week is complete: the distance twin (its Planned column kept), then
	// the long run, runs and each pace unless Pace by run type holds them: each twin is drawn once,
	// so no two regions share a name.
	const twins: Twin[] = history
		? [
				twin('chart-mileage', r.mileage.chart, chart ? 'See the numbers' : undefined),
				twin('chart-long-run', r.longRuns.chart),
				twin('chart-runs', r.frequency.chart),
				...(pacesCloser ? [] : paceTwins)
			]
		: [];

	const statement = state ? state.statement : sentence;
	return {
		view: 'running',
		stage: r.stage,
		label: 'Running',
		statement,
		window: trendsCaption(verdictWindow, statement, state !== null),
		chart,
		rows,
		wide: true,
		recent: [],
		more: closers.length > 0 ? { closers } : null,
		how: { method, figures, lines, twins },
		state
	};
}
