/**
 * An alert raised while a modal sheet is open sits in the page behind it, which the sheet makes
 * inert (BottomSheet's showModal), so a screen reader does not read it. `sheetAlert(words)` is an
 * attachment for such an alert: while it is in the page and a sheet is open over it, the same
 * words are said from inside the sheet on top, in a visually hidden alert of its own, filled once
 * it is in place so the change is announced. That copy goes when the sheet closes or the alert
 * does. Nothing is added when no sheet is open, or when the alert is inside the sheet already, or
 * when the alert is not drawn at all (display: none, as the conversation's card is from 1024 px,
 * where its row stands for it and the desk's panel says the same alert): no one would hear it.
 */
import type { Attachment } from 'svelte/attachments';

/** The sheet on top: the last open dialog (a sheet opened over another comes after it). */
function topSheet(): HTMLDialogElement | undefined {
	const open = document.querySelectorAll<HTMLDialogElement>('dialog[open]');
	return open[open.length - 1];
}

export function sheetAlert(words: string): Attachment<HTMLElement> {
	return (node) => {
		const sheet = topSheet();
		if (!sheet || sheet.contains(node) || node.getClientRects().length === 0) return;
		const copy = document.createElement('p');
		copy.className = 'visually-hidden';
		copy.setAttribute('role', 'alert');
		copy.dataset.testid = 'sheet-alert';
		// Inside the sheet's own panel, which holds its focus, else the dialog itself.
		(sheet.querySelector(':scope > .sheet') ?? sheet).append(copy);
		const frame = requestAnimationFrame(() => (copy.textContent = words));
		const gone = () => {
			cancelAnimationFrame(frame);
			copy.remove();
		};
		sheet.addEventListener('close', gone, { once: true });
		return () => {
			sheet.removeEventListener('close', gone);
			gone();
		};
	};
}
