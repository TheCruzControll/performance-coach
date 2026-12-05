/**
 * The rows the strength view hands its lists: the session's exercises (the side list, and All
 * exercises, v2/10c) and Sets so far's set rows. Types only, so the view and /design's fixtures
 * build them without loading a sheet.
 */
import type { WeightUnit } from '#lib/domain/units.ts';
import type { CanonicalSet } from '#lib/domain/workout/protocol.ts';
import type { SetRowWords } from '#lib/ui/workout/set-words.ts';

export interface ExerciseItem {
	position: number;
	/** 'A1' in a superset; none for a straight exercise, which shows its number. */
	label?: string | null;
	name: string;
	done: number;
	total: number;
}

/** The plate calculator's request for a set (PlateSheet's): its weight, when it has one, unit and name. */
export interface PlatesRequest {
	target?: number;
	unit: WeightUnit;
	label: string;
}

/** One row of Sets so far: its words, the set it edits, and its plate request. */
export interface SetsRow extends SetRowWords {
	/** The logged or skipped set; none for a set not logged, or not saved on this device. */
	set?: CanonicalSet;
	/** An exercise loaded with a bar or plates: the calculator at this row's weight. */
	plates?: PlatesRequest | false;
}
