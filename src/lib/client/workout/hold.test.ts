import { describe, expect, it } from 'vitest';
import { LOG_LIMITS } from '#lib/domain/training/schemas.ts';
import {
	clearHold,
	heldSeconds,
	HOLD_KEY,
	HOLD_MAX_SECONDS,
	HOLD_STOP_AFTER_MS,
	holdIsOf,
	readHold,
	stopTooSoon,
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
	exerciseId: '00000000-0000-4000-8000-0000000000e5',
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
			JSON.stringify({ ...HOLD, exerciseId: 5 }),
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

	it('reads a hold kept before it named its exercise as none: the set is to Start again', () => {
		// JSON leaves an undefined field out: the shape v2/10f's first build kept.
		const before = JSON.stringify({ ...HOLD, exerciseId: undefined });
		expect(Object.keys(JSON.parse(before) as object)).not.toContain('exerciseId');
		expect(readHold(memoryStorage({ [HOLD_KEY]: before }))).toBeNull();
	});

	it('is of its own set alone: another workout, exercise or set ignores it', () => {
		const place = { position: 5, exerciseId: HOLD.exerciseId, setIndex: 2 };
		expect(holdIsOf(HOLD, HOLD.workoutId, place)).toBe(true);
		expect(holdIsOf(HOLD, '00000000-0000-4000-8000-0000000000b2', place)).toBe(false);
		expect(holdIsOf(HOLD, HOLD.workoutId, { ...place, position: 4 })).toBe(false);
		expect(holdIsOf(HOLD, HOLD.workoutId, { ...place, setIndex: 3 })).toBe(false);
	});

	it('is of its exercise alone: another one at its place (a swap, a fresh kit) ignores it', () => {
		const other = '00000000-0000-4000-8000-0000000000e6';
		const place = { position: 5, exerciseId: other, setIndex: 2 };
		expect(holdIsOf(HOLD, HOLD.workoutId, place)).toBe(false);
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

	it('logs at most a day, the most a set logs: a hold the tab kept overnight still syncs', () => {
		expect(HOLD_MAX_SECONDS).toBe(LOG_LIMITS.seconds[1]);
		expect(heldSeconds(0, 86_400_000)).toBe(86_400);
		expect(heldSeconds(0, 86_401_000)).toBe(86_400);
		expect(heldSeconds(0, 90_000_000)).toBe(86_400);
	});
});

describe('stopTooSoon: a double tap on Start is no Stop (8.2)', () => {
	const start = 1_765_000_000_000;

	it('takes a tap within half a second of Start for the second of a double tap', () => {
		expect(HOLD_STOP_AFTER_MS).toBe(500);
		expect(stopTooSoon(start, start)).toBe(true);
		expect(stopTooSoon(start, start + 120)).toBe(true);
		expect(stopTooSoon(start, start + 499)).toBe(true);
	});

	it('takes a tap from half a second on for a Stop', () => {
		expect(stopTooSoon(start, start + 500)).toBe(false);
		expect(stopTooSoon(start, start + 28_000)).toBe(false);
	});

	it('never makes Stop wait on a clock set back behind the start', () => {
		expect(stopTooSoon(start, start - 1)).toBe(false);
		expect(stopTooSoon(start, start - 60_000)).toBe(false);
	});
});
