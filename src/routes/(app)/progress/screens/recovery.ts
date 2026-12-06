/**
 * Progress → Recovery as one screen (spec v2/14, 6.6 and 7): the recovery verdict and what moved
 * in one or two sentences, the first measure with two complete weeks as one plain line, energy,
 * sleep, soreness and stress as rows, then Look closer → Your notes (printed as text, never as
 * markup) and How it's worked out. Built on the server from the general service's dashboard (read
 * with `firstOf: 'recovery'`) and its shaper's output (general-data.ts), which stay the source of
 * every number; the verdict is the overview's, disciplineVerdict over the four measures.
 * ProgressScreen renders it.
 */
import { METRICS } from '#lib/domain/analytics/metrics.ts';
import { disciplineVerdict } from '#lib/domain/analytics/overview.ts';
import { formatIn } from '#lib/server/services/analytics/format.ts';
import type { GeneralDashboard } from '#lib/server/services/analytics/general.ts';
import { NO_COMPARISON } from '#lib/ui/analytics/words.ts';
import { generalData } from '../general-data.ts';
import { VIEW_LABEL } from '../params.ts';
import * as words from '../progress-words.ts';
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
	plainLine,
	row,
	spansYears,
	trendsCaption,
	twin,
	UP_LEVEL_DOWN,
	viewState
} from './parts.ts';

/** The measures in the order the screen reads them (6.6): the chart's first with two weeks leads. */
export const MEASURES = ['energy', 'sleep', 'soreness', 'stress'] as const;
type Measure = (typeof MEASURES)[number];

/** A measure's mean in words, as the chart's ends say it: '3.5 of 5', '7.5 h'. */
const measureText = (id: Measure, value: number) =>
	id === 'sleep' ? `${num(value, 1)} h` : `${num(value, 1)} of 5`;

/** The Recovery view's screen from the general dashboard (read with `firstOf: 'recovery'`). */
export function recoveryScreen(d: GeneralDashboard): ProgressScreen {
	const g = generalData(d);
	const { window: win } = d;
	const fmt = formatIn(d.units);
	const r = d.recovery;
	const notes = r.total.notes + r.inProgress.notes;

	// ---- The stage and its state (7): its own notes in the period's complete weeks, this week's
	// only, or none; with no note at all it is S1's variant, NO_NOTES's words.
	const stage: ProgressScreen['stage'] = r.weeks.some((w) => w.notes > 0)
		? 'history'
		: r.inProgress.notes > 0
			? 'first_week'
			: 'new';
	const history = stage === 'history';
	const state = viewState('recovery', stage, win, d.firstOf, () => [
		row({
			key: 'notes-so-far',
			name: 'Check-ins so far',
			value: String(r.inProgress.notes),
			dataValue: r.inProgress.notes
		})
	]);

	// ---- The sentence (6.6): the recovery verdict over the four measures, as the overview builds
	// it, then up to two measures that moved, better first, said as their numbers move.
	const verdict = disciplineVerdict(
		'recovery',
		MEASURES.map((id) => ({ subject: METRICS[id].label, trend: d.figures[id].trend }))
	);
	const callOf = (id: Measure) =>
		verdict.evidence.find((e) => e.subject === METRICS[id].label)?.call ?? 'insufficient';
	const sentence = words.recoveryStatement(
		verdict.verdict,
		MEASURES.map((id) => ({
			name: METRICS[id].label,
			call: callOf(id),
			better: METRICS[id].direction === 'down' ? 'down' : 'up'
		}))
	);

	// ---- The chart (6.6): the first measure with two complete weeks, as one plain line, its ends
	// named for it: 'Energy 3.5 of 5 in September' and '4 of 5 now'.
	const multiples = new Map(g.recovery.multiples.map((m) => [m.id, m.chart]));
	const lead = history
		? MEASURES.find(
				(id) => d.figures[id].series.filter((p) => !p.inProgress && p.value !== null).length >= 2
			)
		: undefined;
	let chart: ScreenChart | null = null;
	let numbers: ScreenNumbers | null = null;
	if (lead) {
		const name = METRICS[lead].label;
		const done = d.figures[lead].series.filter((p) => !p.inProgress && p.value !== null);
		const first = done[0]!;
		const last = done.at(-1)!;
		const ends = words.liftEnds(
			{ text: measureText(lead, first.value!), at: first.at },
			measureText(lead, last.value!),
			spansYears(win)
		);
		chart = {
			body: 'line',
			title: name,
			summary: METRICS[lead].method,
			from: `${name} ${ends.from}`,
			to: ends.to,
			data: plainLine(multiples.get(lead)!.data)
		};
		// Every slot of the measure, the week in progress and the weeks with no check-in included.
		numbers = numbersOf({
			subject: 'recovery',
			name,
			bucket: win.bucket,
			withYear: spansYears(win),
			slots: d.figures[lead].series.map((p) => ({
				at: p.at,
				inProgress: p.inProgress,
				value: p.value,
				text: p.value === null ? null : measureText(lead, p.value)
			}))
		});
	}

	// ---- The rows (6.6): each measure's mean over the period, and the way it moved.
	const rows: FigureRow[] = history
		? MEASURES.map((id) => {
				const f = d.figures[id];
				const change = words.rawChange(f.trend.result);
				return row({
					key: `recovery-${id}`,
					name: f.label,
					value: f.shown,
					change,
					label: `${f.label}, ${f.shown ?? 'no data yet'}, ${change}`,
					dataValue: f.value
				});
			})
		: [];

	// ---- Look closer (6.6): Your notes, the check-ins counted and the latest written notes as text
	// (never markup: Svelte escapes it).
	const closers: Closer[] =
		notes > 0
			? [
					closer({
						key: 'notes',
						title: 'Your notes',
						answer: words.checkInsAnswer(notes),
						testid: 'recovery-notes',
						statement: words.notesStatement(notes, win.period, win.weeks?.count ?? null),
						// The note as the owner wrote it (untrusted: drawn as text), its day under it.
						lines:
							g.recovery.notes.length > 0
								? g.recovery.notes.map((note) => ({
										text: note.text,
										day: note.on,
										testid: 'recovery-note'
									}))
								: [{ text: 'None of these check-ins has a written note.' }]
					})
				]
			: [];

	// ---- How it's worked out (6.6, 3.5): each measure's method and what counts as good, each one's
	// mean with its change and verdict, and the four line twins.
	const method = [UP_LEVEL_DOWN, ...MEASURES.map((id) => methodItem(id))];
	const figures = MEASURES.map((id) => {
		const f = d.figures[id];
		const delta = f.comparison.delta;
		const shown =
			delta === null ? null : { value: delta, text: fmt(METRICS[id], Math.abs(delta), 'delta') };
		return row({
			key: id,
			testid: `figure-${id}`,
			name: f.label,
			value: f.shown,
			change: words.changeWords({ delta: shown, trend: null, flat: 'steady' }),
			label: `${f.label}, ${f.shown ?? 'no data yet'}`,
			dataValue: f.value,
			notes: [
				{ text: f.comparison.words || NO_COMPARISON },
				{ text: words.measureWords(f.trend.result, g.window), testid: 'verdict' }
			]
		});
	});
	const recoveryTwin = (id: Measure) => twin(`chart-recovery-${id}`, multiples.get(id)!);
	const twins: Twin[] = history
		? [
				...(lead ? [recoveryTwin(lead)] : []),
				...MEASURES.filter((id) => id !== lead).map(recoveryTwin)
			]
		: [];

	const statement = state ? state.statement : sentence;
	return {
		view: 'recovery',
		stage,
		label: VIEW_LABEL.recovery,
		statement,
		window: trendsCaption(g.window, statement, state !== null),
		chart,
		rows,
		wide: false,
		recent: [],
		more: closers.length > 0 ? { closers } : null,
		numbers,
		how: {
			method,
			figures,
			lines: [
				{
					text: contextLine(
						win,
						d.trendWindow,
						MEASURES.some((id) => d.figures[id].comparison.delta !== null)
					),
					testid: 'recovery-context'
				}
			],
			twins
		},
		state
	};
}
