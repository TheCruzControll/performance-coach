import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import {
	expect,
	type APIRequestContext,
	type ConsoleMessage,
	type Locator,
	type Page,
	type TestInfo
} from '@playwright/test';
import { getTableName, is } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import pg from 'pg';
import { sessionCookie } from '../src/lib/server/auth/cookies';
import { connectionConfig } from '../src/lib/server/db/connection';
import { disposableTarget, LOCAL_DATABASE_URLS } from '../src/lib/server/db/migrate';
import * as profileSchema from '../src/lib/server/db/schema/profile';
import { DESKTOP } from './desktop';
import { e2eBaseURL } from './projects';
import { resetPrograms } from './program-support';

/** The app's origin: state-changing requests must send it (`Origin`), as browsers do. */
export const ORIGIN = e2eBaseURL(process.env);
export const SAME_ORIGIN = { origin: ORIGIN } as const;

/**
 * The session cookie's name at `baseURL`, as the server names it (cookies.ts): `__Host-session`
 * over HTTPS (E2E_TLS=1, deployments), `session` over plain-HTTP localhost.
 */
export function sessionCookieName(baseURL: string = ORIGIN): string {
	return sessionCookie(baseURL).name;
}

/** A browser state with no session: for signed-out specs (`test.use({ storageState: signedOut })`). */
export const signedOut = { cookies: [], origins: [] };

/** The four tabs of the tab bar (and the rail, from 1024 px). */
export const TABS = [
	{ label: 'Today', path: '/today', heading: 'Today' },
	{ label: 'Train', path: '/train', heading: 'Train' },
	{ label: 'Progress', path: '/progress', heading: 'Progress' },
	{ label: 'Coach', path: '/coach', heading: 'Coach' }
] as const;

/** Profile: not a tab; opened from the avatar on Today (and the rail's foot from 1024 px). */
export const PROFILE = { label: 'Profile', path: '/profile', heading: 'Profile' } as const;

/** Every app screen with its own root: the tabs, then Profile. */
export const SCREENS = [...TABS, PROFILE] as const;

/**
 * Profile's way in at this window's width: the rail's avatar from 1024 px, Today's avatar below
 * (which shows only on Today, and is hidden from 1024 px).
 */
export function profileEntry(page: Page): Locator {
	return page.getByTestId(
		(page.viewportSize()?.width ?? 0) >= 1024 ? 'rail-avatar' : 'today-avatar'
	);
}

/**
 * Opens Profile from any app screen and waits for its heading: through Today's avatar on a phone
 * (the tab bar goes to Today first), through the rail's avatar from 1024 px.
 */
export async function openProfile(page: Page): Promise<void> {
	if ((page.viewportSize()?.width ?? 0) >= 1024) {
		await profileEntry(page).click();
	} else {
		if (new URL(page.url()).pathname !== '/today') {
			await page
				.getByRole('navigation', { name: 'Primary' })
				.getByRole('link', { name: 'Today', exact: true })
				.click();
			await expect(page).toHaveURL(/\/today$/);
		}
		await profileEntry(page).click();
	}
	await expect(page.getByRole('heading', { level: 1, name: 'Profile' })).toBeVisible();
}

/**
 * Run a query against the e2e database (the same one the server under test uses). The resets
 * (resetPrograms, resetTrainingProfile) truncate and delete through it, so it refuses, before
 * connecting, a database disposableTarget refuses.
 */
export async function query<T extends pg.QueryResultRow>(
	sql: string,
	params: unknown[] = []
): Promise<T[]> {
	const url = process.env.E2E_DATABASE_URL || LOCAL_DATABASE_URLS.e2e;
	const target = disposableTarget(url);
	if (!target.ok) throw new Error(`query: refusing before connecting: ${target.reason}`);
	const client = new pg.Client(connectionConfig(url));
	await client.connect();
	try {
		return (await client.query<T>(sql, params)).rows;
	} finally {
		await client.end();
	}
}

/** Every training-profile table (src/lib/server/db/schema/profile.ts); none references another. */
const TRAINING_PROFILE_TABLES = Object.values(profileSchema)
	.filter((table) => is(table, PgTable))
	.map((table) => getTableName(table));

/**
 * Start from a blank training profile: delete the owner's rows from every training-profile
 * table, in one transaction, the owner's weight goals (schema/weight.ts, outside the profile
 * tables it walks; their milestones go with them) and every program (resetPrograms). For serial
 * specs (`*.serial.e2e.ts`), which run one at a time.
 */
export async function resetTrainingProfile(): Promise<void> {
	await query(
		[
			...TRAINING_PROFILE_TABLES,
			// A weight goal outlives the weigh-ins a profile reset removes: it would judge the next test's.
			'weight_goals'
		]
			.map((table) => `delete from ${table} where owner_id in (select id from owners)`)
			.join(';\n')
	);
	await resetPrograms();
}

/**
 * Save a training-profile section through its form action, as the screen's Save does (a JSON
 * `payload`, the app's Origin, SvelteKit's action headers): to seed what a serial spec starts
 * from. Fails the test unless the action saved.
 */
export async function profileAction(
	request: APIRequestContext,
	action: string,
	payload: unknown
): Promise<void> {
	const response = await request.post(action, {
		headers: { ...SAME_ORIGIN, accept: 'application/json', 'x-sveltekit-action': 'true' },
		multipart: { payload: JSON.stringify(payload) }
	});
	expect(response.status(), `${action} answered`).toBe(200);
	expect(await response.json(), action).toMatchObject({ type: 'success' });
}

/** Open a page and wait until it has hydrated: once the network settles, its code has run. */
export async function gotoHydrated(page: Page, path: string): Promise<void> {
	await page.goto(path);
	await page.waitForLoadState('networkidle');
}

/** A held chunk: whether the page has asked for it yet, and its release. */
export interface HeldChunk {
	seen: () => boolean;
	release: () => void;
}

/**
 * Holds each JS chunk whose code matches one of `markers` (a string in its template, say) until
 * its `release()`; every other chunk passes. page.route sees no request the service worker
 * answers: use it with `test.use({ serviceWorkers: 'block' })`.
 */
export async function holdChunks<K extends string>(
	page: Page,
	markers: Record<K, RegExp>
): Promise<Record<K, HeldChunk>> {
	const keys = Object.keys(markers) as K[];
	const seen = new Set<K>();
	const releases = new Map<K, () => void>();
	const done = new Map(
		keys.map((key) => [key, new Promise<void>((resolve) => releases.set(key, resolve))])
	);
	await page.route('**/_app/immutable/**/*.js', async (route) => {
		const response = await route.fetch();
		const body = await response.text();
		for (const key of keys.filter((k) => markers[k].test(body))) {
			seen.add(key);
			await done.get(key);
		}
		await route.fulfill({ response, body });
	});
	return Object.fromEntries(
		keys.map((key) => [key, { seen: () => seen.has(key), release: releases.get(key)! }])
	) as Record<K, HeldChunk>;
}

/** Poll until `fn` returns a truthy value (or time out). */
export async function eventually<T>(fn: () => Promise<T>, timeoutMs = 10_000): Promise<T> {
	const deadline = Date.now() + timeoutMs;
	for (;;) {
		const value = await fn();
		if (value || Date.now() > deadline) return value;
		await new Promise((r) => setTimeout(r, 250));
	}
}

/**
 * Collect console errors and uncaught exceptions for the lifetime of a page. `expected` picks
 * out a console error the test causes on purpose, which is then left out.
 */
export function trackConsoleErrors(
	page: Page,
	expected: (msg: ConsoleMessage) => boolean = () => false
): string[] {
	const errors: string[] = [];
	page.on('console', (msg) => {
		if (msg.type() === 'error' && !expected(msg)) errors.push(`console.error: ${msg.text()}`);
	});
	page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
	return errors;
}

/**
 * Waits for the animations and transitions that are running on `locator`, below it or above it,
 * to end, so a box measured after it is the box laid out and not one still sliding. A sheet rises
 * through a translate, and a box drawn mid-way comes back from that float mapping a hair off
 * (59.99997 for a 60 px row), which fails an exact minimum. The rise is on the sheet, an ancestor
 * of a row inside it, so animations on ancestors count as well as the ones below.
 *
 * Left out: infinite animations (a skeleton's shimmer) and paused ones (a rest ring's
 * `animation-play-state`), which never end. The wait is capped at 2 s, so an animation that
 * will not end costs 2 s and not the test's whole timeout. It waits two frames first, so a
 * transition that starts on the next style flush (the sheet gains its class a frame after it
 * opens) is already running when the animations are read.
 */
export async function animationsEnd(locator: Locator) {
	await locator.evaluate(async (el) => {
		await new Promise<void>((resolve) =>
			requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
		);
		const running = document.getAnimations().filter((a) => {
			const target = (a.effect as KeyframeEffect | null)?.target;
			if (!target || !(el.contains(target) || target.contains(el))) return false;
			if (a.effect?.getComputedTiming().iterations === Infinity) return false;
			return a.playState === 'running' || a.pending;
		});
		await Promise.race([
			Promise.all(running.map((a) => a.finished.catch(() => undefined))),
			new Promise((resolve) => setTimeout(resolve, 2_000))
		]);
	});
}

/**
 * Save a named full-viewport screenshot of a key screen for review (uploaded by CI); returns it.
 *
 * Waits until the screen has settled: no view transition (a tab change cross-fades, see
 * (app)/+layout.svelte) and no finite animation still running. Otherwise `animations:
 * 'disabled'` cuts the transition short mid-capture, and WebKit can save the frame in which the
 * tab bar is out of the page but its transition snapshot is already gone (a shot with no nav).
 * Infinite animations (spinner, skeleton) never settle; the screenshot option stops those.
 * One with more than AMBIENT_MS left to run is what the screen shows, not a transition (the rest
 * bar fills over the whole rest, RestScreen.svelte): it is not waited for, and for the shot
 * it is held where it is, at playback rate 0, which the screenshot option leaves alone, rather
 * than finished (a full bar, for the rest of the test).
 */
export async function captureScreen(page: Page, testInfo: TestInfo, name: string) {
	await page.evaluate(() => document.fonts.ready);
	await expect(page.locator('body')).toBeVisible();
	await expect
		.poll(
			() =>
				page.evaluate(
					(ambientMs) =>
						!document.activeViewTransition &&
						document.getAnimations().every((a) => {
							if (a.playState !== 'running' || !a.effect) return true;
							const { endTime, localTime } = a.effect.getComputedTiming();
							return Number(endTime) - Number(localTime ?? 0) > ambientMs;
						}),
					AMBIENT_MS
				),
			{ message: 'the screen settles: no view transition or finite animation running' }
		)
		.toBe(true);
	const held = await page.evaluateHandle(
		(ambientMs) =>
			document
				.getAnimations()
				.filter((a) => {
					if (!a.effect || a.playbackRate === 0) return false;
					const { endTime, localTime } = a.effect.getComputedTiming();
					const left = Number(endTime) - Number(localTime ?? 0);
					return Number.isFinite(left) && left > ambientMs;
				})
				.map((a) => {
					const rate = a.playbackRate;
					a.playbackRate = 0;
					return () => (a.playbackRate = rate);
				}),
		AMBIENT_MS
	);
	try {
		return await page.screenshot({
			path: `test-results/screens/${testInfo.project.name}/${name}.png`,
			animations: 'disabled'
		});
	} finally {
		await held.evaluate((resumes) => resumes.forEach((resume) => resume()));
		await held.dispose();
	}
}

/** Left to run beyond this, an animation is the screen's state, not a transition (captureScreen). */
const AMBIENT_MS = 5_000;

export interface AppRoute {
	/** SvelteKit route id, e.g. `/(app)/profile/security`. */
	id: string;
	/** A URL path for it (groups removed, params filled with sample values). */
	path: string;
	page: boolean;
	/** HTTP methods an endpoint exports (+server.ts). */
	methods: string[];
}

const ROUTES_DIR = path.resolve(import.meta.dirname, '../src/routes');

/** Every page and endpoint under src/routes, read from the file system (nothing hard-coded). */
export function appRoutes(dir = ROUTES_DIR): AppRoute[] {
	const routes: AppRoute[] = [];
	const files = readdirSync(dir);
	// `+page@.svelte` / `+page@(group).svelte` reset the layout: still a page.
	const page = files.some((f) => /^\+(page(@[^.]*)?\.svelte|page(\.server)?\.(ts|js))$/.test(f));
	const endpoint = files.find((f) => /^\+server\.(ts|js)$/.test(f));
	if (page || endpoint) {
		const segments = path.relative(ROUTES_DIR, dir).split(path.sep).filter(Boolean);
		const id = `/${segments.join('/')}`;
		const urlPath = `/${segments
			.filter((s) => !/^\(.*\)$/.test(s))
			.map((s) => s.replace(/^\[+\.{0,3}([\w-]+)(=[\w-]+)?\]+$/, 'sample'))
			.join('/')}`;
		const methods = endpoint
			? [
					...readFileSync(path.join(dir, endpoint), 'utf8').matchAll(
						/export\s+(?:const|async function|function)\s+(GET|POST|PUT|PATCH|DELETE)\b/g
					)
				].map((m) => m[1]!)
			: [];
		routes.push({ id, path: urlPath, page, methods });
	}
	for (const entry of files) {
		const full = path.join(dir, entry);
		if (statSync(full).isDirectory()) routes.push(...appRoutes(full));
	}
	return routes;
}

/** `text` as a regular expression that matches it literally. */
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * A row that opens a sheet (PickRow, SheetRow), by its question: its accessible name is its
 * title, then its answer, so `^question` finds it whatever the answer is.
 */
function sheetRow(scope: Page | Locator, label: string | RegExp): Locator {
	return scope.getByRole('button', {
		name: typeof label === 'string' ? new RegExp(`^${escape(label)}`) : label
	});
}

/** A PickRow's answer: open its sheet by the row's question, pick, and the sheet closes. */
export async function pick(
	scope: Page | Locator,
	page: Page,
	question: string,
	option: string | RegExp
): Promise<void> {
	await sheetRow(scope, question).click();
	const sheet = page.getByRole('dialog', { name: question });
	await sheet.getByRole('radio', { name: option, exact: typeof option === 'string' }).click();
	await expect(sheet).toBeHidden();
}

/** A pick-several PickRow: open its sheet, tick each option, then close it with Escape. */
export async function tick(
	scope: Page | Locator,
	page: Page,
	question: string,
	options: string[]
): Promise<void> {
	await sheetRow(scope, question).click();
	const sheet = page.getByRole('dialog', { name: question });
	for (const option of options) {
		await sheet.getByRole('checkbox', { name: option, exact: true }).check();
	}
	await page.keyboard.press('Escape');
	await expect(sheet).toBeHidden();
}

/**
 * A SheetRow: open it by its label, and return its dialog (titled `title`, else the label) for
 * its fields. Close it with `page.keyboard.press('Escape')`: what was typed stays.
 */
export async function openSheet(
	scope: Page | Locator,
	page: Page,
	label: string | RegExp,
	title?: string
): Promise<Locator> {
	await sheetRow(scope, label).click();
	const sheet = page.getByRole('dialog', {
		name: title ?? (typeof label === 'string' ? label : undefined)
	});
	await expect(sheet).toBeVisible();
	return sheet;
}

/** Profile → Schedule's two number fields (onboarding asks the week as questions: answerWeek). */
export const scheduleDays = (page: Page) =>
	page.getByRole('textbox', { name: /^How many days a week/ });
export const sessionMinutes = (page: Page) =>
	page.getByRole('textbox', { name: /^How long is a usual session/ });

/** One class or commitment, as its screen asks for it (Profile → Schedule → Classes → a class). */
export interface ClassAnswers {
	label: string;
	/** "Kind of training": a discipline's short name ("Muay Thai"). */
	kind?: string;
	days: string[];
	time?: string;
	/** "How long", in minutes, as typed. */
	length?: string;
	/** "How hard": Light, Moderate, Hard or Not sure. */
	hard?: string;
}

/** Answer an open class's screen: its name, then each row that has an answer. */
export async function describeClass(page: Page, c: ClassAnswers): Promise<void> {
	await page.getByRole('textbox', { name: 'What is it?' }).fill(c.label);
	if (c.kind) await pick(page, page, 'Kind of training', c.kind);
	if (c.days.length) await tick(page, page, 'Days', c.days);
	if (c.time) await pick(page, page, 'Time', c.time);
	if (c.length) {
		const sheet = await openSheet(page, page, 'How long');
		await sheet.getByRole('textbox', { name: /^Length/ }).fill(c.length);
		await page.keyboard.press('Escape');
		await expect(sheet).toBeHidden();
	}
	if (c.hard) await pick(page, page, 'How hard', c.hard);
}

/**
 * Fill in Profile → Schedule the way a thumb would: the days and times on Days and times, then
 * each class on its own screen under Classes. Back on Schedule's own screen after, where the
 * caller fills the two fields (the days a week follows the days free).
 */
export async function fillSchedule(
	page: Page,
	s: {
		available?: string[];
		times?: string[];
		classes?: ClassAnswers[];
	}
): Promise<void> {
	const back = page.getByTestId('sub-back');
	if (s.available?.length || s.times?.length) {
		await page.getByTestId('when-row').click();
		await expect(page.getByRole('heading', { level: 1, name: 'Days and times' })).toBeVisible();
		const free = page.getByRole('group', { name: 'Days you can train' });
		for (const day of s.available ?? []) {
			await free.getByRole('checkbox', { name: day, exact: true }).check();
		}
		if (s.times?.length) await tick(page, page, 'Times that usually work', s.times);
		await back.click();
	}
	if (s.classes?.length) {
		await page.getByTestId('commitments').click();
		await expect(page.getByRole('heading', { level: 1, name: 'Classes' })).toBeVisible();
		for (const c of s.classes) {
			await page.getByTestId('add-commitment').click();
			await expect(page.getByRole('heading', { level: 1, name: 'New class' })).toBeVisible();
			await describeClass(page, c);
			await back.click();
			await expect(page.getByRole('heading', { level: 1, name: 'Classes' })).toBeVisible();
		}
		await back.click();
	}
	await expect(page.getByTestId('sub-back')).toHaveCount(0);
}

/** One to seven in words, capitalised, as Days' button says them ("Six days, continue"). */
const DAY_COUNT = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'];

/** Onboarding's week as the owner answers it (answerWeek): days by name, times by their words. */
export interface WeekAnswers {
	/** The days ticked, by name ("Monday"): their number is the days a week. */
	days: string[];
	/** Session length, typed over the stepper's number; left at the suggestion (60) without. */
	minutes?: number;
	/** The times ticked, as the list words them ("Evening", "It changes week to week"). */
	times?: string[];
	classes?: ClassAnswers[];
	/** "Tell me something else about your week": the note, typed in its sheet. */
	other?: string;
}

/**
 * Answer onboarding's week (the v2/05 spec §4.9) as a thumb does: tick the days on Days, whose
 * button then says how many ("Six days, continue"), and continue; type the session length over
 * the stepper's number, or keep its suggestion, and continue; tick the times and continue; then on
 * Classes add each class (Add a class or fixed session, its screen, back) and the note. It leaves
 * the step on Classes, its last question, for the caller's Continue.
 */
export async function answerWeek(page: Page, week: WeekAnswers): Promise<void> {
	const next = page.getByTestId('step-continue');
	const question = (id: string) => page.locator(`.step[data-question="${id}"]`);
	await expect(question('days')).toBeVisible();
	const days = page.getByTestId('available-days');
	for (const day of week.days) await days.getByRole('checkbox', { name: day, exact: true }).check();
	const n = week.days.length;
	await expect(next).toHaveText(`${DAY_COUNT[n]} ${n === 1 ? 'day' : 'days'}, continue`);
	await next.click();

	await expect(question('length')).toBeVisible();
	if (week.minutes !== undefined) {
		const minutes = page.getByRole('spinbutton', { name: 'How long is a session?', exact: true });
		await minutes.fill(String(week.minutes));
		await minutes.press('Enter');
		await expect(minutes).toHaveValue(String(week.minutes));
	}
	await next.click();

	await expect(question('times')).toBeVisible();
	const times = page.getByTestId('preferred-times');
	for (const time of week.times ?? []) {
		await times.getByRole('checkbox', { name: time, exact: true }).check();
	}
	await next.click();

	await expect(question('classes')).toBeVisible();
	const back = page.getByTestId('sub-back');
	for (const c of week.classes ?? []) {
		await page.getByTestId('add-commitment').click();
		await expect(page.getByRole('heading', { level: 1, name: 'New class' })).toBeVisible();
		await describeClass(page, c);
		await back.click();
		await expect(back).toHaveCount(0);
	}
	if (week.other) {
		const sheet = await openSheet(page, page, 'Tell me something else about your week');
		await sheet
			.getByRole('textbox', { name: /^Anything else about your schedule\?/ })
			.fill(week.other);
		await page.keyboard.press('Escape');
		await expect(sheet).toBeHidden();
	}
	await expect(question('classes')).toBeVisible();
}

/**
 * Onboarding's review reads `lines` exactly (the v2/05 spec §4.11): these lines and no other, in
 * this order, each by its key (test id `review-{key}`) and its accessible name, the lead word then
 * the answer ("Week Six days, about an hour").
 */
export async function expectReview(
	page: Page,
	lines: readonly (readonly [key: string, name: string | RegExp])[]
): Promise<void> {
	const shown = page.getByTestId('section-editor').locator('[data-testid^="review-"]');
	await expect(shown).toHaveCount(lines.length);
	expect(
		await shown.evaluateAll((els) => els.map((el) => el.getAttribute('data-testid'))),
		'the review’s lines, in order'
	).toEqual(lines.map(([key]) => `review-${key}`));
	for (const [key, name] of lines) {
		await expect(page.getByTestId(`review-${key}`), key).toHaveAccessibleName(name);
	}
}

/**
 * An Experience row's level (`experience-entry`): open the discipline's sheet from its row, pick
 * the level ("Novice", whatever its hint says), and close the sheet with Escape: it holds years
 * and sessions too, so a pick leaves it open.
 */
export async function setLevel(page: Page, entry: Locator, level: string): Promise<void> {
	await entry.click();
	const sheet = page.getByRole('dialog');
	await sheet.getByRole('radio', { name: new RegExp(`^${escape(level)}\\b`) }).check();
	await page.keyboard.press('Escape');
	await expect(sheet).toBeHidden();
}

/** A toast notification with this text (not the same words elsewhere on the screen). */
export function toastWith(page: Page, text: string | RegExp) {
	return page.locator('.toaster .toast').filter({ hasText: text });
}

/**
 * A new recovery code as the setup list and Security's new codes show it: six groups of four
 * Crockford symbols.
 */
export const SIX_GROUP_CODE = /^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){5}$/;

/**
 * The recovery codes on screen fit at the narrowest phone (320 px) and in a 1440 × 900 window:
 * each code on one line where it fits, or else on two lines broken after its third group, and
 * every part inside its row and the row inside the window. The parts are the setup list's halves
 * (`.value > .half`, one line or two) or Security's two line spans (`.value > .line`, two lines).
 * `wholePage` also requires that the page itself never scrolls sideways. The viewport is restored
 * afterwards.
 */
export async function expectRecoveryCodesFit(page: Page, { wholePage = false } = {}) {
	const phone = page.viewportSize()!;
	try {
		for (const viewport of [{ width: 320, height: 640 }, DESKTOP.viewport]) {
			await page.setViewportSize(viewport);
			await page.evaluate(() => document.fonts.ready);
			const misfits = await page.evaluate((wholePage) => {
				const found: string[] = [];
				const { scrollWidth } = document.documentElement;
				if (wholePage && scrollWidth > innerWidth) found.push(`the page is ${scrollWidth}px wide`);
				const rows = [...document.querySelectorAll<HTMLElement>('[data-testid="recovery-code"]')];
				if (rows.length !== 10) found.push(`${rows.length} codes`);
				for (const row of rows) {
					const box = row.getBoundingClientRect();
					if (box.left < 0 || box.right > innerWidth)
						found.push(`${row.textContent} leaves the window`);
					const value = row.querySelector<HTMLElement>('.value');
					const parts = [...row.querySelectorAll<HTMLElement>('.value > .line, .value > .half')];
					const text = parts.map((part) => part.textContent).join(' / ');
					const lines = new Set(parts.map((part) => Math.round(part.getBoundingClientRect().top)));
					// Setup's halves may share a line at a desk; Security's two lines always break.
					const halves = parts.every((part) => part.classList.contains('half'));
					const oneLine = halves && lines.size === 1;
					const twoLines =
						lines.size === 2 && /^([0-9A-Z]{4}-){3}$/.test(parts[0]?.textContent ?? '');
					if (parts.length !== 2 || !(oneLine || twoLines)) {
						found.push(`${text}: not two lines of three groups (or, on setup, one line)`);
					}
					if (value && value.scrollWidth > value.clientWidth) found.push(`${text} is clipped`);
					for (const part of parts) {
						const rect = part.getBoundingClientRect();
						if (rect.left < box.left || rect.right > box.right) {
							found.push(`${part.textContent} overflows its row`);
						}
					}
				}
				return found;
			}, wholePage);
			expect(misfits, `recovery codes at ${viewport.width} px`).toEqual([]);
		}
	} finally {
		await page.setViewportSize(phone);
	}
}
