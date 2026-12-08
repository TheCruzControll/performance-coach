/**
 * COROS activities → typed records (plan/coros-fitness-sync.md, S5), from text and JSON captured
 * with scripts/coros-capture.ts (tests/fixtures/coros/sport-records.txt, activity-detail.txt,
 * activity-laps.json). Like parse.ts: a value that is absent or does not parse is null, and a
 * record without an id, a sport code or a start time is dropped, never guessed.
 */
import { clockIn, entries, numberIn, paceIn } from './parse.ts';
import type { CorosActivityDetail, CorosActivityRecord, CorosLap } from './types.ts';

/** `1. Outdoor Run — 2026-12-08`: the line that opens each record. */
const RECORD_HEAD = /^\s*\d+\.\s+(.+?)\s+[—-]\s+\d{4}-\d{2}-\d{2}\s*$/;

/** "4.03 km" or "2.5 mi" → metres. */
export function distanceIn(value: string): number | null {
	const m = /(\d+(?:\.\d+)?)\s*(km|mi|m)\b/i.exec(value);
	if (!m) return null;
	const unit = m[2]!.toLowerCase();
	const factor = unit === 'km' ? 1000 : unit === 'mi' ? 1609.344 : 1;
	return Math.round(Number(m[1]) * factor);
}

const epoch = (text: string, name: string): Date | null => {
	const m = new RegExp(`${name}=(\\d{9,11})\\b`).exec(text);
	return m ? new Date(Number(m[1]) * 1000) : null;
};

/** Every activity in a querySportRecords answer, in the order COROS listed them. */
export function parseSportRecords(text: string): CorosActivityRecord[] {
	const records: CorosActivityRecord[] = [];
	let sportName: string | null = null;
	let body: string[] = [];
	const close = () => {
		if (sportName !== null) {
			const record = recordOf(sportName, body.join('\n'));
			if (record) records.push(record);
		}
		body = [];
	};
	for (const line of text.split('\n')) {
		const head = RECORD_HEAD.exec(line);
		if (head) {
			close();
			sportName = head[1]!;
		} else if (sportName !== null) body.push(line);
	}
	close();
	return records;
}

function recordOf(sportName: string, body: string): CorosActivityRecord | null {
	const values = new Map(entries(body).map((e) => [e.key, e.value]));
	const labelId = values.get('labelid');
	const sportType = numberIn(values.get('sporttype') ?? '');
	const startedAt = epoch(body, 'startTimestamp');
	if (!labelId || sportType === null || !startedAt) return null;
	const pick = <T>(key: string, read: (value: string) => T | null) => {
		const value = values.get(key);
		return value === undefined ? null : read(value);
	};
	return {
		labelId,
		sportType,
		sportName,
		name: values.get('location')?.trim() || null,
		startedAt,
		endedAt: epoch(body, 'endTimestamp'),
		durationSeconds: pick('duration', clockIn),
		distanceMetres: pick('distance', distanceIn),
		avgPaceSecondsPerKm: pick('average pace', paceIn),
		avgHr: pick('avg hr', numberIn),
		calories: pick('calories', numberIn)
	};
}

/** The figures a getActivityDetail answer adds. Lines it does not use are ignored. */
export function parseActivityDetail(text: string): CorosActivityDetail {
	const values = new Map(entries(text).map((e) => [e.key, e.value]));
	const pick = <T>(key: string, read: (value: string) => T | null) => {
		const value = values.get(key);
		return value === undefined ? null : read(value);
	};
	const words = (key: string) => values.get(key)?.trim() || null;
	return {
		durationSeconds: pick('workout time', clockIn),
		totalSeconds: pick('total time', clockIn),
		distanceMetres: pick('distance', distanceIn),
		avgHr: pick('average heart rate', numberIn),
		calories: pick('calories', numberIn),
		trainingLoad: pick('training load', numberIn),
		focus: words('training focus'),
		effort: words('perceived effort')
	};
}

const finite = (value: unknown): number | null =>
	typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;

/**
 * The laps of a queryActivityLapData answer (JSON): the group with the most laps, which is the
 * watch's own splits; the other groups are the whole activity as one lap. Distances arrive in
 * centimetres and paces in seconds per km. Null when the answer is not the JSON expected.
 */
export function parseLaps(json: string): CorosLap[] | null {
	let data: unknown;
	try {
		data = JSON.parse(json);
	} catch {
		return null;
	}
	const groups = (data as { lapGroups?: unknown } | null)?.lapGroups;
	if (!Array.isArray(groups)) return null;
	const lists = groups
		.map((group: unknown) => (group as { laps?: unknown } | null)?.laps)
		.filter((laps): laps is Record<string, unknown>[] => Array.isArray(laps));
	const laps = lists.sort((a, b) => b.length - a.length)[0];
	if (!laps) return null;
	return laps.map((lap, i) => {
		const centimetres = finite(lap.distance);
		const pace = finite(lap.avgPace);
		const seconds = finite(lap.time);
		return {
			index: finite(lap.lapIndex) ?? i + 1,
			distanceMetres: centimetres === null ? null : Math.round(centimetres / 100),
			seconds: seconds === null ? null : Math.round(seconds),
			paceSecondsPerKm: pace === null ? null : Math.round(pace),
			avgHr: finite(lap.avgHr),
			maxHr: finite(lap.maxHr)
		};
	});
}
