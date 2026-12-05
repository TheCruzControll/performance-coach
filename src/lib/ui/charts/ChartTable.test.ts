import { readFileSync } from 'node:fs';
import { compile } from 'svelte/compiler';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import ChartTable from './ChartTable.svelte';
import type { ChartTableRow } from './table.ts';

const table = {
	rowHeader: 'Week',
	columns: [{ label: 'Distance', unit: 'km' }],
	rows: [{ label: 'Week of 2 Nov', values: ['24'] }]
};

/**
 * The key the browser's build gives each row of the table, as Svelte compiles ChartTable's
 * `{#each rows …}`. A keyed each block throws each_key_duplicate at hydration when two rows share a
 * key, and the page never mounts. The unit project runs in node with no DOM and lint forbids
 * svelte/internal, so this reads the compiled key (`$.each(tbody, flags, () => $$props.rows, key,
 * …)`) and applies it, rather than mounting the table; Thread.title.test.ts reads a compiled prop
 * the same way.
 */
function rowKeys(rows: readonly ChartTableRow[]): unknown[] {
	const client = compile(readFileSync(new URL('./ChartTable.svelte', import.meta.url), 'utf8'), {
		generate: 'client',
		filename: 'ChartTable.svelte'
	}).js.code;
	const call = /\$\.each\(\w+, \d+, \(\) => \$\$props\.rows, (.+?), \(\$\$anchor, row\) =>/.exec(
		client
	);
	if (!call) throw new Error('ChartTable compiles no each block over its rows');
	// `$.index` is Svelte's key by position: (item, index) => index.
	const key = new Function('$', `return ${call[1]};`)({
		index: (_: unknown, i: number) => i
	}) as (row: ChartTableRow, i: number) => unknown;
	return rows.map((row, i) => key(row, i));
}

describe('ChartTable', () => {
	it('is labelled Show as table unless it is given another label', () => {
		expect(render(ChartTable, { props: { title: 'Distance', ...table } }).body).toContain(
			'Show as table'
		);
	});

	it('takes the label it is given in place of the default', () => {
		const { body } = render(ChartTable, {
			props: { title: 'Distance', label: 'See the numbers', ...table }
		});
		expect(body).toContain('See the numbers');
		expect(body).not.toContain('Show as table');
	});

	it('keys each row apart when two share a label, as month buckets over two years do', () => {
		// Over 104 weeks or more the twins count months, and March 2025 and March 2026 can both
		// read 'Month of March'.
		const rows: ChartTableRow[] = [
			{ label: 'Month of March', values: ['80'] },
			{ label: 'Month of April', values: ['84'] },
			{ label: 'Month of March', values: ['96'], inProgress: true }
		];
		const keys = rowKeys(rows);
		expect(new Set(keys).size, `keys ${JSON.stringify(keys)}`).toBe(rows.length);
		// Both rows are drawn, each with its own value.
		const { body } = render(ChartTable, { props: { title: 'Distance', ...table, rows } });
		expect(body.match(/<tr\b/g)).toHaveLength(rows.length + 1);
		expect(body).toContain('80');
		expect(body).toContain('96');
	});
});
