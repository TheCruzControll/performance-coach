/**
 * The season journey (e2e/season-story.ts, #672): one owner's season through the real screens,
 * with the world moved forward a week at a time. One test, run on an iPhone (SEASON) and in a
 * 1440 × 900 window (SEASON_DESKTOP), by the scheduled CI run only. Its one title covers seven acts,
 * so a row that cites it names, in a comment on the proof, the act and the assertion that fails if
 * the requirement breaks. It proves nothing of act 1's schedule, the cycle review's sections beyond
 * their presence, the weight trend or the e1RM against an oracle of its own, WebKit, or a weekday
 * other than the one it ran on. What it meets only through a knownDefect marker (S1, S2, S3, S6 and
 * S8 in docs/known-issues.md) is a gap.
 */
export const SEASON = 'e2e/season.serial.e2e.ts';
export const SEASON_DESKTOP = 'e2e/season-desktop.serial.e2e.ts';
export const STORY =
	'a season: onboarding, the build, weeks of logging, a review, a re-plan, a deload, the next block and the coach';
