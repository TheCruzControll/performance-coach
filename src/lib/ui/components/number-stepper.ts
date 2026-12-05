/**
 * NumberStepper's numbers, pure so they are tested without a browser: how a value is shown, where
 * a press of − or + lands, and what leaving the field stores. A value changes only when the owner
 * changes it: one stored off the field's step (a 72.5 % load on a 1 % step, a 5:47 pace on a 5 s
 * step, 24.5 km on a whole one) is shown as it is, kept through a focus that types nothing, and
 * moved from where it is.
 */

/** How a stepper's value moves: its bounds, its step, and the decimal places it rounds to. */
export interface StepperScale {
	min: number;
	max: number;
	step: number;
	places: number;
}

/** Slack for floating-point division and sums (0.73 / 0.01 = 72.99…, 0.1 + 0.2 = 0.30…04). */
const SLACK = 1e-9;
/** The most places a value is shown with: past them it is a conversion's tail, not what was stored. */
const MAX_PLACES = 6;

/** `next` on the nearest step, inside the bounds, at the field's places. */
export function clampRound(next: number, { min, max, step, places }: StepperScale): number {
	const snapped = Math.round(next / step) * step;
	const fixed = Number(snapped.toFixed(Math.max(places, 6)));
	return Math.min(max, Math.max(min, Number(fixed.toFixed(places))));
}

/**
 * Where a move to `next` from `from` lands (−, +, an arrow or Page key, Home, End, a hold's
 * repeat): the nearest step to `next`, inside the bounds, but never past it. From a value on the
 * step that is `next` itself; from one off it, the step the move reaches rather than the one
 * beyond: 72.5 % up by 1 % is 73 % (not 74 %), down is 72 %; 5:47 down by 5 s is 5:45 (not 5:40).
 */
export function movedTo(next: number, from: number, scale: StepperScale): number {
	const nearest = clampRound(next, scale);
	const direction = Math.sign(next - from);
	const past = (nearest - next) * direction > scale.step * SLACK;
	return past ? clampRound(nearest - direction * scale.step, scale) : nearest;
}

/** What was typed, as a number; null when it is blank or does not read as one. */
export function readTyped(text: string, parse?: (text: string) => number | null): number | null {
	const parsed = parse ? parse(text) : Number(text.replace(',', '.'));
	return text.trim() !== '' && parsed !== null && Number.isFinite(parsed) ? parsed : null;
}

/**
 * What leaving the field (blur, Enter, a key that steps) stores: the typed number on the step and
 * inside the bounds; null, which keeps the value exactly as it is, when the text is still `shown`,
 * the text focus put there (nothing typed, or typed and put back), or does not read as a number.
 */
export function committed(
	text: string,
	shown: string,
	scale: StepperScale,
	parse?: (text: string) => number | null
): number | null {
	if (text === shown) return null;
	const typed = readTyped(text, parse);
	return typed === null ? null : clampRound(typed, scale);
}

/**
 * What `ondraft` reports while typing: the value as a commit would leave it, so `value` itself
 * while the text is still `shown`; null when the text does not read as a number.
 */
export function drafted(
	text: string,
	shown: string,
	value: number,
	scale: StepperScale,
	parse?: (text: string) => number | null
): number | null {
	return text === shown ? value : committed(text, shown, scale, parse);
}

/**
 * The value as the field shows it, never as a number it is not: to the step's places (102.5 on a
 * 2.5 step), or to as many as it holds when it has more, up to six (24.5 on a whole step is 24.5,
 * not 25; 0.725 on a 0.01 step is 0.725). A value with a longer tail is a conversion (5000 m is
 * 3.1068… mi), shown to the step's places.
 */
export function shownNumber(value: number, places: number): string {
	for (let p = places; p <= MAX_PLACES; p += 1) {
		const fixed = Number(value.toFixed(p));
		if (Math.abs(fixed - value) <= SLACK * Math.max(1, Math.abs(value))) return String(fixed);
	}
	return String(Number(value.toFixed(places)));
}
