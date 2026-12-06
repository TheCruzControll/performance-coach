/**
 * A past session as the server renders it (spec v2/16 5, 6 and 7): the title, the when-line, the
 * rows of its kind, the sentence, What happened and the note in view, and every number under one
 * closed disclosure (Every set and number, Every number): the technical stats, each set with its
 * RPE and marks, the estimated 1RM, the records, swaps, pain, a run's segments and the plan line
 * by line. The view is `pastDetail`'s (past-view.test.ts builds it from rows); here it is written
 * out so each string is found in the markup that draws it.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { WorkoutDetailView } from './history.server.ts';
import WorkoutDetail from './WorkoutDetail.svelte';

/** `html` without Svelte's hydration comments and its scoping classes. */
const bare = (html: string) =>
	html.replace(/<!--[\s\S]*?-->/g, '').replace(/ svelte-[a-z0-9]+/g, '');

/** The text of `html`: its tags gone, its spaces collapsed. */
const text = (html: string) =>
	bare(html)
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

/** The first element with `testid`, from its opening tag to its closing one. */
function within(html: string, tag: string, testid: string): string {
	const open = new RegExp(`<${tag}\\b[^>]*data-testid="${testid}"[^>]*>`).exec(html);
	if (!open) throw new Error(`no <${tag}> ${testid}`);
	const from = open.index;
	const close = html.indexOf(`</${tag}>`, from);
	return html.slice(from, close + tag.length + 3);
}

const NONE = {
	exercises: [],
	prs: [],
	substitutions: [],
	pain: [],
	segments: [],
	planned: null
};

const strength: WorkoutDetailView = {
	id: 'w1',
	kind: 'strength',
	title: 'Full body',
	when: 'Wednesday 18 November · 58 min',
	sentence: 'One plank set short. You said it felt like 7 of 10.',
	exercises: [
		{
			key: '1:ex-back-squat',
			exerciseId: 'ex-back-squat',
			exerciseName: 'Back squat',
			name: 'Back squat',
			cols: ['3 × 5', '100 kg'],
			hidden: ', last times',
			testid: 'exercise-history-open',
			data: { exercise: 'ex-back-squat' }
		},
		{
			key: '2:ex-plank',
			exerciseId: 'ex-plank',
			exerciseName: 'Plank',
			name: 'Plank',
			cols: ['2 × 0:45', ''],
			hidden: ', last times',
			testid: 'exercise-history-open',
			data: { exercise: 'ex-plank' }
		}
	],
	segments: [],
	facts: [],
	happened: [
		{
			key: 'record',
			name: 'Record',
			cols: ['Back squat, estimated 123.5 kg'],
			testid: 'happened-record'
		},
		{ key: 'pain', name: 'Pain', cols: ['Knee, mild'], testid: 'happened-pain' }
	],
	notes: ['Felt strong\nKnee a little tight'],
	numbers: {
		summary: 'Every set and number',
		stats: [
			{ label: 'Started', value: '18:00' },
			{ label: 'Duration', value: '58 min' },
			{ label: 'Working sets', value: '5' },
			{ label: 'Volume', value: '1,500 kg' },
			{ label: 'Session RPE', value: '7' },
			{ label: 'Load', value: '406 AU' }
		],
		exercises: [
			{
				key: '1:ex-back-squat',
				exerciseId: 'ex-back-squat',
				name: 'Back squat',
				best: 'Estimated 1RM · 123.5 kg',
				sets: [
					{ key: 's1', label: 'Warm-up', value: '60 kg × 5', rpe: null, mark: null },
					{ key: 's2', label: 'Set 2', value: '100 kg × 5', rpe: 'RPE 8', mark: '1 missed' },
					{ key: 's3', label: 'Set 3', value: 'Not done', rpe: null, mark: 'Skipped' }
				]
			},
			{
				key: '2:ex-plank',
				exerciseId: 'ex-plank',
				name: 'Plank',
				best: null,
				sets: [{ key: 's4', label: 'Set 1', value: '0:45', rpe: null, mark: 'Extra set' }]
			}
		],
		prs: ['Back squat · Estimated 1RM 123.5 kg, was 100 kg'],
		substitutions: ['Lat pulldown → Pull-up · Equipment busy or missing'],
		pain: [
			{
				key: 'p1',
				title: 'Back squat · Knee · Mild · Stopped the exercise',
				note: 'A twinge at the bottom'
			}
		],
		segments: [],
		planned: {
			title: 'Full body',
			lines: [
				{ key: 'p1', label: 'Back squat', value: '3 of 3 sets' },
				{ key: 'p2', label: 'Plank', value: '2 of 3 sets' }
			]
		}
	},
	fix: {
		groups: [
			{
				exercise: { name: 'Back squat', measure: 'reps', loadType: 'external' },
				sets: [
					{
						id: 's2',
						setIndex: 2,
						label: 'Set 2',
						what: '100 kg × 5',
						rpe: 'RPE 8',
						values: {
							reps: 5,
							seconds: null,
							metres: null,
							weight: 100,
							assistance: null,
							unit: 'kg',
							rpe: 8,
							missedReps: 1,
							isWarmup: false,
							isExtra: false
						}
					}
				]
			}
		]
	}
};

const run: WorkoutDetailView = {
	...strength,
	id: 'w2',
	kind: 'run',
	title: 'Intervals',
	when: 'Tuesday 17 November · 7.3 km in 38 min',
	sentence: 'As planned. Heart rate averaged 168 and you said it felt like 8 of 10.',
	exercises: [],
	segments: [
		{ key: 'g1', name: 'Warm-up', cols: ['1.5 km', '6:00 per km'], testid: 'workout-segment' },
		{ key: 'g2', name: 'Interval', cols: ['0.4 km', '4:00 per km'], testid: 'workout-segment' }
	],
	happened: [],
	notes: [],
	fix: null,
	numbers: {
		...NONE,
		summary: 'Every number',
		stats: [
			{ label: 'Started', value: '07:00' },
			{ label: 'Distance', value: '7.3 km' },
			{ label: 'Pace', value: '5:12 /km' },
			{ label: 'Avg HR', value: '168 bpm' }
		],
		segments: [
			{ key: 'g1', label: '1. Warm-up', value: '1.5 km · 9:00 · 6:00 /km' },
			{ key: 'g2', label: '2. Interval', value: 'Not recorded' }
		]
	}
};

const thai: WorkoutDetailView = {
	...run,
	id: 'w3',
	kind: 'other',
	title: 'Muay Thai',
	when: 'Thursday 12 November · 1 h 30 class',
	sentence: null,
	segments: [],
	facts: [
		{ key: 'felt:0', name: 'Felt like', cols: ['7 of 10'], testid: 'workout-metric' },
		{ key: 'metric:rounds:1', name: 'Rounds', cols: ['6'], testid: 'workout-metric' }
	],
	notes: ['Pad rounds, then clinch'],
	numbers: { ...NONE, summary: 'Every number', stats: [{ label: 'Started', value: '18:00' }] }
};

const html = (detail: WorkoutDetailView) => bare(render(WorkoutDetail, { props: { detail } }).body);

describe('a past strength session', () => {
	const page = html(strength);

	it('is an article named by its title, which takes focus, over the when-line', () => {
		expect(page).toMatch(
			/<article\b[^>]*aria-labelledby="workout-title"[^>]*data-testid="workout-detail"/
		);
		expect(page).toMatch(/<h2 id="workout-title" class="title" tabindex="-1">Full body<\/h2>/);
		expect(within(page, 'p', 'workout-when')).toContain('Wednesday 18 November · 58 min');
	});

	it('has the way back to History at the top, as a link', () => {
		expect(page).toMatch(
			/<a class="back-link back" href="\/progress\/workouts" data-testid="back-to-list">/
		);
		expect(text(page)).toContain('History');
	});

	it('has one row per exercise, a button that opens its last times, named for its exercise first', () => {
		const rows = within(page, 'ul', 'workout-exercises');
		const buttons = rows.match(
			/<button\b[^>]*data-testid="exercise-history-open"[^>]*>[\s\S]*?<\/button>/g
		)!;
		expect(buttons).toHaveLength(2);
		expect(buttons.map(text)).toEqual([
			'Back squat 3 × 5 100 kg , last times',
			'Plank 2 × 0:45 , last times'
		]);
		expect(buttons[0]).toContain('aria-haspopup="dialog"');
		expect(buttons[0]).toContain('data-exercise="ex-back-squat"');
	});

	it('says the sentence after the rows, What happened one row each, and the note in its own words', () => {
		expect(text(within(page, 'p', 'workout-sentence'))).toBe(
			'One plank set short. You said it felt like 7 of 10.'
		);
		const happened = within(page, 'section', 'workout-happened');
		expect(text(happened)).toBe(
			'What happened Record Back squat, estimated 123.5 kg Pain Knee, mild'
		);
		expect(happened).toContain('data-testid="happened-record"');
		expect(happened).toContain('data-testid="happened-pain"');
		const note = within(page, 'section', 'workout-notes');
		expect(text(note)).toBe('Your note Felt strong Knee a little tight');
		// What happened and the note are labels, never headings.
		expect(page.match(/<h[1-6]\b/g)).toEqual(['<h2', '<h3', '<h3']);
	});

	it('keeps every number under one closed disclosure, "Every set and number"', () => {
		const numbers = within(page, 'details', 'workout-numbers');
		expect(numbers).not.toMatch(/<details\b[^>]*\bopen\b/);
		expect(text(numbers.match(/<summary[^>]*>[\s\S]*?<\/summary>/)![0])).toBe(
			'Every set and number'
		);
		// The stats keep their classes: the deployed journey reads them.
		const stats = within(numbers, 'dl', 'workout-stats');
		expect(stats.match(/<div class="stat">/g)).toHaveLength(6);
		expect(text(stats)).toBe(
			'Started 18:00 Duration 58 min Working sets 5 Volume 1,500 kg Session RPE 7 Load 406 AU'
		);
	});

	it('has each exercise as a section with its estimate and every set, RPE and mark', () => {
		const sections = bare(render(WorkoutDetail, { props: { detail: strength } }).body).match(
			/<section class="exercise" data-testid="workout-exercise">[\s\S]*?<\/section>/g
		)!;
		expect(sections.map(text)).toEqual([
			'Back squat Estimated 1RM · 123.5 kg Warm-up 60 kg × 5 Set 2 100 kg × 5 RPE 8 1 missed Set 3 Not done Skipped',
			'Plank Set 1 0:45 Extra set'
		]);
		expect(sections[0]).toContain('<h3 class="exercise-name">Back squat</h3>');
		expect(sections[0]).toContain('data-testid="best-e1rm"');
		expect(sections[1]).not.toContain('best-e1rm');
		expect(sections[0].match(/data-testid="workout-set"/g)).toHaveLength(3);
	});

	it('has the records, swaps, pain and the plan, line by line', () => {
		expect(text(within(page, 'section', 'workout-prs'))).toBe(
			'Records Back squat · Estimated 1RM 123.5 kg, was 100 kg'
		);
		expect(text(within(page, 'section', 'workout-substitutions'))).toBe(
			'Swaps Lat pulldown → Pull-up · Equipment busy or missing'
		);
		expect(text(within(page, 'section', 'workout-pain'))).toBe(
			'Pain Back squat · Knee · Mild · Stopped the exercise A twinge at the bottom'
		);
		const planned = within(page, 'section', 'workout-planned');
		expect(text(planned)).toBe(
			'Planned against done Planned: Full body Back squat 3 of 3 sets Plank 2 of 3 sets'
		);
		expect(planned.match(/<div class="pair">/g)).toHaveLength(2);
	});

	it('has no segment lines of a run', () => {
		expect(page).not.toContain('segment-detail');
	});
});

describe('a past run', () => {
	const page = html(run);

	it('is one row per segment, its sentence, and no exercise rows or What happened', () => {
		const rows = within(page, 'ul', 'workout-segments');
		expect(rows.match(/data-testid="workout-segment"/g)).toHaveLength(2);
		expect(text(rows)).toBe('Warm-up 1.5 km 6:00 per km Interval 0.4 km 4:00 per km');
		expect(page).not.toContain('workout-exercises');
		expect(page).not.toContain('workout-happened');
		expect(page).not.toContain('workout-notes');
		expect(text(within(page, 'p', 'workout-sentence'))).toContain('Heart rate averaged 168');
	});

	it('keeps every number under "Every number", each segment in one line', () => {
		const numbers = within(page, 'details', 'workout-numbers');
		expect(text(numbers.match(/<summary[^>]*>[\s\S]*?<\/summary>/)![0])).toBe('Every number');
		expect(text(within(numbers, 'dl', 'workout-stats'))).toContain('Pace 5:12 /km Avg HR 168 bpm');
		const lines = numbers.match(/<p class="line" data-testid="segment-detail">[^<]*<\/p>/g)!;
		expect(lines.map(text)).toEqual([
			'1. Warm-up · 1.5 km · 9:00 · 6:00 /km',
			'2. Interval · Not recorded'
		]);
		expect(numbers).not.toContain('workout-exercise"');
	});
});

describe('a past class', () => {
	const page = html(thai);

	it('is its rows, its note and Every number, with no sentence', () => {
		const rows = within(page, 'ul', 'workout-metrics');
		expect(rows.match(/data-testid="workout-metric"/g)).toHaveLength(2);
		expect(text(rows)).toBe('Felt like 7 of 10 Rounds 6');
		expect(page).not.toContain('workout-sentence');
		expect(page).not.toContain('workout-segments');
		expect(text(within(page, 'section', 'workout-notes'))).toBe(
			'Your note Pad rounds, then clinch'
		);
		expect(text(within(page, 'details', 'workout-numbers'))).toContain('Every number');
	});
});

describe('Fix', () => {
	it('is not drawn on the server: it opens a sheet, which needs JavaScript (after hydration only)', () => {
		const page = html(strength);
		expect(strength.fix).not.toBeNull();
		expect(page).not.toContain('fix-open');
		expect(page).not.toContain('fix-sheet');
	});
});

describe('a session with nothing to say beyond its title', () => {
	it('is the title, the when-line and Every number, with no empty list or section', () => {
		const page = html({
			...thai,
			facts: [],
			notes: [],
			numbers: { ...NONE, summary: 'Every number', stats: [] }
		});
		expect(page).toContain('workout-when');
		for (const absent of [
			'workout-metrics',
			'workout-notes',
			'workout-happened',
			'workout-stats'
		]) {
			expect(page, absent).not.toContain(absent);
		}
		expect(page).toContain('data-testid="workout-numbers"');
	});
});
