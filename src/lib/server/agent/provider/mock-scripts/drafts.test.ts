/**
 * A drafter's request is answered by its own draft script, whatever words the request quotes. The
 * periodisation scripts match the owner's words ('plan the block', 'deload', 'taper') and the
 * programming-proposals script matches 'next cycle' and 'next block', and a next-cycle draft's
 * request carries those words, so without the guard the draft call was answered with a tool call,
 * the draft failed, and no proposal was stored (e2e/coach-inbox.serial.e2e.ts).
 */
import { describe, expect, it } from 'vitest';
import { draftRequest, type DraftKind } from '../../proposals/draft.ts';
import { MockProvider } from '../mock.ts';
import { MOCK_SCRIPTS } from './index.ts';

const provider = new MockProvider(MOCK_SCRIPTS, { overrides: () => ({}) });

/** The mock's answer to one draft call, as the drafter sends it. */
async function answerTo(kind: DraftKind, request: string) {
	const { message } = await provider
		.stream(draftRequest(kind, { request, data: { exercises: [] } }), new AbortController().signal)
		.final();
	return message;
}

/** The script that answers an owner's message, the way the provider picks it. */
const scriptFor = (text: string) =>
	MOCK_SCRIPTS.find((each) => each.matches?.(text) ?? false)?.name;

describe('the mock coach answers a drafter’s request with the draft', () => {
	it.each([
		'Plan the block after this one: keep building strength, and end with a deload.',
		'Plan the block after this one, and end with a taper.',
		'Fix the week that clashes with the run, and end with a taper.',
		'Plan the next cycle: keep building strength, and end with a deload.'
	])('answers the next-cycle draft for %j with JSON, not a tool call', async (request) => {
		const message = await answerTo('next_cycle', request);
		expect(message.stop_reason).toBe('end_turn');
		expect(message.content.map((block) => block.type)).toEqual(['text']);
		expect(
			JSON.parse(message.content.map((block) => (block.type === 'text' ? block.text : '')).join(''))
		).toMatchObject({
			title: 'Your next cycle'
		});
	});

	it('still plays the scripts for the owner’s own words', () => {
		expect(scriptFor('Plan the block for my next phase')).toBe('block-plan');
		expect(scriptFor('Schedule a deload this week')).toBe('deload-week');
		expect(scriptFor('Plan my next cycle')).toBe('next-cycle');
	});
});
