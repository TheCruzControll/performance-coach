/**
 * A section form posts what it is told to: the value being edited, or, for onboarding's Back and
 * Finish later, a copy with part of the step as stored, which is posted as it is while the value
 * on screen stays as the owner left it.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const save = vi.hoisted(() => vi.fn());
vi.mock('./profile-form', () => ({ save, focusFirstError: vi.fn() }));

const { SectionForm } = await import('./section-form.svelte.ts');

interface Week {
	availableDays: string[];
	daysPerWeek: number;
}

beforeEach(() => {
	save.mockReset();
	save.mockResolvedValue({ ok: true, errors: {} });
});

describe('SectionForm.submit', () => {
	it('posts the value being edited, as it stands', async () => {
		const form = new SectionForm<Week>({ availableDays: ['mon'], daysPerWeek: 1 }, 'schedule');
		await form.submit('?/save', { then: 'stay' });
		expect(save).toHaveBeenCalledWith(
			'?/save',
			{ availableDays: ['mon'], daysPerWeek: 1 },
			'schedule',
			{ then: 'stay' }
		);
	});

	it('posts a value it is given in its place, leaving the value on screen as it is', async () => {
		const form = new SectionForm<Week>(
			{ availableDays: [], daysPerWeek: 5 },
			'schedule',
			(week) => ({ ...week, posted: true })
		);
		const stored = { availableDays: ['mon', 'tue', 'wed', 'thu', 'fri'], daysPerWeek: 5 };
		const outcome = await form.submit('?/save', { then: 'later' }, { quiet: true, value: stored });
		expect(outcome.ok).toBe(true);
		// Through the same payload, as a copy: changing the copy afterwards changes nothing sent.
		expect(save).toHaveBeenCalledWith('?/save', { ...stored, posted: true }, 'schedule', {
			then: 'later'
		});
		expect(save.mock.calls[0]![1]).not.toBe(stored);
		expect(form.value).toEqual({ availableDays: [], daysPerWeek: 5 });
	});
});
