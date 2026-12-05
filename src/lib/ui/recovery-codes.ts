/**
 * The one-time recovery codes as text: copied to the clipboard or downloaded as a file. Shared by
 * the setup screen's codes (v2/04c) and Security's Recovery codes screen, which show the same codes
 * (the same file text, file name and toasts from either). Browser only: it reads the location and
 * makes the download.
 */
import { toast } from './toast.svelte.ts';

export function codesAsText(codes: string[]): string {
	const date = new Date().toISOString().slice(0, 10);
	return [
		'Performance Coach — recovery codes',
		`${location.host} · created ${date}`,
		'',
		'Each code works once. If you lose your passkeys, open the sign-in screen,',
		'choose "Use a recovery code", then add a new passkey.',
		'',
		...codes.map((code, i) => `${String(i + 1).padStart(2, '0')}  ${code}`),
		''
	].join('\n');
}

export async function copyCodes(codes: string[]): Promise<void> {
	try {
		await navigator.clipboard.writeText(codesAsText(codes));
		toast.show('Recovery codes copied', { tone: 'positive' });
	} catch {
		toast.show('Couldn’t copy. Download the codes instead.', { tone: 'danger' });
	}
}

export function downloadCodes(codes: string[]): void {
	const url = URL.createObjectURL(new Blob([codesAsText(codes)], { type: 'text/plain' }));
	const link = document.createElement('a');
	link.href = url;
	link.download = 'performance-coach-recovery-codes.txt';
	document.body.append(link);
	link.click();
	link.remove();
	setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
