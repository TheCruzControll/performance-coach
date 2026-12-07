/**
 * What the session page and /workout's "What kind" step say (Instrument v2, Paper 4 · Train
 * "Logging off the plan"), pure. Apart from session-log.ts on purpose: /workout's empty page
 * (EmptyWorkout.svelte) is in every workout page's first paint and reads KIND_CHOICES, so these
 * words carry no mutation builder and none of the vocabulary's tables.
 */
import type { CustomMetric } from '#lib/domain/training/types.ts';
import type { OtherSessionKind } from '#lib/domain/training/vocabulary.ts';
import type { WorkoutView } from '#lib/domain/workout/index.ts';

/** The "What kind" list, in Paper's order and words. */
export const KIND_CHOICES: readonly { value: OtherSessionKind; label: string }[] = [
	{ value: 'class', label: 'Class' },
	{ value: 'pad_work', label: 'Pad work' },
	{ value: 'sparring', label: 'Sparring' },
	{ value: 'technical', label: 'Technical' },
	{ value: 'conditioning', label: 'Conditioning' },
	{ value: 'mobility', label: 'Mobility' },
	{ value: 'strength_conditioning', label: 'Strength and conditioning' },
	{ value: 'custom', label: 'Something else' }
];

/** A metric's value in its row: '5', '120.5 kcal', 'Yes', 'No', the text, or 'Add'. */
export function metricValue(m: CustomMetric): string {
	if (typeof m.value === 'boolean') return m.value ? 'Yes' : 'No';
	if (typeof m.value === 'number') return m.unit ? `${m.value} ${m.unit}` : String(m.value);
	return m.value.trim() || 'Add';
}

/** How was it?'s fixed words (Paper F8): the heading, the effort question, the note's sheet. */
export const AFTER_WORDS = {
	title: 'How was it?',
	effort: 'How hard was it?',
	noteTitle: 'A note about this session'
} as const;

/** The link under Save: it opens the one note's sheet. */
export const noteLink = (notes: string | null): string =>
	notes?.trim() ? 'Change the note' : 'Add a note';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = [
	'January',
	'February',
	'March',
	'April',
	'May',
	'June',
	'July',
	'August',
	'September',
	'October',
	'November',
	'December'
];

/** The device's calendar day at `ms`, as a comparable key. */
const dayKey = (ms: number) => {
	const d = new Date(ms);
	return d.getFullYear() * 10_000 + d.getMonth() * 100 + d.getDate();
};

/**
 * The line under an own session's title, by the device's calendar: 'Today · your own session',
 * 'Yesterday · …', or its date ('Monday 16 November · …').
 */
export function ownSessionLine(startedAt: string, now: number): string {
	const started = Date.parse(startedAt);
	const day = dayKey(started);
	const yesterday = new Date(now);
	yesterday.setDate(yesterday.getDate() - 1);
	const d = new Date(started);
	const words =
		day === dayKey(now)
			? 'Today'
			: day === dayKey(yesterday.getTime())
				? 'Yesterday'
				: `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
	return `${words} · your own session`;
}

/** What the class's live screen says under the clock, once the plan's words have run out. */
const FINISH_WHEN_OUT = 'Finish when you’re out.';

/**
 * The hint under the class clock (Paper F7): a planned class's minutes and effort, `90 min planned
 * at effort 7. Finish when you’re out.`, or a session of your own's `The clock is all there is to do.
 * Finish when you’re out.` The plan's target intensity stays on screen (spec Q7).
 */
export function classHint(view: WorkoutView): string {
	const plan = view.kit?.kind === 'other' ? view.kit.other : null;
	if (view.workout.plannedSessionId === null || !plan) {
		return `The clock is all there is to do. ${FINISH_WHEN_OUT}`;
	}
	const effort = plan.targetRpe !== null ? ` at effort ${plan.targetRpe}` : '';
	return `${plan.durationMinutes} min planned${effort}. ${FINISH_WHEN_OUT}`;
}

/** The class clock's hint while its stopwatch is paused (the × menu's Pause). */
export const CLASS_PAUSED_HINT = 'Paused. The × menu resumes it.';

/** How was it?'s Save, which ends the session: `Save class`, or `Save session` for any other kind. */
export const saveWords = (kind: OtherSessionKind): string =>
	kind === 'class' ? 'Save class' : 'Save session';
