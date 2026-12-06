/**
 * Desktop helpers (docs/design-system.md, Responsive layout → Verification). Any spec, serial
 * ones included, runs at a desktop window with `test.use(DESKTOP)`, checks its fixed or sticky
 * chrome against the element the chrome belongs to, and checks that a swap moves nothing with
 * `expectNoShift`, which measures on every engine. New helpers go at the end of this file.
 */
import {
	expect,
	test,
	type Locator,
	type Page,
	type PlaywrightTestOptions
} from '@playwright/test';

/**
 * A desktop browser window: 1440 × 900, a mouse and no touch, at scale 1. For `test.use()`; the
 * screen size goes through `contextOptions` (it has no option of its own), so a spec that sets
 * other context options spreads `DESKTOP.contextOptions` into them.
 */
export const DESKTOP = {
	viewport: { width: 1440, height: 900 },
	contextOptions: { screen: { width: 1440, height: 900 } },
	deviceScaleFactor: 1,
	isMobile: false,
	hasTouch: false
} satisfies Partial<PlaywrightTestOptions>;

/** The narrowest desktop window (64rem at the default text size). */
const DESKTOP_MIN_WIDTH = 1024;

/** Window widths a desktop layout is checked at: the narrowest with the rail, up to 1920. */
export const DESKTOP_WIDTHS = [DESKTOP_MIN_WIDTH, 1280, 1440, 1920] as const;

/** The widest window that still gets the tablet layout: the boundary below DESKTOP_WIDTHS. */
export const BELOW_DESKTOP_WIDTH = DESKTOP_MIN_WIDTH - 1;

/** Is this page's window a desktop one (from 1024 px), read from its viewport? */
export function isDesktopPage(page: Page): boolean {
	return (page.viewportSize()?.width ?? 0) >= DESKTOP_MIN_WIDTH;
}

/** Nothing scrolls sideways: the document is no wider than the window. */
export async function expectNoSideScroll(page: Page): Promise<void> {
	const { scrollWidth, innerWidth } = await page.evaluate(() => ({
		scrollWidth: document.documentElement.scrollWidth,
		innerWidth: window.innerWidth
	}));
	expect(
		scrollWidth,
		`the page is ${scrollWidth}px wide in a ${innerWidth}px window`
	).toBeLessThanOrEqual(innerWidth);
}

const NO_LAYOUT_SHIFT_ENTRIES = 'layout-shift entries are not reported here: use expectStableBoxes';

/** Does this engine report layout-shift entries (Chromium does, WebKit does not)? */
const reportsLayoutShift = (page: Page) =>
	page.evaluate(() => PerformanceObserver.supportedEntryTypes.includes('layout-shift'));

/** Wait until a frame has been laid out and painted after whatever just changed. */
const nextFrames = (page: Page) =>
	page.evaluate(
		() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
	);

/**
 * The summed value of the layout-shift entries reported while `action` runs, from an observer
 * installed first; the action stays on the page. Shifts that follow input count too, so a click
 * that moves content is caught.
 * Throws on an engine that reports no layout-shift entries (WebKit), so a check can never pass
 * without measuring: use `expectNoShift`, which falls back to `expectStableBoxes` there.
 */
export async function layoutShiftDuring(page: Page, action: () => Promise<unknown>) {
	if (!(await reportsLayoutShift(page))) throw new Error(NO_LAYOUT_SHIFT_ENTRIES);
	await page.evaluate(() => {
		const sum = { value: 0 };
		const add = (entries: PerformanceEntryList) => {
			for (const entry of entries) sum.value += (entry as unknown as { value: number }).value;
		};
		const observer = new PerformanceObserver((list) => add(list.getEntries()));
		observer.observe({ type: 'layout-shift' });
		Object.assign(window, {
			__layoutShift: () => {
				add(observer.takeRecords());
				observer.disconnect();
				return sum.value;
			}
		});
	});
	// Only content that was already painted can shift: a page set a moment ago may not have had
	// its first frame yet, and a block inserted before that frame scores nothing.
	await nextFrames(page);
	await action();
	await nextFrames(page);
	return page.evaluate(() =>
		(window as unknown as { __layoutShift: () => number }).__layoutShift()
	);
}

interface Box {
	x: number;
	y: number;
	width: number;
	height: number;
}

export async function boxOf(locator: Locator): Promise<Box> {
	const box = await locator.boundingBox();
	expect(box, `${locator} is on the page`).not.toBeNull();
	return box!;
}

async function boxesOf(locators: Locator[]): Promise<Box[]> {
	const boxes: Box[] = [];
	for (const locator of locators) boxes.push(await boxOf(locator));
	return boxes;
}

/**
 * What moved or resized between two measurements of the same elements, by more than 1 px; the
 * width of an element in `sized` (one whose width follows its words) is not compared.
 */
function moved(
	locators: Locator[],
	before: Box[],
	after: Box[],
	when: string,
	sized: readonly Locator[] = []
): string[] {
	return locators.flatMap((locator, i) =>
		(['x', 'y', 'width', 'height'] as const)
			.filter((key) => key !== 'width' || !sized.includes(locator))
			.filter((key) => Math.abs(after[i]![key] - before[i]![key]) > 1)
			.map(
				(key) =>
					`${locator}: ${key} ${before[i]![key].toFixed(1)} → ${after[i]![key].toFixed(1)} ${when}`
			)
	);
}

/**
 * Each element's bounding box stays put (x, y, width and height within 1 px) across `action`,
 * and again once fonts and hydration have settled: the geometry a skeleton reserves, measured on
 * any engine. `sizedByWords` names those among them whose width follows their words (a numeral,
 * a line of text): their place and height must hold, their width may change.
 */
export async function expectStableBoxes(
	page: Page,
	locators: Locator[],
	action: () => Promise<unknown>,
	{ sizedByWords = [] }: { sizedByWords?: readonly Locator[] } = {}
): Promise<void> {
	if (locators.length === 0) throw new Error('expectStableBoxes needs the boxes to measure');
	const before = await boxesOf(locators);
	await action();
	await nextFrames(page);
	const after = await boxesOf(locators);
	await page.waitForLoadState('networkidle');
	await page.evaluate(() => document.fonts.ready);
	await nextFrames(page);
	const settled = await boxesOf(locators);
	expect([
		...moved(locators, before, after, 'after the action', sizedByWords),
		...moved(locators, before, settled, 'once the page settled', sizedByWords)
	]).toEqual([]);
}

/**
 * Nothing moves during `action`. On Chromium the layout shift is at most 0.01 and the boxes stay
 * put; on WebKit, which reports no layout shift, the boxes alone are checked, and the test says
 * so in an annotation. The boxes are required: name the elements the layout reserves.
 */
export async function expectNoShift(
	page: Page,
	{ action, boxes }: { action: () => Promise<unknown>; boxes: Locator[] }
): Promise<void> {
	if (!boxes?.length) throw new Error('expectNoShift needs the boxes the layout reserves');
	if (!(await reportsLayoutShift(page))) {
		test.info().annotations.push({
			type: 'layout-shift',
			description: 'this engine reports no layout-shift entries: only the boxes were checked'
		});
		return expectStableBoxes(page, boxes, action);
	}
	let shift = 0;
	await expectStableBoxes(page, boxes, async () => {
		shift = await layoutShiftDuring(page, action);
	});
	expect(shift, 'layout shift during the action').toBeLessThanOrEqual(0.01);
}

const inside = (inner: Box, outer: Box) =>
	inner.x >= outer.x - 1 && inner.x + inner.width <= outer.x + outer.width + 1;

const belowWindow = (page: Page, box: Box) => box.y + box.height > page.viewportSize()!.height + 1;

/**
 * Screen chrome (fixed, centred over the column, e.g. Coach's composer): its centre is within
 * 1 px of `area`'s, it lies inside `area`'s left and right edges (±1 px), and it ends above the
 * window's bottom edge.
 */
export async function expectCentredOver(page: Page, chrome: Locator, area: Locator): Promise<void> {
	const [bar, over] = await boxesOf([chrome, area]);
	const centre = (box: Box) => box.x + box.width / 2;
	const problems: string[] = [];
	const off = centre(bar!) - centre(over!);
	if (Math.abs(off) > 1) problems.push(`${chrome} is ${off.toFixed(1)}px off ${area}'s centre`);
	if (!inside(bar!, over!)) problems.push(`${chrome} reaches outside ${area}`);
	if (belowWindow(page, bar!)) problems.push(`${chrome} ends below the window`);
	expect(problems).toEqual([]);
}

/**
 * Column chrome (sticky at the foot of its column, e.g. an editor's Save bar): it lies within
 * `column`'s left and right edges (±1 px), above the window's bottom edge, and overlaps none of
 * the `others` columns.
 */
export async function expectInColumn(
	page: Page,
	chrome: Locator,
	column: Locator,
	others: Locator[]
): Promise<void> {
	const [bar, own] = await boxesOf([chrome, column]);
	const problems: string[] = [];
	if (!inside(bar!, own!)) problems.push(`${chrome} reaches outside ${column}`);
	if (belowWindow(page, bar!)) problems.push(`${chrome} ends below the window`);
	for (const [i, other] of (await boxesOf(others)).entries()) {
		const across = Math.min(bar!.x + bar!.width, other.x + other.width) - Math.max(bar!.x, other.x);
		const down = Math.min(bar!.y + bar!.height, other.y + other.height) - Math.max(bar!.y, other.y);
		if (across > 1 && down > 1) problems.push(`${chrome} covers ${others[i]}`);
	}
	expect(problems).toEqual([]);
}

/**
 * The RGB colour of one pixel of a screenshot (x and y in the screenshot's pixels), decoded in
 * the page with createImageBitmap, as the shell spec compares tab bars.
 */
export async function pixelAt(
	page: Page,
	shot: Buffer,
	x: number,
	y: number
): Promise<[number, number, number]> {
	return page.evaluate(
		async ({ png, x, y }) => {
			const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
			const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }), {
				colorSpaceConversion: 'none'
			});
			const canvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 });
			const context = canvas.getContext('2d')!;
			context.drawImage(image, -x, -y);
			const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
			return [r!, g!, b!] as [number, number, number];
		},
		{ png: shot.toString('base64'), x, y }
	);
}

/** A length token (e.g. `--rail-width: 5.5rem`) in CSS pixels, as this page resolves it. */
export const tokenPx = (page: Page, token: string) =>
	page.evaluate((name) => {
		const probe = document.createElement('div');
		probe.style.width = `var(${name})`;
		document.body.append(probe);
		const width = probe.getBoundingClientRect().width;
		probe.remove();
		return width;
	}, token);

/**
 * The width the page lays out in: the window's, less the gutter base.css keeps for a classic
 * scrollbar (`scrollbar-gutter: stable`), which headless Chromium reserves without drawing.
 */
export const layoutWidth = (page: Page) =>
	page.evaluate(() => document.documentElement.getBoundingClientRect().width);

/** The most room between the rail and a screen's text, in px: Paper's column starts 200 px out. */
const TEXT_FROM_RAIL_MAX = 200;

/**
 * In the shell from 1024 px, `<main>` is centred in the area right of the rail, not in the window,
 * but never further from the rail than 200 px to its text (`<main>`'s left edge at most 200 px
 * less the gutter from the rail): its left gap is the smaller of the two, within 1 px. A readable
 * screen at 1440 px starts at that cap; a wide one is centred until the window is wider still.
 * `width` is the column the screen declares, read from its token, e.g.
 * `await tokenPx(page, '--content-readable')` for a readable screen. Without `width`, only the
 * placement is checked.
 */
export async function expectMainCentred(page: Page, width?: number): Promise<void> {
	const rail = await boxOf(page.getByRole('navigation', { name: 'Primary' }));
	const main = await boxOf(page.locator('main#main'));
	const railRight = rail.x + rail.width;
	const left = main.x - railRight;
	const centred = ((await layoutWidth(page)) - railRight - main.width) / 2;
	const expected = Math.max(
		0,
		Math.min(centred, TEXT_FROM_RAIL_MAX - (await tokenPx(page, '--gutter')))
	);
	expect(
		Math.abs(left - expected),
		`main starts ${left}px right of the rail, not ${expected}px`
	).toBeLessThanOrEqual(1);
	if (width === undefined) return;
	expect(Math.abs(main.width - width), `main is ${main.width}px wide`).toBeLessThanOrEqual(1);
}

/**
 * A screen's column outside the shell (AuthScreen, from 1024 px): `<main>` is one 480 px column
 * centred in the window, its middle within 10% of the window's height of the window's middle, its
 * title `titlePx` in font size (72 for a question, 40 for a page), every control in it inside the
 * unscrolled window, each of `contains` (a line, a control) inside it, and nothing scrolls sideways.
 */
export async function expectAuthColumn(
	page: Page,
	contains: Locator[] = [],
	titlePx = 72
): Promise<void> {
	await page.evaluate(() => document.fonts.ready);
	const main = page.locator('main#main');
	const column = await boxOf(main);
	const problems: string[] = [];
	if (Math.abs(column.width - 480) > 1) problems.push(`the column is ${column.width}px wide`);
	const width = await layoutWidth(page);
	const off = column.x - (width - column.x - column.width);
	if (Math.abs(off) > 1) problems.push(`the column is ${off.toFixed(1)}px off the window's centre`);
	const { scrollY, height } = await page.evaluate(() => ({
		scrollY: window.scrollY,
		height: window.innerHeight
	}));
	const middle = column.y + scrollY + column.height / 2;
	if (Math.abs(middle - height / 2) > height * 0.1) {
		problems.push(`the column's middle is at ${middle.toFixed(1)}px in a ${height}px window`);
	}
	for (const control of await main.locator('a[href], button').all()) {
		if (!(await control.isVisible())) continue;
		const box = await boxOf(control);
		if (box.y + scrollY < 0 || box.y + box.height + scrollY > height + 1) {
			problems.push(`${control} is outside the unscrolled window`);
		}
	}
	for (const inner of contains) {
		const box = await boxOf(inner);
		const within =
			box.x >= column.x - 1 &&
			box.x + box.width <= column.x + column.width + 1 &&
			box.y >= column.y - 1 &&
			box.y + box.height <= column.y + column.height + 1;
		if (!within) problems.push(`${inner} is outside the column`);
	}
	expect(problems).toEqual([]);
	const titleSize = await page
		.getByRole('heading', { level: 1 })
		.evaluate((el) => getComputedStyle(el).fontSize);
	expect(titleSize, `the title is ${titlePx}px at a desk`).toBe(`${titlePx}px`);
	await expectNoSideScroll(page);
}

/** A part of a column, by a CSS selector inside it, measured by its lines of words or its box. */
export interface Part {
	at: string;
	by: 'words' | 'box';
}

/**
 * The space down `column` from the foot of `above` to the top of `below`, in px. Words are
 * measured by their lines, not by their box: a grid that stretches its rows to a taller column
 * beside it opens the space between the words while the boxes still touch. A block's lines start
 * at the top of its content box, each its line-height tall; visually hidden words are not drawn.
 */
export function gapBetween(column: Locator, above: Part, below: Part): Promise<number> {
	return column.evaluate(
		(root, [upper, lower]) => {
			const edges = ({ at, by }: { at: string; by: string }) => {
				const el = root.querySelector(at);
				if (!el) throw new Error(`${at} is not in the column`);
				const box = el.getBoundingClientRect();
				if (by === 'box') return { top: box.top, bottom: box.bottom };
				const style = getComputedStyle(el);
				const top = box.top + parseFloat(style.borderTopWidth) + parseFloat(style.paddingTop);
				const line = style.lineHeight.endsWith('px')
					? parseFloat(style.lineHeight)
					: parseFloat(style.lineHeight) * parseFloat(style.fontSize);
				const lines = new Set<number>();
				const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
				for (let node = walker.nextNode(); node; node = walker.nextNode()) {
					if (node.parentElement?.closest('.visually-hidden')) continue;
					const range = document.createRange();
					range.selectNodeContents(node);
					for (const rect of range.getClientRects())
						if (rect.width > 0) lines.add(Math.floor((rect.top + rect.height / 2 - top) / line));
				}
				if (lines.size === 0) throw new Error(`${at} draws no words`);
				return { top, bottom: top + lines.size * line };
			};
			return edges(lower).top - edges(upper).bottom;
		},
		[above, below] as const
	);
}

/** Each named gap down `column` is its px within 1 px (spec 8.2); every one that is not, at once. */
export async function expectGaps(column: Locator, gaps: [string, Part, Part, number][]) {
	await column.page().evaluate(() => document.fonts.ready);
	const off: string[] = [];
	for (const [name, above, below, px] of gaps) {
		const gap = await gapBetween(column, above, below);
		if (Math.abs(gap - px) > 1) off.push(`${name}: ${gap.toFixed(1)} px, not ${px}`);
	}
	expect(off).toEqual([]);
}
