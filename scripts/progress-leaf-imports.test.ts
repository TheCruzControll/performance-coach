/**
 * Progress's home is a precached leaf at its 62 KB initial JS budget (docs/performance.md, "Room on
 * Progress's home"). What only Body weight's How needs, the chart's table twin among it, is
 * code-split from it (src/routes/(app)/progress/inline-how.ts), and its chart is PlainChart, not
 * ChartFrame with its boxed mode and table. This holds both, on the static imports alone (what a
 * route loads before it runs; scripts/import-graph.ts with `staticOnly`):
 *
 * - the leaf's page reaches neither ChartFrame, ChartTable nor InlineHow, so none of them is in its
 *   initial JS again by a new import;
 * - InlineHow's own static imports share nothing with the leaf's but the Icon, which every screen
 *   loads in the framework chunk (vite.config.ts BOOT). Code both reach would join a chunk the leaf
 *   shares with the detail route, and split it for each, as v2/15g's lazy split did.
 */
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { chains, ROOT as root } from './import-graph.ts';

const at = (file: string) => path.join(root, file);
const PAGE = at('src/routes/(app)/progress/+page.svelte');
const INLINE_HOW = at('src/routes/(app)/progress/InlineHow.svelte');
const KEPT_OUT = [
	'src/lib/ui/charts/ChartFrame.svelte',
	'src/lib/ui/charts/ChartTable.svelte',
	'src/routes/(app)/progress/InlineHow.svelte'
].map(at);
/** In the framework chunk every page loads first (vite.config.ts BOOT), with its sprite's URL. */
const BOOT = ['src/lib/ui/components/Icon.svelte', 'src/lib/ui/icons/sprite.svg'];

describe('Progress’s home, statically', () => {
	it('reaches neither ChartFrame, ChartTable nor InlineHow', () => {
		const walk = chains([PAGE], ({ file }) => file !== null && KEPT_OUT.includes(file), {
			staticOnly: true
		});
		expect(walk.chains).toEqual([]);
		// The walk follows the screen: its chart and the module that imports InlineHow on demand.
		expect(walk.visited).toContain('src/lib/ui/charts/PlainChart.svelte');
		expect(walk.visited).toContain('src/routes/(app)/progress/inline-how.ts');
	});

	it('reaches InlineHow on demand, through import()', () => {
		const walk = chains([PAGE], ({ file }) => file === INLINE_HOW);
		expect(walk.chains).toEqual([
			[
				'src/routes/(app)/progress/+page.svelte',
				'src/routes/(app)/progress/ProgressScreen.svelte',
				'src/routes/(app)/progress/inline-how.ts',
				'src/routes/(app)/progress/InlineHow.svelte'
			].join(' → ')
		]);
	});

	it('shares no module with InlineHow but the framework chunk’s', () => {
		const leaf = chains([PAGE], () => false, { staticOnly: true }).visited;
		const how = chains([INLINE_HOW], () => false, { staticOnly: true }).visited;
		expect(how).toContain('src/lib/ui/charts/ChartTable.svelte');
		expect(how.filter((file) => leaf.includes(file))).toEqual(BOOT);
	});
});
