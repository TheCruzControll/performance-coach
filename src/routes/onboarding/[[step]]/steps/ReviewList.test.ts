/**
 * Onboarding's review as the server renders it (Paper, 2 · First run, "Review" and "Something
 * missing"): a link per answer, its word in the lead column and a chevron at its end, each opening
 * its step (and its question) to come back here; Not told last, in secondary. What Start coaching
 * needs and is missing is its row's red line in the button's words, still a link with its chevron,
 * and not an alert.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { onboardingSteps, type OnboardingStep } from '#lib/domain/profile/onboarding.ts';
import type { Goal, TrainingProfile } from '#lib/domain/profile/types.ts';
import { reviewGaps } from '../../questions';
import ReviewList from './ReviewList.svelte';

const at = new Date('2026-11-01T08:00:00Z');

/** A training profile with nothing told. */
const blank = (): TrainingProfile => ({
	profile: {
		name: '',
		weightUnit: 'kg',
		distanceUnit: 'km',
		timeZone: 'UTC',
		birthYear: null,
		nutritionPhase: null,
		targetWeight: null,
		targetDate: null,
		baselinesUnknown: false,
		onboarding: { current: null, completed: [], skipped: [], completedAt: null },
		updatedAt: at
	},
	bodyWeight: [],
	goals: [],
	experience: [],
	baselines: [],
	running: null,
	muayThai: null,
	equipment: null,
	injuries: [],
	exercises: [],
	schedule: {
		daysPerWeek: null,
		availableDays: [],
		preferredTimes: [],
		sessionMinutes: null,
		constraints: null,
		commitments: [],
		updatedAt: null
	}
});

const draw = (profile: TrainingProfile, steps: OnboardingStep[], errors = {}) =>
	render(ReviewList, { props: { profile, steps, gaps: reviewGaps(profile, errors) } }).body;

const text = (markup: string) =>
	markup
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/&nbsp;|\s+/g, ' ')
		.trim();

/** Each row in order: its link's attributes, its lead, its words, and whether it has a chevron. */
const rows = (html: string) =>
	[...html.matchAll(/<a ([^>]*\bclass="row\b[^"]*"[^>]*)>([\s\S]*?)<\/a>/g)].map(
		([, attrs, inner]) => ({
			attrs: attrs!,
			testid: /data-testid="([^"]+)"/.exec(attrs!)?.[1],
			href: /href="([^"]+)"/.exec(attrs!)?.[1]?.replaceAll('&amp;', '&'),
			lead: /<span class="lead[^"]*">([^<]*)<\/span>/.exec(inner!)?.[1],
			words: text(inner!.replace(/<span class="lead[^"]*">[^<]*<\/span>/, '')),
			chevron: inner!.includes('chevron-right')
		})
	);

/** The journey's answers: a fight and a marathon, every 1RM blank, the week of four days. */
function journey(): TrainingProfile {
	const p = blank();
	p.profile.name = 'Niko';
	p.profile.baselinesUnknown = true;
	p.goals = [
		{ id: 'a', title: 'First Muay Thai fight', priority: 1 } as Goal,
		{ id: 'b', title: 'Valencia marathon', priority: 2 } as Goal
	];
	p.running = {
		unit: 'km',
		weeklyDistance: null,
		runsPerWeek: null,
		longestRun: null,
		easyPaceSeconds: 345,
		races: [],
		notes: null,
		updatedAt: at
	};
	p.muayThai = {
		sessionsPerWeek: 3,
		sparringPerWeek: null,
		fights: null,
		notes: null,
		updatedAt: at
	};
	p.schedule = { ...p.schedule, daysPerWeek: 4, sessionMinutes: 60 };
	return p;
}

describe('ReviewList', () => {
	it('is a link per answer, its word in the lead column, each opening its step to come back', () => {
		const html = draw(journey(), onboardingSteps(['muay_thai', 'distance_running']));
		expect(rows(html).map(({ testid, lead, words, href }) => [testid, lead, words, href])).toEqual([
			[
				'review-goals',
				'Goals',
				'First Muay Thai fight, then Valencia marathon',
				'/onboarding/goals?then=review'
			],
			['review-schedule', 'Week', 'Four days, about an hour', '/onboarding/schedule?then=review'],
			['review-welcome', 'Name', 'Niko · kg, km', '/onboarding?then=review'],
			['review-strength', 'Lifts', 'Week one finds them', '/onboarding/strength?then=review'],
			['review-running', 'Running', 'Easy 5:45/km', '/onboarding/specifics?then=review&q=running'],
			[
				'review-muay-thai',
				'Muay Thai',
				'3 sessions a week',
				'/onboarding/specifics?then=review&q=muay-thai'
			],
			[
				'review-not-told',
				'Not told',
				'Where you train, injuries, favourites, body weight',
				'/onboarding/equipment?then=review'
			]
		]);
		for (const row of rows(html)) {
			expect(row.chevron, row.testid).toBe(true);
			expect(row.attrs, row.testid).not.toContain('data-danger');
		}
		// Not told in secondary, the answers at full contrast.
		expect(
			rows(html)
				.filter((r) => r.attrs.includes('data-muted'))
				.map((r) => r.testid)
		).toEqual(['review-not-told']);
		// The lede says it all is there: nothing is missing, so no red line.
		expect(html).not.toContain('role="alert"');
	});

	it('draws what Start coaching needs as its row’s red line, a link still, with its chevron', () => {
		const p = blank();
		p.profile.name = 'Niko';
		const html = draw(p, onboardingSteps([]));
		const [goals, week] = rows(html);
		expect(goals).toMatchObject({
			testid: 'review-goals',
			lead: 'Goals',
			words: 'Add a goal',
			href: '/onboarding/goals?then=review',
			chevron: true
		});
		expect(week).toMatchObject({
			testid: 'review-schedule',
			lead: 'Week',
			words: 'Pick your days',
			href: '/onboarding/schedule?then=review&q=days',
			chevron: true
		});
		for (const row of [goals!, week!]) expect(row.attrs).toContain('data-danger');
		// Not an alert, and not a field: the button says it, and takes the focus when refused.
		expect(html).not.toContain('role="alert"');
		expect(html).not.toContain('aria-invalid');
	});

	it('turns an answered week red once Start coaching is refused for it', () => {
		const html = draw(journey(), onboardingSteps(['muay_thai', 'distance_running']), {
			schedule: 'Tell your coach how many days you can train'
		});
		const week = rows(html).find((r) => r.testid === 'review-schedule')!;
		expect(week).toMatchObject({ words: 'Pick your days', chevron: true });
		expect(week.attrs).toContain('data-danger');
		expect(rows(html).find((r) => r.testid === 'review-goals')!.attrs).not.toContain('data-danger');
	});
});
