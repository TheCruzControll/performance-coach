/**
 * A block review's stored facts for the reviews route's unit tests: a snapshot, the findings it
 * holds and a view of it as `getCycleReviewView` returns one, hand-built where only a database
 * could build them. The words and rows a test reads come from the real builders over these
 * (cycleReviewData, nextCycleView), never from strings typed beside the assertion.
 */
import type { Finding } from '#lib/domain/programming/review/brief.ts';
import type { CycleReviewSnapshot } from '#lib/domain/programming/review/cycle-snapshot.ts';
import type { CycleReviewView } from '#lib/server/services/reviews/index.ts';

export const ID = '6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b';
export const SQUAT = '11111111-1111-4111-8111-111111111111';
export const CURL = '22222222-2222-4222-8222-222222222222';
export const FROM = '2026-10-26';
export const TO = '2026-11-22';

export const fig = (label: string, value: number | null, words: string) => ({
	label,
	value,
	unit: null,
	kind: 'calculated' as const,
	words
});

export function finding(
	id: string,
	label: string,
	words: string,
	parts: Partial<Finding> = {}
): Finding {
	return {
		id,
		section: id.split(':')[0] as Finding['section'],
		label,
		figures: [],
		verdict: { level: 'neutral', words },
		window: { from: FROM, to: TO, label: 'The block, 4 weeks' },
		metricId: null,
		sources: [],
		...parts
	};
}

export const FINDINGS: Finding[] = [
	finding('adherence', 'Planned against completed', '22 of 24 sessions done · On plan', {
		figures: [fig('Adherence', 91.7, '92%')],
		verdict: { level: 'good', words: '22 of 24 sessions done · On plan' }
	}),
	finding('verdicts:strength', 'Strength progression', '1 of 1 main lift progressed'),
	finding('verdicts:mileage', 'Weekly distance', 'Within normal variation'),
	finding('effectiveness:' + SQUAT, 'Back squat (main lift)', 'Progressed: up 7.5 kg'),
	finding('effectiveness:' + CURL, 'Curl', 'Held: 0 kg change over 6 sessions. Stalled'),
	finding('fatigue:load', 'Training load', 'Within normal variation'),
	finding('fatigue:acwr', 'Acute:chronic load', 'Within the typical range'),
	finding('recovery:sleep', 'Sleep', 'Enough'),
	finding('fatigue', 'Accumulated fatigue', 'RPE crept up by 1', {
		verdict: { level: 'watch', words: 'RPE crept up by 1' }
	}),
	finding('fatigue:deload', 'Deload need', 'A deload is worth considering'),
	finding('volume:sets:quads', 'Quads hard sets', 'Within range in 2 of 2 weeks', {
		figures: [fig('Achieved', 24, '24 sets'), fig('Planned', 24, '24 sets')]
	}),
	finding('goals:g1:strength', 'Squat 140 kg', '12.5 kg to go'),
	finding('adherence:week:1', 'Week 1', '6 of 6 sessions done')
];

export const SNAPSHOT = {
	version: 1,
	block: { lineage: 'l', name: 'Base', phase: 'accumulation', from: FROM, to: TO, weeks: 4 },
	computedOn: '2026-11-23',
	timeZone: 'America/Los_Angeles',
	analyticsVersion: 1,
	inputsDigest: '0123456789abcdef',
	adherence: {
		...{ planned: 24, completed: 22, skipped: 1, missed: 1, pct: 91.7 },
		verdictsWithheld: false,
		weeks: [],
		oftenMissed: []
	},
	goals: [],
	effectiveness: [
		{
			...{ exercise: SQUAT, main: true, verdict: 'progressed', exposures: 8 },
			...{ firstKg: 120, lastKg: 127.5, stalled: false }
		},
		{
			...{ exercise: CURL, main: false, verdict: 'held', exposures: 6 },
			...{ firstKg: 30, lastKg: 30, stalled: true }
		}
	],
	volume: [
		{ weekStartsOn: FROM, group: 'quads', planned: 12, achieved: 10, target: [10, 20] },
		{ weekStartsOn: '2026-11-02', group: 'quads', planned: 12, achieved: 14, target: [10, 20] }
	],
	fatigue: { level: 'watch', reasons: ['RPE crept up by 1'], deloadPlanned: false },
	deloadNeed: { verdict: 'consider', reasons: ['Fatigue is watch: 1 signal'] },
	previous: null,
	next: null,
	brief: {
		kind: 'cycle',
		from: FROM,
		to: TO,
		summary: 'Base: 22 of 24 sessions done.',
		findings: FINDINGS
	}
} as unknown as CycleReviewSnapshot;

export function view(parts: Partial<CycleReviewView> = {}): CycleReviewView {
	return {
		review: { id: ID, summary: 'Base: 22 of 24 sessions done.' },
		legacy: false,
		snapshot: SNAPSHOT,
		sections: [],
		proposal: null,
		decision: { state: 'none' },
		stale: false,
		laterChanges: 0,
		analyticsOutdated: false,
		writeUp: { state: 'none' },
		previews: [],
		firstActivity: FROM,
		progression: {
			lifts: [
				{
					exercise: SQUAT,
					points: [
						{ on: FROM, kg: 120 },
						{ on: '2026-11-19', kg: 127.5 }
					]
				},
				{ exercise: CURL, points: [{ on: '2026-10-28', kg: 30 }] }
			],
			distance: [
				{ weekStartsOn: FROM, metres: 16093.44 },
				{ weekStartsOn: '2026-11-02', metres: 0 },
				{ weekStartsOn: '2026-11-09', metres: 8046.72 },
				{ weekStartsOn: '2026-11-16', metres: 32186.88 }
			],
			units: { weight: 'lb', distance: 'mi' }
		},
		...parts
	} as unknown as CycleReviewView;
}

/**
 * The next block's preview (a Build block starting the Monday after this one, with a bench-style
 * swap of Curl for Cable curl): what a view holds while the next block is still to decide.
 */
export const PREVIEW = {
	start: 'next_monday',
	fingerprint: 'fp-next-monday',
	dates: {
		bridge: null,
		block: { startsOn: '2026-11-23', endsOn: '2026-12-20', weeks: 4, outline: null },
		shifted: [],
		lostWeeks: 0,
		firstPlannedDay: '2026-11-23'
	},
	block: {
		phase: 'intensification',
		name: 'Build',
		startsOn: '2026-11-23',
		endsOn: '2026-12-20',
		outline: false,
		goalRefs: [],
		progression: {},
		weeks: ['2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14'].map((startsOn) => ({
			kind: 'build',
			startsOn,
			endsOn: `${startsOn.slice(0, 8)}${String(Number(startsOn.slice(8)) + 6).padStart(2, '0')}`,
			targets: {},
			sessions: []
		}))
	},
	decisions: [
		{
			kind: 'exercise_rotated',
			ruleKey: 'carryover.rotated',
			summary: 'Cable curl instead of Curl',
			why: 'Curl has had its run in the arm slot, so Cable curl takes it.',
			decidedBy: 'rules',
			refs: ['blocks.0'],
			evidence: { previous: 'Curl', exercise: 'Cable curl' }
		}
	],
	significantChanges: []
} as unknown as CycleReviewView['previews'][number];

const decision = (kind: string, summary: string, why: string, ruleKey = `rules.${kind}`) => ({
	kind,
	ruleKey,
	summary,
	why,
	decidedBy: 'rules',
	refs: ['blocks.0'],
	evidence: {}
});

/**
 * PREVIEW as a whole preview is: week 1 with sessions on its Monday and Wednesday, the last of its
 * four weeks a deload, three significant changes (the swap, a lift's step, the deload), and two
 * starting loads, one estimated.
 */
export const PLANNED = {
	...PREVIEW,
	block: {
		...PREVIEW.block,
		weeks: PREVIEW.block.weeks.map((w, i) => ({
			...w,
			kind: i === 3 ? 'deload' : 'build',
			sessions:
				i === 0
					? [
							{ date: '2026-11-23', title: 'Lower body', type: 'strength', estMinutes: 60 },
							{ date: '2026-11-25', title: 'Easy run', type: 'easy_run', estMinutes: 40 }
						]
					: []
		}))
	},
	decisions: [
		...PREVIEW.decisions,
		decision(
			'load_basis',
			'Back squat: your estimated 1RM of 140 kg',
			'It starts at 75 % for sets of 5.',
			'loads.estimated'
		),
		decision(
			'load_basis',
			'Deadlift: your measured 1RM of 180 kg',
			'It starts at 70 % for sets of 5.',
			'loads.measured'
		),
		decision('deload_scheduled', 'Deload in week 4', 'Week 4 is a deload.'),
		decision('progression', 'Back squat: +2.5 kg', 'You progressed, so it steps up.')
	],
	significantChanges: [
		{ kind: 'swap', subject: 'Curl', from: 'Curl', to: 'Cable curl', decision: 0 },
		{ kind: 'progression', subject: 'Back squat', from: null, to: null, decision: 4 },
		{ kind: 'deload', subject: 'Build', from: null, to: 4, decision: 3 }
	]
} as unknown as CycleReviewView['previews'][number];
