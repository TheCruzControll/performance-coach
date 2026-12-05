/**
 * The recovery codes' text, copy and download, shared by the setup screen and Security (v2/04c).
 * The file text, its name and the toasts are what the owner keeps, so they are pinned here.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { codesAsText, copyCodes, downloadCodes } from './recovery-codes.ts';
import { toast } from './toast.svelte.ts';

const CODES = ['K7QM-2XRD-9HTV-4BNP-6WJC-3FZL', 'AAAA-BBBB-CCCC-DDDD-EEEE-FFFF'];

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('codesAsText', () => {
	it('is the file text: a heading, the host and the day, the instructions, then the numbered codes', () => {
		vi.stubGlobal('location', { host: 'coach.example.test' });
		const today = new Date().toISOString().slice(0, 10);
		expect(codesAsText(CODES).split('\n')).toEqual([
			'Performance Coach — recovery codes',
			`coach.example.test · created ${today}`,
			'',
			'Each code works once. If you lose your passkeys, open the sign-in screen,',
			'choose "Use a recovery code", then add a new passkey.',
			'',
			'01  K7QM-2XRD-9HTV-4BNP-6WJC-3FZL',
			'02  AAAA-BBBB-CCCC-DDDD-EEEE-FFFF',
			''
		]);
	});
});

describe('copyCodes', () => {
	it('copies the same text and says so', async () => {
		vi.stubGlobal('location', { host: 'coach.example.test' });
		const writeText = vi.fn(() => Promise.resolve());
		vi.stubGlobal('navigator', { clipboard: { writeText } });
		const show = vi.spyOn(toast, 'show').mockImplementation(() => 0);
		await copyCodes(CODES);
		expect(writeText).toHaveBeenCalledWith(codesAsText(CODES));
		expect(show).toHaveBeenCalledWith('Recovery codes copied', { tone: 'positive' });
	});

	it('says to download the codes when the clipboard refuses', async () => {
		vi.stubGlobal('navigator', {
			clipboard: { writeText: () => Promise.reject(new Error('denied')) }
		});
		const show = vi.spyOn(toast, 'show').mockImplementation(() => 0);
		await copyCodes(CODES);
		expect(show).toHaveBeenCalledWith('Couldn’t copy. Download the codes instead.', {
			tone: 'danger'
		});
	});
});

describe('downloadCodes', () => {
	it('downloads the text as performance-coach-recovery-codes.txt, then frees its link', async () => {
		vi.stubGlobal('location', { host: 'coach.example.test' });
		vi.useFakeTimers();
		const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:codes');
		const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
		const clicks: { download: string; href: string }[] = [];
		const link = {
			href: '',
			download: '',
			click() {
				clicks.push({ download: this.download, href: this.href });
			},
			remove: vi.fn()
		};
		vi.stubGlobal('document', { createElement: () => link, body: { append: vi.fn() } });
		try {
			downloadCodes(CODES);
			expect(clicks).toEqual([
				{ download: 'performance-coach-recovery-codes.txt', href: 'blob:codes' }
			]);
			const [blob] = createObjectURL.mock.calls[0] as [Blob];
			expect(blob.type).toBe('text/plain');
			expect(await blob.text()).toBe(codesAsText(CODES));
			vi.runAllTimers();
			expect(revokeObjectURL).toHaveBeenCalledWith('blob:codes');
		} finally {
			vi.useRealTimers();
		}
	});
});
