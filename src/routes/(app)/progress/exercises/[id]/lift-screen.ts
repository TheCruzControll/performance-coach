/**
 * What one lift's screen and its sub-screens are made of, as the server composes it (spec v2/15 9,
 * 10 and 15.1; lift.ts builds it). Types only, so a page can import them and nothing else: every
 * word and number is the server's, the components format nothing. Client-safe.
 *
 * The shape rules out what the screen can never be. A lift is in one of five states, and what the
 * state says (a sentence, a lead, a chart, a way to look further back) is carried by that state
 * alone: a `ready` lift always has its chart and never a lead, a `new` one a lead (its wait) and
 * never a chart, a `thin` one (a verdict on too few estimates to draw) neither, only an `empty`
 * one a way back to a longer period. The records page and the sessions page are each "none" or
 * "some", never a "none" line beside a list; a "some" records page may hold one empty list (a
 * lift that cannot hold rep maxes, a first lift that has broken nothing), which the page leaves
 * out with its label.
 */
import type { Period } from '#lib/domain/analytics/period-names.ts';
import type { FigureRow, ProgressScreen, ScreenChart, Twin } from '../../screen.ts';

/** What a lift's screen is in; `data-state` on its root. */
export type LiftState = 'ready' | 'new' | 'thin' | 'empty' | 'no_estimate';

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
 * estimates, as Strength takes them. `new` means the trend itself has too little data, so it alone
 * carries the wait; a lift whose trend already has a verdict but whose period holds fewer than two
 * estimates (the 4-week period, whose trend reads 12 weeks) is `thin`, with the verdict's sentence
 * and nothing to wait for.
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
			/**
			 * 'I wait for six weeks of a lift before I say which way it is going. So far you have two.'
			 * Its counts are the trend's (the points it requires, and those it has), so they add up with
			 * the sentence's 'Four more weeks'.
			 */
			lead: string;
			longer: null;
			chart: null;
	  })
	| (LiftFrame & {
			/**
			 * The trend has a verdict (it reads more weeks than the period) but the period holds fewer
			 * than two complete estimates: the sentence says the verdict, there is no chart and nothing
			 * to wait for.
			 */
			state: 'thin';
			lead: null;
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
			/**
			 * A lift with no estimated max (a pull-up, a plank, a carry): nothing to judge or draw. The
			 * statement says why: it is done without a load, or measured in time or distance.
			 */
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
			/** 'Your heaviest back squat by reps'; a bodyweight lift's: 'Your most pull-up reps in a set'. */
			lead: string;
			/**
			 * One per rep count with a record, the newest record strong; hooks `rep-max`. Empty for a
			 * lift that cannot hold one (a bodyweight lift's records are most reps): the page draws no
			 * list then.
			 */
			repMaxes: FigureRow[];
			/**
			 * Every PR of the lift, newest first, in `valueTone: 'note'`; hooks `pr-*`. Empty until the
			 * lift has beaten a record (a first lift beats none): the page leaves out 'Records broken'.
			 */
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
