import { describe, expect, it } from 'vitest';
import { syncWords } from './sync-words';

describe('syncWords', () => {
	it('says every status in words, with an icon', () => {
		expect(
			[
				{ state: 'synced' },
				{ state: 'saving', pending: 2 },
				{ state: 'offline', pending: 3 },
				{ state: 'offline', pending: 0 },
				{ state: 'unreachable', waiting: 2 },
				{ state: 'retrying', seconds: 4, pending: 1 },
				{ state: 'retrying', seconds: 0, pending: 1 },
				{ state: 'attention', count: 1 },
				{ state: 'attention', count: 2 },
				{ state: 'signed-out', waiting: 2 },
				{ state: 'passkey', waiting: 2 }
			].map((status) => {
				const { icon, text } = syncWords(status as never);
				return `${icon}: ${text}`;
			})
		).toEqual([
			'check: Saved',
			'refresh: Saving',
			'wifi-off: Offline, 3 waiting',
			'wifi-off: Offline',
			'wifi-off: Can’t connect, 2 waiting',
			'clock: Retrying in 4 s',
			'clock: Retrying in 1 s',
			'alert: 1 needs attention',
			'alert: 2 need attention',
			'lock: Sign in to sync',
			'passkey: Add a passkey to sync'
		]);
	});

	it('says only Saved quietly, with no pill, and never an alert quietly', () => {
		const statuses = [
			{ state: 'synced' },
			{ state: 'saving', pending: 2 },
			{ state: 'offline', pending: 3 },
			{ state: 'unreachable', waiting: 2 },
			{ state: 'retrying', seconds: 4, pending: 1 },
			{ state: 'attention', count: 1 },
			{ state: 'signed-out', waiting: 2 },
			{ state: 'passkey', waiting: 2 }
		] as const;
		// No other words carry the flag at all.
		const quiet = statuses.map((status) => syncWords(status)).filter((words) => 'quiet' in words);
		expect(quiet).toEqual([{ icon: 'check', text: 'Saved', alert: false, quiet: true }]);
	});

	it('says no count past 999, so the longest words stay the reserved ones', () => {
		expect(
			[999, 1000, 25_000].map((n) => [
				syncWords({ state: 'offline', pending: n }).text,
				syncWords({ state: 'attention', count: n }).text,
				syncWords({ state: 'unreachable', waiting: n }).text
			])
		).toEqual([
			['Offline, 999 waiting', '999 need attention', 'Can’t connect, 999 waiting'],
			['Offline, 999+ waiting', '999+ need attention', 'Can’t connect, 999+ waiting'],
			['Offline, 999+ waiting', '999+ need attention', 'Can’t connect, 999+ waiting']
		]);
	});

	it('says the signed-out words with no count: the sheet says what waits', () => {
		expect([0, 2, 1000].map((waiting) => syncWords({ state: 'signed-out', waiting }).text)).toEqual(
			['Sign in to sync', 'Sign in to sync', 'Sign in to sync']
		);
	});

	it('is an alert for exactly attention, signed-out and passkey', () => {
		const alerts = (
			[
				{ state: 'synced' },
				{ state: 'saving', pending: 2 },
				{ state: 'offline', pending: 3 },
				{ state: 'unreachable', waiting: 2 },
				{ state: 'retrying', seconds: 4, pending: 1 },
				{ state: 'attention', count: 1 },
				{ state: 'signed-out', waiting: 2 },
				{ state: 'passkey', waiting: 2 }
			] as const
		).map((status) => [status.state, syncWords(status).alert]);
		expect(alerts.filter(([, alert]) => alert).map(([state]) => state)).toEqual([
			'attention',
			'signed-out',
			'passkey'
		]);
	});
});
