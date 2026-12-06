import { describe, expect, it } from 'vitest';
import { nameInSentence } from './names';

describe('nameInSentence', () => {
	it('lower-cases an ordinary name, as the spec writes it', () => {
		expect(nameInSentence('Bench press')).toBe('bench press');
		expect(nameInSentence('Single-leg Romanian deadlift')).toBe('single-leg romanian deadlift');
		expect(nameInSentence('Back squat')).toBe('back squat');
	});

	it('keeps a word in capitals, alone or in a hyphenated word', () => {
		expect(nameInSentence('RDL')).toBe('RDL');
		expect(nameInSentence('T-bar row')).toBe('T-bar row');
		expect(nameInSentence('DB bench press')).toBe('DB bench press');
		expect(nameInSentence('EZ-bar curl')).toBe('EZ-bar curl');
	});
});
