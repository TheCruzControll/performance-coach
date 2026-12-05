/**
 * Counts as words: 'two', 'seven', 'twelve', and digits from thirteen on. No imports, so a screen
 * that only needs a count in words (the sign-in screen) does not pull in the program's calendar
 * code with it.
 */

/** 0 to 12 in words, 'none' for 0. */
export const NUMBER_WORDS = [
	'none',
	'one',
	'two',
	'three',
	'four',
	'five',
	'six',
	'seven',
	'eight',
	'nine',
	'ten',
	'eleven',
	'twelve'
] as const;

/** 0 to 12 in words, larger as digits: 'four', '14'. */
export const inWords = (n: number): string => NUMBER_WORDS[n] ?? String(n);
