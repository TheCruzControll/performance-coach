/**
 * 'Show older' for one of History's lists (v2/20f, section 4.1.1): the pages loaded below the
 * first, kept with the first page's ids. A new first page (a conversation answered or brought
 * back meanwhile) starts the list again, so a stale page is never shown under a new one. A page
 * is read without navigating (preloadData); each attempt is its own URL, since preloadData keeps
 * its last result per URL, a soft failure too.
 */
import { preloadData } from '$app/navigation';

/** One page of a list: its rows, and the cursor that gives the next. */
export interface Page<Row> {
	rows: Row[];
	next: string | null;
}

export class OlderPages<Row extends { id: string }> {
	/** Older pages loaded below the first, and the first page's ids they belong to. */
	#kept = $state.raw<{ after: string; pages: Page<Row>[] } | null>(null);
	/** An older page is on its way. */
	loading = $state(false);
	/** The last attempt failed: offline, a failed request or the load's own failure. */
	failed = $state(false);
	/** What the last page added, in words, once it has been read. */
	status = $state('');
	#attempt = 0;
	readonly #first: () => Page<Row>;
	readonly #url: (cursor: string, attempt: number) => string;
	readonly #pick: (data: unknown) => Page<Row> | null;
	readonly #noun: [string, string];

	/**
	 * `first` is the first page as the load gave it; `url` the address of the page after `cursor`;
	 * `pick` the page a load's data holds, or null when it holds none (a failure, or another read);
	 * `noun` how a row is called, singular and plural, for the status line.
	 */
	constructor(
		first: () => Page<Row>,
		url: (cursor: string, attempt: number) => string,
		pick: (data: unknown) => Page<Row> | null,
		noun: [string, string]
	) {
		this.#first = first;
		this.#url = url;
		this.#pick = pick;
		this.#noun = noun;
	}

	get #after() {
		return this.#first()
			.rows.map((row) => row.id)
			.join();
	}

	get pages(): Page<Row>[] {
		const kept = this.#kept;
		return kept && kept.after === this.#after ? kept.pages : [];
	}

	/** Every row shown: the first page's, then each older page's, each conversation once. */
	get rows(): Row[] {
		const seen: Record<string, true> = {};
		return [this.#first().rows, ...this.pages.map((page) => page.rows)]
			.flat()
			.filter((row) => !seen[row.id] && (seen[row.id] = true));
	}

	/** The cursor of the page after the last one shown; null when there is none. */
	get cursor(): string | null {
		return (this.pages.at(-1) ?? this.#first()).next;
	}

	/** Starts again from the first page: what changed made the older pages stale. */
	reset() {
		this.#kept = null;
	}

	/** Reads the next page and shows it; `failed` says when it could not. */
	async more() {
		const cursor = this.cursor;
		if (cursor === null || this.loading) return;
		const after = this.#after;
		const shown = this.rows.length;
		this.loading = true;
		this.failed = false;
		this.status = '';
		const result = await preloadData(this.#url(cursor, ++this.#attempt)).catch(() => null);
		this.loading = false;
		if (this.#after !== after) return; // the list was loaded again meanwhile
		const next = result?.type === 'loaded' ? this.#pick(result.data) : null;
		if (!next) {
			this.failed = true;
			return;
		}
		this.#kept = { after, pages: [...this.pages, next] };
		const added = this.rows.length - shown;
		if (added > 0) {
			this.status = `${added} older ${added === 1 ? this.#noun[0] : this.#noun[1]} shown`;
		}
	}
}
