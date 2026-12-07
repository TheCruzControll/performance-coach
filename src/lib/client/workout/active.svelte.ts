/**
 * The active workout for the workout pages (the offline workout sync ADR, 'Restore'), with the
 * route's reducer table. Restore reads IndexedDB alone (restore.ts), so it never waits for the
 * network; the projection and the route's reducers load through the page's chunk loader while it
 * reads, so neither is in the first render. The store (store.ts, with idb and every write) loads after the first render, through
 * the page's chunk loader, and from then on every change it reports is shown. It loads with the
 * page's one sync engine (online.ts), which close() stops. A write asked for before then (a tap on
 * the rest timer, the stopwatch or the logger) waits for it and runs as it opens (write()).
 *
 * - loading: restoring (the page shows its skeleton)
 * - empty: no workout is in progress on this device
 * - active: the workout in progress
 * - completed: the workout this page shows was finished (here, or on another device), or the restore
 *   found one finished here and still waiting to sync. It stays when its rows leave the device
 *   once synced (store.ts), until the page is left.
 * - elsewhere: the workout in progress is another kind; the page sends it to that kind's route
 *   before any view renders
 * - no-storage: this browser cannot keep a workout (IndexedDB is missing or refuses to open)
 * - app-updated: a newer app upgraded the database (before or under the page), or a chunk of this
 *   build is gone. A deletion (sign-out) closes the store instead: nothing is left to show.
 *
 * A thin wrapper, as the client README's M4 rule asks: $state.raw over the projection's immutable
 * snapshots, never $state.snapshot, and no binding named after a rune.
 */
import type { SessionKind } from '#lib/domain/training/types.ts';
import type { RestState, WorkoutView } from '#lib/domain/workout/index.ts';
import type { AnyTable } from '#lib/domain/workout/project.ts';
import type { CloseReason } from './db.ts';
import { readActive } from './restore.ts';
import type { StoreChange, WorkoutSnapshot, WorkoutStore } from './store.ts';

export type ActiveSnapshot = WorkoutSnapshot & { view: WorkoutView };

export type Restore =
	| { phase: 'loading' | 'empty' | 'no-storage' | 'app-updated' }
	| { phase: 'active' | 'completed'; snapshot: ActiveSnapshot }
	| { phase: 'elsewhere'; kind: SessionKind };

/** Loads a code-split chunk, or answers null when it is gone (the page's loader says so). */
export type ChunkLoad = <T>(load: () => Promise<T>) => Promise<T | null>;

/**
 * A write through the store, now or once it opens (ActiveWorkout.write). What it returns takes the
 * write back while it still waits for the store (the screen that asked for it is gone), and does
 * nothing once it has run.
 */
export type StoreWrite = (run: (store: WorkoutStore) => unknown, key?: string) => () => void;

const NOTHING_TO_TAKE_BACK = () => {};

/**
 * The strength view's rows in the clock's sheet (v2/10d, 7.3; moved from the × menu by v2/11a): All
 * exercises (when there is one) and Add an exercise, which open the view's sheets.
 */
export interface StrengthMenu {
	exercises: boolean;
	onexercises: (event: MouseEvent) => void;
	onadd: (event: MouseEvent) => void;
	/** Add an exercise's first touch: fetch the picker. */
	onaddintent: () => void;
}

/**
 * The class view's rows in the × menu, while its live screen shows (v2/13, F7, Q12): Swap to a
 * lighter session when a lighter format exists (`onswap`, which opens the swap), and Ask the coach
 * (`askHref`).
 */
export interface SessionMenu {
	onswap: (() => void) | null;
	askHref: string;
}

/**
 * A screen in the set's place (v2/11d, All exercises; v2/11e, Add an exercise and Add my own): what
 * the top line shows instead of the × and the clock: the way back to the set ('‹ Back squat'), or
 * a × named 'Close' where the screen is a task (the picker, the form).
 */
export interface AsideTop {
	/** 'back': '‹ {label}' (All exercises); 'close': a × named `label` (Add an exercise, Add my own). */
	mark: 'back' | 'close';
	/** The back link's words after the chevron, or the ×’s name. */
	label: string;
	'data-testid': string;
	/** Back to the set. */
	onback: () => void;
}

export class ActiveWorkout {
	current = $state.raw<Restore>({ phase: 'loading' });
	/**
	 * Null until connect() has opened it and read its workout (so a write through it is synchronous),
	 * and when it could not. Reactive: the page marks it.
	 */
	store = $state.raw<WorkoutStore | null>(null);
	/** A 401 purged this device as the restore found it (restore.ts): the page hides the workout. */
	signedOut = $state.raw(false);
	/** Finish was asked for (the menu, or the strength view's after the last exercise): it opens. */
	finishing = $state.raw(false);
	/**
	 * The rest that is running in the strength view (StrengthView.svelte), on its resting screen,
	 * null for none: the clock sheet's rest rows follow it, never a stale rest the device still holds.
	 */
	resting = $state.raw<RestState | null>(null);
	/** The strength view's rows in the clock's sheet, while it shows (v2/10d); null otherwise. */
	strength = $state.raw<StrengthMenu | null>(null);
	/** A view's own screen asks the top line for a back link in the ×'s place (v2/13); null for none. */
	back = $state.raw<{ label: string; go: () => void } | null>(null);
	/** The class view's rows in the × menu, while its live screen shows (v2/13); null otherwise. */
	session = $state.raw<SessionMenu | null>(null);
	/**
	 * A screen in the set's place (the strength view's All exercises, v2/11d): the top line shows
	 * its way back, with no status and no clock; null for none.
	 */
	aside = $state.raw<AsideTop | null>(null);
	readonly #loadTable: () => Promise<AnyTable>;
	/** The route's reducer table, once restore() has loaded it. */
	#table: AnyTable | null = null;
	/** Lets go of the store and stops the engine; null once closed. */
	#stop: (() => void) | null = () => {};
	/** The writes asked for before the store opened, in the order asked. */
	#early: { run: (store: WorkoutStore) => unknown; key?: string }[] = [];

	constructor(table: () => Promise<AnyTable>) {
		this.#loadTable = table;
	}

	/** The workout in progress, from IndexedDB alone; a chunk that is gone shows 'App updated'. */
	async restore(load: ChunkLoad): Promise<void> {
		const code = load(() =>
			Promise.all([this.#loadTable(), import('#lib/domain/workout/project.ts')])
		);
		const read = await readActive().catch(() => null);
		const loaded = await code;
		if (!loaded) return;
		const [table, { project }] = loaded;
		this.#table = table;
		if (!read) {
			this.current = { phase: 'no-storage' };
			return;
		}
		if (read.status !== 'found') {
			return read.status === 'upgraded' ? this.#closed('upgraded') : this.#show(null);
		}
		this.signedOut = read.signedOut;
		const view = project(table, read.inputs);
		this.#show({ workoutId: read.inputs.workoutId, view, notSaved: [], pending: 0 });
	}

	/**
	 * Opens the store once restored (for writes, and the other tabs' changes) and starts its sync
	 * engine; null if it can't, or if the page closed meanwhile.
	 */
	async connect(load: ChunkLoad): Promise<WorkoutStore | null> {
		const table = this.#table;
		const { phase } = this.current;
		if (!table || (phase !== 'active' && phase !== 'empty' && phase !== 'completed')) return null;
		const module = await load(() => import('./online.ts'));
		if (!module) return null;
		try {
			const { store, stop } = await module.goOnline({ table });
			const unsubscribe = store.onChange((change) => this.#hear(store, change));
			const end = () => (unsubscribe(), stop());
			if (!this.#stop) return (end(), null);
			this.#stop = end;
			// A finished workout shown stays: read into memory, so its changes show.
			const done = this.current.phase === 'completed' && this.current.snapshot.workoutId;
			this.#show(await (done ? store.load(done) : store.getActive()));
			this.store = store;
			// The taps that came first, in order, each on the workout as it now is. Only into a
			// workout still in progress: one finished meanwhile shows as completed instead.
			for (const { run } of this.#early.splice(0)) {
				if (this.current.phase !== 'active') continue;
				try {
					run(store);
				} catch (error) {
					// A failing tap fails as it would have in its own handler, never as this page's store.
					queueMicrotask(() => {
						throw error;
					});
				}
			}
			return store;
		} catch (error) {
			this.#fail(error);
			return null;
		}
	}

	/**
	 * Runs `run` with the store: at once when it is open, else as connect() opens it, so a tap that
	 * comes first is never lost. A write with the `key` of one still waiting is the same tap again
	 * (nothing on screen has changed since) and waits no second time. The function it returns takes
	 * a waiting write back, so it never runs (Done left before the store opened, v2/10g).
	 */
	write: StoreWrite = (run, key) => {
		if (this.store) {
			run(this.store);
			return NOTHING_TO_TAKE_BACK;
		}
		if (key !== undefined && this.#early.some((early) => early.key === key)) {
			return NOTHING_TO_TAKE_BACK;
		}
		const early = { run, key };
		this.#early.push(early);
		return () => {
			this.#early = this.#early.filter((other) => other !== early);
		};
	};

	/** A chunk of this build is gone: only a reload continues. */
	stale(): void {
		this.current = { phase: 'app-updated' };
	}

	/**
	 * The view is gone (or hidden by the Shell): its seams go with it, so a view that forgot to
	 * clear `back`, `session` or `aside` never leaves a stale back link or class rows on the next screen.
	 */
	leaveView(): void {
		this.back = null;
		this.session = null;
		this.aside = null;
	}

	close(): void {
		this.leaveView();
		this.#stop?.();
		this.#stop = null;
		this.#early = [];
	}

	#fail(error: unknown) {
		// db.ts's StoreClosedError, by name: importing the class would put idb in the first render.
		if (error instanceof Error && error.name === 'StoreClosedError') {
			this.#closed((error as Error & { reason: CloseReason }).reason);
		} else {
			this.current = { phase: 'no-storage' };
		}
	}

	#closed(reason: CloseReason) {
		if (this.current.phase === 'app-updated') return;
		this.current = { phase: reason === 'upgraded' ? 'app-updated' : 'empty' };
	}

	#show(snapshot: WorkoutSnapshot | null) {
		if (this.current.phase === 'app-updated') return;
		const view = snapshot?.view;
		const status = view?.workout.status;
		if (!snapshot || !view || status === 'abandoned') {
			if (this.current.phase !== 'completed') this.current = { phase: 'empty' };
			// A finished workout shown stays, but a write it waited on was refused and took its record
			// from memory: nothing is waiting any more, so Finished is not left 'writing' for good.
			else if (this.current.snapshot.pending > 0) {
				this.current = {
					phase: 'completed',
					snapshot: { ...this.current.snapshot, pending: 0 }
				};
			}
		} else if (view.workout.kind !== this.#table?.kind) {
			this.current = { phase: 'elsewhere', kind: view.workout.kind };
		} else {
			const phase = status === 'in_progress' ? 'active' : 'completed';
			this.current = { phase, snapshot: { ...snapshot, view } };
		}
	}

	#hear(store: WorkoutStore, change: StoreChange) {
		if (change.type === 'closed') return this.#closed(change.reason);
		const shown = 'snapshot' in this.current ? this.current.snapshot.workoutId : null;
		if (change.type !== 'purged' && change.workoutId === shown) {
			return this.#show(store.snapshot(change.workoutId));
		}
		// A purge, or another workout (one another tab started or adopted): read which is active.
		if (change.type === 'purged' || change.type === 'view') {
			void store.getActive().then(
				(snapshot) => this.#show(snapshot),
				(error: unknown) => this.#fail(error)
			);
		}
	}
}
