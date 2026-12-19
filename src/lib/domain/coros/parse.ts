/**
 * COROS MCP text → typed fields (plan/coros-fitness-sync.md, S1). COROS answers in formatted
 * text, not JSON, so one tolerant reader turns any answer into dated `Key: value` entries, and
 * each tool's parser picks its fields from those. A field that is absent or does not parse is
 * null. A line nobody recognised becomes a warning, so a format change is seen rather than read
 * as "no data".
 *
 * The shapes come from the owner's account, captured with scripts/coros-capture.ts
 * (tests/fixtures/coros). Fixtures named `*.assumed*` are not captured yet: a new watch has no
 * VO2max or race predictions, and its training load is still 0. Replace them once it does.
 */
import type { IsoDate } from '../calendar.ts';
import {
	COROS_RACES,
	type CorosRace,
	type CorosSnapshotFields,
	type ParsedSnapshot,
	type RacePredictions,
	type SnapshotTexts,
	type TrainingLoad
} from './types.ts';

/** One `Key: value` found in an answer, under the date heading it sat beneath, if any. */
export type Entry = { on: IsoDate | null; key: string; value: string };

const ISO = /^(\d{4})-?(\d{2})-?(\d{2})$/;
/** `2026-12-07:` or `--- 20261207 ---` on a line of its own. */
const DATE_HEADING = /^(?:-+\s*)?(\d{4}-?\d{2}-?\d{2})(?:\s*-+)?\s*:?$/;
/** `2026-12-07: 52 bpm`: a dated value on one line. */
const DATED_VALUE = /^(\d{4}-\d{2}-\d{2}):\s*(.+)$/;
const RULE = /^=+$/;

function isoOf(text: string): IsoDate | null {
	const m = ISO.exec(text);
	return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/** Every `Key: value` in `text`, with the date heading above it. `a: 1 | b: 2` is two entries. */
export function entries(text: string): Entry[] {
	const found: Entry[] = [];
	let on: IsoDate | null = null;
	for (const raw of text.split('\n')) {
		const line = raw.trim();
		if (!line || RULE.test(line)) continue;
		const heading = DATE_HEADING.exec(line);
		if (heading) {
			on = isoOf(heading[1]!);
			continue;
		}
		const dated = DATED_VALUE.exec(line);
		if (dated) {
			found.push({ on: dated[1]!, key: 'value', value: dated[2]!.trim() });
			continue;
		}
		for (const part of line.split(' | ')) {
			const colon = part.indexOf(':');
			if (colon <= 0) continue;
			const value = part.slice(colon + 1).trim();
			found.push({ on, key: part.slice(0, colon).trim().toLowerCase(), value });
		}
	}
	return found;
}

/** The first number in `value` ("52 bpm" → 52, "-1%" → -1), or null. */
export function numberIn(value: string): number | null {
	const m = /-?\d+(?:\.\d+)?/.exec(value);
	return m ? Number(m[0]) : null;
}

/** "4:52 /km" → 292 seconds per km. A pace per mile is converted. */
export function paceIn(value: string): number | null {
	const m = /(\d+):(\d{2})\s*\/\s*(km|mi)/i.exec(value);
	if (!m) return null;
	const seconds = Number(m[1]) * 60 + Number(m[2]);
	return m[3]!.toLowerCase() === 'mi' ? Math.round(seconds / 1.609344) : seconds;
}

/** "1:39:30" or "21:40" → seconds. */
export function clockIn(value: string): number | null {
	const m = /^(?:(\d+):)?(\d{1,2}):(\d{2})$/.exec(value.trim());
	if (!m) return null;
	return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

/** "6h 50min", "40 min", "18h" → seconds. */
export function durationIn(value: string): number | null {
	const h = /(\d+(?:\.\d+)?)\s*h/i.exec(value);
	const min = /(\d+)\s*min/i.exec(value);
	if (!h && !min) return null;
	return Math.round(Number(h?.[1] ?? 0) * 3600 + Number(min?.[1] ?? 0) * 60);
}

const RACE_KEYS: ReadonlyArray<[RegExp, CorosRace]> = [
	[/^half/, 'half_marathon'],
	[/^marathon/, 'marathon'],
	[/^10\s*k/, '10k'],
	[/^5\s*k/, '5k']
];

function raceOf(key: string): CorosRace | null {
	return RACE_KEYS.find(([pattern]) => pattern.test(key))?.[1] ?? null;
}

/** Values the newest dated entry holds, else the undated ones. */
function newest(found: Entry[]): Entry[] {
	const days = found.map((e) => e.on).filter((on): on is IsoDate => on !== null);
	if (days.length === 0) return found;
	const latest = days.sort().at(-1)!;
	return found.filter((e) => e.on === latest);
}

type Reader<T> = (found: Entry[], warn: (line: string) => void) => T;

/** Run `read` on `text` when the tool answered, collecting warnings under the tool's name. */
function read<T>(
	tool: string,
	text: string | undefined,
	empty: T,
	readEntries: Reader<T>,
	warnings: string[]
): T {
	if (text === undefined || /^no .* found/im.test(text)) return empty;
	return readEntries(entries(text), (line) => warnings.push(`${tool}: ${line}`));
}

type Fitness = Pick<
	CorosSnapshotFields,
	'vo2max' | 'runningLevel' | 'thresholdPaceSecondsPerKm' | 'thresholdHr' | 'racePredictions'
>;
const NO_FITNESS: Fitness = {
	vo2max: null,
	runningLevel: null,
	thresholdPaceSecondsPerKm: null,
	thresholdHr: null,
	racePredictions: {}
};

const readFitness: Reader<Fitness> = (found, warn) => {
	const fitness: Fitness = { ...NO_FITNESS, racePredictions: {} };
	const races: RacePredictions = {};
	for (const { key, value } of found) {
		const race = raceOf(key);
		if (/vo2\s*max/.test(key)) fitness.vo2max = numberIn(value);
		else if (/running (level|fitness)/.test(key)) fitness.runningLevel = numberIn(value);
		else if (/threshold pace/.test(key)) fitness.thresholdPaceSecondsPerKm = paceIn(value);
		else if (/threshold (hr|heart)/.test(key)) fitness.thresholdHr = numberIn(value);
		else if (race) {
			const seconds = clockIn(value);
			if (seconds) races[race] = seconds;
			else warn(`${key}: ${value}`);
		} else if (key === 'race predictions' && value === '') continue;
		else warn(`${key}: ${value}`);
	}
	// Keep the canonical order, so a stored snapshot compares equal across syncs.
	for (const race of COROS_RACES) if (races[race]) fitness.racePredictions[race] = races[race];
	return fitness;
};

type Recovery = Pick<CorosSnapshotFields, 'recoveryPct' | 'recoveryLevel' | 'hoursToFullRecovery'>;
const NO_RECOVERY: Recovery = { recoveryPct: null, recoveryLevel: null, hoursToFullRecovery: null };

const readRecovery: Reader<Recovery> = (found, warn) => {
	const recovery = { ...NO_RECOVERY };
	for (const { key, value } of found) {
		if (key === 'recovery') {
			const pct = numberIn(value);
			recovery.recoveryPct = pct !== null && pct >= 0 && pct <= 100 ? pct : null;
		} else if (key === 'level') {
			recovery.recoveryLevel = /^unknown$/i.test(value) ? null : value;
		} else if (/full recovery/.test(key)) {
			const seconds = durationIn(value);
			recovery.hoursToFullRecovery = seconds === null ? null : seconds / 3600;
		} else warn(`${key}: ${value}`);
	}
	return recovery;
};

const readTrainingLoad: Reader<TrainingLoad | null> = (found, warn) => {
	const day = newest(found);
	if (day.length === 0) return null;
	const load: TrainingLoad = {
		on: day[0]!.on,
		shortTerm: null,
		longTerm: null,
		ratio: null,
		comment: null
	};
	for (const { key, value } of day) {
		if (/short/.test(key)) load.shortTerm = numberIn(value);
		else if (/long/.test(key)) load.longTerm = numberIn(value);
		else if (/ratio/.test(key)) load.ratio = numberIn(value);
		else if (/comment|assessment|status/.test(key)) {
			load.comment = !value || /^unknown$/i.test(value) ? null : value;
		} else warn(`${key}: ${value}`);
	}
	return load;
};

/** The newest day with a resting HR ("No data" days skipped). */
const readRestingHr: Reader<{ restingHr: number | null; on: IsoDate | null }> = (found) => {
	const days = found
		.filter((e) => e.key === 'value' && e.on && numberIn(e.value) !== null)
		.sort((a, b) => (a.on! < b.on! ? 1 : -1));
	const latest = days[0];
	return latest
		? { restingHr: numberIn(latest.value), on: latest.on }
		: { restingHr: null, on: null };
};

/** The newest night's assessed average; the time series below it is not read. */
const readSleepHrv: Reader<{ hrvMs: number | null; on: IsoDate | null }> = (found) => {
	const averages = found.filter((e) => e.key === 'hrv avg' && e.on);
	const latest = newest(averages)[0];
	return latest ? { hrvMs: numberIn(latest.value), on: latest.on } : { hrvMs: null, on: null };
};

type Sleep = { sleepScore: number | null; sleepSeconds: number | null; on: IsoDate | null };

/** The newest night with a score above 0 (COROS gives 0 before a night is processed). */
const readSleep: Reader<Sleep> = (found) => {
	const nights = new Map<IsoDate, Sleep>();
	for (const { on, key, value } of found) {
		if (!on) continue;
		const night = nights.get(on) ?? { sleepScore: null, sleepSeconds: null, on };
		if (key === 'sleep score') night.sleepScore = numberIn(value);
		else if (key === 'main sleep (asleep)') night.sleepSeconds = durationIn(value);
		nights.set(on, night);
	}
	const scored = [...nights.values()]
		.filter((n) => (n.sleepScore ?? 0) > 0)
		.sort((a, b) => (a.on! < b.on! ? 1 : -1));
	return scored[0] ?? { sleepScore: null, sleepSeconds: null, on: null };
};

/** The header's baseline: "Resting HR: 52 bpm | HRV Baseline: 42 ms". */
const readDailyHealth: Reader<{ restingHr: number | null; hrvBaselineMs: number | null }> = (
	found
) => {
	const header = found.filter((e) => e.on === null);
	const pick = (pattern: RegExp) => {
		const entry = header.find((e) => pattern.test(e.key));
		return entry ? numberIn(entry.value) : null;
	};
	return { restingHr: pick(/resting hr$/), hrvBaselineMs: pick(/hrv baseline/) };
};

/** Every snapshot field from the tools that answered. */
export function parseSnapshot(texts: SnapshotTexts): ParsedSnapshot {
	const warnings: string[] = [];
	const fitness = read('fitness', texts.fitness, NO_FITNESS, readFitness, warnings);
	const recovery = read('recovery', texts.recovery, NO_RECOVERY, readRecovery, warnings);
	const trainingLoad = read('trainingLoad', texts.trainingLoad, null, readTrainingLoad, warnings);
	const resting = read(
		'restingHr',
		texts.restingHr,
		{ restingHr: null, on: null },
		readRestingHr,
		warnings
	);
	const hrv = read('sleepHrv', texts.sleepHrv, { hrvMs: null, on: null }, readSleepHrv, warnings);
	const sleep = read(
		'sleep',
		texts.sleep,
		{ sleepScore: null, sleepSeconds: null, on: null },
		readSleep,
		warnings
	);
	const daily = read(
		'dailyHealth',
		texts.dailyHealth,
		{ restingHr: null, hrvBaselineMs: null },
		readDailyHealth,
		warnings
	);
	return {
		fields: {
			...fitness,
			...recovery,
			trainingLoad,
			restingHr: resting.restingHr ?? daily.restingHr,
			hrvMs: hrv.hrvMs,
			hrvBaselineMs: daily.hrvBaselineMs,
			sleepScore: sleep.sleepScore,
			sleepSeconds: sleep.sleepSeconds,
			sleepOn: sleep.on ?? hrv.on ?? resting.on
		},
		warnings
	};
}
