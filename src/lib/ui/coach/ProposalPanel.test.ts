/**
 * The desk's panel (ProposalPanel.svelte, v2/19g, spec 9.2) as the server renders it: closed, a
 * dialog named by the proposal's title, drawn as BottomSheet's right-hand panel from 1024 px. Its
 * body is ProposalCard's `panel` layout (ProposalCard.panel.test.ts), mounted only while open.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { ProposalCardView } from '#lib/domain/coach/cards.ts';
import ProposalPanel from './ProposalPanel.svelte';

const card: ProposalCardView = {
	id: '5d1c3a8e-2b4f-4c6d-8e9f-0a1b2c3d4e5f',
	kind: 'program_adjustment',
	status: 'proposed',
	title: 'Reverse lunges instead of split squats',
	rationale: 'You said you dislike split squats.',
	rows: [],
	impactLines: [],
	warnings: [],
	appliedVersion: null,
	supersededReason: null
};

describe('the desk’s panel', () => {
	it('is a dialog named by the proposal’s title, the right-hand panel from 1024 px', () => {
		const { body } = render(ProposalPanel, { props: { open: false, card } });
		const dialog = /<dialog[^>]*>/.exec(body)?.[0] ?? '';
		expect(dialog).toContain('data-testid="proposal-panel"');
		expect(dialog).toMatch(/class="[^"]*\bpanel\b/);
		const named = /aria-labelledby="([^"]+)"/.exec(dialog)?.[1];
		expect(body).toMatch(new RegExp(`<h2 id="${named}"[^>]*>${card.title}</h2>`));
	});

	it('mounts nothing of the card while it is closed', () => {
		const { body } = render(ProposalPanel, { props: { open: false, card } });
		expect(body).not.toContain('data-testid="proposal-card"');
	});
});
