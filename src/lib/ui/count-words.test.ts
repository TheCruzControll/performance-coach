import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { inWords, NUMBER_WORDS } from './count-words';
import { inWords as weekLinesInWords } from './program/week-lines';

describe('inWords', () => {
	it('says none to twelve in words', () => {
		expect(inWords(0)).toBe('none');
		expect(inWords(1)).toBe('one');
		expect(inWords(2)).toBe('two');
		expect(inWords(7)).toBe('seven');
		expect(inWords(12)).toBe('twelve');
		expect(NUMBER_WORDS).toHaveLength(13);
	});

	it('writes thirteen and more, and anything that is not a count, as digits', () => {
		expect(inWords(13)).toBe('13');
		expect(inWords(100)).toBe('100');
		expect(inWords(-1)).toBe('-1');
		expect(inWords(1.5)).toBe('1.5');
	});

	it('is the one the week’s words re-export', () => {
		expect(weekLinesInWords).toBe(inWords);
	});

	it('imports nothing, so a screen that counts in words loads no other code with it', () => {
		const source = readFileSync(new URL('./count-words.ts', import.meta.url), 'utf8');
		expect(source).not.toMatch(/^\s*(import|export\s+\*|export\s+\{[^}]*\}\s+from)\b/m);
	});
});
