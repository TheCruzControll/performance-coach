/**
 * numbersOf (screens/parts.ts, spec v2/15 6): a lead chart's slots as the numbers page's rows,
 * newest first, this week strong, a gap said in the subject's words and quiet, by week and by
 * month, with the year when the period spans two. Pure: the screens' own tests run it over their
 * dashboards.
 */
import { describe, expect, it } from 'vitest';
import { numbersOf, type NumbersSlot } from './parts.ts';

const slot = (at: string, text: string | null, inProgress = false): NumbersSlot => ({
	at,
	inProgress,
	value: text === null ? null : Number.parseFloat(text),
	text
});

describe('numbersOf', () => {
	const weeks = [
		slot('2026-11-02', '100 kg'),
		slot('2026-11-09', null),
		slot('2026-11-16', '105 kg'),
		slot('2026-11-23', '107.5 kg', true)
	];

	it('lists the slots newest first, the week in progress strong and marked', () => {
		const { rows, title, lead } = numbersOf({
			subject: 'lift',
			name: 'Back squat',
			bucket: 'week',
			withYear: false,
			slots: weeks
		});
		expect(title).toBe('Week by week');
		expect(lead).toBe('Your estimated back squat max each week');
		expect(rows.map((r) => r.name)).toEqual([
			'This week',
			'16 November',
			'9 November',
			'2 November'
		]);
		expect(rows[0]).toMatchObject({
			key: 'numbers-2026-11-23',
			testid: 'numbers-row',
			value: '107.5 kg',
			label: 'This week, 107.5 kg',
			dataValue: 107.5,
			strong: true,
			data: { 'in-progress': 'true' }
		});
		// Only the week in progress is set apart.
		for (const r of rows.slice(1)) {
			expect(r.strong, r.name).toBeUndefined();
			expect(r.data, r.name).toBeUndefined();
		}
	});

	it('says a gap in the subject’s words, quiet, with no number', () => {
		const gap = numbersOf({
			subject: 'lift',
			name: 'Back squat',
			bucket: 'week',
			withYear: false,
			slots: weeks
		}).rows[2]!;
		expect(gap).toMatchObject({
			name: '9 November',
			value: 'No back squat this week',
			label: '9 November, No back squat this week',
			dataValue: null,
			valueTone: 'quiet'
		});
	});

	it('says "Nothing yet" for a week in progress with nothing, quiet and still strong', () => {
		const [now] = numbersOf({
			subject: 'distance',
			bucket: 'week',
			withYear: false,
			slots: [slot('2026-11-16', '20 km'), slot('2026-11-23', null, true)]
		}).rows;
		expect(now).toMatchObject({
			name: 'This week',
			value: 'Nothing yet',
			valueTone: 'quiet',
			strong: true,
			dataValue: null
		});
	});

	it('names a complete month, and this week, with the year when the period spans two', () => {
		// As byMonth gives them: complete months on the 1st, then the week in progress on its Monday.
		const months = [
			slot('2025-11-01', '60 km'),
			slot('2025-12-01', null),
			slot('2026-01-01', '70 km'),
			slot('2026-02-02', '12 km', true)
		];
		const plain = numbersOf({
			subject: 'distance',
			bucket: 'month',
			withYear: false,
			slots: months
		});
		expect(plain.title).toBe('Month by month');
		expect(plain.lead).toBe('How far you ran each month');
		expect(plain.rows.map((r) => r.name)).toEqual(['This week', 'January', 'December', 'November']);
		expect(plain.rows[2]!.value).toBe('No run this month');
		const years = numbersOf({
			subject: 'distance',
			bucket: 'month',
			withYear: true,
			slots: months
		});
		expect(years.rows.map((r) => r.name)).toEqual([
			'This week',
			'January 2026',
			'December 2025',
			'November 2025'
		]);
	});

	it('says "No time recorded", quiet, for a week with sessions but no time, not the gap words', () => {
		const { rows } = numbersOf({
			subject: 'time',
			bucket: 'week',
			withYear: false,
			slots: [
				{ ...slot('2026-11-02', null), unrecorded: true },
				slot('2026-11-09', null),
				{ ...slot('2026-11-16', null, true), unrecorded: true }
			]
		});
		// Newest first: the week in progress, the week with no session, the week with no time.
		expect(rows.map((r) => r.value)).toEqual([
			'No time recorded',
			'No training this week',
			'No time recorded'
		]);
		for (const r of rows) expect(r, r.name).toMatchObject({ dataValue: null, valueTone: 'quiet' });
		expect(rows[2]!.label).toBe('2 November, No time recorded');
	});

	it('names a week by its Monday with the year when the period spans two', () => {
		const { rows } = numbersOf({
			subject: 'time',
			bucket: 'week',
			withYear: true,
			slots: [slot('2025-12-29', '5 h'), slot('2026-01-05', '4 h')]
		});
		expect(rows.map((r) => r.name)).toEqual(['5 January 2026', '29 December 2025']);
	});

	it('keys each row apart and leaves a screen with no slot with no row', () => {
		const { rows } = numbersOf({
			subject: 'muay-thai',
			bucket: 'week',
			withYear: false,
			slots: weeks
		});
		expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
		expect(
			numbersOf({ subject: 'adherence', bucket: 'week', withYear: false, slots: [] }).rows
		).toEqual([]);
	});
});
