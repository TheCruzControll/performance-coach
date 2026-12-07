import { describe, expect, it } from 'vitest';
import { LOAD_TYPES, MEASURES } from '#lib/domain/training/vocabulary.ts';
import { setFields } from '#lib/domain/workout/logging.ts';
import { changeRow } from '#lib/domain/workout/describe.ts';
import { beforeOf, sheetKind } from '#lib/ui/workout/sync-sheet-words.ts';
import { SET_SCREENS, setsSoFar, syncSpecimen } from './workout-fixture';

describe('/design → Workout fixtures', () => {
	it('gives the set screen every measure and every load type, with the fields each records', () => {
		const screens = Object.values(SET_SCREENS).map((s) => s.screen);
		const amounts = new Set(screens.map((s) => s.fields.amount));
		const loads = new Set(screens.map((s) => s.fields.load));
		expect(amounts).toEqual(new Set(MEASURES.map((m) => setFields(m, 'none').amount)));
		expect(loads).toEqual(
			new Set(LOAD_TYPES.filter((t) => t !== 'none').map((t) => setFields('reps', t).load))
		);
		// Each prefill carries a value for exactly the amount it records.
		for (const { fields, values } of screens) expect(values[fields.amount]).not.toBeNull();
	});

	it('keys each set screen apart, so one shows at a time and each is a new screen', () => {
		const keys = Object.values(SET_SCREENS).map((s) => s.screen.key);
		expect(new Set(keys).size).toBe(keys.length);
	});

	it('gives Sets so far a set at hand, or every set done, each logged row editable (v2/10c)', () => {
		const one = setsSoFar(1);
		expect(one.map((row) => row.state)).toEqual(['done', 'current']);
		expect(one.map((row) => row.set?.setIndex)).toEqual([1, undefined]);
		expect(setsSoFar(2).map((row) => row.state)).toEqual(['done', 'done']);
		expect(one.every((row) => row.plates && row.plates.label.endsWith('Romanian deadlift'))).toBe(
			true
		);
	});
});

describe('/design → Workout sync sheet fixtures (v2/12c)', () => {
	const kindOf = async (name: Parameters<typeof syncSpecimen>[0]) => {
		const specimen = syncSpecimen(name);
		return sheetKind(specimen.status(), await specimen.store.outbox());
	};

	it('gives each kind of the sheet its fixture', async () => {
		expect(await kindOf('attention')).toBe('attention');
		expect(await kindOf('kept')).toBe('kept');
		expect(await kindOf('signed-out')).toBe('signed-out');
		expect(await kindOf('passkey')).toBe('passkey');
	});

	it('names every change in the words the sheet gives it, an effort edit by its effort', async () => {
		const { store, view } = syncSpecimen('kept');
		const context = {
			exerciseName: (id: string) => view?.exercises[id]?.name,
			set: (id: string) => view?.slots.flatMap((slot) => slot.sets).find((set) => set.id === id)
		};
		const entries = await store.outbox();
		const rows = entries.map((e) => changeRow(e.envelope, context, beforeOf(entries, e.seq)));
		expect(rows).toEqual([
			{ label: 'Romanian deadlift, set 1', value: '100 kg × 5' },
			{ label: 'Romanian deadlift, set 2', value: '100 kg × 5' },
			{ label: 'Romanian deadlift, set 1', value: 'Effort 8' },
			{ label: 'Romanian deadlift, set 3', value: '100 kg × 5' }
		]);
	});

	it('shows the signed-out sheet no name: it has no view', () => {
		expect(syncSpecimen('signed-out').view).toBeNull();
	});

	it('answers Discard with the outbox rules, and tells the listeners', async () => {
		const { store, status } = syncSpecimen('attention');
		let told = 0;
		store.onChange(() => told++);
		const [refused] = await store.outbox();
		expect(status()).toEqual({ state: 'attention', count: 1 });
		await store.discard(refused!.seq);
		expect(told).toBe(1);
		// What is left is the waiting set, which the sheet then lists.
		expect(await store.outbox()).toHaveLength(1);
		expect(status()).toEqual({ state: 'offline', pending: 1 });
	});

	it('starts each specimen from a fresh outbox', async () => {
		const first = syncSpecimen('attention');
		await first.store.discard((await first.store.outbox())[0]!.seq);
		expect(await syncSpecimen('attention').store.outbox()).toHaveLength(2);
	});
});
