/**
 * COROS data as the app keeps it (plan/coros-fitness-sync.md). COROS's MCP answers in formatted
 * text; parse.ts reads that text into these shapes. Every field is nullable: a metric COROS has
 * not estimated yet (a new watch has no VO2max) or a line that did not parse is null, never 0.
 *
 * Units follow the domain's conventions: seconds, seconds per km, metres, bpm, ms.
 */
import type { IsoDate } from '../calendar.ts';

/** The race distances COROS predicts. */
export const COROS_RACES = ['5k', '10k', 'half_marathon', 'marathon'] as const;
export type CorosRace = (typeof COROS_RACES)[number];

/** Seconds per race, only for the races COROS predicted. */
export type RacePredictions = Partial<Record<CorosRace, number>>;

export type TrainingLoad = {
	/** The day the figures are for, when COROS dated them. */
	on: IsoDate | null;
	shortTerm: number | null;
	longTerm: number | null;
	ratio: number | null;
	/** COROS's own word for it ("Optimal"). Free text from COROS: untrusted. */
	comment: string | null;
};

/** One sync's view of the owner's fitness, recovery and last night. */
export type CorosSnapshotFields = {
	vo2max: number | null;
	runningLevel: number | null;
	thresholdPaceSecondsPerKm: number | null;
	thresholdHr: number | null;
	racePredictions: RacePredictions;
	/** 0 to 100. COROS reports -1 when it has no estimate; that is null here. */
	recoveryPct: number | null;
	recoveryLevel: string | null;
	hoursToFullRecovery: number | null;
	trainingLoad: TrainingLoad | null;
	restingHr: number | null;
	/** The latest night's average sleep HRV. */
	hrvMs: number | null;
	hrvBaselineMs: number | null;
	sleepScore: number | null;
	/** Main sleep, asleep, for the latest night that has a score. */
	sleepSeconds: number | null;
	/** The wake-up day the sleep, HRV and resting HR figures belong to. */
	sleepOn: IsoDate | null;
};

/** The MCP tools a snapshot is read from, keyed as the sync stores their raw text. */
export const SNAPSHOT_TOOLS = {
	fitness: 'queryFitnessAssessmentOverview',
	trainingLoad: 'queryTrainingLoadAssessment',
	recovery: 'queryRecoveryStatus',
	restingHr: 'queryRestingHeartRate',
	sleepHrv: 'querySleepHrv',
	sleep: 'querySleepOverview',
	dailyHealth: 'queryDailyHealthData'
} as const;
export type SnapshotSource = keyof typeof SNAPSHOT_TOOLS;

/** The raw text of each tool that answered. A tool that failed is absent. */
export type SnapshotTexts = Partial<Record<SnapshotSource, string>>;

export type ParsedSnapshot = {
	fields: CorosSnapshotFields;
	/** Lines a parser did not recognise, so a format change shows up instead of passing as null. */
	warnings: string[];
};

/** One activity as COROS's activity list reports it (querySportRecords). */
export type CorosActivityRecord = {
	labelId: string;
	/** COROS's sport code (sports.ts). */
	sportType: number;
	/** COROS's words for the sport ("Outdoor Run"). */
	sportName: string;
	/**
	 * COROS's "Location" line. A workout sent from Runna carries Runna's name here
	 * ("2.5mi Easy Run"). COROS's free text: untrusted.
	 */
	name: string | null;
	startedAt: Date;
	endedAt: Date | null;
	/** Time spent moving, pauses left out. */
	durationSeconds: number | null;
	distanceMetres: number | null;
	avgPaceSecondsPerKm: number | null;
	avgHr: number | null;
	calories: number | null;
};

/** What an activity's detail adds (getActivityDetail). */
export type CorosActivityDetail = {
	durationSeconds: number | null;
	/** Start to finish, pauses included. */
	totalSeconds: number | null;
	distanceMetres: number | null;
	avgHr: number | null;
	calories: number | null;
	trainingLoad: number | null;
	/** COROS's label for what the session trained ("Tempo"). Untrusted. */
	focus: string | null;
	/** COROS's perceived effort ("Moderate"). Untrusted. */
	effort: string | null;
};

/** One lap, in the domain's units. */
export type CorosLap = {
	index: number;
	distanceMetres: number | null;
	seconds: number | null;
	paceSecondsPerKm: number | null;
	avgHr: number | null;
	maxHr: number | null;
};
