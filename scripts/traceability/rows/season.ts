/**
 * The season journey (e2e/season-story.ts, #672): one owner's season through the real screens,
 * with the world moved forward a week at a time. One test, run on an iPhone (SEASON) and in a
 * 1440 × 900 window (SEASON_DESKTOP), by scheduled and manual CI runs only (both files on Chromium,
 * and SEASON on WebKit too: scripts/ci-legs.ts NIGHTLY_WEBKIT). Its one title covers seven acts,
 * so a row that cites it names, in a comment on the proof, the act and the assertion that fails if
 * the requirement breaks. It proves nothing of the cycle review's sections beyond their presence
 * and their counts, the weight trend or the e1RM against an oracle of its own, or a weekday other
 * than the ones it has passed on in CI (NIK-180: a Saturday and a Sunday). It runs on
 * WebKit from the change that added NIGHTLY_WEBKIT; its first scheduled run is still to be
 * recorded. What it meets only through a knownDefect marker is a gap: S2 (NIK-156)
 * and S9 (NIK-157), an open question for the owner. S3, S6, S8 and S10 are fixed, and
 * the story asserts them plainly.
 */
export const SEASON = 'e2e/season.serial.e2e.ts';
export const SEASON_DESKTOP = 'e2e/season-desktop.serial.e2e.ts';
export const STORY =
	'a season: onboarding, the build, weeks of logging, a review, a re-plan, a deload, the next block and the coach';

/**
 * Where the season is the journey a row asks for (the multiple-concurrent-disciplines journey of
 * PRD §19 and M7's criterion 2): what it has not yet shown, tracked by NIK-180.
 */
export const SEASON_JOURNEY_GAP = {
	why: 'The season runs the journey in scheduled and manual CI runs (not on pull requests: neither file is an e2e/journey-* file), on Chromium on both files and, from this change, on WebKit on the phone file; it has passed in CI on a Saturday (run 47555666151) and a Sunday (run 47640140168) on main, and its path differs by weekday, so five weekdays’ paths and a WebKit run are still to be recorded (NIK-180).',
	closes:
		'The season passing in scheduled runs on all seven weekdays, recorded in NIK-180 as it closes that entry, and once on WebKit (in the WebKit leg, or as a journey-* file).',
	who: 'agent'
} as const;
