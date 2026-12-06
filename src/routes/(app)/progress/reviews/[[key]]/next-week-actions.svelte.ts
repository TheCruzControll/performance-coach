/**
 * What next week's decision (NextWeek) does with its form once JavaScript runs, fetched on the
 * first tap so the review the page awaits stays small. A cycle review's next-block card
 * (NextBlock) posts ?/startCycle through send the same way:
 * - a post goes in place (the form action's JSON answer), aria-busy while it is on its way, and
 *   a second one meanwhile, or one made offline, posts nothing
 * - applied (only a `success` that carries an `href`): the toast ('Next week updated · version 4 ·
 *   …') and Train at next week. A `redirect` is the framework's to follow (applyAction)
 * - kept, too late or changed meanwhile: the review reloads, and shows it; a refusal that says why
 *   (a next block's preview gone stale) says so on the reloaded card
 * - a refused post (nothing taken) says why; a post that failed on its way says the plan has
 *   not changed, and the next tap (Try again) posts the same form again. Keep's say so in its
 *   sheet, or on the card (`onPage`) when the owner closed the sheet before the answer came
 * - a kept, applied-meanwhile or changed-meanwhile answer reloads the review, whose opener is gone:
 *   the focus goes to the review's title
 * - both sheets close when the page navigates (NextWeekSheets), so none outlives its review
 * - a row of the changes opens its sheet (openChange) and Keep opens the Keep sheet (act); both are
 *   one module (NextWeekSheets), fetched and mounted here with the first of them. A sheet's
 *   actions do nothing once it is closed, and a post's answer touches the sheet and the page only
 *   while they are still the ones it was sent from: a late answer lands on the review it was sent
 *   for (its toast is the one thing it still says anywhere)
 * - Propose again (a stale or late deload) posts ?/proposeAgain (proposeAgain below): a fresh
 *   proposal opens its inbox page (/coach/proposals/<id>), any other answer is its note, and a
 *   failure is Try again
 */
import { mount, tick } from 'svelte';
import { applyAction, deserialize } from '$app/forms';
import { resolve } from '$app/paths';
import { goto, invalidateAll } from '$app/navigation';
import { proposeAgainRequest } from '#lib/client/coach/proposals.ts';
import { PROPOSE_AGAIN_FAILED, proposeNote } from '#lib/domain/coach/propose-again.ts';
import { toast } from '#lib/ui/toast.svelte.ts';
import type { NextWeekItemView } from './load.ts';
import { choiceOptions, type Choice } from './next-week-words.ts';

type Mode = 'decide' | 'keep' | 'startCycle' | 'proposeAgain';

/** The decision's state, which these change. */
export interface NextWeekUi {
	pending: Mode | null;
	/** What went wrong; null when nothing did. */
	failure: string | null;
	/** The post `failure` is about, shown on the card (decide) or in Keep's sheet. */
	failed: Mode | null;
	/** Keep's failure came after its sheet closed: the card says it, as it says a decide's. */
	onPage?: boolean;
	/**
	 * The failure is a refusal that says why, not a post that failed: a next block's preview gone
	 * stale (the review has reloaded with the fresh one). It reads as a line, not an alert.
	 */
	refused?: boolean;
	/** Propose again's answer when it made no proposal: the engine's sentence, or the reason. */
	note?: string | null;
}

/**
 * Both sheets, once mounted (NextWeekSheets): the change's, with the choices it offers and what
 * picking one does, and Keep's, with the reason typed so far. Flat, so the component binds them.
 */
export interface SheetsProps {
	changeOpen: boolean;
	label: string;
	why: string;
	options: { value: Choice; label: string }[];
	picked: Choice;
	onpick: (choice: Choice) => void;
	keepOpen: boolean;
	keepTitle: string;
	keepLead: string;
	note: string | null;
	ui: NextWeekUi;
	onkeep: () => void;
}

/** Keep's sheet: what it asks, in the words load.ts composed for this decision. */
export interface KeepWords {
	title: string;
	lead: string;
}

/**
 * Focuses the review's title once nothing holds the focus. A closing sheet is still a modal for its
 * slide-out, and the page behind it is inert until then, so this waits for it to close: it hands
 * the focus back to an opener only if that is still on the page, and the decision removed it.
 */
async function titleWhenFree() {
	await tick();
	const open = document.querySelector<HTMLDialogElement>('dialog[open]');
	if (open) await new Promise((done) => open.addEventListener('close', done, { once: true }));
	await tick();
	const at = document.activeElement;
	if (at && at !== document.body) return;
	document.getElementById('review-title')?.focus();
}

const FAILED = 'Couldn’t save it. Your plan hasn’t changed. Try again.';

const idle: NextWeekUi = { pending: null, failure: null, failed: null };
const sheets: SheetsProps = $state({
	changeOpen: false,
	label: '',
	why: '',
	options: [],
	picked: 'proposed',
	onpick: () => {},
	keepOpen: false,
	keepTitle: '',
	keepLead: '',
	note: null,
	ui: idle,
	onkeep: () => {}
});
/** The form Keep's sheet belongs to: another review's decision has its own, with no reason typed. */
let keeping: HTMLFormElement | undefined;
let mounted: Promise<void> | undefined;

/**
 * The sheets' own chunk (BottomSheet, ChoiceGroup, TextArea and their styles), fetched and mounted
 * once, with the first tap on a change or on Keep. A failed fetch is tried again by the next tap.
 */
function mountSheets(): Promise<void> {
	return (mounted ??= import('./NextWeekSheets.svelte').then(
		({ default: Sheets }) => void mount(Sheets, { target: document.body, props: sheets }),
		(error: unknown) => {
			mounted = undefined;
			throw error;
		}
	));
}

/**
 * A change's row was tapped: its sheet opens with the choices it offers and the one made now, and
 * picking one calls `onpick`. Rejects if the sheets' code fails to load (the row says so).
 */
export async function openChange(
	item: NextWeekItemView,
	picked: Choice,
	onpick: (choice: Choice) => void
): Promise<void> {
	Object.assign(sheets, {
		label: item.label,
		why: item.why,
		options: choiceOptions(item),
		picked,
		// A sheet that has closed picks nothing.
		onpick: (choice: Choice) => {
			if (sheets.changeOpen) onpick(choice);
		}
	});
	sheets.changeOpen = true;
	try {
		await mountSheets();
	} catch (error) {
		sheets.changeOpen = false;
		throw error;
	}
}

/** The decision's form was submitted: Keep opens its sheet, the other posts in place. */
export async function act(
	form: HTMLFormElement,
	ui: NextWeekUi,
	submitter: HTMLElement | null,
	keep: KeepWords
): Promise<void> {
	if (submitter?.getAttribute('formaction') !== '?/keep') return send(form, ui, 'decide');
	Object.assign(sheets, {
		keepTitle: keep.title,
		keepLead: keep.lead,
		ui,
		// A closed sheet keeps nothing.
		onkeep: () => {
			if (sheets.keepOpen) void send(form, ui, 'keep', form);
		}
	});
	if (keeping !== form) sheets.note = null;
	keeping = form;
	ui.onPage = false;
	sheets.keepOpen = true;
	try {
		await mountSheets();
	} catch {
		// As the decision does when this module fails to load: Keep posts as it would without JavaScript.
		sheets.keepOpen = false;
		keeping = undefined;
		form.action = (submitter as HTMLButtonElement).formAction;
		form.submit();
	}
}

/**
 * Post `form` to ?/decide or ?/keep (with the sheet's reason, when `keep` is the form Keep's sheet
 * belongs to) in place. The answer is for the review the post was sent from: should the owner have
 * moved on, it closes nothing and navigates nowhere.
 */
export async function send(
	form: HTMLFormElement,
	ui: NextWeekUi,
	mode: Mode,
	keep?: HTMLFormElement,
	fields?: Record<string, string>
): Promise<void> {
	if (ui.pending || !navigator.onLine) return;
	ui.pending = mode;
	ui.failure = ui.failed = null;
	ui.refused = false;
	const body = new FormData(form);
	for (const [name, value] of Object.entries(fields ?? {})) body.set(name, value);
	if (keep) body.set('note', sheets.note ?? '');
	const from = location.pathname;
	const here = () => location.pathname === from;
	/** A failure is the sheet's to say while it is open, the card's once it is closed. */
	const fail = (message: string) => {
		[ui.failure, ui.failed] = [message, mode];
		ui.onPage = mode !== 'keep' || !(keep && keeping === keep && sheets.keepOpen);
	};
	const closeSheet = () => {
		if (keep && keeping === keep) sheets.keepOpen = false;
	};
	try {
		const response = await fetch(`?/${mode}`, {
			method: 'POST',
			body,
			headers: { accept: 'application/json', 'x-sveltekit-action': 'true' }
		});
		const result = deserialize(await response.text());
		if (result.type === 'success' && result.data?.href) {
			toast.show(String(result.data.words), { tone: 'positive' });
			closeSheet();
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- Train's path from forms/reviews.ts
			if (here()) await goto(String(result.data.href));
		} else if (result.type === 'redirect') {
			closeSheet();
			if (here()) await applyAction(result);
		} else if (result.type === 'failure' && result.status === 400) {
			fail(String(result.data?.message ?? FAILED));
		} else if (result.type === 'success' || result.type === 'failure') {
			closeSheet();
			const message = result.type === 'failure' && result.data?.message;
			if (here()) {
				await invalidateAll();
				// The opener (Keep, the amber) goes with the decision, kept here or elsewhere meanwhile:
				// the review's title is where it reads on.
				if (!message) void titleWhenFree();
			}
			if (message) {
				fail(String(message));
				// Refused with a reason after the review reloaded (409): a next block's stale preview.
				ui.refused = mode === 'startCycle' && result.type === 'failure' && result.status === 409;
			}
		} else fail(FAILED);
	} catch {
		fail(FAILED);
	} finally {
		ui.pending = null;
	}
}

/**
 * 'Ask for a new one' on a stale or late deload: the request is proposeAgainRequest (the same one
 * m7/50's proposal card sends). A fresh proposal opens its inbox page (the review still points at
 * the stale one, so it is not reloaded); any other answer is its note under the row; a failure
 * says so with Try again, which sends the same request again. A second tap meanwhile sends nothing.
 */
export async function proposeAgain(ui: NextWeekUi): Promise<void> {
	if (ui.pending || !navigator.onLine) return;
	ui.pending = 'proposeAgain';
	ui.failure = ui.failed = ui.note = null;
	const from = location.pathname;
	try {
		const outcome = await proposeAgainRequest();
		if (outcome.status === 'failed')
			[ui.failure, ui.failed] = [PROPOSE_AGAIN_FAILED, 'proposeAgain'];
		else if (outcome.status === 'proposed') {
			// The fresh proposal's inbox page, as m7/50's Detail opens it, unless the owner has moved on.
			// The finally below resets the busy state even when the navigation fails.
			if (location.pathname === from)
				await goto(resolve('/(app)/coach/proposals/[[id]]', { id: outcome.id }));
		} else ui.note = proposeNote(outcome);
	} catch {
		[ui.failure, ui.failed] = [PROPOSE_AGAIN_FAILED, 'proposeAgain'];
	} finally {
		ui.pending = null;
	}
}
