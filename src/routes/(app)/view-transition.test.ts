import { describe, expect, it } from 'vitest';
import { skippedTransition } from './view-transition.ts';

describe('skippedTransition', () => {
	it('is true when the browser skipped the cross-fade: overtaken, timed out or resized', () => {
		expect(skippedTransition(new DOMException('Transition was skipped', 'AbortError'))).toBe(true);
		expect(
			skippedTransition(
				new DOMException('Transition was aborted because of timeout in DOM update', 'TimeoutError')
			)
		).toBe(true);
		expect(
			skippedTransition(
				new DOMException('Transition was aborted because of invalid state', 'InvalidStateError')
			)
		).toBe(true);
	});

	it('is false for any other failure, so it is still reported', () => {
		expect(skippedTransition(new DOMException('Not supported', 'NotSupportedError'))).toBe(false);
		expect(skippedTransition(new DOMException('No name'))).toBe(false);
		const named = new Error('Transition was aborted because of timeout in DOM update');
		named.name = 'TimeoutError';
		expect(skippedTransition(named)).toBe(false);
		expect(skippedTransition(new TypeError('update is not a function'))).toBe(false);
		expect(skippedTransition('TimeoutError')).toBe(false);
		expect(skippedTransition({ name: 'AbortError' })).toBe(false);
		expect(skippedTransition(undefined)).toBe(false);
		expect(skippedTransition(null)).toBe(false);
	});
});
