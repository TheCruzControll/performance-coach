/**
 * Progress → Training load as one screen (spec v2/14, 6.4 and 7): the time trained and where this
 * week sits against the owner's usual in one sentence, training time a week as plain bars, last
 * week's time by discipline and "Against your usual" as rows, then How it's worked out with the
 * load in AU, the ratio and its caveat, monotony and strain. Built on the server from the general
 * service's dashboard and its shaper's output (general-data.ts), which stay the source of every
 * number. ProgressScreen renders it.
 */
import { METRICS } from '#lib/domain/analytics/metrics.ts';
import { goodness } from '#lib/domain/analytics/overview.ts';
import { ACWR_CAVEAT, type LoadGroup } from '#lib/domain/analytics/workload.ts';
import { DISCIPLINE_INFO, type Discipline } from '#lib/domain/profile/catalog.ts';
import { cleanFloat } from '#lib/domain/units.ts';
import type { GeneralDashboard } from '#lib/server/services/analytics/general.ts';
import type { BarChartData } from '#lib/ui/charts/bar-model.ts';
import { SERIES_TOKEN } from '#lib/ui/charts/palette.ts';
import { generalData, ZONE_WORDS } from '../general-data.ts';
import { VIEW_LABEL } from '../params.ts';
import * as words from '../progress-words.ts';
import type { FigureRow, ProgressScreen, ScreenChart, ScreenNumbers, Twin } from '../screen.ts';
import {
	contextLine,
	methodItem,
	num,
	numbersOf,
	perWeek,
	row,
	spansYears,
	tileRow,
	TRAINING_LOAD,
	trendsCaption,
	twin,
	UP_LEVEL_DOWN,
	viewState,
	weeksCounted,
	weeksSince
} from './parts.ts';

/** The most discipline rows over "Against your usual" (6.4). */
export const GROUP_ROWS = 4;

/** A week's seconds by discipline group (LOAD_LABEL's), the groups with none left out. */
function byGroup(byDiscipline: Partial<Record<Discipline, number | null>>) {
	const seconds = new Map<LoadGroup, number>();
	for (const [discipline, value] of Object.entries(byDiscipline) as [Discipline, number | null][])
		if (value !== null && value > 0) {
			const group = DISCIPLINE_INFO[discipline].tone;
			seconds.set(group, (seconds.get(group) ?? 0) + value);
		}
	return [...seconds].map(([group, value]) => ({ group, seconds: value }));
}

/** The Training load view's screen from the general dashboard (in the profile's units). */
export function loadScreen(d: GeneralDashboard): ProgressScreen {
	const g = generalData(d);
	const { window: win } = d;
	const bucket = win.bucket;
	const time = d.figures.training_time;
	const stage = g.stage;
	const history = stage === 'history';

	// ---- The stage and its state (7): any workout counts, so its first day is the owner's first.
	const state = viewState('load', stage, win, d.firstActivity, () => {
		const sessions = d.sessions.inProgress.sessions;
		const seconds = d.time.inProgress.seconds;
		return [
			row({
				key: 'sessions-so-far',
				name: 'Sessions so far',
				value: String(sessions),
				dataValue: sessions
			}),
			row({
				key: 'time-so-far',
				name: 'Time trained so far',
				value: seconds === null ? null : words.hoursWords(seconds),
				dataValue: seconds
			})
		];
	});

	// ---- The sentence (6.4): the time trained (its mean week over the weeks since the owner's first
	// workout, the weeks the chart draws, as the home's), the latest complete week the biggest when
	// it is; then the ratio's zone.
	const trained = weeksSince(time.series, win, d.firstActivity);
	const meanWeek = perWeek(time.value, weeksCounted(win, d.firstActivity));
	const done = weeksSince(
		d.time.weeks.map((w) => ({ at: w.weekStart, value: w.seconds, inProgress: false })),
		win,
		d.firstActivity
	).complete;
	const latest = done.at(-1);
	const biggest =
		done.length >= 2 &&
		latest &&
		latest.value > 0 &&
		done.slice(0, -1).every((w) => w.value < latest.value)
			? win.period === 'all'
				? ('ever' as const)
				: ('period' as const)
			: null;
	// Today's ratio and its zone; none before CHRONIC_DAYS of training, or when the owner drops it.
	const current = d.acwr.placement === 'dropped' ? null : d.acwr.current;
	const ratio = current?.ratio ?? null;
	const zone = ratio === null ? null : (current?.zone ?? null);
	const sentence =
		meanWeek === null
			? words.VIEW_STATE.load.new.statement
			: words.loadStatement(
					{ biggest, trend: time.trend.result, shown: words.hoursWords(meanWeek) },
					zone
				);

	// ---- The chart (6.4, 4.2.3): training time a week as plain bars, the week in progress after.
	let chart: ScreenChart | null = null;
	let numbers: ScreenNumbers | null = null;
	if (history && trained.own >= 2) {
		const title = bucket === 'week' ? 'Training time a week' : 'Training time by month';
		const data: BarChartData = {
			title,
			unit: 'h',
			plain: true,
			slots: trained.points.map((p) => words.slotWords(p.at, bucket, p.inProgress)),
			series: [
				{
					key: 'time',
					label: 'Training time',
					token: SERIES_TOKEN.conditioning,
					values: trained.points.map((p) =>
						p.value === null ? null : { value: p.value / 3600, text: num(p.value / 3600, 1) }
					)
				}
			]
		};
		const first = trained.complete[0]!;
		const last = trained.complete.at(-1)!;
		chart = {
			body: 'bar',
			title,
			summary: METRICS.training_time.method,
			...words.weeklyEnds(
				bucket,
				{ text: words.hoursWords(first.value), at: first.at },
				words.hoursWords(last.value),
				spansYears(win)
			),
			data
		};
		numbers = numbersOf({
			subject: 'time',
			bucket,
			withYear: spansYears(win),
			slots: trained.points.map((p) => ({
				at: p.at,
				inProgress: p.inProgress,
				value: p.value === null || p.value <= 0 ? null : cleanFloat(p.value / 3600, 1),
				text: p.value === null || p.value <= 0 ? null : words.hoursWords(p.value),
				unrecorded: p.value === null
			}))
		});
	}

	// ---- The rows (6.4), two columns: last week's time by discipline group, largest first, then
	// where this week sits against the owner's usual, or before the ratio how alike the days are.
	const lastWeek = d.time.weeks.at(-1);
	const groups = (lastWeek ? byGroup(lastWeek.byDiscipline) : [])
		.sort((a, b) => b.seconds - a.seconds)
		.slice(0, GROUP_ROWS)
		.map(({ group, seconds }) => {
			const name = words.LOAD_LABEL[group];
			const value = words.hoursWords(seconds);
			return row({
				key: `time-${group}`,
				name,
				value,
				label: `${name}, ${value} last week`,
				dataValue: seconds,
				data: { group }
			});
		});
	const monotony = d.figures.monotony.value;
	const usual: FigureRow =
		ratio !== null
			? row({
					key: 'against-usual',
					testid: 'acwr-current',
					name: 'Against your usual',
					value: zone ? ZONE_WORDS[zone] : num(ratio, 2),
					dataValue: ratio
				})
			: row({
					key: 'easy-hard-days',
					name: 'Easy and hard days',
					value: goodness('monotony', monotony)?.words ?? null,
					dataValue: monotony
				});
	const rows = history ? [...groups, usual] : [];

	// ---- How it's worked out (6.4, 3.5).
	const method = [
		UP_LEVEL_DOWN,
		TRAINING_LOAD,
		methodItem('training_time'),
		...(d.acwr.placement === 'dropped'
			? []
			: [methodItem('acwr', 'Against your usual', undefined, 'acwr-caveat')]),
		methodItem('monotony'),
		methodItem('strain')
	];
	const acwr = g.acwr;
	const figures: FigureRow[] = [
		tileRow(g.time.tile, 'time', 'tile-time'),
		tileRow({ ...g.load.tile, label: 'Training load in AU' }, 'load', 'tile-load'),
		...(acwr
			? [
					row({
						key: 'acwr',
						testid: 'figure-acwr',
						name: METRICS.acwr.label,
						value: acwr.current?.text ?? null,
						label: `${METRICS.acwr.label}, ${acwr.current?.text ?? 'none yet'}`,
						dataValue: acwr.current?.value ?? null,
						notes: [{ text: acwr.current?.zone ?? acwr.waiting }]
					})
				]
			: []),
		tileRow(g.monotony.tile, 'monotony', 'tile-monotony'),
		tileRow(g.strain.tile, 'strain', 'tile-strain')
	];
	const lines: { text: string; testid?: string }[] = [
		{
			text: contextLine(win, d.trendWindow, Boolean(g.time.tile.delta || g.load.tile.delta)),
			testid: 'load-context'
		}
	];
	if (g.time.missing) lines.push({ text: g.time.missing, testid: 'time-missing' });
	if (g.load.missing) lines.push({ text: g.load.missing, testid: 'load-missing' });
	// The chart tables: time and load per group with their totals, then the ratio, whose band a
	// table cannot shade, so it is said above it.
	const twins: Twin[] = history
		? [
				twin('chart-time', g.time.chart),
				twin('chart-load', g.load.chart),
				...(acwr
					? [
							{
								...twin('chart-acwr', acwr.chart),
								note: `Typical range ${ACWR_CAVEAT.typical.from} to ${ACWR_CAVEAT.typical.to}`
							}
						]
					: [])
			]
		: [];

	const statement = state ? state.statement : sentence;
	return {
		view: 'load',
		stage,
		label: VIEW_LABEL.load,
		statement,
		window: trendsCaption(g.window, statement, state !== null),
		chart,
		rows,
		wide: false,
		recent: [],
		more: null,
		numbers,
		how: { method, figures, lines, twins },
		state
	};
}
