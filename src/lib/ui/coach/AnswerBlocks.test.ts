/**
 * An answer as the server renders it (v2/19b, section 4.3): each block's kind word first, no
 * kind on a note, the unchecked line, lists as rows, and 'Where this comes from' only when the
 * answer has a source or a method. The sheet itself is code-split and loads on the first press.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { CompletedBlock, RichNode, SourceRef } from '#lib/domain/coach/index.ts';
import AnswerBlocks from './AnswerBlocks.svelte';

const para = (text: string): RichNode => ({
	type: 'paragraph',
	children: [{ type: 'text', text }]
});

const squat: SourceRef = { type: 'workout', id: 'w-1', label: 'Lower body', date: '2026-11-16' };

function block(over: Partial<CompletedBlock> & Pick<CompletedBlock, 'kind'>): CompletedBlock {
	return {
		block: 0,
		method: null,
		ast: [para('Your squat went up.')],
		sources: [],
		grounded: true,
		...over
	};
}

const html = (blocks: CompletedBlock[]) => render(AnswerBlocks, { props: { blocks } }).body;

/** The markup of the block of this kind, from its opening tag to its close. */
const blockOf = (markup: string, kind: string) =>
	markup.match(new RegExp(`<li[^>]*data-kind="${kind}"[\\s\\S]*?</li>`))?.[0] ?? '';

describe('an answer as plain text', () => {
	it('opens each block that is not a note with its kind word, in the words’ own size', () => {
		const markup = html([
			block({ block: 0, kind: 'fact', ast: [para('It’s up 2.5 kg.')] }),
			block({ block: 1, kind: 'metric', method: 'Best set', ast: [para('3 × 5')] }),
			block({ block: 2, kind: 'recommendation', ast: [para('Keep the weight.')] }),
			block({ block: 3, kind: 'safety', ast: [para('Stop the movement.')] })
		]);
		// Svelte's server output puts hydration comments between the parts: only the order is checked.
		expect(blockOf(markup, 'fact')).toMatch(/>Fact<\/span>(?:\s|<!--[^>]*-->)*It’s up 2\.5 kg\./);
		expect(blockOf(markup, 'metric')).toMatch(/>Calculated<\/span>(?:\s|<!--[^>]*-->)*3 × 5/);
		expect(blockOf(markup, 'recommendation')).toContain('>Recommendation</span>');
		expect(blockOf(markup, 'safety')).toContain('>Safety</span>');
	});

	it('gives a note no kind word, and draws no box, icon or badge', () => {
		const markup = html([block({ block: 0, kind: 'note', ast: [para('Noted.')] })]);
		expect(blockOf(markup, 'note')).not.toContain('class="kind');
		expect(markup).not.toContain('class="badge');
		expect(markup).not.toContain('<svg');
	});

	it('puts a list-only block’s kind word on a line of its own, above the list', () => {
		const list: RichNode = {
			type: 'list',
			ordered: false,
			children: [{ type: 'item', children: [{ type: 'text', text: 'Squat' }] }]
		};
		const markup = html([block({ kind: 'fact', ast: [list] })]);
		expect(markup).toMatch(
			/<p[^>]*><span class="kind[^"]*">Fact<\/span><\/p>(?:\s|<!--[^>]*-->)*<ul/
		);
		expect(markup).toMatch(/class="rich rows[^"]*"/);
	});

	it('says a block the policy could not check, on a line of its own', () => {
		const markup = html([block({ kind: 'note', grounded: false, ast: [para('Unchecked.')] })]);
		expect(markup).toContain('data-testid="unchecked"');
		expect(markup).toContain('Not checked against your data</p>');
	});

	it('offers Where this comes from when a source or a method exists, and not otherwise', () => {
		expect(html([block({ kind: 'fact', sources: [squat] })])).toContain(
			'data-testid="answer-sources"'
		);
		expect(html([block({ kind: 'metric', method: 'Best set', ast: [para('3 × 5')] })])).toContain(
			'data-testid="answer-sources"'
		);
		expect(html([block({ kind: 'fact' })])).not.toContain('data-testid="answer-sources"');
	});

	it('shows the first 12 blocks, then Show all', () => {
		const blocks = Array.from({ length: 13 }, (_, i) => block({ block: i, kind: 'fact' }));
		expect(html(blocks)).toContain('data-testid="show-all-blocks"');
		expect(html(blocks.slice(0, 12))).not.toContain('data-testid="show-all-blocks"');
	});

	it('leaves the method out of the reply: it is in the sheet', () => {
		const markup = html([
			block({ kind: 'metric', method: 'Best set of the week', ast: [para('3 × 5')] })
		]);
		expect(markup).not.toContain('Best set of the week');
		expect(markup).not.toContain('<details');
	});
});

describe('blocks still arriving (v2/19c, section 5.3)', () => {
	const live = (
		blocks: CompletedBlock[],
		drafts: { block: number; kind: CompletedBlock['kind']; text: string }[]
	) => render(AnswerBlocks, { props: { blocks, drafts } }).body;

	it('draws a draft as a finished block’s paragraph: its kind word, then its words so far', () => {
		const markup = live([], [{ block: 0, kind: 'fact', text: 'Your top set went' }]);
		expect(markup).toMatch(
			/<div class="body draft[^"]*" data-testid="answer-draft"><p[^>]*>(?:<!--[^>]*-->)*<span class="kind[^"]*">Fact<\/span>(?:\s|<!--[^>]*-->)*Your top set went<\/p>/
		);
		// No box, label line or edge of its own, and no empty list before it.
		expect(markup).not.toContain('<ol');
		expect(markup).not.toContain('surface-1');
	});

	it('gives a note’s draft no kind word, and a metric’s draft its tabular figures', () => {
		expect(live([], [{ block: 0, kind: 'note', text: 'Noted' }])).not.toContain('class="kind');
		expect(live([], [{ block: 0, kind: 'metric', text: '3 × 5' }])).toMatch(
			/class="body draft tabular[^"]*" data-testid="answer-draft"/
		);
	});

	it('puts the drafts after the finished blocks and before Where this comes from', () => {
		const markup = live(
			[block({ block: 0, kind: 'fact', sources: [squat] })],
			[{ block: 1, kind: 'recommendation', text: 'Keep the' }]
		);
		const at = (needle: string) => markup.indexOf(needle);
		expect(at('data-testid="answer-block"')).toBeGreaterThan(-1);
		expect(at('data-testid="answer-draft"')).toBeGreaterThan(at('data-testid="answer-block"'));
		expect(at('data-testid="answer-sources"')).toBeGreaterThan(at('data-testid="answer-draft"'));
	});
});
