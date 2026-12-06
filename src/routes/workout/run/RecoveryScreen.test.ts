/**
 * The recovery screen as the server renders it (v2/13c, spec 5): a planned recovery with a time,
 * read at a chosen second (fake timers, so the clock is the test's), running, paused and over,
 * with its Last and Next rows from the run the real domain projects. The words are run-screen.ts's
 * (recoveryWords); this says how they are laid out. The bar's animation, the tick and Start's
 * half second are the run page's e2e.
 */
import type { ComponentProps } from 'svelte';
import { render } from 'svelte/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	kitOf,
	RUN_STARTED,
	runViewOf,
	seg,
	throughPosition
} from '../../../../tests/fixtures/run-view';
import type { RestState } from '#lib/domain/workout/types.ts';
import { segmentItems } from './run-log.ts';
import { lastLogged } from './run-screen.ts';
import RecoveryScreen from './RecoveryScreen.svelte';

const REST_AT = RUN_STARTED + 30 * 60_000;
const running = (): RestState => ({
	startedAt: REST_AT,
	durationMs: 90_000,
	pausedAt: null,
	addedMs: 0
});

beforeEach(() => {
	vi.useFakeTimers();
});
afterEach(() => {
	vi.useRealTimers();
});

/** The recovery at `position` of a run logged through the segment before it, read `secondsIn` into `rest`. */
function draw(
	secondsIn: number,
	{
		rest = running(),
		position = 5,
		...props
	}: Partial<ComponentProps<typeof RecoveryScreen>> & {
		position?: number;
	} = {}
) {
	vi.setSystemTime(REST_AT + secondsIn * 1000);
	const view = runViewOf(throughPosition(position - 1), { position });
	const items = segmentItems(view);
	const { body, head } = render(RecoveryScreen, {
		props: {
			rest,
			title: view.workout.title,
			unit: 'km',
			last: lastLogged(items, position)?.logged ?? null,
			next: items.find((i) => i.position > position) ?? null,
			onadd: () => {},
			onstart: () => {},
			onchange: () => {},
			...props
		}
	});
	const clean = (html: string) =>
		html.replace(/<!--[\s\S]*?-->/g, '').replace(/ svelte-[a-z0-9]+/g, '');
	return { html: clean(body), head: clean(head) };
}

/** The text inside the element with this test id, tags dropped, parts joined with a bar. */
function textOf(html: string, testid: string) {
	const open = new RegExp(`<(\\w+)[^>]*data-testid="${testid}"[^>]*>`).exec(html);
	if (!open) return null;
	const rest = html.slice(open.index + open[0].length);
	return rest
		.slice(0, rest.indexOf(`</${open[1]}>`))
		.split(/<[^>]*>/)
		.map((part) => part.trim())
		.filter(Boolean)
		.join('|');
}

describe('the recovery screen, running', () => {
	const { html, head } = draw(18);

	it('is one region named by its label, the resting screen’s id and phase', () => {
		expect(html).toMatch(
			/<section class="recovery" aria-labelledby="recovery-name" data-phase="running" data-testid="rest-timer">/
		);
		expect(html).toContain('<h2 id="recovery-name" class="label">Recovery, walk or jog</h2>');
	});

	it('shows the time left, as the button that adds 30 seconds, and says so in its name', () => {
		expect(textOf(html, 'rest-time')).toBe('1:12');
		expect(html).toMatch(
			/aria-label="Recovery left, 1:12\. Add 30 seconds"[^>]*data-testid="rest-time"/
		);
		expect(html).toContain('<p class="hint">Tap the time to add 30 seconds</p>');
	});

	it('draws the bar from the rest’s own timestamps, a fifth gone', () => {
		expect(html).toMatch(
			/data-testid="rest-bar" style="--progress: 0\.(?:2|19999\d*); animation-duration: 90000ms; animation-delay: -18000ms; animation-play-state: running;"/
		);
	});

	it('says the last segment and the next, with the change link beside the last', () => {
		expect(textOf(html, 'recovery-last')).toBe('Last|400 m in 1:30|Change');
		expect(html).toMatch(
			/<button[^>]*aria-haspopup="dialog"[^>]*data-testid="recovery-change">Change<\/button>/
		);
		expect(html).toContain('<span class="row-label">Next</span>');
		expect(html).toContain('<span class="row-value">400 m</span>');
		expect(html).toContain('<span class="trailing">Interval 3 of 6</span>');
	});

	it('has a quiet button, secondary, that starts the next interval, and no status yet', () => {
		expect(html).toMatch(
			/data-variant="secondary"[^>]*data-size="lg"[^>]*data-testid="start-next"/
		);
		expect(textOf(html, 'start-next')).toBe('Start interval 3');
		expect(html).toMatch(/<span class="visually-hidden" role="status"><\/span>/);
	});

	it('sets the document’s title', () => {
		expect(head).toContain('<title>Intervals · Run · Performance Coach</title>');
	});
});

describe('the recovery screen, paused and over', () => {
	it('paused holds the time where it stopped, its label and its hint say so', () => {
		const rest: RestState = { ...running(), pausedAt: REST_AT + 18_000 };
		const { html } = draw(60, { rest });
		expect(html).toContain('data-phase="paused"');
		expect(html).toContain('<h2 id="recovery-name" class="label">Paused</h2>');
		expect(textOf(html, 'rest-time')).toBe('1:12');
		expect(html).toContain('<p class="hint">Paused. Tap the time to add 30 seconds</p>');
		expect(html).toContain('animation-play-state: paused');
		expect(html).toMatch(/data-variant="secondary"[^>]*data-testid="start-next"/);
	});

	it('over counts up from where it ended, announces it, and turns the button amber', () => {
		const { html } = draw(132);
		expect(html).toContain('data-phase="over"');
		expect(html).toContain('<h2 id="recovery-name" class="label">Recovery over</h2>');
		expect(textOf(html, 'rest-time')).toBe('0:42');
		expect(html).toContain('aria-label="Recovery over 0:42 ago. Add 30 seconds"');
		expect(html).toContain('<p class="hint">Time since it ended. Tap it to add 30 seconds</p>');
		expect(html).toMatch(/<span class="visually-hidden" role="status">Recovery over<\/span>/);
		expect(html).toMatch(/data-variant="primary"[^>]*data-size="lg"[^>]*data-testid="start-next"/);
	});

	it('adds 30 seconds to what is left', () => {
		const { html } = draw(18, { rest: { ...running(), addedMs: 30_000 } });
		expect(textOf(html, 'rest-time')).toBe('1:42');
	});
});

describe('the recovery screen’s buttons and rows by what follows', () => {
	it('after the sixth interval, before the cool-down: Start the cool-down', () => {
		const { html } = draw(0, { position: 13 });
		expect(textOf(html, 'start-next')).toBe('Start the cool-down');
		expect(html).toContain('<span class="trailing">Cool-down</span>');
		expect(html).toContain('<span class="row-value">10 min</span>');
	});

	it('with nothing after it: no Next row, and the button reads Done', () => {
		const kit = kitOf('Two parts', [
			seg('warm_up', { durationSeconds: 600 }),
			seg('recovery', { durationSeconds: 90 })
		]);
		vi.setSystemTime(REST_AT);
		const view = runViewOf([[1, null, 600]], { position: 2 }, kit);
		const items = segmentItems(view);
		const { body } = render(RecoveryScreen, {
			props: {
				rest: running(),
				title: view.workout.title,
				unit: 'km',
				last: lastLogged(items, 2)?.logged ?? null,
				next: null,
				onadd: () => {},
				onstart: () => {},
				onchange: () => {}
			}
		});
		expect(body).not.toContain('Next');
		expect(textOf(body, 'start-next')).toBe('Done');
		expect(textOf(body, 'recovery-last')).toBe('Last|10:00|Change');
	});

	it('with nothing logged before it: no Last row', () => {
		const { html } = draw(0, { last: null });
		expect(html).not.toContain('recovery-last');
		expect(html).toContain('data-testid="rest-next"');
	});

	it('holds Start until the store is open', () => {
		const { html } = draw(0, { disabled: true });
		expect(html).toMatch(/<button[^>]*disabled[^>]*data-testid="start-next"/);
	});
});
