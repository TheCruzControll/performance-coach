import { describe, expect, it } from 'vitest';
import {
	clearHold,
	heldSeconds,
	HOLD_KEY,
	holdIsOf,
	readHold,
	writeHold,
	type Hold
} from './hold.ts';

/** sessionStorage, as a Map. */
function memoryStorage(entries: Record<string, string> = {}) {
	const map = new Map(Object.entries(entries));
	return {
		map,
		getItem: (key: string) => map.get(key) ?? null,
		setItem: (key: string, value: string) => void map.set(key, String(value)),
		removeItem: (key: string) => void map.delete(key)
	};
}

/** Storage that refuses everything, as a blocked or full one does. */
const refusing = {
	getItem: (): string | null => {
		throw new DOMException('denied', 'SecurityError');
	},
	setItem: () => {
		throw new DOMException('full', 'QuotaExceededError');
	},
	removeItem: () => {
		throw new DOMException('denied', 'SecurityError');
	}
};

const HOLD: Hold = {
	workoutId: '00000000-0000-4000-8000-0000000000b1',
	position: 5,
	setIndex: 2,
	startedAt: 1_765_000_000_000
};

describe('the hold this tab keeps (8.2)', () => {
	it('keeps a hold under its versioned key and reads it back after a reload', () => {
		const storage = memoryStorage();
		writeHold(HOLD, storage);
		expect(JSON.parse(storage.map.get(HOLD_KEY)!)).toEqual(HOLD);
		expect(HOLD_KEY).toBe('pc:workout-hold:v1');
		expect(readHold(storage)).toEqual(HOLD);
	});

	it('reads nothing once cleared, or with none kept', () => {
		const storage = memoryStorage();
		expect(readHold(storage)).toBeNull();
		writeHold(HOLD, storage);
		clearHold(storage);
		expect(readHold(storage)).toBeNull();
		expect(storage.map.size).toBe(0);
	});

	it('reads only a hold: anything malformed is none, and extra fields are dropped', () => {
		for (const raw of [
			'not json',
			'null',
			'[]',
			JSON.stringify({ ...HOLD, workoutId: 7 }),
			JSON.stringify({ ...HOLD, position: 1.5 }),
			JSON.stringify({ ...HOLD, setIndex: '2' }),
			JSON.stringify({ ...HOLD, startedAt: null })
		])
			expect(readHold(memoryStorage({ [HOLD_KEY]: raw })), raw).toBeNull();
		expect(readHold(memoryStorage({ [HOLD_KEY]: JSON.stringify({ ...HOLD, more: 1 }) }))).toEqual(
			HOLD
		);
	});

	it('never throws where storage refuses, or where there is none', () => {
		expect(readHold(refusing)).toBeNull();
		expect(() => writeHold(HOLD, refusing)).not.toThrow();
		expect(() => clearHold(refusing)).not.toThrow();
		expect(readHold(null)).toBeNull();
		expect(() => writeHold(HOLD, null)).not.toThrow();
		expect(() => clearHold(null)).not.toThrow();
	});

	it('is of its own set alone: another workout, exercise or set ignores it', () => {
		const place = { position: 5, setIndex: 2 };
		expect(holdIsOf(HOLD, HOLD.workoutId, place)).toBe(true);
		expect(holdIsOf(HOLD, '00000000-0000-4000-8000-0000000000b2', place)).toBe(false);
		expect(holdIsOf(HOLD, HOLD.workoutId, { ...place, position: 4 })).toBe(false);
		expect(holdIsOf(HOLD, HOLD.workoutId, { ...place, setIndex: 3 })).toBe(false);
	});
});

describe('heldSeconds (8.2)', () => {
	it('logs the whole seconds held, never rounded up', () => {
		expect(heldSeconds(0, 28_000)).toBe(28);
		expect(heldSeconds(0, 28_999)).toBe(28);
		expect(heldSeconds(0, 72_400)).toBe(72);
	});

	it('logs at least one second: a Stop at once, or a start the clock puts ahead', () => {
		expect(heldSeconds(0, 0)).toBe(1);
		expect(heldSeconds(0, 999)).toBe(1);
		expect(heldSeconds(5_000, 0)).toBe(1);
	});
});
