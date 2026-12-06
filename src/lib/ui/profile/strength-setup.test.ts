/**
 * Onboarding's strength question: a main lift whose sheet closes leaves the draft only when this
 * step added it for its row and it was left without an answer. A lift that was saved stays, its
 * numbers cleared or not, so the next save refuses it on its row instead of setting the stored
 * lift aside.
 */
import { describe, expect, it } from 'vitest';
import type { StrengthBaseline } from '#lib/domain/profile/types.ts';
import { liftDraft, newLift, type LiftDraft } from './strength';
import { leavesOnClose } from './strength-setup';

const saved: StrengthBaseline = {
	id: '3f0c2b1e-6a4d-4c1e-9a52-1d9e6b0f7a11',
	lift: 'back_squat',
	customLabel: null,
	kind: 'measured',
	source: 'tested',
	value: 140,
	unit: 'kg',
	achievedOn: null,
	setWeight: null,
	setReps: null,
	setRpe: null,
	method: null,
	confidence: null,
	notes: null,
	recordedAt: new Date('2026-11-01T08:00:00Z')
};

describe('leavesOnClose', () => {
	it('lets a lift the step added go when it was left without an answer', () => {
		const added = newLift('deadlift', 'kg');
		expect(leavesOnClose(added, [added.key])).toBe(true);
		// Half told: a source and no number is still no answer.
		expect(leavesOnClose({ ...added, source: 'tested' }, [added.key])).toBe(true);
	});

	it('keeps a lift the step added once it has an answer', () => {
		const added: LiftDraft = { ...newLift('deadlift', 'kg'), source: 'tested', value: 180 };
		expect(leavesOnClose(added, [added.key])).toBe(false);
	});

	it('keeps a saved lift whose numbers were cleared: the save refuses it, it is not set aside', () => {
		const cleared: LiftDraft = { ...liftDraft(saved), value: null };
		expect(leavesOnClose(cleared, [])).toBe(false);
		expect(leavesOnClose(liftDraft(saved), [])).toBe(false);
		// Even beside lifts the step did add.
		expect(leavesOnClose(cleared, [newLift('bench_press', 'kg').key])).toBe(false);
	});
});
