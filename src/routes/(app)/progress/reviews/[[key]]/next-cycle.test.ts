/**
 * The next block as a block review says it (next-cycle-data.ts nextCycleView, the Start form
 * NextBlock.svelte as the server renders it, and the form forms/reviews.ts cycleChoicesOf reads), on
 * hand-built views:
 * - open: each start's button and its row in the start sheet, its block, a late start's bridge in the
 *   program's weeks and the weeks lost before a race; and the default start's page of what changes:
 *   how long and when, each significant change once with its why, the head's targets, the starting
 *   loads labelled estimated, week 1 as the week's lines and the easier week's three places; the
 *   rotated exercises the owner may keep
 * - folded, applied, decided elsewhere, superseded; legacy and nothing to decide say nothing
 * - the form: every start's fingerprint, the default start, the owner's picks as named fields, and the
 *   chosen start's fingerprint is the one posted
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { cycleChoicesOf } from '#lib/server/forms/reviews.ts';
import type { CycleReviewView, NextBlockPreview } from '#lib/server/services/reviews/index.ts';
import NextBlock from './NextBlock.svelte';
import { nextCycleView, type NextCycleView } from './next-cycle-data.ts';
import { NO_CHOICES, type Choices } from './review-links.ts';

/** A Wednesday. */
const TODAY = '2026-11-18';
const HEAD = '0b7e2d4c-1a3f-4e5d-9c6b-8a7f6e5d4c3b';
const BENCH = '5a1f0c9e-2b3d-4e6f-8a7b-9c0d1e2f3a4b';

const session = (date: string, title: string, type = 'strength') => ({
	date,
	title,
	type,
	kind: type === 'easy_run' ? 'run' : 'strength',
	customDiscipline: null,
	estMinutes: 60,
	intensity: 'moderate',
	timeOfDay: 'evening'
});
const week = (startsOn: string, endsOn: string, kind: string, sessions: unknown[] = []) => ({
	kind,
	startsOn,
	endsOn,
	targets: {},
	sessions
});
const decision = (kind: string, summary: string, why: string, ruleKey = `rule.${kind}`) => ({
	kind,
	ruleKey,
	summary,
	why,
	decidedBy: 'rules',
	refs: ['blocks.0'],
	evidence: {}
});

/** 'This week' on Wednesday, two weeks late before a race: a bridge, and a week lost. */
const THIS_WEEK = {
	start: 'this_week',
	fingerprint: 'fp-this-week',
	dates: {
		bridge: { startsOn: '2026-11-02', endsOn: '2026-11-15', weeks: 2 },
		block: { startsOn: '2026-11-16', endsOn: '2026-12-13', weeks: 4, outline: null },
		shifted: [],
		lostWeeks: 1,
		firstPlannedDay: TODAY
	},
	block: {
		phase: 'intensification',
		name: 'Build',
		startsOn: '2026-11-16',
		endsOn: '2026-12-13',
		outline: false,
		goalRefs: [],
		progression: {},
		weeks: [
			week('2026-11-16', '2026-11-22', 'build', [
				session('2026-11-18', 'Strength A'),
				session('2026-11-18', 'Easy run', 'easy_run'),
				session('2026-11-20', 'Strength B')
			]),
			week('2026-11-23', '2026-11-29', 'build'),
			week('2026-11-30', '2026-12-06', 'build'),
			week('2026-12-07', '2026-12-13', 'deload')
		]
	},
	decisions: [
		decision('next_block_planned', 'Next block: Build, from Wed 18 Nov', 'Build starts today.'),
		decision('exercise_kept', 'Kept Back squat for the squat', 'Back squat stays: progressing.'),
		decision('exercise_rotated', 'Floor press instead of Bench press', 'Bench press stalled.'),
		decision(
			'load_basis',
			'Back squat: your estimated 1RM of 140 kg',
			'Back squat is loaded from your estimated 1RM.',
			'loads.estimated'
		),
		decision('load_basis', 'Deadlift: your measured 1RM of 180 kg', 'Tested.', 'loads.measured'),
		decision('deload_scheduled', 'Deload in week 4', 'Week 4 is a deload.')
	],
	significantChanges: [
		{ kind: 'swap', subject: 'Bench press', from: 'Bench press', to: 'Floor press', decision: 2 },
		{ kind: 'deload', subject: 'Build', from: null, to: 4, decision: 5 },
		{ kind: 'swap', subject: 'Bench press', from: null, to: null, decision: 2 }
	]
} as unknown as NextBlockPreview;

const NEXT_MONDAY = {
	...THIS_WEEK,
	start: 'next_monday',
	fingerprint: 'fp-next-monday',
	dates: {
		...THIS_WEEK.dates,
		bridge: { startsOn: '2026-11-02', endsOn: '2026-11-22', weeks: 3 },
		lostWeeks: 0,
		firstPlannedDay: '2026-11-23'
	},
	block: {
		...THIS_WEEK.block,
		startsOn: '2026-11-23',
		endsOn: '2026-12-20',
		weeks: [
			week('2026-11-23', '2026-11-29', 'build', [session('2026-11-24', 'Strength A')]),
			...THIS_WEEK.block.weeks.slice(2),
			week('2026-12-14', '2026-12-20', 'deload')
		]
	},
	significantChanges: []
} as unknown as NextBlockPreview;

/** A review judging an accessory (bench, here) stalled and squat progressing. */
const SNAPSHOT = {
	block: { phase: 'accumulation', from: '2026-10-05', to: '2026-11-01', weeks: 4 },
	adherence: { planned: 24, completed: 24, pct: 100, verdictsWithheld: false, oftenMissed: [] },
	effectiveness: [
		{ exercise: BENCH, main: false, verdict: 'held', exposures: 8, stalled: true },
		{ exercise: 'squat-id', main: true, verdict: 'progressed', exposures: 8, stalled: false }
	],
	volume: [],
	fatigue: { level: 'none', reasons: [], deloadPlanned: false },
	deloadNeed: { verdict: 'none', reasons: [] },
	goals: [],
	brief: {
		findings: [
			{ id: `effectiveness:${BENCH}`, label: 'Bench press' },
			{ id: 'effectiveness:squat-id', label: 'Back squat (main lift)' }
		]
	}
};

function view(parts: Record<string, unknown> = {}): CycleReviewView {
	return {
		legacy: false,
		snapshot: SNAPSHOT,
		proposal: {
			id: HEAD,
			revisionOf: null,
			decisionNote: null,
			rows: [
				{ label: 'Next block', after: 'Intensification, 4 weeks' },
				{ label: 'Focus', after: 'Intensification: 4 weeks' },
				{ label: 'Targets', after: 'RPE cap 8, volume ×1' },
				{ label: 'Running', after: '20 km a week' }
			]
		},
		decision: { state: 'undecided', proposalId: HEAD },
		previews: [THIS_WEEK, NEXT_MONDAY],
		...parts
	} as unknown as CycleReviewView;
}

const open = (parts: Record<string, unknown> = {}, programStartsOn: string | null = '2026-10-05') =>
	nextCycleView(view(parts), { today: TODAY, programStartsOn })!;

describe('the next block, as the review says it', () => {
	it('open: each start names its block', () => {
		expect(open().previews.map((p) => p.name)).toEqual(['Build', 'Build']);
	});

	it('open: each start’s button and row say when it starts, and what a late start costs', () => {
		const next = open();
		expect(next).toMatchObject({ state: 'open', title: 'Your next block', folded: false });
		expect(next.previews.map((p) => [p.start, p.fingerprint, p.button, p.row])).toEqual([
			['this_week', 'fp-this-week', 'Start Build today', 'Today, 18 November'],
			['next_monday', 'fp-next-monday', 'Start Build on Monday', 'Next Monday, 23 November']
		]);
		// The program started 5 Oct: the bridge from 2 Nov is its weeks 5 on.
		expect(next.previews[0]!.notes).toEqual([
			{ id: 'bridge', words: 'Weeks 5–6 stay unplanned' },
			{ id: 'lost', words: 'Your build is 1 week shorter before the race' }
		]);
		expect(next.previews[1]!.notes).toEqual([{ id: 'bridge', words: 'Weeks 5–7 stay unplanned' }]);
		// With the program's start unknown, the bridge is counted in weeks alone.
		expect(open({}, null).previews[1]!.notes[0]!.words).toBe(
			'3 weeks between blocks stay unplanned'
		);
		// A block with no name still has a button.
		const unnamed = { ...NEXT_MONDAY, block: { ...NEXT_MONDAY.block, name: '' } };
		expect(open({ previews: [unnamed] }).previews[0]!.button).toBe(
			'Start your next block on Monday'
		);
	});

	it('the page of what changes is the default start’s: its length, when it starts and what a late start costs', () => {
		const { plan } = open();
		expect(plan).toMatchObject({
			name: 'Build',
			subline: 'Four weeks, starting today',
			notes: open().previews[0]!.notes
		});
		// Next Monday's page, were it the default, starts on a Monday.
		expect(open({ previews: [NEXT_MONDAY] }).plan!.subline).toBe(
			'Four weeks, starting Monday 23 November'
		);
	});

	it('week 1 is the week’s lines from its Monday: each session a line, a rest day one', () => {
		const lines = open().plan!.week;
		expect(lines.map((l) => [l.date, l.day, l.title])).toEqual([
			['2026-11-16', 'Mon', 'Rest'],
			['2026-11-17', 'Tue', 'Rest'],
			[TODAY, 'Today', 'Strength A'],
			[TODAY, '', 'Easy run'],
			['2026-11-19', 'Thu', 'Rest'],
			['2026-11-20', 'Fri', 'Strength B'],
			['2026-11-21', 'Sat', 'Rest'],
			['2026-11-22', 'Sun', 'Rest']
		]);
		expect(lines[2]).toMatchObject({ when: 'today', end: { text: '60 min' } });
		// Next Monday's week 1 is not this week: nothing in it is today.
		expect(open({ previews: [NEXT_MONDAY] }).plan!.week.every((l) => l.when === 'ahead')).toBe(
			true
		);
	});

	it('each significant change once, its title and figure split at the first colon, with its why', () => {
		const { changes, quiet } = open().plan!;
		expect(changes).toEqual([
			{
				title: 'Floor press instead of Bench press',
				value: null,
				why: 'Bench press stalled.'
			},
			{ title: 'Deload in week 4', value: null, why: 'Week 4 is a deload.' }
		]);
		expect(quiet).toBeNull();
		// A summary with a colon is a title and a figure.
		const stepped = {
			...THIS_WEEK,
			decisions: [...THIS_WEEK.decisions, decision('progression', 'Back squat: +2.5 kg', 'Up.')],
			significantChanges: [{ kind: 'progression', subject: 'Back squat', decision: 6 }]
		} as unknown as NextBlockPreview;
		expect(open({ previews: [stepped] }).plan!.changes).toEqual([
			{ title: 'Back squat', value: '+2.5 kg', why: 'Up.' }
		]);
		// Nothing significant still says so.
		const none = open({ previews: [NEXT_MONDAY] }).plan!;
		expect(none.changes).toEqual([]);
		expect(none.quiet?.title).toBe('Nothing changes much');
	});

	it('the head’s targets, and the starting loads with the estimated ones labelled', () => {
		const { targets, loads } = open().plan!;
		expect(targets).toEqual([
			{ label: 'Targets', value: 'RPE cap 8, volume ×1' },
			{ label: 'Running', value: '20 km a week' }
		]);
		expect(loads.map((l) => [l.title, l.estimated])).toEqual([
			['Back squat: your estimated 1RM of 140 kg', true],
			['Deadlift: your measured 1RM of 180 kg', false]
		]);
		expect(loads[0]!.why).toBe('Back squat is loaded from your estimated 1RM.');
	});

	it('the easier week has three places, the rules’ first; a block with no deload has none', () => {
		expect(open().plan!.deload).toEqual([
			{ value: 'planned', row: 'Week 4', label: 'Week 4, as planned' },
			{ value: 'first', row: 'Week 1', label: 'Move it to week 1' },
			{ value: 'none', row: 'Skipped', label: 'Skip it' }
		]);
		// Deloaded in its first week, it can move to the last.
		const first = {
			...THIS_WEEK,
			block: {
				...THIS_WEEK.block,
				weeks: THIS_WEEK.block.weeks.map((w, i) => ({ ...w, kind: i === 0 ? 'deload' : 'build' }))
			}
		};
		expect(open({ previews: [first] }).plan!.deload!.map((d) => [d.value, d.row])).toEqual([
			['planned', 'Week 1'],
			['last', 'Week 4'],
			['none', 'Skipped']
		]);
		const flat = {
			...THIS_WEEK,
			block: { ...THIS_WEEK.block, weeks: THIS_WEEK.block.weeks.slice(0, 3) }
		};
		expect(open({ previews: [flat] }).plan!.deload).toBeNull();
	});

	it('the exercises the rules rotate may each be kept, by id', () => {
		expect(open().rotated).toEqual([BENCH]);
	});

	it('folded: the head is a revision of the review’s own proposal', () => {
		const card = open({ proposal: { ...view().proposal!, revisionOf: 'own-proposal' } });
		expect(card.folded).toBe(true);
	});

	it('decided: applied with the plan, decided elsewhere, superseded; else nothing', () => {
		const decided = (decision: unknown, proposal?: unknown) =>
			nextCycleView(view({ decision, previews: [], ...(proposal ? { proposal } : {}) }), {
				today: TODAY,
				programStartsOn: null
			});
		expect(decided({ state: 'applied', versionNumber: 3 })).toMatchObject({
			state: 'applied',
			title: 'Next block planned · version 3',
			link: { href: '/train/plan', label: 'Open your plan' },
			previews: [],
			plan: null,
			rotated: []
		});
		expect(decided({ state: 'rejected' })).toMatchObject({
			state: 'decided_elsewhere',
			title: 'Next block not planned',
			words: 'You turned it down from your coach inbox, so your plan stays as it is.'
		});
		expect(
			decided({ state: 'rejected' }, { ...view().proposal!, decisionNote: 'Taking a break' })
		).toMatchObject({ words: 'Taking a break' });
		expect(decided({ state: 'superseded', reason: 'new_program' })).toMatchObject({
			state: 'superseded',
			title: 'Your plan changed since this review'
		});
		expect(decided({ state: 'undecided' })).toBeNull();
		expect(decided({ state: 'none' })).toBeNull();
		expect(nextCycleView(view({ legacy: true }), { today: TODAY, programStartsOn: null })).toBe(
			null
		);
	});
});

describe('the Start form', () => {
	const html = (next: NextCycleView, choices: Choices = NO_CHOICES) =>
		render(NextBlock, { props: { next, reviewId: 'review-1', choices } }).body;
	const inputs = (body: string) =>
		[...body.matchAll(/<input type="hidden" name="([^"]*)" value="([^"]*)"/g)].map((m) => [
			m[1],
			m[2]
		]);

	it('posts to ?/startCycle as it does without JavaScript, the default start and every fingerprint', () => {
		const body = html(open());
		expect(body).toMatch(
			/<form id="next-cycle-form" class="[^"]*" method="POST" action="\?\/startCycle"/
		);
		expect(inputs(body)).toEqual([
			['reviewId', 'review-1'],
			['start', 'this_week'],
			['fingerprint:this_week', 'fp-this-week'],
			['fingerprint:next_monday', 'fp-next-monday']
		]);
		// The sheet's code is not the form's: it loads on the first tap.
		expect(body).not.toContain('start-sheet');
		expect(body).not.toMatch(/type="radio"/);
	});

	it('one amber, in the button’s words, and Not now under it back to the list', () => {
		const next = open();
		const body = html(next);
		const amber = /<button[^>]*data-testid="next-cycle-start-block"[\s\S]*?<\/button>/.exec(
			body
		)![0];
		expect(amber).toContain('type="submit"');
		expect(amber).not.toContain('disabled');
		expect(
			amber
				.replace(/<[^>]+>/g, '')
				.replace(/<!--[\s\S]*?-->/g, '')
				.trim()
		).toBe(next.previews[0]!.button);
		expect(body.match(/data-variant="primary"/g)).toHaveLength(1);
		const notNow = /<a[^>]*data-testid="next-cycle-not-now"[^>]*>/.exec(body)![0];
		expect(notNow).toContain('href="/progress/reviews"');
		expect(notNow).toContain('data-sveltekit-preload-data="off"');
		expect(body).not.toContain('aria-busy');
		// Nothing says it failed or that the device is offline until it is.
		expect(body).not.toContain('next-cycle-failure');
		expect(body).not.toContain('next-cycle-offline');
	});

	it('the line that says a refusal stands in the foot empty, as a status, before it has words', () => {
		const region =
			/<div role="status"[^>]*data-testid="next-cycle-status"[^>]*>([\s\S]*?)<\/div>/.exec(
				html(open())
			)!;
		expect(region[1]!.replace(/<!--[\s\S]*?-->/g, '')).toBe('');
	});

	it('says the picks above the amber, and nothing without them', () => {
		const render1 = (picks?: string) =>
			render(NextBlock, {
				props: { next: open(), reviewId: 'review-1', choices: NO_CHOICES, picks }
			}).body;
		expect(render1()).not.toContain('next-cycle-picks');
		const body = render1('Keeping Bench press · Easier week: Skipped');
		expect(body).toMatch(
			/data-testid="next-cycle-picks">Keeping Bench press · Easier week: Skipped</
		);
		expect(body.indexOf('next-cycle-picks')).toBeLessThan(body.indexOf('next-cycle-start-block'));
	});

	it('the owner’s picks are posted as named fields: each exercise kept, and the easier week when moved', () => {
		const body = html(open(), { keep: [BENCH, 'other'], deload: 'none' });
		expect(inputs(body).filter(([name]) => ['keep', 'deload'].includes(name!))).toEqual([
			['keep', BENCH],
			['keep', 'other'],
			['deload', 'none']
		]);
		expect(inputs(html(open())).map(([name]) => name)).not.toContain('deload');
	});

	it('with one start on offer, it is the one posted', () => {
		const body = html(open({ previews: [NEXT_MONDAY] }));
		expect(inputs(body)).toContainEqual(['start', 'next_monday']);
		expect(body.match(/name="fingerprint:/g)).toHaveLength(1);
	});

	it('the chosen start’s fingerprint is the one posted, with the overrides only when given', () => {
		const form = new FormData();
		form.set('reviewId', 'review-1');
		form.set('start', 'next_monday');
		form.set('fingerprint:this_week', 'fp-this-week');
		form.set('fingerprint:next_monday', 'fp-next-monday');
		expect(cycleChoicesOf(form)).toEqual({
			reviewId: 'review-1',
			input: { start: 'next_monday', fingerprint: 'fp-next-monday' }
		});
		form.append('keep', BENCH);
		form.append('keep', BENCH);
		form.set('deload', 'none');
		expect(cycleChoicesOf(form).input).toEqual({
			start: 'next_monday',
			fingerprint: 'fp-next-monday',
			overrides: { keep: [BENCH], deload: 'none' }
		});
	});

	it('what the form posts for the picks the URL read is what cycleChoicesOf takes', () => {
		const body = html(open(), { keep: [BENCH], deload: 'first' });
		const form = new FormData();
		for (const [name, value] of inputs(body)) form.append(name!, value!);
		expect(cycleChoicesOf(form)).toEqual({
			reviewId: 'review-1',
			input: {
				start: 'this_week',
				fingerprint: 'fp-this-week',
				overrides: { keep: [BENCH], deload: 'first' }
			}
		});
	});
});
