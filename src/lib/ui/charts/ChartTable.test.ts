import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import ChartTable from './ChartTable.svelte';

const table = {
	rowHeader: 'Week',
	columns: [{ label: 'Distance', unit: 'km' }],
	rows: [{ label: 'Week of 2 Nov', values: ['24'] }]
};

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
});
