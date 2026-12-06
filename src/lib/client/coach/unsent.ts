/**
 * The question a Send could not send, kept for the reload that loads the stream client again
 * (the Coach screen, `+page.svelte`: Chromium keeps a failed module fetch for the document's
 * lifetime, so a second failure reloads the page): in this tab's session storage until the page
 * takes it back, once. Storage that refuses it, or that cannot even be read (the session's storage
 * blocked), loses only the question, never throws: both are read inside the try, as
 * proposals.ts's words are.
 */

/** Where the question waits for the reload. */
const KEPT = 'coach.unsent';

/** Keep `text` for the reload; lost, not thrown, where storage refuses it. */
export function keepUnsent(text: string, storage?: Storage): void {
	try {
		(storage ?? sessionStorage).setItem(KEPT, text);
	} catch {
		// Private browsing with no storage: the composer opens empty after the reload.
	}
}

/** The question kept for this page, once: it is forgotten as it is taken ('' when none). */
export function takeUnsent(storage?: Storage): string {
	try {
		const kept = storage ?? sessionStorage;
		const text = kept.getItem(KEPT) ?? '';
		kept.removeItem(KEPT);
		return text;
	} catch {
		return '';
	}
}
