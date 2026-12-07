/**
 * The weight sheet's words (weight-sheet-words.ts, spec v2/18 5.2 to 5.6 and 5.9): one case per
 * template, kg and lb. 2026-11-18 is a Wednesday.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { IsoDate } from '#lib/domain/calendar.ts';
import type { WeighIn } from './screen.ts';
import {
	asksPhase,
	changedToast,
	changeLabel,
	changePayload,
	dayChoices,
	dayLine,
	DELETED_TOAST,
	FIRST_WEIGHT,
	futureDay,
	GOAL_CLEARED,
	GOAL_DAYS,
	GOAL_SAVED,
	goalPayload,
	goalRate,
	goalStart,
	GONE,
	logPayload,
	longDay,
	notAfterToday,
	phaseKeep,
	phaseSwitch,
	phaseTitle,
	phaseToast,
	phaseWords,
	RECENT_LIMIT,
	saveLabel,
	savedToast,
	SERVER_GONE,
	startFor,
	useDayLabel,
	weightFigure,
	weightText
} from './weight-sheet-words.ts';

const TODAY: IsoDate = '2026-11-18';
const NB = ' ';
const entry = (id: number, day: IsoDate, weight: number): WeighIn => ({ id, day, weight });

describe('a weight', () => {
	it('is one decimal and a no-break space before its unit', () => {
		expect(weightText(78.4, 'kg')).toBe(`78.4${NB}kg`);
		expect(weightText(80, 'kg')).toBe(`80.0${NB}kg`);
		expect(weightText(172.04, 'lb')).toBe(`172.0${NB}lb`);
		expect(weightText(-0.04, 'kg')).toBe(`0.0${NB}kg`);
	});
});

describe('the day line', () => {
	it('says Today, Yesterday, or the day alone, with its weekday and month', () => {
		expect(dayLine('2026-11-18', TODAY)).toBe('Today, Wednesday 18 November');
		expect(dayLine('2026-11-17', TODAY)).toBe('Yesterday, Tuesday 17 November');
		expect(dayLine('2026-11-16', TODAY)).toBe('Monday 16 November');
	});

	it('names a year only for a day in another year more than 180 days away', () => {
		expect(longDay('2026-01-05', TODAY)).toBe('Monday 5 January');
		expect(longDay('2025-11-17', TODAY)).toBe('Monday 17 November 2025');
		expect(longDay('2025-12-01', '2026-01-10')).toBe('Monday 1 December');
	});
});

describe('where the stepper starts, and what it says', () => {
	const recent = [
		entry(3, '2026-11-17', 78.4),
		entry(2, '2026-11-15', 78.8),
		entry(1, '2026-10-26', 79.3)
	];

	it('starts from the day’s own weigh-in and says saving replaces it', () => {
		expect(startFor('2026-11-17', TODAY, recent, 'kg')).toEqual({
			value: 78.4,
			hint: `Yesterday already has 78.4${NB}kg. Saving replaces it.`,
			replaces: true
		});
		expect(startFor('2026-11-15', TODAY, recent, 'kg').hint).toBe(
			`Sunday already has 78.8${NB}kg. Saving replaces it.`
		);
		expect(startFor('2026-10-26', TODAY, recent, 'kg').hint).toBe(
			`26 October already has 79.3${NB}kg. Saving replaces it.`
		);
		expect(startFor('2026-11-18', TODAY, [entry(4, '2026-11-18', 80.2)], 'kg').hint).toBe(
			`Today already has 80.2${NB}kg. Saving replaces it.`
		);
	});

	it('starts from the newest weigh-in before the day, by name when it is within six days', () => {
		expect(startFor('2026-11-18', TODAY, recent, 'kg')).toEqual({
			value: 78.4,
			hint: `Starts from yesterday’s 78.4${NB}kg`,
			replaces: false
		});
		expect(startFor('2026-11-16', TODAY, recent, 'kg').hint).toBe(
			`Starts from Sunday’s 78.8${NB}kg`
		);
	});

	it('names an older start by its day', () => {
		expect(startFor('2026-11-18', TODAY, [entry(1, '2026-10-26', 79.3)], 'kg')).toEqual({
			value: 79.3,
			hint: `Starts from 79.3${NB}kg, on 26 October`,
			replaces: false
		});
		expect(startFor('2026-11-18', TODAY, [entry(1, '2025-10-26', 172)], 'lb').hint).toBe(
			`Starts from 172.0${NB}lb, on 26 October 2025`
		);
	});

	it('names today’s weigh-in as today’s when a day before it starts from it', () => {
		expect(startFor('2026-11-10', TODAY, [entry(1, TODAY, 80)], 'kg').hint).toBe(
			`Starts from today’s 80.0${NB}kg`
		);
		expect(startFor('2026-11-18', TODAY, [entry(1, '2026-11-17', 80)], 'kg').hint).toBe(
			`Starts from yesterday’s 80.0${NB}kg`
		);
	});

	it('starts from the newest weigh-in for a day before every one the page holds', () => {
		expect(startFor('2026-09-01', TODAY, recent, 'kg')).toEqual({
			value: 78.4,
			hint: `Starts from yesterday’s 78.4${NB}kg`,
			replaces: false
		});
	});

	it('says saving replaces what that day has for a day older than all of a full set', () => {
		const full = Array.from({ length: RECENT_LIMIT }, (_, n) => {
			const day = new Date(Date.parse('2026-11-17T00:00:00Z') - n * 86_400_000);
			return entry(n + 1, day.toISOString().slice(0, 10), 80);
		});
		expect(full.at(-1)?.day).toBe('2026-09-19');
		expect(startFor('2026-09-18', TODAY, full, 'kg')).toEqual({
			value: 80,
			hint: 'Saving replaces any weigh-in that day has',
			replaces: false
		});
		// A day inside the set the page holds is known whole.
		expect(startFor('2026-09-20', TODAY, full, 'kg').replaces).toBe(true);
	});

	it('starts at 70.0 kg (155.0 lb) with no hint when there is no weigh-in', () => {
		expect(startFor(TODAY, TODAY, [], 'kg')).toEqual({ value: 70, hint: null, replaces: false });
		expect(startFor(TODAY, TODAY, [], 'lb')).toEqual({ value: 155, hint: null, replaces: false });
		expect(FIRST_WEIGHT).toEqual({ kg: 70, lb: 155 });
	});
});

describe('the button and the toast', () => {
	it('saves, or replaces', () => {
		expect(saveLabel(78.4, 'kg', false)).toBe(`Save 78.4${NB}kg`);
		expect(saveLabel(78.2, 'kg', true)).toBe(`Replace with 78.2${NB}kg`);
		expect(saveLabel(172, 'lb', false)).toBe(`Save 172.0${NB}lb`);
		expect(saveLabel(171.8, 'lb', true)).toBe(`Replace with 171.8${NB}lb`);
	});

	it('says what was done and for which day, as the coach’s card does', () => {
		expect(savedToast(80.2, 'kg', TODAY, TODAY, false)).toBe(`Logged 80.2${NB}kg for today`);
		expect(savedToast(80, 'kg', '2026-11-17', TODAY, true)).toBe(
			`Replaced with 80.0${NB}kg for yesterday`
		);
		expect(savedToast(80, 'kg', '2026-11-02', TODAY, false)).toBe(
			`Logged 80.0${NB}kg for Mon 2 Nov`
		);
		expect(savedToast(172, 'lb', '2025-11-02', TODAY, false)).toBe(
			`Logged 172.0${NB}lb for Sun 2 Nov 2025`
		);
	});
});

describe('Which day?', () => {
	it('lists today and the three days before it, by weekday and date', () => {
		expect(dayChoices(TODAY, [], 'kg')).toEqual([
			{ value: '2026-11-18', label: 'Today, Wednesday 18' },
			{ value: '2026-11-17', label: 'Yesterday, Tuesday 17' },
			{ value: '2026-11-16', label: 'Monday 16' },
			{ value: '2026-11-15', label: 'Sunday 15' }
		]);
	});

	it('says what a day holds already, in the owner’s unit', () => {
		const choices = dayChoices(
			'2026-12-01',
			[entry(2, '2026-11-30', 172), entry(1, '2026-11-28', 171.6)],
			'lb'
		);
		expect(choices.map((choice) => choice.hint)).toEqual([
			undefined,
			`has 172.0${NB}lb`,
			undefined,
			`has 171.6${NB}lb`
		]);
		expect(choices[3]?.label).toBe('Saturday 28');
	});

	it('names the earlier day to use, or any day until one is typed', () => {
		expect(useDayLabel('2026-10-26', TODAY)).toBe('Use Monday 26 October');
		expect(useDayLabel(null, TODAY)).toBe('Use this day');
	});
});

describe('the stepper’s number', () => {
	it('always shows one decimal, so a whole weight is 80.0', () => {
		expect(weightFigure(80)).toBe('80.0');
		expect(weightFigure(78.4)).toBe('78.4');
		expect(weightFigure(172.04)).toBe('172.0');
		expect(weightFigure(-0.04)).toBe('0.0');
	});

	it('starts at the stepper’s own places, whatever was stored', () => {
		expect(startFor(TODAY, TODAY, [entry(1, TODAY, 80.04)], 'kg').value).toBe(80);
		expect(startFor(TODAY, TODAY, [entry(1, '2026-11-17', 172.26)], 'lb').value).toBe(172.3);
	});
});

describe('a typed day', () => {
	it('is refused after today, and fine on it or before', () => {
		expect(futureDay('2026-11-19', TODAY)).toBe('That day hasn’t come yet');
		expect(futureDay(TODAY, TODAY)).toBeNull();
		expect(futureDay('2026-10-26', TODAY)).toBeNull();
	});
});

describe('what Save posts', () => {
	it('names no day for the page’s today, so the server’s owner-day decides', () => {
		expect(logPayload(80.2, 'kg', TODAY, TODAY)).toEqual({ value: 80.2, unit: 'kg' });
		expect('measuredOn' in logPayload(80.2, 'kg', TODAY, TODAY)).toBe(false);
	});

	it('names another day', () => {
		expect(logPayload(172, 'lb', '2026-11-16', TODAY)).toEqual({
			value: 172,
			unit: 'lb',
			measuredOn: '2026-11-16'
		});
	});
});

describe('changing a weigh-in', () => {
	it('names the weight the button changes it to, in the owner’s unit', () => {
		expect(changeLabel(78.5, 'kg')).toBe(`Change to 78.5${NB}kg`);
		expect(changeLabel(80, 'kg')).toBe(`Change to 80.0${NB}kg`);
		expect(changeLabel(172.4, 'lb')).toBe(`Change to 172.4${NB}lb`);
	});

	it('says what was changed and for which day, as the coach’s card does', () => {
		expect(changedToast(80.1, 'kg', '2026-11-17', TODAY)).toBe(
			`Changed to 80.1${NB}kg for yesterday`
		);
		expect(changedToast(78.5, 'kg', TODAY, TODAY)).toBe(`Changed to 78.5${NB}kg for today`);
		expect(changedToast(78.5, 'kg', '2026-11-14', TODAY)).toBe(
			`Changed to 78.5${NB}kg for Sat 14 Nov`
		);
		expect(changedToast(172.4, 'lb', '2025-11-14', TODAY)).toBe(
			`Changed to 172.4${NB}lb for Fri 14 Nov 2025`
		);
	});

	it('posts the entry, its weight and its unit, and no day, so it keeps its own', () => {
		const payload = changePayload(7, 78.5, 'kg');
		expect(payload).toEqual({ id: 7, value: 78.5, unit: 'kg' });
		expect('measuredOn' in payload).toBe(false);
	});

	it('says a delete, and a weigh-in that is already gone', () => {
		expect(DELETED_TOAST).toBe('Weigh-in deleted');
		expect(GONE).toBe('That weigh-in is already gone.');
		// What the server answers a 404 with (forms/profile.ts `attempt`), which GONE replaces.
		const forms = readFileSync(resolve('src/lib/server/forms/profile.ts'), 'utf8');
		expect(forms).toContain(`'${SERVER_GONE}'`);
	});
});

describe('where the goal starts (v2/18f)', () => {
	const sheet = {
		unit: 'kg' as const,
		today: TODAY,
		recent: [entry(1, '2026-11-17', 80.04)],
		trend: 80.04,
		goal: { targetWeight: 77.5, targetOn: '2027-03-28' as IsoDate, startWeight: 79 }
	};

	it('is the goal’s own target and day', () => {
		expect(goalStart(sheet, false)).toEqual({ value: 77.5, by: '2027-03-28' });
	});

	it('is the trend today and twelve weeks on, with no goal or from What next', () => {
		expect(GOAL_DAYS).toBe(84);
		expect(goalStart({ ...sheet, goal: null }, false)).toEqual({ value: 80, by: '2027-02-10' });
		expect(goalStart(sheet, true)).toEqual({ value: 80, by: '2027-02-10' });
	});

	it('is twelve weeks on for a goal whose day has passed, a day it can be saved for', () => {
		const passed = { ...sheet, goal: { ...sheet.goal, targetOn: TODAY } };
		expect(goalStart(passed, false)).toEqual({ value: 77.5, by: '2027-02-10' });
	});

	it('falls back to the newest weigh-in, then 70.0 kg (155.0 lb), with no trend', () => {
		expect(goalStart({ ...sheet, goal: null, trend: null }, true).value).toBe(80);
		expect(
			goalStart({ ...sheet, unit: 'lb', recent: [], goal: null, trend: null }, true).value
		).toBe(155);
	});
});

describe('the goal’s rate line', () => {
	it('holds within the tolerance of the trend', () => {
		expect(goalRate(80, '2027-02-10', 80, TODAY, 'kg', 0.5)).toBe('That holds you where you are.');
		expect(goalRate(80.4, '2027-02-10', 80, TODAY, 'kg', 0.5)).toBe(
			'That holds you where you are.'
		);
		expect(goalRate(175.9, '2027-02-10', 175, TODAY, 'lb', 1)).toBe(
			'That holds you where you are.'
		);
	});

	it('says the weight a week from here, to one place, at least 0.1', () => {
		// 2 kg over twelve weeks is 0.17 a week; over ten, 0.2.
		expect(goalRate(78, '2027-02-10', 80, TODAY, 'kg', 0.5)).toBe(
			`That is about 0.2${NB}kg a week from here.`
		);
		expect(goalRate(78, '2027-01-27', 80, TODAY, 'kg', 0.5)).toBe(
			`That is about 0.2${NB}kg a week from here.`
		);
		expect(goalRate(82, '2027-11-18', 80, TODAY, 'kg', 0.5)).toBe(
			`That is about 0.1${NB}kg a week from here.`
		);
		expect(goalRate(170, '2027-02-10', 176, TODAY, 'lb', 1)).toBe(
			`That is about 0.5${NB}lb a week from here.`
		);
	});

	it('never divides by no time: a day not after today reads as one day', () => {
		expect(goalRate(78, TODAY, 80, TODAY, 'kg', 0.5)).toBe(
			`That is about 14.0${NB}kg a week from here.`
		);
	});
});

describe('the goal’s day and what Save goal posts', () => {
	it('must be after today', () => {
		expect(notAfterToday(TODAY, TODAY)).toBe('Pick a day after today');
		expect(notAfterToday('2026-11-01', TODAY)).toBe('Pick a day after today');
		expect(notAfterToday('2026-11-19', TODAY)).toBeNull();
	});

	it('posts the target, its day and the owner’s unit', () => {
		expect(goalPayload(78, '2027-02-10', 'kg')).toEqual({
			targetWeight: 78,
			targetOn: '2027-02-10',
			unit: 'kg'
		});
	});
});

describe('the phase question', () => {
	it('follows a suggested phase only when the goal moves the weight by the tolerance', () => {
		expect(asksPhase('cut', 78, 80, 0.5)).toBe(true);
		expect(asksPhase('bulk', 80.5, 80, 0.5)).toBe(true);
		expect(asksPhase('cut', 79.6, 80, 0.5)).toBe(false);
		expect(asksPhase(null, 78, 80, 0.5)).toBe(false);
		expect(asksPhase(undefined, 78, 80, 0.5)).toBe(false);
		expect(asksPhase('cut', 174, 175, 1)).toBe(true);
	});

	it('names the phase it would switch to, and no speed', () => {
		expect(phaseTitle('cut')).toBe('Switch to a cut?');
		expect(phaseTitle('bulk')).toBe('Switch to a bulk?');
		expect(phaseSwitch('cut')).toBe('Switch to a cut');
		expect(phaseSwitch('bulk')).toBe('Switch to a bulk');
	});

	it('says what the goal means, how the owner eats now, and what a switch does', () => {
		expect(phaseWords('cut', 2, 'kg', null)).toBe(
			`This goal means losing 2.0${NB}kg, and you haven’t said how you’re eating. If you switch, your next plan is built for a cut.`
		);
		expect(phaseWords('cut', 1.4, 'kg', 'maintenance')).toBe(
			`This goal means losing 1.4${NB}kg, and you’re eating to hold your weight. If you switch, your next plan is built for a cut.`
		);
		expect(phaseWords('bulk', 3, 'lb', 'recomp')).toBe(
			`This goal means gaining 3.0${NB}lb, and you’re eating to recomp. If you switch, your next plan is built for a bulk.`
		);
		expect(phaseWords('cut', 2, 'kg', 'bulk')).toContain('and you’re eating to gain.');
		expect(phaseWords('bulk', 2, 'kg', 'cut')).toContain('and you’re eating to lose.');
	});

	it('keeps the phase as it is, in its own words', () => {
		expect(phaseKeep('maintenance')).toBe('Keep holding my weight');
		expect(phaseKeep(null)).toBe('Not now');
		expect(phaseKeep('recomp')).toBe('Keep my recomp');
		expect(phaseKeep('bulk')).toBe('Keep bulking');
		expect(phaseKeep('cut')).toBe('Keep cutting');
	});

	it('says a goal saved, with the phase switched, and cleared', () => {
		expect(GOAL_SAVED).toBe('Goal saved');
		expect(phaseToast('cut')).toBe('Goal saved. You’re on a cut now');
		expect(phaseToast('bulk')).toBe('Goal saved. You’re on a bulk now');
		expect(GOAL_CLEARED).toBe('Goal cleared');
	});
});
