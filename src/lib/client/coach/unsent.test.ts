/**
 * The question a Send could not send, kept for the reload (unsent.ts): taken back once, and lost,
 * never thrown, where the session's storage refuses it or cannot even be read.
 */
import { describe, expect, it } from 'vitest';
import { keepUnsent, takeUnsent } from './unsent.ts';

/** A Storage that keeps its items in a map, or refuses every write and read. */
function storage(refuses = false): Storage {
	const items = new Map<string, string>();
	const no = () => {
		throw new DOMException('denied', 'SecurityError');
	};
	return {
		get length() {
			return items.size;
		},
		clear: () => items.clear(),
		key: (i) => [...items.keys()][i] ?? null,
		getItem: (key) => (refuses ? no() : (items.get(key) ?? null)),
		setItem: (key, value) => (refuses ? no() : void items.set(key, value)),
		removeItem: (key) => (refuses ? no() : void items.delete(key))
	};
}

describe('the question kept for the reload', () => {
	it('is taken back once', () => {
		const kept = storage();
		keepUnsent('How has my bench moved this month?', kept);
		expect(takeUnsent(kept)).toBe('How has my bench moved this month?');
		expect(takeUnsent(kept)).toBe('');
		expect(kept.length).toBe(0);
	});

	it('is none when nothing was kept', () => {
		expect(takeUnsent(storage())).toBe('');
	});

	it('is lost, not thrown, where storage refuses it', () => {
		const refused = storage(true);
		expect(() => keepUnsent('How has my bench moved this month?', refused)).not.toThrow();
		expect(takeUnsent(refused)).toBe('');
	});

	it('is lost, not thrown, where the session’s storage cannot even be read (blocked)', () => {
		const before = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
		Object.defineProperty(globalThis, 'sessionStorage', {
			configurable: true,
			get: () => {
				throw new DOMException('The operation is insecure.', 'SecurityError');
			}
		});
		try {
			expect(() => keepUnsent('How has my bench moved this month?')).not.toThrow();
			expect(takeUnsent()).toBe('');
		} finally {
			if (before) Object.defineProperty(globalThis, 'sessionStorage', before);
			else Reflect.deleteProperty(globalThis, 'sessionStorage');
		}
	});
});
