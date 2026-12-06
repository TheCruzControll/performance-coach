import { gzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import {
	blockPrepaint,
	clearPrepaint,
	EARLY_ROWS,
	type EarlyRows,
	PREPAINT_KEY,
	PREPAINT_SCRIPT,
	prepaintCard,
	unblockPrepaint,
	writePrepaint,
	type CardWords,
	type PrepaintStorage
} from './prepaint';
import { workoutUrl } from './reconcile';

/** localStorage, as a Map. */
function memoryStorage(entries: Record<string, string> = {}): PrepaintStorage & {
	map: Map<string, string>;
} {
	const map = new Map(Object.entries(entries));
	return {
		map,
		getItem: (key) => map.get(key) ?? null,
		setItem: (key, value) => void map.set(key, String(value)),
		removeItem: (key) => void map.delete(key)
	};
}

/** Storage that refuses everything, as a blocked or full one does. */
const refusing: PrepaintStorage = {
	getItem: () => {
		throw new DOMException('denied', 'SecurityError');
	},
	setItem: () => {
		throw new DOMException('full', 'QuotaExceededError');
	},
	removeItem: () => {
		throw new DOMException('denied', 'SecurityError');
	}
};

/** Just enough of the DOM for the inline script: elements, attributes, text, children. */
class FakeElement {
	readonly attributes = new Map<string, string>();
	readonly children: FakeElement[] = [];
	className = '';
	textContent: string | null = null;
	hidden = true;
	readonly tag: string;
	readonly namespace: string | null;
	constructor(tag: string, namespace: string | null = null) {
		this.tag = tag;
		this.namespace = namespace;
	}
	appendChild(child: FakeElement) {
		this.children.push(child);
		return child;
	}
	setAttribute(name: string, value: unknown) {
		this.attributes.set(name, String(value));
	}
	getAttribute(name: string) {
		return this.attributes.get(name) ?? null;
	}
	/** Every element below, depth first. */
	all(): FakeElement[] {
		return this.children.flatMap((child) => [child, ...child.all()]);
	}
	/** The descendants with class `name` (an element's own or an SVG's class attribute). */
	find(name: string): FakeElement[] {
		return this.all().filter((el) =>
			(el.className || el.getAttribute('class') || '').split(' ').includes(name)
		);
	}
	/** Its text and its descendants', in order. */
	text(): string {
		return (this.textContent ?? '') + this.children.map((child) => child.text()).join('');
	}
}

const SPRITE = '/_app/immutable/assets/sprite.abc.svg';

/** The page's network as the inline script sees it: every GET it starts, never answered. */
function network({ onLine = true }: { onLine?: boolean } = {}) {
	const window: { [EARLY_ROWS]?: EarlyRows } = {};
	const fetch = vi.fn((_url: string, _init: RequestInit) => new Promise<Response>(() => {}));
	return { window, navigator: { onLine }, fetch };
}

/** Runs the inline script as /workout does: its container, this storage, this URL, this network. */
function paint(
	storage: PrepaintStorage,
	{ search = '', net = network() }: { search?: string; net?: ReturnType<typeof network> } = {}
): FakeElement {
	const root = new FakeElement('div');
	root.setAttribute('data-sprite', SPRITE);
	const document = {
		currentScript: { previousElementSibling: root },
		createElement: (tag: string) => new FakeElement(tag),
		createElementNS: (namespace: string, tag: string) => new FakeElement(tag, namespace)
	};
	const run = new Function(
		'document',
		'localStorage',
		'location',
		'window',
		'navigator',
		'fetch',
		PREPAINT_SCRIPT
	);
	run(document, storage, { search }, net.window, net.navigator, net.fetch);
	return root;
}

/** Nothing shown, nothing built. */
function expectNothing(root: FakeElement) {
	expect(root.hidden).toBe(true);
	expect(root.children).toEqual([]);
}

const WORKOUT = '00000000-0000-4000-8000-0000000000a1';

const words: CardWords = {
	name: 'A1 Back squat',
	first: false,
	line: 'A1 Back squat · set 2 of 4',
	state: 'Swapped for this session, instead of Front squat',
	dashes: ['done', 'now', 'todo', 'skipped'],
	numerals: { xl: { value: '102.5', unit: 'kg' }, m: { value: '× 5', unit: 'reps' } },
	hint: 'Effort 8 · last week 100 kg × 5',
	hints: [
		'Effort 8 · last week 100 kg × 5',
		'Effort 8 · last week 100 kg × 5',
		'Last week 85 kg × 5'
	],
	history: true,
	extra: false
};

const write = (storage: PrepaintStorage, card = prepaintCard(words), rest = false) =>
	writePrepaint({ workoutId: WORKOUT, rest, card }, storage);

/** The painted elements with class `name`, by their text. */
const texts = (root: FakeElement, name: string) => root.find(name).map((el) => el.text());

describe('prepaintCard', () => {
	it('keeps what the set screen draws: its words, its dashes, its numerals and its hints', () => {
		expect(prepaintCard(words)).toEqual({
			name: 'A1 Back squat',
			first: false,
			line: 'A1 Back squat · set 2 of 4',
			state: 'Swapped for this session, instead of Front squat',
			dashes: ['done', 'now', 'todo', 'skipped'],
			xl: { value: '102.5', unit: 'kg', dash: false },
			m: { value: '× 5', unit: 'reps', word: null },
			hint: 'Effort 8 · last week 100 kg × 5',
			ghosts: ['Effort 8 · last week 100 kg × 5', 'Last week 85 kg × 5'],
			history: true,
			link: 'Something went differently'
		});
	});

	it('says which word an M row is, a weight not set yet, and an extra set’s Not now', () => {
		const card = prepaintCard({
			...words,
			numerals: {
				xl: { value: '—', unit: 'kg', dash: true },
				m: { value: 'Bodyweight', unit: null }
			},
			extra: true
		});
		expect(card.xl).toEqual({ value: '—', unit: 'kg', dash: true });
		expect(card.m).toEqual({ value: 'Bodyweight', unit: null, word: 'load' });
		expect(card.link).toBe('Not now');
		const hold = prepaintCard({
			...words,
			numerals: { xl: { value: '0:45', unit: null }, m: { value: 'Hold', unit: null } }
		});
		expect(hold.m?.word).toBe('hold');
		expect(prepaintCard({ ...words, numerals: { ...words.numerals, m: null } }).m).toBeNull();
	});
});

describe('the inline script', () => {
	it('paints the set screen the view kept, with its structure and classes, and shows it', () => {
		const storage = memoryStorage();
		write(storage);
		const root = paint(storage);

		expect(root.hidden).toBe(false);
		const [set] = root.children;
		expect(set!.tag).toBe('section');
		expect(set!.className).toBe('set');
		expect(set!.getAttribute('data-first')).toBeNull();
		expect(set!.children.map((el) => el.className)).toEqual(['room', 'block', 'action']);
		const [, block, action] = set!.children;
		expect(block!.children.map((el) => [el.tag, el.className])).toEqual([
			['h2', 'name visually-hidden'],
			['span', 'label'],
			['p', 'state'],
			['span', 'dashes'],
			['p', 'xl'],
			['p', 'm'],
			['div', 'hints']
		]);
		expect(texts(root, 'name')).toEqual(['A1 Back squat']);
		expect(texts(root, 'label')).toEqual(['A1 Back squat · set 2 of 4']);
		expect(texts(root, 'state')).toEqual(['Swapped for this session, instead of Front squat']);
		expect(root.find('dash').map((el) => el.getAttribute('data-state'))).toEqual([
			'done',
			'now',
			'todo',
			'skipped'
		]);
		expect(texts(root, 'numeral')).toEqual(['102.5', '× 5']);
		expect(texts(root, 'unit')).toEqual(['kg', 'reps']);
		// The hint over its ghosts, so the cell keeps the tallest; it reads last time, a button there.
		const hints = root.find('hints')[0]!.children;
		expect(hints.map((el) => [el.tag, el.className, el.text()])).toEqual([
			['p', 'ghost', 'Effort 8 · last week 100 kg × 5'],
			['p', 'ghost', 'Last week 85 kg × 5'],
			['span', 'hint', 'Effort 8 · last week 100 kg × 5']
		]);
		expect(action!.children.map((el) => [el.className, el.text()])).toEqual([
			['done', 'Done'],
			['link', 'Something went differently']
		]);
	});

	it('draws a weight not set yet as a blank numeral, never as one of the dashes', () => {
		const storage = memoryStorage();
		write(
			storage,
			prepaintCard({
				...words,
				numerals: { xl: { value: '—', unit: 'kg', dash: true }, m: words.numerals.m }
			})
		);
		const root = paint(storage);
		const xl = root.find('xl')[0]!.children[0]!;
		expect([xl.className, xl.text()]).toEqual(['numeral blank', '—']);
		// Only the dashes' own spans read as dashes, the class their 28 × 3 bars are drawn by.
		expect(root.find('dash')).toHaveLength(4);
		expect(root.find('dash').every((el) => el.getAttribute('data-state') !== null)).toBe(true);
	});

	it('draws an exercise’s first set with its heading, and a word M row', () => {
		const storage = memoryStorage();
		write(
			storage,
			prepaintCard({
				...words,
				first: true,
				state: null,
				history: false,
				numerals: { xl: { value: '6', unit: 'reps' }, m: { value: 'Bodyweight', unit: null } }
			})
		);
		const root = paint(storage);
		const [set] = root.children;
		expect(set!.getAttribute('data-first')).toBe('');
		expect(root.find('name')[0]!.className).toBe('name');
		expect(root.find('state')).toEqual([]);
		const m = root.find('m')[0]!;
		expect([m.className, m.getAttribute('data-word'), m.text()]).toEqual([
			'm word',
			'load',
			'Bodyweight'
		]);
		expect(root.find('hint')[0]!.tag).toBe('p');
	});

	it('draws a timed set’s filled button as Start, as its screen reads before the hold (v2/10f)', () => {
		const storage = memoryStorage();
		write(
			storage,
			prepaintCard({
				...words,
				numerals: { xl: { value: '0:45', unit: null }, m: { value: 'Hold · +10 kg', unit: null } }
			})
		);
		const root = paint(storage);
		expect(root.find('m')[0]!.getAttribute('data-word')).toBe('hold');
		expect(texts(root, 'done')).toEqual(['Start']);
		expect(texts(root, 'link')).toEqual(['Something went differently']);
	});

	it('draws the words as text, never as markup', () => {
		const storage = memoryStorage();
		const name = '<img src=x onerror="alert(1)">';
		write(storage, { ...prepaintCard(words), name });
		const root = paint(storage);
		expect(
			root
				.all()
				.find((el) => el.tag === 'h2')!
				.text()
		).toBe(name);
		expect(root.all().some((el) => el.tag === 'img')).toBe(false);
	});

	it('paints nothing without a snapshot, or once it is cleared', () => {
		expectNothing(paint(memoryStorage()));
		const storage = memoryStorage();
		write(storage);
		clearPrepaint(storage);
		expect(storage.map.has(PREPAINT_KEY)).toBe(false);
		expectNothing(paint(storage));
	});

	it('ignores another version (the card of v1, before the set screen), or another key', () => {
		const storage = memoryStorage();
		write(storage);
		const kept = JSON.parse(storage.map.get(PREPAINT_KEY)!) as Record<string, unknown>;
		expect(kept.v).toBe(2);
		expectNothing(paint(memoryStorage({ [PREPAINT_KEY]: JSON.stringify({ ...kept, v: 1 }) })));
		expectNothing(paint(memoryStorage({ [PREPAINT_KEY]: JSON.stringify({ ...kept, v: 3 }) })));
		expectNothing(paint(memoryStorage({ 'pc:workout-prepaint:v0': JSON.stringify(kept) })));
	});

	it('ignores anything malformed, all or nothing', () => {
		const storage = memoryStorage();
		write(storage);
		const kept = JSON.parse(storage.map.get(PREPAINT_KEY)!) as {
			card: Record<string, unknown> & { m: Record<string, unknown> };
		};
		const card = kept.card;
		const broken: unknown[] = [
			'{"v":2,',
			'null',
			'[]',
			{ ...kept, workoutId: 7 },
			{ ...kept, card: null },
			{ ...kept, card: { ...card, name: 42 } },
			{ ...kept, card: { ...card, line: null } },
			{ ...kept, card: { ...card, line: undefined } },
			{ ...kept, card: { ...card, state: 3 } },
			{ ...kept, card: { ...card, dashes: 'now' } },
			{ ...kept, card: { ...card, dashes: ['now', 'gone'] } },
			{ ...kept, card: { ...card, xl: null } },
			{ ...kept, card: { ...card, xl: { value: 100, unit: 'kg' } } },
			{ ...kept, card: { ...card, m: { ...card.m, unit: 5 } } },
			{ ...kept, card: { ...card, m: { value: 'Bodyweight', unit: null, word: 'bogus' } } },
			{ ...kept, card: { ...card, hint: null } },
			{ ...kept, card: { ...card, ghosts: [{}] } },
			{ ...kept, card: { ...card, ghosts: 'x' } },
			{ ...kept, card: { ...card, link: undefined } }
		];
		for (const value of broken) {
			const raw = typeof value === 'string' ? value : JSON.stringify(value);
			expectNothing(paint(memoryStorage({ [PREPAINT_KEY]: raw })));
		}
	});

	it('paints nothing while a workout starts (?start or ?new)', () => {
		const storage = memoryStorage();
		write(storage);
		expectNothing(paint(storage, { search: '?start=abc' }));
		expectNothing(paint(storage, { search: '?x=1&new=run' }));
		expect(paint(storage, { search: '?restart=1' }).hidden).toBe(false);
	});

	it('paints nothing with a rest shown, the skeleton waiting for the resting screen, and still starts the GET', () => {
		const storage = memoryStorage();
		write(storage, prepaintCard(words), true);
		const net = network();
		expectNothing(paint(storage, { net }));
		expect(net.fetch).toHaveBeenCalledTimes(1);
		write(storage);
		expect(paint(storage).hidden).toBe(false);
	});

	it('paints nothing where storage refuses to be read', () => {
		const root = paint(refusing);
		expectNothing(root);
	});

	it("starts the reconcile's GET of the kept workout's rows, and leaves it for the app", () => {
		const storage = memoryStorage();
		write(storage);
		const net = network();
		paint(storage, { net });

		expect(net.fetch).toHaveBeenCalledTimes(1);
		const [url, init] = net.fetch.mock.calls[0]!;
		expect(url).toBe(workoutUrl(WORKOUT));
		expect(init.headers).toEqual({ accept: 'application/json' });
		const early = net.window[EARLY_ROWS]!;
		expect(early.workoutId).toBe(WORKOUT);
		expect(early.response).toBe(net.fetch.mock.results[0]!.value);
		expect(init.signal).toBe(early.controller.signal);
		early.controller.abort();
		expect(init.signal!.aborted).toBe(true);
	});

	it('asks for the path as reconcile.ts does, whatever the id holds', () => {
		const storage = memoryStorage();
		const odd = 'a/b?c#d e';
		writePrepaint({ workoutId: odd, rest: false, card: prepaintCard(words) }, storage);
		const net = network();
		paint(storage, { net });
		expect(net.fetch.mock.calls[0]![0]).toBe(workoutUrl(odd));
	});

	it('starts no GET offline, while a workout starts, signed out, or with no card to paint', () => {
		const kept = memoryStorage();
		write(kept);
		const blocked = memoryStorage();
		write(blocked);
		blockPrepaint(blocked);
		const runs: [PrepaintStorage, { search?: string; onLine?: boolean }][] = [
			[kept, { onLine: false }],
			[kept, { search: '?start=abc' }],
			[kept, { search: '?new=run' }],
			[blocked, {}],
			[memoryStorage(), {}],
			[memoryStorage({ [PREPAINT_KEY]: '{"v":1,"workoutId":7}' }), {}],
			[refusing, {}]
		];
		for (const [storage, { search, onLine }] of runs) {
			const net = network({ onLine });
			paint(storage, { search, net });
			expect(net.fetch).not.toHaveBeenCalled();
			expect(net.window).toEqual({});
		}
		// Kept and online: the card and the GET.
		const net = network();
		expect(paint(kept, { net }).hidden).toBe(false);
		expect(net.fetch).toHaveBeenCalledTimes(1);
	});

	it('paints the card whether the GET fails or cannot start', () => {
		const storage = memoryStorage();
		write(storage);
		const failing = network();
		failing.fetch.mockImplementation(() => Promise.reject(new TypeError('Failed to fetch')));
		expect(paint(storage, { net: failing }).hidden).toBe(false);
		const throwing = network();
		throwing.fetch.mockImplementation(() => {
			throw new TypeError('Failed to fetch');
		});
		expect(paint(storage, { net: throwing }).hidden).toBe(false);
	});

	it('stays tiny: under 1.5 KB gzipped, in every page load of /workout', () => {
		expect(gzipSync(PREPAINT_SCRIPT).length).toBeLessThan(1536);
	});
});

describe('keeping the snapshot', () => {
	it('writes it under the versioned key, tied to its workout', () => {
		const storage = memoryStorage();
		write(storage);
		expect(JSON.parse(storage.map.get(PREPAINT_KEY)!)).toMatchObject({
			v: 2,
			workoutId: WORKOUT,
			rest: false,
			card: { name: 'A1 Back squat' }
		});
	});

	it('writes nothing while blocked (signed out); a clear keeps the block; unblocking lifts it', () => {
		const storage = memoryStorage();
		write(storage);
		blockPrepaint(storage);
		expectNothing(paint(storage));
		write(storage);
		clearPrepaint(storage);
		expectNothing(paint(storage));
		expect(storage.map.has(PREPAINT_KEY)).toBe(true);

		unblockPrepaint(storage);
		expect(storage.map.has(PREPAINT_KEY)).toBe(false);
		write(storage);
		expect(paint(storage).hidden).toBe(false);
		// Unblocking leaves a snapshot alone.
		unblockPrepaint(storage);
		expect(paint(storage).hidden).toBe(false);
	});

	it('never throws where storage refuses, or there is none', () => {
		for (const storage of [refusing, null]) {
			expect(() => {
				write(storage as PrepaintStorage);
				clearPrepaint(storage);
				blockPrepaint(storage);
				unblockPrepaint(storage);
			}).not.toThrow();
		}
	});
});
