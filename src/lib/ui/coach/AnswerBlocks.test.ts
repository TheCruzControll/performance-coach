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
