/**
 * /design → Workout for its specs (design-workout.e2e.ts, design-workout.desktop.e2e.ts) and the
 * axe audit (a11y-suite.ts): opening the section, picking a state, opening the set's sheets, and
 * answering the history sheet's endpoint with a fixture. A test that answers it runs with the service worker blocked:
 * on WebKit, page.route does not see requests from a page the service worker controls.
 */
import { expect, type Locator, type Page } from '@playwright/test';
import { gotoHydrated } from './support';

export const HISTORY_API = '**/api/exercises/*/history*';

/** The workout states, their code loaded (the button only works once the page has hydrated). */
export async function openWorkoutPanel(page: Page): Promise<Locator> {
	await gotoHydrated(page, '/design');
	await page.getByTestId('toggle-workout').click();
	const panel = page.getByTestId('workout-panel');
	await expect(panel.getByRole('heading', { name: 'Exercise history' })).toBeVisible();
	return panel;
}

/** Picks one state of a one-at-a-time component: the set screen's kind of set, 'set-kind'. */
export async function pick(panel: Locator, group: string, label: string): Promise<void> {
	const radio = panel.getByTestId(group).getByRole('radio', { name: label, exact: true });
	await radio.check();
	await expect(radio).toBeChecked();
}

/**
 * The set's sheets (v2/10c) by their opener on the panel, each with the dialog's name: N1 on a
 * barbell set and on a hold, N2, What happened?, Sets so far (with a set at hand, and with every
 * set done). All exercises is a screen (v2/11d), shown inline by its own button. The sync sheet's
 * four kinds (v2/12c) open from fixture outboxes: a change that did not save, what is kept on this
 * device, signed out and a recovery session.
 */
export const SET_SHEETS = {
	'open-numbers': 'Set 2 of 4',
	'open-hold': 'Set 1 of 3',
	'open-fewer': 'How many did you get?',
	'open-happened': 'What happened?',
	'open-sets': 'Romanian deadlift',
	'open-sets-done': 'Romanian deadlift',
	'open-sync-attention': 'A change didn’t save',
	'open-sync-fix': 'Fix set 2',
	'open-sync-kept': 'Kept on this device',
	'open-sync-signed-out': 'Sign in to sync',
	'open-sync-passkey': 'Add a passkey to sync'
} as const;

/** A sheet has finished opening: nothing animates in its dialog. */
export async function settled(dialog: Locator): Promise<void> {
	await expect
		.poll(() => dialog.evaluate((el) => el.getAnimations({ subtree: true }).length), {
			message: 'the sheet has settled'
		})
		.toBe(0);
}

/** Opens one of the set's sheets from its button on the panel, once it has finished opening. */
export async function openSheet(panel: Locator, opener: keyof typeof SET_SHEETS): Promise<Locator> {
	await panel.getByTestId(opener).click();
	const dialog = panel.page().getByRole('dialog', { name: SET_SHEETS[opener] });
	// BottomSheet starts its rise a frame after it opens, with the class `visible`.
	await expect(dialog).toHaveClass(/(^|\s)visible(\s|$)/);
	await settled(dialog);
	return dialog;
}

const done = (setIndex: number, weight: number, reps: number, rpe: number, day: number) => ({
	id: 900 + setIndex + day * 10,
	workoutId: `00000000-0000-4000-8000-00000000${String(day).padStart(4, '0')}`,
	setIndex,
	isSkipped: false,
	performedAt: `2026-10-${String(day).padStart(2, '0')}T18:0${setIndex}:00.000Z`,
	reps,
	seconds: null,
	metres: null,
	weight,
	assistance: null,
	unit: 'kg',
	rpe,
	missedReps: 0,
	isWarmup: false,
	isExtra: false
});

const TOP = done(1, 100, 5, 8, 30);

/** The endpoint's answer: two sessions newest first, a best e1RM and a rep PR. */
export const HISTORY = {
	exercise: {
		id: '00000000-0000-4000-8000-0000000d0101',
		name: 'Back squat',
		measure: 'reps',
		loadType: 'external'
	},
	previous: null,
	sets: [done(2, 85, 5, 7, 30), TOP, done(2, 82.5, 5, 7, 23), done(1, 97.5, 5, 8, 23)],
	next: null,
	records: {
		bestE1rm: { kind: 'estimated', value: 123.3, set: TOP },
		repMaxes: [{ reps: 5, weightKg: 100, set: TOP }]
	}
};

/** Answers the history endpoint with HISTORY. */
export const answerHistory = (page: Page) =>
	page.route(HISTORY_API, (route) => route.fulfill({ json: HISTORY }));
