/**
 * The recovery check-ins recomputed in SQL, for the Recovery view's spec (v2/14f) to compare the
 * screen with. No app code: each definition is written out here, and a new figure gets a new
 * file, never an edit.
 *
 * - A note counts on its noted_on, the owner's calendar day as it was recorded.
 * - A measure's mean is over the notes that recorded it: a note without it is left out, never
 *   taken as 0.
 */
import { query } from '../support';

export interface RecoveryMeans {
	/** Notes between the two days, those with only some measures included. */
	notes: number;
	/** 1 (low) to 5 (high). */
	energy: number | null;
	/** Hours a night. */
	sleep: number | null;
	/** 1 (none) to 5 (very sore). */
	soreness: number | null;
	/** 1 (low) to 5 (very high). */
	stress: number | null;
}

/** Each measure's mean over the notes from `from` to `to`, both days included. */
export async function recoveryMeans(from: string, to: string): Promise<RecoveryMeans> {
	const [row] = await query<RecoveryMeans>(
		`select count(*)::int as notes, avg(energy)::float8 as energy,
			avg(sleep_hours)::float8 as sleep, avg(soreness)::float8 as soreness,
			avg(stress)::float8 as stress
		from recovery_notes where noted_on between $1::date and $2::date`,
		[from, to]
	);
	return row!;
}
