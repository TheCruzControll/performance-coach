/**
 * What one lift's screen and its sub-screens are made of, as the server composes it (spec v2/15 9,
 * 10 and 15.1; lift.ts builds it). Types only, so a page can import them and nothing else: every
 * word and number is the server's, the components format nothing. Client-safe.
 *
 * The shape rules out what the screen can never be. A lift is in one of four states, and what the
 * state says (a sentence, a lead, a chart, a way to look further back) is carried by that state
 * alone: a `ready` lift always has its chart and never a lead, a `new` one a lead and never a
 * chart, only an `empty` one a way back to a longer period. The records page and the sessions page
 * are each "none" or "some", never an empty list beside a line that says there is none.
 */
import type { Period } from '#lib/domain/analytics/period-names.ts';
import type { FigureRow, ProgressScreen, ScreenChart, Twin } from '../../screen.ts';

/** What a lift's screen is in; `data-state` on its root. */
export type LiftState = 'ready' | 'new' | 'empty' | 'no_estimate';

/** The words and facts every state of the main screen has (9.1). */
interface LiftFrame {
	/**
	 * The sentence, the page's h2: 'Your back squat is up 7.5 kg and still climbing', or by state
	 * 'Four more weeks and your split squat has a trend', 'No back squat in the last 12 weeks'.
	 */
	statement: string;
	/** Best set, Estimated max, Last lifted (Next planned follows in v2/15h); a row with no value is left out. */
	rows: FigureRow[];
}

/**
 * The main screen by state (9.2). The chart is drawn only for `ready`: at least two complete weekly
 * estimates, as Strength takes them.
 */
export type LiftMain =
	| (LiftFrame & {
			state: 'ready';
			lead: null;
			longer: null;
			chart: ScreenChart;
	  })
	| (LiftFrame & {
			state: 'new';
			/** 'I wait for six weeks of a lift before I say which way it is going. So far you have two.' */
			lead: string;
			longer: null;
			chart: null;
	  })
	| (LiftFrame & {
			state: 'empty';
			/** 'Your earlier sessions are still here.' */
			lead: string;
			/** "Look back over 12 weeks": the next longer period (the page builds the href, keeping `from`). */
			longer: { label: string; period: Period };
			chart: null;
	  })
	| (LiftFrame & {
			/** A lift done without a load (a pull-up, a plank): there is no estimate to judge or draw. */
			state: 'no_estimate';
			lead: null;
			longer: null;
			chart: null;
	  });

/**
 * A chart as numbers, for this lift (9.1, 10.2): the best set of each week (or month), newest
 * first, then the estimated max's own table twin. The shape of 15b's ScreenNumbers (title, lead,
 * rows), with the twin the lift keeps.
 */
export interface LiftNumbers {
	title: 'Week by week' | 'Month by month';
	/** 'Your best back squat set each week'. */
	lead: string;
	rows: FigureRow[];
	/** The estimated max as a table, wrapped in `chart-e1rm`; null without an estimate in these weeks. */
	twin: Twin | null;
}

/** All records (10.3): the heaviest load for each rep count, then every record broken. */
export type LiftRecords =
	| {
			kind: 'none';
			/** 'Your heaviest back squat by reps'. */
			lead: string;
			/** 'No record set yet. Each one shows here with its date.' */
			line: string;
	  }
	| {
			kind: 'some';
			lead: string;
			/** One per rep count with a record, the newest record strong; hooks `rep-max`. */
			repMaxes: FigureRow[];
			/** Every PR of the lift, newest first, in `valueTone: 'note'`; hooks `pr-*`. May be empty. */
			broken: FigureRow[];
	  };

/** One of the lift's recent sessions (10.4); the page links it to the workout. */
export interface LiftSession {
	/** The workout's id: the page's link is /progress/workouts/{id}. */
	id: string;
	/** Its day as the row says it: 'Mon 16 Nov'. */
	title: string;
	on: string;
	/** '4 sets · best 102.5 kg × 5'. */
	summary: string;
}

/** Sessions with this lift (10.4). */
export type LiftSessions =
	{ kind: 'none'; line: string } | { kind: 'some'; lead: string; rows: LiftSession[] };

/** One lift: its main screen and the sub-screens opened by `?show=` (spec v2/15 9, 10). */
export type LiftScreen = LiftMain & {
	id: string;
	name: string;
	/** `?show=how`: the lift's method, figures and lines (twins moved to `numbers`). */
	how: ProgressScreen['how'];
	numbers: LiftNumbers;
	records: LiftRecords;
	sessions: LiftSessions;
};
