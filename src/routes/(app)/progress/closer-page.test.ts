/**
 * A Look closer row's page as it renders (CloserPage, spec v2/15 7.1): its name as a visually hidden
 * h1 under its sentence, the label over its rows, the figures in the widths it asks for, the lines,
 * the rows that go to a page, and the table twins after, each in its kept wrapper; All lifts' page
 * is titled by its name; a closer the period does not have says so. Built by hand, so a render that
 * throws (a repeated key, a prop the component does not get) fails in the unit run.
 */
import type { ComponentProps } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import CloserPage from './CloserPage.svelte';
import type { Closer, FigureRow } from './screen.ts';

const row = (over: Partial<FigureRow> & Pick<FigureRow, 'key' | 'name'>): FigureRow => ({
	value: null,
	change: null,
	label: over.name,
	href: null,
	dataValue: null,
	...over
});

const closer = (over: Partial<Closer> = {}): Closer => ({
	key: 'muscle-groups',
	title: 'Muscle groups',
	answer: 'Chest is low',
	testid: 'strength-groups',
	statement: 'Your chest gets less work than it needs. The rest is on target',
	heading: 'Hard sets last week',
	valueWidth: 'narrow',
	changeWidth: 'word',
	rows: [
		row({
			key: 'group-chest',
			testid: 'group',
			name: 'Chest',
			value: '5',
			change: 'low',
			label: 'Chest, 5 hard sets, low',
			dataValue: 5,
			data: { group: 'chest', status: 'below' },
			strong: true
		}),
		row({
			key: 'group-back',
			testid: 'group',
			name: 'Back',
			value: '12',
			change: 'on target',
			label: 'Back, 12 hard sets, on target',
			dataValue: 12,
			data: { group: 'back', status: 'within' }
		})
	],
	lines: [
		{ text: 'Week of 26 Oct · From the profile this block was planned with' },
		{ text: 'The latest 8 of 11 records', testid: 'strength-pr-total' }
	],
	links: [],
	twins: [
		{
			testid: 'chart-groups',
			title: 'Hard sets by muscle group',
			label: 'Hard sets by muscle group, as numbers',
			table: {
				rowHeader: 'Group',
				columns: [{ label: 'Sets' }],
				rows: [{ label: 'Chest', values: ['5'] }]
			}
		}
	],
	...over
});

const BACK = { href: '/progress?view=strength&period=4w', label: 'Strength' };

const page = (over: Partial<ComponentProps<typeof CloserPage>> = {}) =>
	render(CloserPage, {
		props: {
			detail: 'muscle-groups',
			closer: closer(),
			state: null,
			back: BACK,
			period: '4w',
			...over
		}
	}).body;

/** The order the boxes come in, by their test ids. */
const inOrder = (body: string, ids: string[]) =>
	ids
		.map((id) => body.indexOf(`data-testid="${id}"`))
		.every((at, i, all) => at >= 0 && (i === 0 || at > all[i - 1]!));

describe('CloserPage as the server renders it', () => {
	it('is named by one visually hidden h1, then says its sentence as an h2', () => {
		const body = page();
		expect(body.match(/<h1\b/g)).toHaveLength(1);
		expect(body).toMatch(
			/<h1 class="visually-hidden">Muscle groups<\/h1>\s*<h2[^>]*data-testid="detail-statement"[^>]*>Your chest gets less work than it needs\. The rest is on target<\/h2>/
		);
	});

	it('holds the label, the rows, the lines and the twins in that order, the first three under the kept id', () => {
		const body = page();
		expect(
			inOrder(body, [
				'detail-statement',
				'strength-groups',
				'group',
				'strength-pr-total',
				'chart-groups'
			])
		).toBe(true);
		const section = /<section[^>]*data-testid="strength-groups"[\s\S]*?<\/section>/.exec(body)![0];
		expect(section).toContain('Hard sets last week');
		expect(section.match(/data-testid="group"/g)).toHaveLength(2);
		expect(section).toContain('data-testid="strength-pr-total"');
		// The twins come after, outside the rows' section, in their kept wrappers.
		expect(section).not.toContain('chart-groups');
		expect(body).toMatch(/data-testid="chart-groups"[\s\S]*?Hard sets by muscle group, as numbers/);
	});

	it('draws the rows in the widths it asks for, the off-target one strong, each reading its value in words', () => {
		const body = page();
		expect(body).toMatch(/<ul class="rows[^"]*"[^>]*--value-w:\s*3\.5rem/);
		expect(body).toMatch(/--change-w:\s*6rem/);
		expect(body).toMatch(/class="row [^"]*\bstrong"[^>]*data-testid="group"[^>]*data-value="5"/);
		expect(body).toContain('data-status="below"');
		// A plain row reads its name, then the rest of its label: “Chest, 5 hard sets, low”.
		expect(body).toMatch(
			/Chest(<!--[^>]*-->)*<span class="visually-hidden">, 5 hard sets, low<\/span>/
		);
	});

	it('draws no label without rows, and no list, line or twin that is not there', () => {
		const body = page({
			closer: closer({ rows: [], lines: [], twins: [], testid: undefined })
		});
		for (const part of ['Hard sets last week', '<ul', 'class="line', 'chart-groups', 'twins'])
			expect(body, part).not.toContain(part);
		expect(body).toContain('data-testid="detail-statement"');
	});

	it('draws a note under rows quieter than a line that says what the rows are', () => {
		const body = page({
			closer: closer({
				lines: [
					{ text: 'Week of 26 Oct · From the profile' },
					{ text: 'No race in these weeks. Log one as a run and it shows here.', tone: 'note' }
				]
			})
		});
		expect(body.match(/<p class="line[^"]*"/g)).toHaveLength(2);
		expect(body.match(/<p class="line [^"]*quiet/g)).toHaveLength(1);
		expect(body).toMatch(/quiet[^>]*>\s*No race in these weeks/);
	});

	it('draws a written note as text in body size with its day under it, never as markup', () => {
		const body = page({
			detail: 'notes',
			closer: closer({
				key: 'notes',
				title: 'Your notes',
				testid: 'recovery-notes',
				statement: '12 check-ins in the last 12 weeks',
				heading: null,
				rows: [],
				lines: [
					{ text: '<b>Legs</b> heavy', day: 'Mon 26 Oct', testid: 'recovery-note' },
					{ text: 'Slept well', day: 'Mon 19 Oct', testid: 'recovery-note' }
				],
				twins: []
			})
		});
		expect(body.match(/data-testid="recovery-note"/g)).toHaveLength(2);
		expect(body).toMatch(
			/data-testid="recovery-note"><p class="note[^"]*">Slept well<\/p> <p class="day[^"]*">Mon 19 Oct<\/p>/
		);
		expect(body).toContain('&lt;b>Legs&lt;/b> heavy');
		expect(body).not.toContain('<b>');
	});

	it('draws the rows that go to a page as link rows, under the page’s own kept id', () => {
		const body = page({
			detail: 'lifts',
			closer: closer({
				key: 'all-lifts',
				title: 'All lifts',
				statement: 'Lifts',
				testid: undefined,
				heading: null,
				rows: [],
				lines: [],
				twins: [],
				links: [
					{ title: 'Dumbbell curl', href: '/progress/exercises/curl', testid: 'other-lift' },
					{ title: 'Row', href: '/progress/exercises/row', testid: 'other-lift' }
				]
			})
		});
		expect(body.match(/<a\b/g)).toHaveLength(2);
		expect(body).toMatch(/<a[^>]*href="\/progress\/exercises\/curl"[^>]*data-testid="other-lift"/);
		expect(body).toContain('Dumbbell curl');
	});

	it('titles All lifts’ page by its name, as its one h1, with no sentence', () => {
		const body = page({
			detail: 'lifts',
			closer: closer({ key: 'all-lifts', title: 'All lifts', statement: 'Lifts', rows: [] })
		});
		expect(body.match(/<h1\b/g)).toHaveLength(1);
		expect(body).toMatch(/<h1[^>]*data-testid="detail-title"[^>]*>Lifts<\/h1>/);
		expect(body).not.toContain('<h2');
		expect(body).not.toContain('data-testid="detail-statement"');
	});

	it('names every closer’s page by the same words as its title does', () => {
		const names = [
			['volume', 'Weekly volume'],
			['effort', 'Effort'],
			['records', 'New records'],
			['efforts', 'Best efforts and races'],
			['heart-rate', 'Heart rate'],
			['paces', 'Pace by run type'],
			['notes', 'Your notes']
		] as const;
		for (const [detail, name] of names)
			expect(page({ detail }), detail).toContain(`<h1 class="visually-hidden">${name}</h1>`);
	});

	it('says a closer the period does not have in the view’s state words, with a row back to the view', () => {
		const body = page({
			closer: null,
			state: {
				statement: 'Your first week of lifting is under way',
				lead: 'Here is the week so far.',
				rows: [row({ key: 'sessions-so-far', name: 'Sessions so far', value: '2' })]
			}
		});
		expect(body).toContain('<h1 class="visually-hidden">Muscle groups</h1>');
		expect(body).toMatch(/<h2[^>]*>Your first week of lifting is under way<\/h2>/);
		expect(body).toContain('Here is the week so far.');
		// The lead points at the week's rows, so they are under it.
		expect(body).toContain('Sessions so far');
		expect(inOrder(body, ['row-sessions-so-far', 'detail-empty'])).toBe(true);
		expect(body.indexOf('Here is the week so far.')).toBeLessThan(
			body.indexOf('row-sessions-so-far')
		);
		expect(body).toMatch(
			/<a[^>]*href="\/progress\?view=strength&amp;period=4w"[^>]*data-testid="detail-empty"/
		);
		expect(body).toMatch(/<span class="title[^"]*">Strength<\/span>/);
		expect(body).not.toContain('data-testid="strength-groups"');
	});

	it('says nothing is to show for the period when the view has no state either', () => {
		const body = page({ closer: null, state: null });
		expect(body).toContain('Nothing to show here for the last 4 weeks');
		expect(body).toContain('It shows here once there is something to read.');
		expect(body).toContain('data-testid="detail-empty"');
		expect(page({ closer: null, state: null, period: 'all' })).toContain(
			'Nothing to show here for everything'
		);
	});

	it('does not throw on a repeated line, link or twin (keyed by position)', () => {
		const line = { text: 'The same line' };
		const c = closer();
		expect(() =>
			page({ closer: closer({ lines: [line, line], twins: [c.twins[0]!, c.twins[0]!] }) })
		).not.toThrow();
	});
});
