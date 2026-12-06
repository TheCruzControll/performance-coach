/**
 * Progress → Strength as one screen (spec v2/14, 6.1 and 7): its sentence, the lead lift's estimated
 * max as a plain line, the first five key lifts as rows, then Look closer (muscle groups, weekly
 * volume, effort, new records, all lifts: each row opens its page, drawn from the closer built here,
 * v2/15c) and How it's worked out. Built on the server from the
 * strength service's dashboard and its shaper's output (strength-data.ts), which stay the source
 * of every number; the sentence reads the strength verdict the overview reads, disciplineVerdict
 * over the key lifts. ProgressScreen renders it.
 */
import { METRICS } from '#lib/domain/analytics/metrics.ts';
import { disciplineVerdict, VERDICT_WORDS } from '#lib/domain/analytics/overview.ts';
import { MUSCLE_GROUP_LABEL } from '#lib/domain/training/vocabulary.ts';
import { cleanFloat } from '#lib/domain/units.ts';
import { formatIn } from '#lib/server/services/analytics/format.ts';
import type { StrengthDashboard } from '#lib/server/services/analytics/strength.ts';
import * as words from '../progress-words.ts';
import type {
	Closer,
	FigureRow,
	ProgressScreen,
	ScreenChart,
	ScreenNumbers,
	Twin
} from '../screen.ts';
import { strengthData } from '../strength-data.ts';
import {
	closer,
	contextLine,
	ESTIMATED_MAX,
	methodItem,
	num,
	numbersOf,
	plainLine,
	row,
	spansYears,
	tileRow,
	trendsCaption,
	UP_LEVEL_DOWN,
	verdictWindowOf,
	viewState
} from './parts.ts';

/** The key lifts drawn as rows; a sixth (KEY_LIFTS_MAX) goes under All lifts. */
export const LIFT_ROWS = 5;

/** A muscle group's week against its range, as the third column says it (v2/15 7.2). */
const GROUP_WORD = { below: 'low', within: 'on target', above: 'high' } as const;

/**
 * The Strength view's screen from the strength dashboard (in the profile's units), read with
 * `firstOf: 'strength'`: the day of the first strength workout tells "No lifting yet" from a
 * period with none.
 */
export function strengthScreen(d: StrengthDashboard): ProgressScreen {
	const s = strengthData(d);
	const { window: win, units } = d;
	const period = win.period;
	const verdictWindow = verdictWindowOf(d.trendWindow);
	const exercise = (id: string) => `/progress/exercises/${id}`;

	// ---- The verdict over the key lifts, as the overview builds it (overview.ts).
	const verdict = disciplineVerdict(
		'strength',
		d.keyLifts.map((lift) => ({ subject: lift.name, trend: lift.trend }))
	);
	const callOf = (name: string) =>
		verdict.evidence.find((e) => e.subject === name)?.call ?? 'insufficient';

	/** Each key lift with its chart's complete estimates (as shown, in the owner's unit). */
	const lifts = d.keyLifts.map((lift, i) => {
		const view = s.lifts[i]!;
		const points = view.chart.data.series[0]!.points;
		const done = view.chart.data.slots.flatMap((slot, j) => {
			const point = points[j];
			const at = lift.series[j]!;
			return !slot.inProgress && point
				? [{ at: at.at, value: point.value, text: at.text ?? point.text }]
				: [];
		});
		const first = done[0];
		const last = done.at(-1);
		/** The chart's change, its last complete estimate less its first, as the estimates are shown. */
		const change = first && last ? cleanFloat(last.value - first.value, 2) : null;
		return { lift, view, done, change, trend: lift.trend.result, call: callOf(lift.name) };
	});
	type Lift = (typeof lifts)[number];
	const changeOf = (lift: Lift) =>
		lift.change === null
			? null
			: { value: lift.change, text: words.weightText(Math.abs(lift.change), units.weight) };

	// ---- The sentence (6.1).
	const sentence = words.strengthStatement(
		verdict.verdict,
		lifts.map((lift) => ({
			name: lift.lift.name,
			call: lift.call,
			trend: lift.trend,
			figures: {
				// The change is said only when the trend reads the period's own weeks (as on the home).
				delta: d.trendWindow.sameAsPeriod ? changeOf(lift) : null,
				last: lift.done.at(-1)?.text ?? lift.lift.value?.text ?? ''
			}
		})),
		verdictWindow
	);

	// ---- The stage and its state (7): the first week, an empty period after earlier lifting, or
	// none ever.
	const state = viewState('strength', s.stage, win, d.firstOf, () => {
		// A figure the week has none of reads "—" with "No data yet", not a zero it never had. The
		// week has sets (its stage), so its hard sets are 0 when none was hard, never "—".
		const hard = d.hardSets.soFar.value ?? 0;
		return [
			row({
				key: 'tonnage-so-far',
				name: 'Tonnage so far',
				value: s.tonnage.tile.soFar?.value ?? null,
				dataValue: d.tonnage.soFar.value
			}),
			row({
				key: 'hard-sets-so-far',
				name: 'Hard sets so far',
				value: formatIn(units)(METRICS.hard_sets, hard, 'value'),
				dataValue: hard
			})
		];
	});
	const history = s.stage === 'history';

	// ---- The chart (6.1, 4.2.1): the first lift with a real improvement, else the first, of
	// those with two complete estimates.
	const charted = lifts.filter((lift) => lift.done.length >= 2);
	const lead =
		charted.find((lift) => lift.trend.verdict === 'real_trend' && lift.trend.good === true) ??
		charted[0];
	let chart: ScreenChart | null = null;
	let numbers: ScreenNumbers | null = null;
	if (history && lead) {
		const name = lead.lift.name;
		const ends = words.liftEnds(lead.done[0]!, lead.done.at(-1)!.text, spansYears(win));
		chart = {
			body: 'line',
			title: `${name}, estimated max`,
			summary: METRICS.e1rm.method,
			from: `${name}, ${ends.from}`,
			to: ends.to,
			data: plainLine(lead.view.chart.data)
		};
		// The lead's every slot, the week in progress and the gaps included: its twin's data.
		const points = lead.view.chart.data.series[0]!.points;
		numbers = numbersOf({
			subject: 'lift',
			name,
			bucket: win.bucket,
			withYear: spansYears(win),
			slots: lead.lift.series.map((p, j) => {
				const point = points[j] ?? null;
				return {
					at: p.at,
					inProgress: p.inProgress,
					value: point?.value ?? null,
					text: point ? (p.text ?? point.text) : null
				};
			})
		});
	}

	// ---- The rows (6.1): the first five key lifts, each a link to its page.
	const liftRow = (lift: Lift): FigureRow => {
		const { lift: figure, view } = lift;
		// The chart's change is said when the verdict is a real trend and the change goes its way.
		const real =
			lift.trend.verdict === 'real_trend' &&
			lift.change !== null &&
			Math.sign(lift.change) === (lift.trend.direction === 'up' ? 1 : -1);
		const delta = real ? changeOf(lift) : null;
		const said = { delta, trend: lift.trend, flat: 'level' as const };
		const spoken = words.spokenChange(said);
		const best = view.best?.text ?? null;
		return row({
			key: `lift-${figure.exerciseId}`,
			testid: 'key-lift',
			valueTestid: 'best-e1rm',
			name: figure.name,
			value: best,
			change: words.changeWords(said),
			label: [figure.name, best ? `best ${best}` : 'no estimate yet', spoken]
				.filter(Boolean)
				.join(', '),
			href: exercise(figure.exerciseId),
			dataValue: view.best?.value ?? null,
			data: { exercise: figure.exerciseId }
		});
	};
	const rows = history ? lifts.slice(0, LIFT_ROWS).map(liftRow) : [];

	// ---- Look closer (6.1), Paper's order.
	const closers: Closer[] = [];
	if (history) {
		// Muscle groups: the shown week (the last complete one, else this week) against its range.
		const weeks = d.muscleGroups.weeks;
		const focus = weeks.filter((week) => !week.inProgress).at(-1) ?? weeks.at(-1);
		const groups = (focus?.groups ?? []).map((g) => ({
			...g,
			name: MUSCLE_GROUP_LABEL[g.group]
		}));
		const shown = s.groups.shown;
		const lines: Closer['lines'] = [];
		if (s.groups.waiting) lines.push({ text: s.groups.waiting });
		if (shown) lines.push({ text: `${shown.label} · ${shown.source}` });
		if (shown?.unjudged) lines.push({ text: `No range: ${shown.unjudged}` });
		const twins: Twin[] = [];
		if (shown?.chart)
			twins.push({
				testid: 'chart-groups',
				title: shown.chart.title,
				label: `${shown.chart.title}, as numbers`,
				table: shown.chart.table
			});
		if (s.groups.weeks.length > 0)
			twins.push({
				testid: 'range-weeks',
				title: 'Each week’s range',
				label: 'Each week’s range, as numbers',
				table: {
					rowHeader: 'Week',
					columns: [{ label: 'Range' }, { label: 'Within' }, { label: 'Source' }],
					rows: s.groups.weeks.map((w) => ({
						label: w.label,
						values: [w.range, w.judged, w.source]
					}))
				}
			});
		closers.push(
			closer({
				key: 'muscle-groups',
				title: 'Muscle groups',
				answer: words.groupsAnswer(groups),
				testid: 'strength-groups',
				statement: words.groupsStatement(groups),
				rows: groups.flatMap((g) => {
					if (g.status === 'no_target') return [];
					const sets = num(g.sets, 1);
					const word = GROUP_WORD[g.status];
					return [
						row({
							key: `group-${g.group}`,
							testid: 'group',
							name: g.name,
							value: sets,
							change: word,
							label: `${g.name}, ${sets} hard ${g.sets === 1 ? 'set' : 'sets'}, ${word}`,
							dataValue: g.sets,
							data: { group: g.group, status: g.status },
							// Paper sets the groups off target apart: the one row in 600.
							...(g.status === 'within' ? {} : { strong: true })
						})
					];
				}),
				// The week the rows are: the last complete one, else the one in progress.
				heading: groups.some((g) => g.status !== 'no_target')
					? focus?.inProgress
						? 'Hard sets this week so far'
						: 'Hard sets last week'
					: null,
				valueWidth: 'narrow',
				changeWidth: 'word',
				lines,
				twins
			})
		);
	}
	if (s.stage !== 'new') {
		// Weekly volume: tonnage and hard sets, each with its so-far line; their twins once a week is complete.
		closers.push(
			closer({
				key: 'volume',
				title: 'Weekly volume',
				answer: words.hardSetsAnswer(s.hardSets.tile.value),
				testid: 'strength-volume',
				// Decided on the numbers: the mean (null before a complete week) and this week's sets.
				statement: words.volumeStatement(
					d.hardSets.trend.result,
					{
						value: s.hardSets.tile.value,
						canonical: s.hardSets.tile.canonical,
						soFar: {
							value: s.hardSets.tile.soFar?.value ?? null,
							canonical: d.hardSets.soFar.value
						}
					},
					verdictWindow
				),
				rows: [
					tileRow(s.tonnage.tile, 'tonnage', 'tile-tonnage'),
					tileRow(s.hardSets.tile, 'hard-sets', 'tile-hard_sets')
				],
				twins: history
					? [s.tonnage, s.hardSets].map((v) => ({
							testid: `chart-${v.chart.id}`,
							title: v.chart.title,
							label: `${v.chart.title}, as numbers`,
							table: v.chart.table
						}))
					: []
			})
		);
	}
	if (history) {
		closers.push(
			closer({
				key: 'effort',
				title: 'Effort',
				answer: d.rpe.deviation.goodness?.words ?? null,
				testid: 'strength-rpe',
				statement: words.effortStatement(d.rpe.deviation.goodness?.level ?? null),
				rows: [
					tileRow(s.rpe.average, 'avg-rpe', 'tile-avg-rpe'),
					tileRow(s.rpe.deviation, 'rpe-deviation', 'tile-rpe-deviation')
				],
				lines: s.rpe.waiting ? [{ text: s.rpe.waiting }] : [],
				twins: s.rpe.chart
					? [
							{
								testid: 'chart-rpe',
								title: s.rpe.chart.title,
								label: `${s.rpe.chart.title}, as numbers`,
								table: s.rpe.chart.table
							}
						]
					: []
			})
		);
		const { prs } = s;
		closers.push(
			closer({
				key: 'records',
				title: 'New records',
				answer: words.recordsAnswer(prs.total, period, win.weeks?.count ?? null),
				testid: 'strength-prs',
				statement: words.recordsStatement(prs.total, period, win.weeks?.count ?? null),
				rows: prs.items.map((pr, i) => {
					// 'was 95 kg · 16 Nov': the record's day as the spec writes it, without its weekday.
					const on = words.dayMonth(d.prs.items[i]!.on, true);
					const was = `${pr.previous} · ${on}${pr.estimated ? ' · Estimated' : ''}`;
					const name = `${pr.name} · ${pr.label}`;
					return row({
						key: `pr-${pr.key}`,
						testid: 'strength-pr',
						name,
						value: pr.text,
						label: `${name}, ${pr.text}, ${was}`,
						href: exercise(pr.exerciseId),
						dataValue: pr.value,
						notes: [{ text: was }]
					});
				}),
				lines:
					prs.items.length === 0
						? [{ text: 'No record broken in these weeks: each one shows here with its date.' }]
						: prs.total > prs.items.length
							? [
									{
										text: `The latest ${prs.items.length} of ${prs.total} records in these weeks`,
										testid: 'strength-pr-total'
									}
								]
							: []
			})
		);
		// All lifts: a sixth key lift first, keeping its row, then every other lift of the period.
		const sixth = lifts.slice(LIFT_ROWS).map(liftRow);
		if (sixth.length > 0 || s.others.length > 0)
			closers.push(
				closer({
					key: 'all-lifts',
					title: 'All lifts',
					answer: null,
					// Its page is titled by its name, Lifts; v2/15e redraws it with its search.
					statement: 'Lifts',
					rows: sixth,
					links: s.others.map((other) => ({
						title: other.name,
						href: exercise(other.id),
						testid: 'other-lift'
					}))
				})
			);
	}

	// ---- How it's worked out (6.1, 3.5).
	const method = [
		UP_LEVEL_DOWN,
		ESTIMATED_MAX,
		methodItem('hard_sets'),
		methodItem('tonnage'),
		methodItem('group_sets'),
		methodItem('avg_rpe'),
		methodItem('rpe_deviation')
	];
	const figures: FigureRow[] =
		d.keyLifts.length === 0
			? []
			: [
					row({
						key: 'strength-verdict',
						name: 'Strength',
						value: words.verdictTitle(verdict.verdict),
						label: `Strength, ${VERDICT_WORDS[verdict.verdict]}`,
						notes: [{ text: verdict.sentence }],
						data: { verdict: verdict.verdict }
					}),
					...lifts.map((lift) =>
						row({
							key: `verdict-${lift.lift.exerciseId}`,
							name: lift.lift.name,
							value: words.measureWords(lift.trend, verdictWindow),
							label: `${lift.lift.name}, ${words.measureWords(lift.trend, verdictWindow)}`
						})
					)
				];
	// The chart tables: the lead lift's line twin, then one per other key lift with estimates.
	const liftTwin = (lift: Lift): Twin => ({
		testid: 'chart-lift',
		title: lift.view.chart.title,
		label: `${lift.view.chart.title}, as numbers`,
		table: lift.view.chart.table
	});
	const twins: Twin[] = [
		...(chart && lead ? [liftTwin(lead)] : []),
		...lifts
			.filter((lift) => lift !== (chart ? lead : null) && lift.view.chart.plotted)
			.map(liftTwin)
	];
	const compared = [s.tonnage.tile, s.hardSets.tile].some((tile) => tile.delta);

	const statement = state ? state.statement : sentence;
	return {
		view: 'strength',
		stage: s.stage,
		label: 'Strength',
		statement,
		window: trendsCaption(verdictWindow, statement, state !== null),
		chart,
		rows,
		wide: false,
		recent: [],
		more: closers.length > 0 ? { closers } : null,
		numbers,
		how: {
			method,
			figures,
			lines: [{ text: contextLine(win, d.trendWindow, compared), testid: 'strength-context' }],
			twins
		},
		state
	};
}
