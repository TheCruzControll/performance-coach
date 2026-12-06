/**
 * The coach's states for the axe audit (e2e/a11y-suite.ts, run by a11y-dark.e2e.ts and
 * a11y-light.e2e.ts, every browser project): each case opens one designed state and leaves it on
 * screen. Coach slices add their states here, one entry each, so a11y-suite.ts keeps a single
 * import (M5 plan).
 */
import { expect, type Page } from '@playwright/test';
import { openWorkoutPanel } from './design-workout';
import { gotoHydrated } from './support';

export interface CoachA11yCase {
	name: string;
	/** Open the state; the audit runs on whatever is then on screen. */
	open: (page: Page) => Promise<void>;
}

/** /design → Coach, its code loaded (the tabs only switch once the page has hydrated). */
export async function openCoachPanel(page: Page): Promise<void> {
	await gotoHydrated(page, '/design');
	await page.getByRole('tab', { name: 'Coach' }).click();
	await expect(page.getByRole('heading', { name: 'Untrusted text' })).toBeVisible();
}

export const COACH_A11Y: readonly CoachA11yCase[] = [
	{ name: '/design → Coach, every answer state', open: openCoachPanel },
	{
		name: '/design → Coach with a method open, every block shown and an answer streamed',
		open: async (page) => {
			await openCoachPanel(page);
			await page.getByTestId('show-all-blocks').click();
			const next = page.getByTestId('stream-next');
			while ((await next.textContent())?.trim() !== 'Start again') await next.click();
			await expect(page.getByTestId('answer-streaming').getByTestId('answer-block')).toHaveCount(6);
			// The method is in the answer's sources sheet, which stays open for the audit (v2/19b).
			await page.getByTestId('answer-full').getByTestId('answer-sources').click();
			await expect(page.getByTestId('sources-sheet')).toBeVisible();
		}
	},
	{
		name: '/design → Coach with a message typed in the focused composer, Thinking held still',
		open: async (page) => {
			await page.emulateMedia({ reducedMotion: 'reduce' });
			await openCoachPanel(page);
			const ready = page.getByTestId('composer-ready');
			await ready.getByRole('textbox', { name: 'Message' }).fill('How is my bench going?');
			await expect(ready.getByRole('button', { name: 'Send' })).toBeEnabled();
			await expect(page.getByTestId('notice-provider')).toBeVisible();
		}
	},
	{
		name: '/design → Coach, a proposal card accepted, beside its other states',
		open: async (page) => {
			await openCoachPanel(page);
			const card = page.getByTestId('proposal-live');
			await card.getByRole('button', { name: 'Accept' }).click();
			await expect(card.getByTestId('proposal-version')).toBeVisible();
			// Every decided card is one sentence (v2/19f); an older open one's Accept is quiet.
			await expect(page.getByTestId('proposal-superseded')).toContainText('This no longer applies');
			await expect(
				page.getByTestId('proposal-older').getByTestId('proposal-accept')
			).toHaveAttribute('data-variant', 'secondary');
		}
	},
	{
		name: '/design → Coach, a proposal card rejected, beside Couldn’t save, offline and revised',
		open: async (page) => {
			await openCoachPanel(page);
			const card = page.getByTestId('proposal-live');
			// Not now, on /design, declines it at once (the conversation opens its sheet).
			await card.getByRole('button', { name: 'Not now' }).click();
			await expect(card.getByTestId('proposal-state')).toContainText(
				'Not now. Your plan stays as it is.'
			);
			// The card's red line, and not the desk row's card that says the same (v2/19g).
			await expect(
				page.getByTestId('proposal-failed-save').getByTestId('proposal-failure')
			).toContainText('That didn’t save');
			await expect(page.getByTestId('proposal-offline')).toBeVisible();
			await expect(page.getByTestId('proposal-revised')).toContainText('revised');
		}
	},
	{
		name: '/design → Workout, the exercise history sheet by exercise id alone, offline',
		open: async (page) => {
			const panel = await openWorkoutPanel(page);
			await page.context().setOffline(true);
			await panel.getByTestId('open-history-by-id').click();
			await expect(page.getByTestId('exercise-history-offline')).toContainText(
				'Exercise history needs a connection'
			);
		}
	},
	{
		name: '/coach/proposals, the Proposals inbox: empty, or the list',
		open: async (page) => {
			await gotoHydrated(page, '/coach/proposals');
			await expect(
				page.getByTestId('inbox-empty').or(page.getByTestId('filter-all'))
			).toBeVisible();
		}
	},
	{
		name: '/profile/coach, What the coach knows: nothing known yet (the rows and the sheet are audited in coach-memory-panel)',
		open: async (page) => {
			await gotoHydrated(page, '/profile/coach');
			await expect(
				page.getByRole('heading', { level: 1, name: 'What the coach knows' })
			).toBeVisible();
			await expect(page.getByTestId('knows-empty')).toBeVisible();
		}
	},
	{
		name: '/coach/usage, today against the daily limit',
		open: async (page) => {
			await gotoHydrated(page, '/coach/usage');
			await expect(page.getByTestId('usage-today')).toBeVisible();
			await expect(page.getByTestId('usage-limit')).toBeVisible();
		}
	},
	{
		name: '/coach/usage/answers, every answer',
		open: async (page) => {
			await gotoHydrated(page, '/coach/usage/answers');
			await expect(page.getByRole('heading', { level: 1, name: 'Every answer' })).toBeVisible();
		}
	},
	{
		name: '/coach/history/archived, Archived conversations: nothing archived yet (the rows and an archived conversation are audited in coach-threads)',
		open: async (page) => {
			await gotoHydrated(page, '/coach/history/archived');
			await expect(page.getByRole('heading', { level: 1, name: 'Archived' })).toBeVisible();
			await expect(page.getByTestId('archived-empty')).toBeVisible();
		}
	},
	{
		name: '/coach/history, the conversations’ empty state, with About your coach’s rows',
		open: async (page) => {
			await gotoHydrated(page, '/coach/history');
			await expect(page.getByTestId('coach-empty')).toBeVisible();
			await expect(page.getByTestId('knows-link')).toBeVisible();
		}
	},
	{
		name: '/coach, a question asked offline: the question and its notice with Retry',
		open: async (page) => {
			await gotoHydrated(page, '/coach');
			await page.context().setOffline(true);
			const form = page.getByRole('form', { name: 'Message your coach' });
			await form.getByRole('textbox', { name: 'Message' }).fill('How is my bench going?');
			await form.getByRole('button', { name: 'Send' }).click();
			// The turn's offline notice; the stream client's when it had not loaded yet; or the
			// conversation's, when its code was not loaded (and the service worker not yet in control).
			const notice = page
				.getByTestId('turn-notice')
				.or(page.getByTestId('stream-failed'))
				.or(page.getByTestId('thread-failed'));
			await expect(notice.getByRole('button', { name: 'Try again' })).toBeVisible();
		}
	}
];
