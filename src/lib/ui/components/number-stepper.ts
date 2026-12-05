/**
 * NumberStepper's numbers, pure so they are tested without a browser: a number put on the field's
 * step, what was typed read as a number, and what leaving the field stores.
 *
 * The rule: leaving the field stores nothing unless the owner has edited its text since focus (any
 * edit counts, even one typed back to what it was), so a focus that types nothing keeps a value
 * stored off the step (24.5 km on a whole-km step) as it is.
 */

/** How a stepper's value moves: its bounds, its step, and the decimal places it rounds to. */
export interface StepperScale {
	min: number;
	max: number;
	step: number;
	places: number;
}

/** `next` on the nearest step, inside the bounds, at the field's places. */
export function clampRound(next: number, { min, max, step, places }: StepperScale): number {
	const snapped = Math.round(next / step) * step;
	const fixed = Number(snapped.toFixed(Math.max(places, 6)));
	return Math.min(max, Math.max(min, Number(fixed.toFixed(places))));
}

/** What was typed, as a number; null when it is blank or does not read as one. */
export function readTyped(text: string, parse?: (text: string) => number | null): number | null {
	const parsed = parse ? parse(text) : Number(text.replace(',', '.'));
	return text.trim() !== '' && parsed !== null && Number.isFinite(parsed) ? parsed : null;
}

/**
 * What leaving the field (blur, Enter, a key that steps) stores: null, which keeps the value
 * exactly as it is, when the owner has not edited the text since focus (`edited` is false) or it
 * is blank or not a number; otherwise the typed number on the step and inside the bounds. `scale`
 * is read after `parse` runs, because a `parse` can change the step (MetricField's tenths).
 */
export function committed(
	text: string,
	edited: boolean,
	scale: () => StepperScale,
	parse?: (text: string) => number | null
): number | null {
	if (!edited) return null;
	const typed = readTyped(text, parse);
	return typed === null ? null : clampRound(typed, scale());
}
