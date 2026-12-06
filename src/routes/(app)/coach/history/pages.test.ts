/**
 * 'Show older' for History's lists (pages.svelte.ts, v2/20f section 4.1.1).
 * - An older page is kept under the first page it was read for, and each conversation shows once.
 * - A read still on its way when the list starts again (reset) is dropped when it lands, so it is
 *   never put under the new first page; and a new press reads afresh.
 * - Starting again clears what the last attempt said: a failure, and the words for what it added.
 * - A failure or its words do not outlive the first page they were about, even without a reset.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OlderPages, type Page } from './pages.svelte';

const navigation = vi.hoisted(() => ({ preloadData: vi.fn() }));
vi.mock('$app/navigation', () => navigation);

interface Row {
	id: string;
}
const rows = (...ids: number[]): Row[] => ids.map((n) => ({ id: `row-${n}` }));

/** A read the test releases: its page, or null for one that came back without a page. */
function held() {
	let release!: (result: unknown) => void;
	const promise = new Promise<unknown>((resolve) => (release = resolve));
	return { promise, release };
}

const loaded = (page: Page<Row>) => ({ type: 'loaded', status: 200, data: { page } });

function list(first: { value: Page<Row> }) {
	return new OlderPages<Row>(
		() => first.value,
		(cursor, attempt) => `/coach/history?before=${cursor}&attempt=${attempt}`,
		(data) => (data as { page?: Page<Row> }).page ?? null,
		['conversation', 'conversations']
	);
}

beforeEach(() => {
	navigation.preloadData.mockReset();
});

describe('Show older', () => {
	it('shows the next page under the first, with the words for what it added', async () => {
		const first = { value: { rows: rows(1, 2), next: 'c2' } };
		const older = list(first);
		navigation.preloadData.mockResolvedValueOnce(loaded({ rows: rows(3, 4), next: null }));
		await older.more();
		expect(older.rows.map((row) => row.id)).toEqual(['row-1', 'row-2', 'row-3', 'row-4']);
		expect(older.cursor).toBeNull();
		expect(older.status).toBe('2 older conversations shown');
		expect(older.failed).toBe(false);
		expect(navigation.preloadData).toHaveBeenCalledWith('/coach/history?before=c2&attempt=1');
	});

	it('drops a read still on its way when the list is started again, and reads afresh', async () => {
		const first = { value: { rows: rows(1, 2), next: 'c2' } };
		const older = list(first);
		const late = held();
		navigation.preloadData.mockReturnValueOnce(late.promise);
		const pending = older.more();
		expect(older.loading).toBe(true);

		older.reset();
		expect(older.loading).toBe(false);
		// The first page is the same ids, so only the generation tells this read from a current one.
		late.release(loaded({ rows: rows(3, 4), next: 'c4' }));
		await pending;
		expect(older.rows.map((row) => row.id)).toEqual(['row-1', 'row-2']);
		expect(older.cursor).toBe('c2');
		expect(older.status).toBe('');
		expect(older.failed).toBe(false);
		expect(older.loading).toBe(false);

		navigation.preloadData.mockResolvedValueOnce(loaded({ rows: rows(3, 4), next: null }));
		await older.more();
		expect(older.rows.map((row) => row.id)).toEqual(['row-1', 'row-2', 'row-3', 'row-4']);
		expect(navigation.preloadData).toHaveBeenLastCalledWith('/coach/history?before=c2&attempt=2');
	});

	it('does not let a dropped read end the loading of the read that began after the reset', async () => {
		const first = { value: { rows: rows(1, 2), next: 'c2' } };
		const older = list(first);
		const stale = held();
		const fresh = held();
		navigation.preloadData.mockReturnValueOnce(stale.promise).mockReturnValueOnce(fresh.promise);
		const dropped = older.more();
		older.reset();
		const current = older.more();
		expect(older.loading).toBe(true);

		stale.release(loaded({ rows: rows(8, 9), next: null }));
		await dropped;
		expect(older.loading).toBe(true);
		expect(older.rows.map((row) => row.id)).toEqual(['row-1', 'row-2']);

		fresh.release(loaded({ rows: rows(3), next: null }));
		await current;
		expect(older.loading).toBe(false);
		expect(older.rows.map((row) => row.id)).toEqual(['row-1', 'row-2', 'row-3']);
	});

	it('clears a failure and what was added when the list is started again', async () => {
		const first = { value: { rows: rows(1, 2), next: 'c2' } };
		const older = list(first);
		navigation.preloadData.mockResolvedValueOnce({ type: 'error', status: 500, error: {} });
		await older.more();
		expect(older.failed).toBe(true);
		older.reset();
		expect(older.failed).toBe(false);

		navigation.preloadData.mockResolvedValueOnce(loaded({ rows: rows(3), next: null }));
		await older.more();
		expect(older.status).toBe('1 older conversation shown');
		older.reset();
		expect(older.status).toBe('');
		expect(older.rows.map((row) => row.id)).toEqual(['row-1', 'row-2']);
	});

	it('says a failure only under the first page it failed for', async () => {
		const first = { value: { rows: rows(1, 2), next: 'c2' } };
		const older = list(first);
		navigation.preloadData.mockRejectedValueOnce(new Error('offline'));
		await older.more();
		expect(older.failed).toBe(true);

		// The list loaded again with another first page, and no reset: the failure is not its own.
		first.value = { rows: rows(0, 1), next: 'c1' };
		expect(older.failed).toBe(false);
	});
});
