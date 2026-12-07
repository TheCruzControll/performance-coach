/**
 * What the workout settings sheet (SettingsSheet.svelte) shows: each on/off setting as a row with
 * its label (On or Off at its end, v2/11c: no sentence under it), and only those this browser can
 * act on (feedback.ts's feedbackSupport). iOS Safari has no Vibration API, so its sheet offers
 * vibration only where the iPhone's haptic can tap (iOS 18, on Complete set) and desktop Safari's
 * none; a browser without Web Audio no tone, and one without the Screen Wake Lock no keep-awake.
 * Starting rest by itself works everywhere. Change the words here.
 */
import type { feedbackSupport } from '#lib/client/workout/feedback.ts';
import type { WorkoutSettings } from '#lib/client/workout/settings.ts';

/** The settings that are on or off: every one but the rest per class. */
export type SettingToggle = Exclude<keyof WorkoutSettings, 'rest'>;

export interface ToggleRow {
	key: SettingToggle;
	label: string;
}

type Support = ReturnType<typeof feedbackSupport>;

const ROWS: readonly (ToggleRow & { needs: keyof Support | null })[] = [
	{
		key: 'autoStartRest',
		label: 'Start rest after each set',
		needs: null
	},
	{
		key: 'sound',
		label: 'Sound when rest ends',
		needs: 'tone'
	},
	{
		key: 'vibration',
		label: 'Vibration',
		needs: 'vibration'
	},
	{
		key: 'keepAwake',
		label: 'Keep the screen awake',
		needs: 'wakeLock'
	}
];

/** The on/off rows this browser can act on, in order. */
export function toggleRows(support: Support): ToggleRow[] {
	return ROWS.filter((row) => row.needs === null || support[row.needs]).map(({ key, label }) => ({
		key,
		label
	}));
}
