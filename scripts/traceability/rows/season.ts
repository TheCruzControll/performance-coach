/**
 * The season journey (e2e/season-story.ts, #672): one owner's season through the real screens,
 * with the world moved forward a week at a time. One test, run on an iPhone (SEASON) and in a
 * 1440 × 900 window (SEASON_DESKTOP), by the scheduled CI run only. Its one title covers seven acts,
 * so a row that cites it names, in a comment on the proof, the act and the assertion that fails if
 * the requirement breaks. It proves nothing of the cycle review's sections beyond their presence
 * and their counts, the weight trend or the e1RM against an oracle of its own, WebKit, or a weekday
 * other than the one it has passed on (docs/known-issues.md: a Saturday in London). What it meets
 * only through a knownDefect marker is a gap: S1, S2 and S6 in docs/known-issues.md, and S9, an
 * open question for the owner. S3, S8 and S10 are fixed, and the story asserts them plainly.
 */
export const SEASON = 'e2e/season.serial.e2e.ts';
export const SEASON_DESKTOP = 'e2e/season-desktop.serial.e2e.ts';
export const STORY =
	'a season: onboarding, the build, weeks of logging, a review, a re-plan, a deload, the next block and the coach';

/**
 * Where the season is the journey a row asks for (the multiple-concurrent-disciplines journey of
 * PRD §19 and M7's criterion 2): what it has not yet shown, from docs/known-issues.md ("The
 * Playwright journey that runs M7 across disciplines has passed on one weekday only").
 */
export const SEASON_JOURNEY_GAP = {
	why: 'The season runs the journey, but only in a scheduled or manual CI run’s serial legs (neither file is an e2e/journey-* file, so no pull request runs it), only on Chromium (WebKit runs the journey-* files alone), and its path differs by weekday: it has passed on a Saturday in London only (docs/known-issues.md), so the other six weekdays’ paths are unproven.',
	closes:
		'The season passing in scheduled runs on all seven weekdays, recorded in docs/known-issues.md as it closes that entry, and once on WebKit (in the WebKit leg, or as a journey-* file).',
	who: 'agent'
} as const;
