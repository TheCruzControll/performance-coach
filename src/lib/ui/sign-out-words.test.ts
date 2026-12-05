import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { signOutPendingWords } from './sign-out-words';

describe('signOutPendingWords', () => {
	it('asks about one change in the singular, and deletes it', () => {
		expect(signOutPendingWords(1)).toEqual({
			title: 'Sign out and lose 1 change?',
			description:
				'1 workout change on this device hasn’t reached the server. Signing out deletes it.',
			remove: 'Sign out and delete it'
		});
	});

	it('asks about more in the plural, the count in digits, and deletes them', () => {
		expect(signOutPendingWords(3)).toEqual({
			title: 'Sign out and lose 3 changes?',
			description:
				'3 workout changes on this device haven’t reached the server. Signing out deletes them.',
			remove: 'Sign out and delete them'
		});
		expect(signOutPendingWords(2).title).toBe('Sign out and lose 2 changes?');
		expect(signOutPendingWords(14).description).toMatch(/^14 workout changes /);
	});

	it('says this device, never this phone: the sheet opens at a desk too', () => {
		for (const count of [1, 2, 12]) {
			const { title, description, remove } = signOutPendingWords(count);
			expect(description).toContain('on this device');
			expect(`${title} ${description} ${remove}`).not.toMatch(/phone/);
		}
	});

	it('imports nothing, so the sheet’s chunk loads no other code with it', () => {
		const source = readFileSync(new URL('./sign-out-words.ts', import.meta.url), 'utf8');
		expect(source).not.toMatch(/^\s*(import|export\s+\*|export\s+\{[^}]*\}\s+from)\b/m);
	});
});
