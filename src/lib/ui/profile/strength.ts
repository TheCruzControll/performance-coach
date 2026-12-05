/**
 * Editing state for Profile → Strength, built from what the services return: every 1RM is
 * optional, and "I don't know my numbers" is an answer of its own. Also the one-line summary of a
 * saved lift. No Intl on purpose: formatter construction is hydration cost on phones
 * (docs/performance.md).
 */
import { estimateOneRepMax, type E1rmEstimate } from '#lib/domain/e1rm.ts';
import {
	BASELINE_SOURCE_LABEL,
	LIFTS_FOR_DISCIPLINE,
	LIFT_LABEL,
	type BaselineSource,
	type Discipline,
	type Lift
} from '#lib/domain/profile/catalog.ts';
import type { StrengthBaseline } from '#lib/domain/profile/types.ts';
import { NBSP, roundEstimate, type WeightUnit } from '#lib/domain/units.ts';

/** One lift being edited: every field the baselines schema reads, and the row's key. */
export interface LiftDraft {
	/** Keeps the row's place on screen (the stored id, or one made here). Never posted. */
	key: string;
	lift: Lift;
	customLabel: string | null;
	/** Unset until the owner says how they know the number: measured or estimated is theirs. */
	source: BaselineSource | null;
	value: number | null;
	unit: WeightUnit;
	achievedOn: string | null;
	setWeight: number | null;
	setReps: number | null;
	setRpe: number | null;
	notes: string | null;
}

export interface BaselinesDraft {
	unknown: boolean;
	lifts: LiftDraft[];
}

/** A saved lift, ready to edit. A set's 1RM is computed, so it is not offered as a value. */
export function liftDraft(b: StrengthBaseline): LiftDraft {
	return {
		key: b.id,
		lift: b.lift,
		customLabel: b.customLabel,
		source: b.source,
		value: b.source === 'set' ? null : b.value,
		unit: b.unit,
		achievedOn: b.achievedOn,
		setWeight: b.setWeight,
		setReps: b.setReps,
		setRpe: b.setRpe,
		notes: b.notes
	};
}

let added = 0;

/** A lift the owner just added: blank, in their unit, with its own key. */
export function newLift(lift: Lift, unit: WeightUnit): LiftDraft {
	added += 1;
	return {
		key: `new-${added}`,
		lift,
		customLabel: null,
		source: null,
		value: null,
		unit,
		achievedOn: null,
		setWeight: null,
		setReps: null,
		setRpe: null,
		notes: null
	};
}

export function baselinesDraft(saved: {
	unknown: boolean;
	lifts: StrengthBaseline[];
}): BaselinesDraft {
	return { unknown: saved.unknown, lifts: saved.lifts.map(liftDraft) };
}

/**
 * What the baselines schema validates. "I don't know" sends no lifts (the editor keeps them
 * until then, in case of a mis-tap). A lift sends only the fields its source uses, so a field
 * the owner cannot see never fails, and lifts keep their positions, so errors land on the right
 * row.
 */
export function baselinesPayload(draft: BaselinesDraft) {
	return {
		unknown: draft.unknown,
		lifts: draft.unknown
			? []
			: draft.lifts.map(({ key: _key, ...lift }) =>
					lift.source === 'set'
						? { ...lift, value: null }
						: { ...lift, setWeight: null, setReps: null, setRpe: null }
				)
	};
}

/**
 * The lifts onboarding's strength question lists, in order, whether the owner has entered them or
 * not (Paper, 2 · First run, "Optional step"; the v2/05 spec §4.4). Every other lift is one the
 * owner adds.
 */
export const MAIN_LIFTS: readonly Lift[] = [
	'back_squat',
	'bench_press',
	'deadlift',
	'overhead_press'
];

const FALLBACK_LIFTS: readonly Lift[] = ['back_squat', 'bench_press', 'deadlift'];

/** The lifts worth asking about first for these disciplines, each once, in their order. */
export function suggestedLifts(disciplines: readonly Discipline[]): Lift[] {
	const lifts = new Set(disciplines.flatMap((d) => LIFTS_FOR_DISCIPLINE[d] ?? []));
	return [...(lifts.size ? lifts : FALLBACK_LIFTS)];
}

/** A lift's name: what the owner called a lift of their own, otherwise its label. */
export function liftName(lift: Pick<LiftDraft, 'lift' | 'customLabel'>): string {
	return (lift.lift === 'custom' && lift.customLabel?.trim()) || LIFT_LABEL[lift.lift];
}

/** The estimate a set gives, with the function the server stores it with. */
export function liveEstimate(lift: LiftDraft): E1rmEstimate | null {
	if (lift.source !== 'set' || lift.setWeight == null || lift.setReps == null) return null;
	return estimateOneRepMax({ weight: lift.setWeight, reps: lift.setReps, rpe: lift.setRpe });
}

/** A weight as written: at most two decimals, no trailing zeros (82.50 → "82.5"). */
export function trim(n: number): string {
	return String(Math.round(n * 100) / 100);
}

/**
 * A lift's row, in words: the set ("102.5 kg × 5"), a best guess ("About 150 kg") or a max
 * ("140 kg"). Nothing until the lift has a source and its numbers, and the row says "Choose".
 */
export function liftValue(lift: LiftDraft): string | undefined {
	if (lift.source === 'set') {
		return lift.setWeight != null && lift.setReps != null
			? `${trim(lift.setWeight)} ${lift.unit} × ${lift.setReps}`
			: undefined;
	}
	if (!lift.source || lift.value == null) return undefined;
	const max = `${trim(lift.value)} ${lift.unit}`;
	return lift.source === 'estimate' ? `About ${max}` : max;
}

/** The line under a recent set: the estimate it gives, why it gives none, or what to enter. */
export function estimateLine(lift: LiftDraft): string {
	const estimate = liveEstimate(lift);
	if (estimate) {
		const best = trim(roundEstimate(estimate.value, lift.unit));
		return `I estimate your best single at about ${best} ${lift.unit}.`;
	}
	if (lift.setWeight != null && lift.setReps != null) {
		return 'I can’t estimate from that set. Use 1 to 12 reps at RPE 6 to 10.';
	}
	return 'Enter a recent hard set. RPE is how hard it felt: 10 is nothing left.';
}

/**
 * A 1RM as a number with its unit: "140 kg" when lifted, "≈ 123.5 kg" when estimated, an
 * estimate to the nearest 0.5 kg or 1 lb (units.ts roundEstimate), never "157.21 kg".
 */
export function oneRepMax(b: Pick<StrengthBaseline, 'kind' | 'value' | 'unit'>): string {
	return b.kind === 'estimated'
		? `≈ ${trim(roundEstimate(b.value, b.unit))}${NBSP}${b.unit}`
		: `${trim(b.value)}${NBSP}${b.unit}`;
}

/** One line for a saved lift: "≈ 123.5 kg · Estimated, from 100 × 5 @ RPE 8". */
export function baselineSummary(b: StrengthBaseline): string {
	const value = oneRepMax(b);
	const how =
		b.source === 'set' && b.setWeight != null && b.setReps != null
			? `from ${trim(b.setWeight)} × ${b.setReps}${b.setRpe != null ? ` @ RPE ${b.setRpe}` : ''}`
			: BASELINE_SOURCE_LABEL[b.source].toLowerCase();
	return `${value} · ${b.kind === 'measured' ? 'Measured' : 'Estimated'}, ${how}`;
}
