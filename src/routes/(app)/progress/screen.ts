/**
 * What a Progress screen is made of, as the server composes it (spec v2/14, 10.1). Types only, so
 * the page can import them and nothing else: a screen's words and numbers are built on the server
 * (screens/*.ts, progress-words.ts) and the components format nothing. Client-safe.
 */
import type { Period } from '#lib/domain/analytics/period-names.ts';
import type { IsoDate } from '#lib/domain/calendar.ts';
import type { NutritionPhase } from '#lib/domain/profile/catalog.ts';
import type { ReviewReady } from '#lib/ui/analytics/review-prompt.ts';
import type { BarChartData } from '#lib/ui/charts/bar-model.ts';
import type { LineChartData } from '#lib/ui/charts/line-model.ts';
import type { ChartTableData } from '#lib/ui/charts/table.ts';
import type { ProgressView } from './params.ts';

/** A secondary line of a figure row, with the test id a kept oracle reads it by (verdict, so-far). */
export interface FigureNote {
	text: string;
	testid?: string;
}

/** One row of figures: a link when `href` is set, a plain row when it is null. */
export interface FigureRow {
	/** data-testid row-{key} unless `testid` is set. */
	key: string;
	name: string;
	/** null: "—" and "No data yet". */
	value: string | null;
	change: string | null;
	/** The accessible name, in words: "Back squat, best 102.5 kg, up 7.5 kg". */
	label: string;
	href: string | null;
	/** data-value: the canonical number, as TrendTile's data-value; null when there is none. */
	dataValue: number | null;
	/** A kept test id: key-lift, best-e1rm, pace-type, mt-count, kpi-*, tile-* … */
	testid?: string;
	/**
	 * The value cell's kept test id (best-e1rm, pace, longest-run): the cell carries it with the
	 * row's data-value, so an oracle reads the value where it is drawn.
	 */
	valueTestid?: string;
	/** data-exercise, data-type, data-key, data-label, data-area … */
	data?: Record<string, string>;
	/** Secondary lines under the name (How's figures: change words, verdict, so far); each may be a kept test id. */
	notes?: FigureNote[];
	/**
	 * The row Paper sets apart (v2/15 4.1): name and value in 600, the third column in secondary
	 * instead of tertiary. "This week", the newest record, a low muscle group.
	 */
	strong?: boolean;
	/**
	 * How the value reads: `quiet` is a row's size in secondary ("No back squat this week"), `note`
	 * the secondary size in secondary, wrapping and at the end ("Estimated max 110 kg, was 107.5").
	 */
	valueTone?: 'quiet' | 'note';
}

/** The value column of a list of figure rows: 3.5 rem, 6 rem, 6.875 rem (v2/15 4.1). */
export type ValueWidth = 'narrow' | 'default' | 'wide';
/** The third column: 4 rem (4.5 from 1024 px), 5.5 rem for a date, 6 rem for a word. */
export type ChangeWidth = 'default' | 'date' | 'word';

/** A chart's figure: a line or bars, one series by construction (a stack is never built). */
export type ScreenChart = {
	/** The figure's name, plain (visually hidden): "Back squat, estimated max". */
	title: string;
	/** The figure's description (visually hidden). */
	summary: string;
	from: string;
	to: string;
} & ({ body: 'line'; data: LineChartData } | { body: 'bar'; data: BarChartData });

/** A table twin: the chart's numbers as a ChartTable, under "Every chart’s numbers" (v2/15b). */
export interface Twin {
	testid: string;
	title: string;
	label: string;
	table: ChartTableData;
	/** A line above the table, inside its kept test id: 'Typical range 0.8 to 1.3' (a table shades nothing). */
	note?: string;
}

/**
 * A "Look closer" row's page (v2/15c): what /progress/{view}/{detail} draws for it. The view's row
 * is its CloserLink; the page's own words and rows are this.
 */
export interface Closer {
	/** data-testid closer-{key} on the view's row. */
	key: string;
	title: string;
	answer: string | null;
	/** The kept test id of the section it replaces, on its rows: strength-groups, running-hr … */
	testid?: string;
	/** The page's sentence (an h2): each closer's own words (v2/15c, v2/15d); All lifts' is its title until v2/15e. */
	statement: string;
	/** A label over the rows ("Hard sets last week"); null for none. */
	heading: string | null;
	rows: FigureRow[];
	/** 110 px value column for its rows (paces). */
	wide?: boolean;
	/** The rows' value column, when not the default (v2/15 4.1). */
	valueWidth?: ValueWidth;
	/** The rows' third column, when not the default. */
	changeWidth?: ChangeWidth;
	lines: CloserLine[];
	/** Rows that go to a page, drawn as ListRows (3.3). */
	links: PageLink[];
	twins: Twin[];
}

/**
 * A line on a Look closer page, under its rows. `tone: 'note'` is a note under rows (Best
 * efforts' race line): tertiary. A line with a `day` is a written note and the day under it
 * (Your notes): its text is untrusted and drawn as text.
 */
export interface CloserLine {
	text: string;
	testid?: string;
	tone?: 'note';
	day?: string;
}

/** A Look closer row as a view draws it: a link to the closer's page (v2/15c). */
export interface CloserLink {
	key: string;
	title: string;
	answer: string | null;
	/** /progress/{view}/{detail}, over the period shown. */
	href: string;
}

/** A row that goes to a page, drawn as a ListRow with its chevron. */
export interface PageLink {
	title: string;
	href: string;
	/** Its kept test id. */
	testid: string;
}

/**
 * All lifts' page (v2/15e 8, LiftsPage.svelte): every lift of the period as a row with one search,
 * or, with no lift to list, a sentence and a lead and the way to a longer period.
 */
export type LiftsPage =
	| {
			kind: 'lifts';
			/** Alphabetical; each a link to its lift. */
			rows: FigureRow[];
			/** 'Look back over everything' (this page over every period) for a search that finds none; null at Everything. */
			lookBack: { label: string; href: string } | null;
	  }
	| {
			kind: 'none';
			statement: string;
			lead: string;
			/** This week's lifts, under the lead of a view's state with some (its first week, back after a break); no search. */
			rows: FigureRow[];
			/** 'Look back over 6 months': this page over the next longer period; null when there is none. */
			longer: { label: string; href: string } | null;
	  };

/** A state's block: S1 to S3 (section 7). */
export interface ScreenState {
	kind: 'new' | 'first_week' | 'empty_period' | 'failed';
	statement: string;
	lead: string;
	rows: FigureRow[];
	/** S3's "Look back over 12 weeks": the next longer period. */
	longer: { label: string; href: string } | null;
	/** overview-intro, strength-intro … */
	testid: string;
}

/** A weigh-in as the weight sheets take it, in the owner's unit (spec v2/18, 9.2). */
export interface WeighIn {
	id: number;
	day: IsoDate;
	weight: number;
}

/** A row of the weight screen's list (WeightRows), its words built on the server (spec v2/18, 3.5). */
export type WeightRow =
	| { kind: 'entry'; id: number; day: IsoDate; weight: number; name: string; value: string }
	| { kind: 'link'; key: 'earlier' | 'older'; name: string; href: string; quiet?: boolean }
	| { kind: 'goal'; name: string; answer: string; hold: boolean };

/**
 * A row after Body weight's entries as Progress draws it (v2/18f): Earlier entries, a link, and Set
 * a goal or What next, which open the goal sheet. ListRow's own props, built on the server, so the
 * page (which has a budget) spreads them and maps nothing.
 */
export interface WeightMoreRow {
	title: string;
	/** The goal row's answer: 'A weight and a date', 'Hold here or a new goal'. */
	value?: string;
	/** Earlier entries' page. */
	href?: string;
	'aria-haspopup'?: 'dialog';
	'data-testid': 'weight-earlier' | 'weight-goal-row';
}

/** A weigh-in row of Weigh-ins (WeightRows), as its button hands it to the page. */
export type WeightEntryRow = Extract<WeightRow, { kind: 'entry' }>;

/** What the weight view adds to its screen: its rows, and what its sheets start from (spec v2/18, 9.2). */
export interface WeightParts {
	unit: 'kg' | 'lb';
	today: IsoDate;
	/** BODY_WEIGHT_RANGE[unit]. */
	range: readonly [number, number];
	/** TOLERANCE[unit]: 0.5 kg, 1 lb. */
	tolerance: number;
	/** The newest weigh-ins, newest first, at most RECENT_WEIGH_INS (60), in any period. */
	recent: WeighIn[];
	rows: WeightRow[];
	/**
	 * The entries of `rows` as FigureRows draws them on Progress's home: a button row each, named
	 * by its day and weight. Built here so the page, which has a budget, maps nothing.
	 */
	entries: FigureRow[];
	/** The rows of `rows` after the entries, as Progress's home draws them (ListRow's props). */
	more: WeightMoreRow[];
	/** The trend today; null with no weigh-in. */
	trend: number | null;
	goal: { targetWeight: number; targetOn: IsoDate; startWeight: number } | null;
	/** Goal's accessible name ('Goal, 77.0 kg by 28 March'); null: no Goal control. */
	goalName: string | null;
	phase: NutritionPhase | null;
	/** 'Log today’s weight' | 'Log your first weight'. */
	log: string;
}

/**
 * What the weight sheet is for: logging a weight, changing (and deleting) one weigh-in, or the goal
 * (spec v2/18, 5.1); `hold` starts the goal at today's trend (Set a goal, What next), not its own.
 */
export type WeightMode =
	{ kind: 'log' } | { kind: 'edit'; entry: WeighIn } | { kind: 'goal'; hold?: boolean };

/**
 * What a weight sheet starts from: Body weight's parts, and Weigh-ins' own (spec v2/18, 9.2). The
 * goal's sheet (v2/18f) also reads the trend, the goal and the phase, which only Body weight sends.
 */
export type SheetWeight = Pick<WeightParts, 'unit' | 'today' | 'range' | 'tolerance' | 'recent'> &
	Partial<Pick<WeightParts, 'trend' | 'goal' | 'phase'>>;

/** One month of Weigh-ins: its rows, newest first, named by weekday and date (spec v2/18, 6). */
export interface WeighInGroup {
	/** '2026-11'. */
	month: string;
	/** 'November', 'October 2025'. */
	label: string;
	rows: WeightRow[];
}

/** What Weigh-ins (/progress/weight) is sent (spec v2/18, 6, 9.2). */
export interface WeighInsData {
	failed: boolean;
	/** The way back: Body weight, over the period it was left from. */
	back: string;
	groups: WeighInGroup[];
	/** Show older, which ends the last month's list; with no month shown, the list alone. */
	older: Extract<WeightRow, { kind: 'link' }> | null;
	/** The sheets' start; null when the read failed. */
	weight: SheetWeight | null;
}

/**
 * A chart as numbers (spec v2/15 6, 15.1): the lead chart's slots as rows, newest first, with the
 * title of the page and the chart said in words. Built beside the chart, so a screen with no chart
 * has none.
 */
export interface ScreenNumbers {
	title: 'Week by week' | 'Month by month';
	/** The chart in words: "Your estimated back squat max each week". */
	lead: string;
	rows: FigureRow[];
}

export interface ProgressScreen {
	view: ProgressView;
	stage: 'new' | 'first_week' | 'history';
	/** "Strength"; on the home the lead's subject. */
	label: string;
	statement: string;
	/** The weeks the trends read, said under the sentence when they are not the period's: 'Trends over the last 12 weeks'. */
	window: string | null;
	chart: ScreenChart | null;
	/** At most five on a view (the home lists its views in ProgressList). */
	rows: FigureRow[];
	/** The rows' kept test id, on their wrapper: adherence-counts. */
	rowsTestid?: string;
	/** 110 px value column (paces). */
	wide: boolean;
	/** The home's desktop rows (section 8.3); empty on a view. */
	recent: FigureRow[];
	/** A view's "Look closer" rows, each with its page's body (the home's Look back is its list's, ProgressList). */
	more: { closers: Closer[] } | null;
	/** The lead chart as numbers; null with no chart. Its page is /progress/{view}/numbers (v2/15b). */
	numbers: ScreenNumbers | null;
	/** Strength's All lifts page (v2/15e): set only when the read asked for every lift. */
	lifts?: LiftsPage;
	how: {
		method: { term: string; text: string; testid?: string }[];
		figures: FigureRow[];
		lines: { text: string; testid?: string }[];
		/**
		 * The chart table twins. Drawn on the numbers page, under "Every chart’s numbers" (v2/15b);
		 * Body weight's How, which has no page, draws them inline.
		 */
		twins: Twin[];
	};
	/** S1, S2, S3; S5 is the page's `failed`. */
	state: ScreenState | null;
	/** The weight view's rows and what its sheets start from; set by screens/weight.ts alone. */
	weight?: WeightParts;
}

/**
 * What /progress sends of a screen (v2/15 3, D2): everything but How, the numbers and each Look
 * closer's body, which have their pages (/progress/{view}/how, /numbers and the closers', v2/15a to
 * 15c): a closer is its row, a link. A view with no How page (Body weight, v2/18) keeps its `how`,
 * which its screen draws.
 */
export type ScreenSummary = Omit<ProgressScreen, 'how' | 'numbers' | 'lifts' | 'more'> & {
	how?: ProgressScreen['how'];
	more: { closers: CloserLink[] } | null;
};

/** The list beside a screen: the home's views, and Look back (section 4.3, 4.4). */
export interface ProgressList {
	period: Period;
	/** The desktop subline (section 8.3). */
	subline: string;
	rows: FigureRow[];
	reviews: { value: string | null; href: string };
}

export interface HomeData {
	list: ProgressList;
	screen: ProgressScreen;
	/**
	 * A finished block's review, to be the whole screen once (v2/17h, ReviewReady): the prompt's
	 * `ready`. The layout's read drops it when the owner has dealt with it (review-seen.ts).
	 */
	ready: ReviewReady | null;
}

/** The home as /progress receives it: the list and the screen's summary (detail.ts `summaryOfHome`). */
export interface HomeSummary {
	list: ProgressList;
	screen: ScreenSummary;
	ready: ReviewReady | null;
}
