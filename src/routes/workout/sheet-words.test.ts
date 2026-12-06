import { describe, expect, it } from 'vitest';
import type { OutboxStatus } from '#lib/client/workout/outbox-rules.ts';
import { clockLine } from './sheet-words.ts';

describe('clockLine (A9: the line under the clock sheet’s title)', () => {
	it('says the time and that everything is saved once synced', () => {
		expect(clockLine('12:40', false, { state: 'synced' })).toBe(
			'12:40 on the clock · everything saved'
		);
	});

	it('says paused after the time', () => {
		expect(clockLine('0:42', true, { state: 'offline', pending: 2 })).toBe(
			'0:42 on the clock, paused · saved on this device'
		);
	});

	it('words each sync state that is not the quiet one', () => {
		const states: [OutboxStatus, string][] = [
			[{ state: 'attention', count: 1 }, 'a change needs a look'],
			[{ state: 'signed-out', waiting: 3 }, 'sign in to sync'],
			[{ state: 'passkey', waiting: 1 }, 'finish adding your passkey'],
			[{ state: 'saving', pending: 1 }, 'saved on this device'],
			[{ state: 'offline', pending: 1 }, 'saved on this device'],
			[{ state: 'unreachable', waiting: 1 }, 'saved on this device'],
			[{ state: 'retrying', seconds: 4, pending: 1 }, 'saved on this device']
		];
		for (const [status, words] of states) {
			expect(clockLine('1:05', false, status)).toBe(`1:05 on the clock · ${words}`);
		}
	});

	it('leaves the saved part out while the sync status has not loaded', () => {
		expect(clockLine('0:00', false, null)).toBe('0:00 on the clock');
		expect(clockLine('3:10', true, undefined)).toBe('3:10 on the clock, paused');
	});
});
