import { describe, expect, it } from 'vitest';
import { isForgettableId, isUuid } from './ids';

const UUID = '5b1c3a7e-9d2f-4c1a-8e3b-0a6f4d2c9b11';

describe('isForgettableId', () => {
	it('takes a number for a program’s decision, whose key is a bigint identity', () => {
		for (const id of ['1', '17', '9223372036854775807', '1234567890123456789'])
			expect(isForgettableId('decision', id), id).toBe(true);
	});

	it('refuses what a decision’s id cannot be', () => {
		const bad = ['', '0', '017', '-3', '1.5', ' 17', '17 ', '1e3', 'x', UUID, '1'.repeat(20)];
		for (const id of bad) expect(isForgettableId('decision', id), id).toBe(false);
	});

	it('takes a uuid for a pain report, a note and a proposal, and nothing else', () => {
		for (const type of ['pain_report', 'note', 'proposal']) {
			expect(isForgettableId(type, UUID), type).toBe(true);
			expect(isForgettableId(type, '17'), type).toBe(false);
			expect(isForgettableId(type, ''), type).toBe(false);
		}
		expect(isUuid(UUID)).toBe(true);
	});

	it('refuses an id that is not a string', () => {
		for (const id of [17, null, undefined, {}, new Blob([])])
			expect(isForgettableId('decision', id)).toBe(false);
		expect(isForgettableId('note', undefined)).toBe(false);
	});
});
