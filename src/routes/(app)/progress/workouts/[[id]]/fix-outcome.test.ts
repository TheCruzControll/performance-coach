import type { ActionResult } from '$app/forms';
import { describe, expect, it } from 'vitest';
import { fixOutcome, NOT_SAVED } from './fix-outcome.ts';

const success = (data: Record<string, unknown>): ActionResult => ({
	type: 'success',
	status: 200,
	location: '/',
	data
});

describe('fixOutcome', () => {
	it('counts only a success as saved, and reads whether the set changed', () => {
		expect(fixOutcome(success({ fixed: 'a', changed: true }))).toEqual({
			kind: 'saved',
			changed: true
		});
		expect(fixOutcome(success({ fixed: 'a', changed: false }))).toEqual({
			kind: 'saved',
			changed: false
		});
	});

	it('does not count the guard’s redirect (no session, a recovery session) as saved', () => {
		const redirect: ActionResult = { type: 'redirect', status: 303, location: '/?next=%2Fx' };
		expect(fixOutcome(redirect)).toEqual({ kind: 'redirect' });
	});

	it('shows a failure as the first field error, else its message', () => {
		const errors: ActionResult = {
			type: 'failure',
			status: 400,
			location: '/',
			data: { errors: { 'values.reps': 'Reps must be 1 or more.' } }
		};
		expect(fixOutcome(errors)).toEqual({ kind: 'refused', message: 'Reps must be 1 or more.' });
		const gone: ActionResult = {
			type: 'failure',
			status: 404,
			location: '/',
			data: { message: 'That set is gone.' }
		};
		expect(fixOutcome(gone)).toEqual({ kind: 'refused', message: 'That set is gone.' });
	});

	it('shows a server error as not saved, never as saved and never as the connection', () => {
		const error: ActionResult = { type: 'error', error: { status: 500, message: 'boom' } };
		expect(fixOutcome(error)).toEqual({ kind: 'refused', message: NOT_SAVED });
	});
});
