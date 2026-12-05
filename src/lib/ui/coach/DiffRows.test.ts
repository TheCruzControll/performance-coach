/**
 * What a proposal changes, as one table (DiffRows, v2/19e): a header row with Now and After, then
 * a row a change, its label as the row's header; 'Not planned' for an added change and 'Removed'
 * for a removed one; the weekday under a label when given; rows keyed by their place, so two
 * changes with the same label both render.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { ProposalCardRow } from '#lib/domain/coach/cards.ts';
import DiffRows from './DiffRows.svelte';

const row = (over: Partial<ProposalCardRow>): ProposalCardRow => ({
	label: 'Sets',
	before: '3 × 8 a side',
	after: '3 × 10 a side',
	date: null,
	...over
});

const html = (props: {
	rows: ProposalCardRow[];
	layout?: 'thread' | 'page';
	days?: (string | null)[];
}) => render(DiffRows, { props }).body;

/** Each body row's cells, as text: the row's header, then Now and After. */
const cells = (markup: string) =>
	[...markup.matchAll(/<tr[^>]*data-testid="diff-row"[^>]*>([\s\S]*?)<\/tr>/g)].map(([, tr]) =>
		[...tr!.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map(([, cell]) =>
			cell!
				.replace(/<!--[\s\S]*?-->/g, '')
				.replace(/<[^>]+>/g, '|')
				.replace(/\|+/g, '|')
				.replace(/^\||\|$/g, '')
		)
	);

describe('DiffRows', () => {
	it('is a table with Now and After as column headers and each label as its row’s header', () => {
		const markup = html({ rows: [row({})] });
		expect(markup).toMatch(/<table[^>]*data-testid="diff-rows"/);
		expect(markup).toMatch(/<th scope="col"[^>]*>Now<\/th>/);
		expect(markup).toMatch(/<th scope="col"[^>]*>After<\/th>/);
		expect(markup).toMatch(/<th scope="row"/);
		expect(cells(markup)).toEqual([['Sets', '3 × 8 a side', '3 × 10 a side']]);
		// No arrow and no hidden 'from … to …': the table's headers say it.
		expect(markup).not.toMatch(/>\s*(from|to)\s*</);
		expect(markup).not.toContain('<svg');
	});

	it('reads ‘Not planned’ for an added change and ‘Removed’ for a removed one, struck through', () => {
		const markup = html({
			rows: [
				row({ label: 'Exercise', before: null, after: 'Reverse lunge' }),
				row({ label: 'Exercise', before: 'Bulgarian split squat', after: null })
			]
		});
		expect(cells(markup)).toEqual([
			['Exercise', 'Not planned', 'Reverse lunge'],
			['Exercise', 'Bulgarian split squat', 'Removed']
		]);
		expect(markup).toMatch(/<del[^>]*>Bulgarian split squat<\/del>/);
	});

	it('renders every row, two with the same label among them, in their order', () => {
		const rows = [row({ after: 'a' }), row({ after: 'b' }), row({ after: 'c' })];
		expect(cells(html({ rows })).map((each) => each[2])).toEqual(['a', 'b', 'c']);
	});

	it('puts a weekday under a label when given, and keeps the label on its own', () => {
		const markup = html({
			rows: [row({ label: 'Squat' }), row({ label: 'Bench' })],
			layout: 'page',
			days: ['Wed', null]
		});
		expect(cells(markup)).toEqual([
			['Squat|Wed', '3 × 8 a side', '3 × 10 a side'],
			['Bench', '3 × 8 a side', '3 × 10 a side']
		]);
		expect(markup).toMatch(/<span class="label[^"]*">Squat<\/span>/);
		expect(markup).toMatch(/data-layout="page"/);
	});

	it('is the thread’s by default', () => {
		expect(html({ rows: [row({})] })).toMatch(/data-layout="thread"/);
	});
});
