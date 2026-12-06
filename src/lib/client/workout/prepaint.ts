/**
 * The set at hand, painted before the app starts (docs/performance.md, /workout's LCP).
 * /workout is prerendered with no data and its workout lives on the device, so its set screen
 * could paint only once the whole app had started. This device keeps a compact snapshot of exactly
 * what the set screen shows in localStorage; PREPAINT_SCRIPT, inline in the prerendered page
 * (routes/workout/Prepaint.svelte), reads it synchronously and paints the set screen in the
 * restoring skeleton's place, with SetScreen's structure and classes. The hydrated view replaces
 * it.
 *
 * Never stale, never wrong:
 * - versioned (the key and `v`: 2 since the set became the whole screen, v2/10d; a v1 card is
 *   ignored) and tied to the workout's id; the script ignores anything else
 * - never newer or older than the store: the store drops it on every change it reports
 *   (store.ts), and the strength view writes it again from what it then renders
 *   (StrengthView.svelte), only while the workout is in progress and every change of it is
 *   written here
 * - a workout page that shows anything but a workout in progress drops it (Shell.svelte)
 * - never while signed out: a 401's purge blocks it (a marker the view cannot overwrite) until the
 *   server answers as the owner again; sign-out deletes it (signout.ts, by this key)
 * - only what the set screen shows: the exercise's name, its set's words and numerals, and its
 *   filled button's word (a timed set's, its M row reading Hold, is Start: v2/10f)
 * - with a rest shown (`rest`), nothing is painted: the resting screen's clock is the app's, and
 *   the skeleton waits for it (the script stays under its size, 15.4); the strength view says the
 *   same while a timed set is held, its clock the app's too
 * Storage that is missing, blocked or full is never an error.
 *
 * The same script starts the workout's reconcile GET (reconcile.ts) as the parser reaches it, so a
 * cold load fetches the server's rows alongside the app's chunks rather than after them (online.ts
 * takes the request it left in EARLY_ROWS, or aborts it).
 *
 * No imports: vite.config.ts imports PREPAINT_SCRIPT to allow it by its CSP hash.
 */

export const PREPAINT_KEY = 'pc:workout-prepaint:v1';

/** Where the inline script leaves the GET it started of the kept workout's rows (EarlyRows). */
export const EARLY_ROWS = '__pcEarlyRows';

/** The GET of /api/workouts/[id] the inline script started, and what aborts it. */
export interface EarlyRows {
	workoutId: string;
	response: Promise<Response>;
	controller: AbortController;
}

/** What the key holds while signed out: the view's writes leave it in place. */
const BLOCKED = '{"v":1,"blocked":true}';

/** A dash of the set screen (set-screen-words.ts's DashState). */
export type PrepaintDash = 'done' | 'skipped' | 'now' | 'todo';

/** A figure: its value and unit; `dash` for a load not yet known (an em dash, drawn `blank`). */
export interface PrepaintFigure {
	value: string;
	unit: string | null;
	dash?: boolean;
}

/** What SetScreen shows, as the strength view's first render gives it. */
export interface PrepaintCard {
	/** The heading: the name, with a superset label first. */
	name: string;
	/** The first set of an exercise: the heading is drawn. */
	first: boolean;
	/** The label line. */
	line: string;
	/** A changed slot's quiet line, or null. */
	state: string | null;
	dashes: PrepaintDash[];
	xl: PrepaintFigure;
	/** The M row: a numeral with its unit, or a word ('Bodyweight', 'Hold'); null for none. */
	m: (PrepaintFigure & { word: 'load' | 'hold' | null }) | null;
	hint: string;
	/** The exercise's other hints, kept unseen so the hint's cell keeps the tallest. */
	ghosts: string[];
	/** The hint reads last time, and is the history's button. */
	history: boolean;
	/** The one link: 'Something went differently', or 'Not now' for an extra set. */
	link: string;
}

export interface PrepaintSnapshot {
	v: 2;
	workoutId: string;
	/** A rest is shown: the resting screen takes the set's place, so none is painted. */
	rest: boolean;
	card: PrepaintCard;
}

/** The strength view's set screen (set-screen.ts's SetScreen), as much of it as is painted. */
export interface CardWords {
	name: string;
	first: boolean;
	line: string;
	state: string | null;
	dashes: readonly PrepaintDash[];
	numerals: { xl: PrepaintFigure; m: PrepaintFigure | null };
	hint: string;
	hints: readonly string[];
	history: boolean;
	extra: boolean;
}

/** The set screen as the view's first render draws it. */
export function prepaintCard(words: CardWords): PrepaintCard {
	const { xl, m } = words.numerals;
	return {
		name: words.name,
		first: words.first,
		line: words.line,
		state: words.state,
		dashes: [...words.dashes],
		xl: { value: xl.value, unit: xl.unit, dash: !!xl.dash },
		m: m && {
			value: m.value,
			unit: m.unit,
			word: m.unit ? null : m.value.startsWith('Hold') ? 'hold' : 'load'
		},
		hint: words.hint,
		ghosts: words.hints.slice(1),
		history: words.history,
		link: words.extra ? 'Not now' : 'Something went differently'
	};
}

/** The part of localStorage the snapshot uses. */
export type PrepaintStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** The page's localStorage, or null where there is none or touching it throws (blocked storage). */
function pageStorage(): PrepaintStorage | null {
	try {
		return (globalThis as { localStorage?: Storage }).localStorage ?? null;
	} catch {
		return null;
	}
}

/** Runs `use` on the storage; a failure (missing, blocked, full) is ignored. */
function attempt(storage: PrepaintStorage | null, use: (storage: PrepaintStorage) => void) {
	if (!storage) return;
	try {
		use(storage);
	} catch {
		// Storage refused: the page paints its skeleton instead, as before.
	}
}

/** Keeps the set screen for the next load; nothing while signed out (blocked). */
export function writePrepaint(
	snapshot: Omit<PrepaintSnapshot, 'v'>,
	storage = pageStorage()
): void {
	attempt(storage, (s) => {
		if (s.getItem(PREPAINT_KEY) === BLOCKED) return;
		s.setItem(PREPAINT_KEY, JSON.stringify({ v: 2, ...snapshot }));
	});
}

/** Drops the set screen (the block stays): the next load paints the skeleton. */
export function clearPrepaint(storage = pageStorage()): void {
	attempt(storage, (s) => {
		if (s.getItem(PREPAINT_KEY) !== BLOCKED) s.removeItem(PREPAINT_KEY);
	});
}

/** Signed out (a 401's purge): no set screen, and none written until unblockPrepaint. */
export function blockPrepaint(storage = pageStorage()): void {
	attempt(storage, (s) => s.setItem(PREPAINT_KEY, BLOCKED));
}

/** The server answered as the owner again: the view may keep the set screen again. */
export function unblockPrepaint(storage = pageStorage()): void {
	attempt(storage, (s) => {
		if (s.getItem(PREPAINT_KEY) === BLOCKED) s.removeItem(PREPAINT_KEY);
	});
}

/**
 * The inline script (Prepaint.svelte puts it right after its empty, hidden container): with a
 * valid snapshot, and no ?start or ?new, it builds the set screen and, unless a rest is shown,
 * puts it in the container and shows it, all or nothing, then (online) starts the GET of the
 * workout's rows, as reconcile.ts's workoutUrl asks it. Text only through textContent and
 * attributes, never as markup. Every field is checked as it is used: anything malformed throws,
 * and nothing is shown. ES2017, no modules: it runs as the parser reaches it, before the first
 * paint, on every engine the app supports.
 */
export const PREPAINT_SCRIPT = `(function () {
	try {
		var d = document,
			root = d.currentScript.previousElementSibling,
			s = JSON.parse(localStorage.getItem('${PREPAINT_KEY}'));
		if (/[?&](start|new)=/.test(location.search) || !s || s.v !== 2) return;
		if (typeof s.workoutId != 'string') return;
		var c = s.card,
			text = function (x) {
				if (typeof x != 'string') throw 0;
				return x;
			},
			list = function (x) {
				if (!Array.isArray(x)) throw 0;
				return x;
			},
			el = function (parent, tag, cls, words) {
				var e = d.createElement(tag);
				if (cls) e.className = cls;
				if (arguments.length > 3) e.textContent = text(words);
				if (parent) parent.appendChild(e);
				return e;
			},
			figure = function (parent, f) {
				el(parent, 'span', f.dash ? 'numeral blank' : 'numeral', f.value);
				if (f.unit != null) el(parent, 'span', 'unit', f.unit);
			};
		var set = el(null, 'section', 'set'),
			block;
		if (c.first) set.setAttribute('data-first', '');
		el(set, 'div', 'room');
		block = el(set, 'div', 'block');
		el(block, 'h2', c.first ? 'name' : 'name visually-hidden', c.name);
		el(block, 'span', 'label', c.line);
		if (c.state != null) el(block, 'p', 'state', c.state);
		var dashes = el(block, 'span', 'dashes');
		list(c.dashes).forEach(function (dash) {
			if (!/^(done|skipped|now|todo)$/.test(dash)) throw 0;
			el(dashes, 'span', 'dash').setAttribute('data-state', dash);
		});
		figure(el(block, 'p', 'xl'), c.xl);
		if (c.m) {
			var m = el(block, 'p', c.m.word ? 'm word' : 'm');
			if (!c.m.word) figure(m, c.m);
			else if (!/^(load|hold)$/.test(c.m.word)) throw 0;
			else {
				m.setAttribute('data-word', c.m.word);
				m.textContent = text(c.m.value);
			}
		}
		var hints = el(block, 'div', 'hints');
		list(c.ghosts).forEach(function (ghost) {
			el(hints, 'p', 'ghost', ghost);
		});
		el(hints, c.history ? 'span' : 'p', 'hint', c.hint);
		var action = el(set, 'div', 'action');
		el(action, 'span', 'done', c.m && c.m.word == 'hold' ? 'Start' : 'Done');
		el(action, 'span', 'link', c.link);
		if (!s.rest) {
			root.appendChild(set);
			root.hidden = false;
		}
		if (navigator.onLine !== false) {
			var a = new AbortController();
			(window['${EARLY_ROWS}'] = {
				workoutId: s.workoutId,
				controller: a,
				response: fetch('/api/workouts/' + encodeURIComponent(s.workoutId), {
					headers: { accept: 'application/json' },
					signal: a.signal
				})
			}).response.catch(function () {});
		}
	} catch (e) {}
})();`;
