import { describe, expect, it } from 'vitest';
import type { MemorySnapshot } from '#lib/domain/coach/memory.ts';
import { knowsView } from './knows';

const empty = (): MemorySnapshot => ({
	asOf: '2026-11-10',
	profile: {
		goals: [],
		program: null,
		recentDays: [],
		baselines: [],
		trends: [],
		preferences: [],
		equipment: [],
		injuries: [],
		avoid: []
	},
	records: {
		painReports: [],
		recoveryNotes: [],
		decisions: [],
		proposals: [],
		reviews: [],
		threadSummaries: [],
		analyses: []
	}
});

const proposal = (status: 'proposed' | 'rejected' | 'applied', id: string) => ({
	kind: 'swap_exercise',
	title: `Proposal ${id}`,
	status,
	decidedOn: status === 'proposed' ? null : '2026-11-08',
	decisionNote: status === 'rejected' ? 'Too much volume' : null,
	origin: 'coach' as const,
	review: null,
	source: { type: 'proposal' as const, id }
});

function full(): MemorySnapshot {
	const snapshot = empty();
	snapshot.profile.goals = [
		{
			rank: 1,
			title: 'Run a marathon',
			targetDate: '2027-04-12',
			source: { type: 'goal', id: 'g1' }
		}
	];
	snapshot.profile.program = {
		name: 'Marathon block',
		versionNumber: 3,
		week: 2,
		weeks: 12,
		phase: 'marathon_base',
		source: { type: 'version', id: '3' }
	};
	snapshot.profile.trends = [
		{
			subject: 'Sessions a week',
			direction: 'up',
			summary: '3 to 4 sessions a week (+33.3%)',
			source: { type: 'date', id: '2026-10-06' }
		}
	];
	snapshot.profile.preferences = [
		{
			exercise: 'Bulgarian split squats',
			stance: 'dislike',
			origin: 'coach',
			reason: 'You said you dislike it.',
			source: { type: 'preference', id: 'p1' }
		}
	];
	snapshot.profile.equipment = [
		{ name: 'Barbell', source: { type: 'preference', id: 'equipment.barbell' } },
		{ name: 'Kettlebells (home)', source: { type: 'preference', id: 'equipment.kettlebells' } }
	];
	snapshot.profile.injuries = [
		{
			area: 'knee',
			severity: 'moderate',
			note: 'Old meniscus',
			source: { type: 'preference', id: 'injury.i1' }
		}
	];
	snapshot.profile.avoid = [
		{
			movement: 'Jump lunges',
			reason: 'Knee injury',
			source: { type: 'preference', id: 'injury.i1' }
		}
	];
	snapshot.records.painReports = [
		{
			date: '2026-11-09',
			exercise: 'Back squat',
			area: 'knee',
			severity: 'moderate',
			action: 'ended_workout',
			note: 'Sharp at the bottom',
			source: { type: 'pain_report', id: 'pr1', date: '2026-11-09', workoutId: 'w1' }
		}
	];
	snapshot.records.decisions = [
		{
			date: '2026-11-03',
			kind: 'deload',
			decider: 'rules',
			what: 'Lighter week 4',
			why: 'Three hard weeks in a row',
			source: { type: 'decision', id: 'd1', date: '2026-11-03' }
		}
	];
	snapshot.records.proposals = [
		proposal('proposed', 'p-wait'),
		proposal('rejected', 'p-no'),
		proposal('applied', 'p-yes')
	];
	snapshot.records.recoveryNotes = [
		{ date: '2026-11-09', text: 'slept 5 h', source: { type: 'date', id: '2026-11-09' } }
	];
	snapshot.records.threadSummaries = [
		{ date: '2026-11-07', text: 'We talked about my knee', source: { type: 'note', id: 'n1' } }
	];
	snapshot.records.analyses = [
		{ date: '2026-11-06', text: 'Squat moved well', source: { type: 'note', id: 'n2' } }
	];
	return snapshot;
}

describe('knowsView', () => {
	it('lists nothing for an owner the coach knows nothing about: the empty page', () => {
		expect(knowsView(empty())).toEqual({ asOf: '2026-11-10', items: [] });
	});

	it('is one list in the sections’ order, each item keeping its kind', () => {
		const { items } = knowsView(full());
		expect(items.map((i) => i.key)).toEqual([
			'goals',
			'program',
			'trends',
			'preferences',
			'equipment',
			'injuries',
			'injuries',
			'pain',
			'decisions',
			'rejected'
		]);
		expect(items.map((i) => i.title)).toEqual([
			'Run a marathon',
			'Marathon block',
			'3 to 4 sessions a week (+33.3%)',
			'Dislikes Bulgarian split squats',
			'Barbell, Kettlebells (home)',
			'Knee',
			'Avoid Jump lunges',
			'Back squat · Knee',
			'Lighter week 4',
			'Proposal p-no'
		]);
	});

	it('offers Forget on what the coach picked up and never on what Profile holds', () => {
		const forget = Object.fromEntries(
			knowsView(full()).items.map((i) => [i.title, i.forget] as const)
		);
		expect(forget).toEqual({
			'Run a marathon': null,
			'Marathon block': null,
			'3 to 4 sessions a week (+33.3%)': null,
			'Dislikes Bulgarian split squats': null,
			'Barbell, Kettlebells (home)': null,
			Knee: null,
			'Avoid Jump lunges': null,
			'Back squat · Knee': { type: 'pain_report', id: 'pr1' },
			'Lighter week 4': { type: 'decision', id: 'd1' },
			'Proposal p-no': { type: 'proposal', id: 'p-no' }
		});
	});

	it('forgets a coach’s own decision by its note', () => {
		const snapshot = full();
		snapshot.records.decisions = [
			{
				date: '2026-11-03',
				kind: 'preference_update',
				decider: 'coach',
				what: 'No more split squats',
				why: 'You said so',
				source: { type: 'note', id: 'n7', date: '2026-11-03' }
			}
		];
		expect(knowsView(snapshot).items.find((i) => i.key === 'decisions')!.forget).toEqual({
			type: 'note',
			id: 'n7'
		});
	});

	it('says where each thing came from, and dates what a day belongs to', () => {
		const from = Object.fromEntries(knowsView(full()).items.map((i) => [i.title, i.from] as const));
		expect(from).toMatchObject({
			'Run a marathon': 'Goals',
			'Marathon block': 'Your plan',
			'3 to 4 sessions a week (+33.3%)': 'Your log',
			'Dislikes Bulgarian split squats': 'Exercises',
			'Barbell, Kettlebells (home)': 'Equipment',
			Knee: 'Injuries',
			'Avoid Jump lunges': 'Injuries',
			'Back squat · Knee': 'Workout, Mon 9 Nov',
			// Programming rules decided it: it is in the plan.
			'Lighter week 4': 'Your plan, Tue 3 Nov',
			'Proposal p-no': 'Not now, Sun 8 Nov'
		});
	});

	it('names who made a decision: the owner, the coach or the plan’s rules', () => {
		const snapshot = full();
		const decision = (decider: 'owner' | 'coach' | 'rules', id: string) => ({
			date: '2025-12-30',
			kind: 'deload',
			decider,
			what: `What ${id}`,
			why: 'Because',
			source: { type: 'decision' as const, id, date: '2025-12-30' }
		});
		snapshot.records.decisions = [
			decision('owner', 'a'),
			decision('coach', 'b'),
			decision('rules', 'c')
		];
		expect(
			knowsView(snapshot)
				.items.filter((i) => i.key === 'decisions')
				.map((i) => i.from)
		).toEqual([
			'You said, Tue 30 Dec 2025',
			'Coach, Tue 30 Dec 2025',
			'Your plan, Tue 30 Dec 2025'
		]);
	});

	it('keeps each record’s own words as the detail, and the old detail wording', () => {
		const detail = Object.fromEntries(knowsView(full()).items.map((i) => [i.title, i.detail]));
		expect(detail).toMatchObject({
			'Run a marathon': 'Priority 1 · Target 2027-04-12',
			'Marathon block': 'Week 2 of 12 · Marathon base · Version 3',
			'3 to 4 sessions a week (+33.3%)': 'Going up',
			'Dislikes Bulgarian split squats': 'You said you dislike it. · From Coach',
			'Barbell, Kettlebells (home)': null,
			Knee: 'Moderate · Old meniscus',
			'Avoid Jump lunges': 'Knee injury',
			'Back squat · Knee': 'Moderate · Ended the workout',
			'Lighter week 4': 'Programming rules · Three hard weeks in a row',
			'Proposal p-no': 'Your reason: Too much volume'
		});
	});

	it('links what Profile holds to the section that changes it, and what has a screen to it', () => {
		const link = Object.fromEntries(knowsView(full()).items.map((i) => [i.title, i.link] as const));
		expect(link).toEqual({
			'Run a marathon': { href: '/profile/goals', words: 'Change it in Profile' },
			'Marathon block': { href: '/train/history/3', words: 'See it in your plan' },
			// A trend’s source is a date, which has no screen: a fact, not a way in.
			'3 to 4 sessions a week (+33.3%)': null,
			'Dislikes Bulgarian split squats': {
				href: '/profile/exercises',
				words: 'Change it in Profile'
			},
			'Barbell, Kettlebells (home)': { href: '/profile/equipment', words: 'Change it in Profile' },
			Knee: { href: '/profile/injuries', words: 'Change it in Profile' },
			'Avoid Jump lunges': { href: '/profile/injuries', words: 'Change it in Profile' },
			'Back squat · Knee': { href: '/progress/workouts/w1', words: 'See the workout' },
			// A decision has no screen of its own.
			'Lighter week 4': null,
			'Proposal p-no': { href: '/coach/proposals/p-no', words: 'See the proposal' }
		});
	});

	it('links a trend to where it comes from when its source has a screen', () => {
		const snapshot = full();
		snapshot.profile.trends = [
			{
				subject: 'Weight',
				direction: 'down',
				summary: 'Down 1.2 kg in four weeks',
				source: { type: 'weight', id: 'w9' }
			}
		];
		expect(knowsView(snapshot).items.find((i) => i.key === 'trends')!.link).toEqual({
			href: '/progress?view=weight',
			words: 'See where it comes from'
		});
	});

	it('lists only turned-down proposals, with the owner’s reason, each opening its page', () => {
		const rejected = knowsView(full()).items.filter((i) => i.key === 'rejected');
		expect(rejected).toEqual([
			{
				key: 'rejected',
				title: 'Proposal p-no',
				from: 'Not now, Sun 8 Nov',
				detail: 'Your reason: Too much volume',
				link: { href: '/coach/proposals/p-no', words: 'See the proposal' },
				forget: { type: 'proposal', id: 'p-no' }
			}
		]);
	});

	it('never shows a conversation: no thread summary, analysis or recovery note reaches the view', () => {
		const text = JSON.stringify(knowsView(full()));
		for (const hidden of ['We talked about my knee', 'Squat moved well', 'slept 5 h'])
			expect(text).not.toContain(hidden);
		// Only the record half's pain, decisions and rejected proposals: none of them leaks in empty.
		const recordsOnly = empty();
		recordsOnly.records = full().records;
		recordsOnly.records.painReports = [];
		recordsOnly.records.decisions = [];
		recordsOnly.records.proposals = [proposal('proposed', 'p-wait')];
		expect(knowsView(recordsOnly).items).toEqual([]);
	});
});
