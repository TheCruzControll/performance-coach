/**
 * Progress → Running as one screen (spec v2/14, 6.2 and 7): its sentence, weekly distance as plain
 * bars, the long run, the paces and runs a week as rows, then Look closer (best efforts and races,
 * heart rate, pace by run type) and How it's worked out. Built on the server from the running
 * service's dashboard and its shaper's output (running-data.ts), which stay the source of every
 * number. ProgressScreen renders it.
 */
import { METRICS, type MetricId } from '#lib/domain/analytics/metrics.ts';
import { SESSION_TYPE_LABEL, type SessionType } from '#lib/domain/training/vocabulary.ts';
import { cleanFloat, convertPace, fromMetres, NBSP } from '#lib/domain/units.ts';
import { formatIn } from '#lib/server/services/analytics/format.ts';
import { PACE_METRIC, type RunningDashboard } from '#lib/server/services/analytics/running.ts';
import type { BarChartData } from '#lib/ui/charts/bar-model.ts';
import { SERIES_TOKEN } from '#lib/ui/charts/palette.ts';
import * as words from '../progress-words.ts';
import { PACE_METHOD, runningData } from '../running-data.ts';
import type {
	Closer,
	FigureRow,
	ProgressScreen,
	ScreenChart,
	ScreenNumbers,
	Twin
} from '../screen.ts';
import {
	closer,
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
	verdictWindowOf,
	viewState,
	weeksSince
} from './parts.ts';

/** The most rows a view draws (3); past it, the paces after the third go under Pace by run type. */
export const MAX_ROWS = 5;
const PACES_IN_ROWS = 3;

/** The run types whose pace is a row, in this order (6.2): easy, tempo, interval, long run. */
const ROW_TYPES: readonly SessionType[] = ['easy_run', 'tempo_run', 'interval_run', 'long_run'];

/**
 * The Running view's screen from the running dashboard (in the profile's units), read with
 * `firstOf: 'run'`: the day of the first run tells "No runs yet" from a period with none.
 */
export function runningScreen(d: RunningDashboard): ProgressScreen {
	const r = runningData(d);
	const { window: win, units } = d;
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
	// The mean week the sentence says is the service's, over the weeks since the owner's first
	// workout: the weeks the chart draws, the home's Running row and How's Weekly distance.
	const run = weeksSince(m.points, win, d.firstActivity);
	const week = m.mean?.text;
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

	// ---- The stage and its state (7): the first week, an empty period after earlier runs, or none
	// ever.
	const state = viewState('running', r.stage, win, d.firstOf, () => {
		const metres = m.soFar.value ?? 0;
		const runs = m.inProgress.runs;
		return [
			row({
				key: 'distance-so-far',
				name: 'Distance so far',
				value: fmt(METRICS.mileage, metres, 'value'),
				dataValue: metres
			}),
			row({ key: 'runs-so-far', name: 'Runs so far', value: String(runs), dataValue: runs })
		];
	});
	const history = r.stage === 'history';

	// ---- The chart (6.2, 4.2.2): weekly distance as plain bars, the plan left to the twin.
	let chart: ScreenChart | null = null;
	let numbers: ScreenNumbers | null = null;
	if (history && run.own >= 2) {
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
		// Every slot of the chart, the week in progress and the weeks off included.
		numbers = numbersOf({
			subject: 'distance',
			bucket,
			withYear: spansYears(win),
			slots: run.points.map((p) => ({
				at: p.at,
				inProgress: p.inProgress,
				value: p.value === null || p.value <= 0 ? null : cleanFloat(fromMetres(p.value, unit), 1),
				text: p.value === null || p.value <= 0 ? null : fmt(METRICS.mileage, p.value, 'value')
			}))
		});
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

	// ---- Look closer (6.2).
	const closers: Closer[] = [];
	// Pace by run type: every type, when one of them has no row. Each type's pace twin is drawn
	// once: there when it is listed, else in How.
	const rowed = new Set(shownPaces.map((p) => p.t.sessionType));
	const pacesCloser = history && paces.some((p) => !rowed.has(p.t.sessionType));
	const paceTwins = paces.map((p) => twin('chart-pace', p.view.chart));
	// Best efforts and races (7.3): on a history, and whenever there is one (a reported race before a
	// first run too), as the old view listed them. Each distance's best effort in the period, then
	// each reported race after them, with its day in the third column; the newest by day is the row in
	// 600. A day after the period's last one (a race entered ahead of time) is not the newest and is
	// read as its date, not as a weekday.
	if (history || r.efforts.length > 0) {
		const { weekStart, through } = win.inProgress;
		const all = [
			...d.efforts.flatMap((x) =>
				x.best ? [{ kind: 'best' as const, label: x.label, e: x.best }] : []
			),
			...d.efforts.flatMap((x) =>
				x.reported.map((e) => ({ kind: 'race' as const, label: x.label, e }))
			)
		];
		const dated = all.filter(({ e }) => e.day !== null && e.day <= through);
		const newest = dated.reduce<(typeof dated)[number] | undefined>(
			(latest, it) => (!latest || it.e.day! > latest.e.day! ? it : latest),
			undefined
		);
		// Over everything a race can have no day: with nothing dated, the sentence says the race.
		const undated =
			newest || win.period !== 'all'
				? undefined
				: all.find(({ kind, e }) => kind === 'race' && e.day === null);
		const lead = newest ?? undated;
		const easyHr = d.heartRate.byType.find((h) => h.sessionType === 'easy_run' && h.avgHr !== null);
		const effortRows = all.map(({ kind, label, e }, i) => {
			const name = kind === 'race' ? `${label} race` : label;
			const day = e.day === null ? null : words.effortDay(e.day, weekStart, through);
			return row({
				key: `effort-${i}`,
				testid: 'effort',
				name,
				value: e.time,
				change: day,
				label: [name, e.time, day].filter(Boolean).join(', '),
				dataValue: e.durationSeconds,
				data: { label: kind === 'race' ? 'Reported' : 'Best effort' },
				notes: e.eventName ? [{ text: e.eventName }] : [],
				...(e === newest?.e ? { strong: true } : {})
			});
		});
		closers.push(
			closer({
				key: 'efforts',
				title: 'Best efforts and races',
				answer: words.effortAnswer(lead ? { label: lead.label, time: lead.e.time } : null),
				testid: 'running-efforts',
				statement: words.effortsStatement(
					lead ? { kind: lead.kind, label: lead.label, day: lead.e.day } : null,
					through,
					spansYears(win),
					win.period,
					win.weeks?.count ?? null
				),
				rows: [
					...effortRows,
					...(longest
						? [
								row({
									key: 'efforts-longest',
									testid: 'efforts-longest',
									name: 'Longest run',
									value: longest.text,
									label: `Longest run, ${longest.text}`,
									dataValue: longest.value
								})
							]
						: []),
					...(easyHr
						? [
								row({
									key: 'efforts-hr',
									testid: 'efforts-hr',
									name: 'Easy heart rate',
									value: `${num(easyHr.avgHr!, 0)}${NBSP}bpm`,
									label: `Easy heart rate, ${num(easyHr.avgHr!, 0)} bpm`,
									dataValue: easyHr.avgHr
								})
							]
						: [])
				],
				changeWidth: 'date',
				lines: d.efforts.some((x) => x.reported.length > 0)
					? []
					: [
							{
								text: 'No race in these weeks. Log one as a run and it shows here.',
								tone: 'note'
							}
						]
			})
		);
	}
	if (history) {
		const hr = r.heartRate;
		// Heart rate's sentence and answer read the same averages.
		const averages = d.heartRate.byType.map((h) => ({
			type: SESSION_TYPE_LABEL[h.sessionType],
			easy: h.sessionType === 'easy_run',
			bpm: h.avgHr === null ? null : `${num(h.avgHr, 0)}${NBSP}bpm`
		}));
		closers.push(
			closer({
				key: 'heart-rate',
				title: 'Heart rate',
				answer: words.heartRateAnswer(hr.tracked, averages),
				testid: 'running-hr',
				statement: words.heartRateStatement(hr.tracked, averages),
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
		if (pacesCloser) {
			// The pace the view's clause names (the rowed types' order), else the first type with a real
			// trend, in the order the page lists them.
			const first = moving ?? paces.find((p) => p.t.trend?.result.verdict === 'real_trend');
			const firstTrend = first?.t.trend?.result;
			closers.push(
				closer({
					key: 'paces',
					title: 'Pace by run type',
					answer: null,
					statement: words.pacesStatement(
						first && firstTrend?.verdict === 'real_trend'
							? { name: first.name, better: firstTrend.good === true }
							: null
					),
					rows: paces.map((p) => paceRow(p, !rowed.has(p.t.sessionType))),
					wide: true,
					twins: paceTwins
				})
			);
		}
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
	// The chart tables, once a week is complete: the distance twin (its Planned column kept), then
	// the long run, runs and each pace unless Pace by run type holds them: each twin is drawn once,
	// so no two regions share a name.
	const twins: Twin[] = history
		? [
				twin('chart-mileage', r.mileage.chart),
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
		numbers,
		how: { method, figures, lines, twins },
		state
	};
}
