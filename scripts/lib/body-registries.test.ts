/**
 * The budgets' guard finds every body a page loads on demand (scripts/lib/body-registries.ts):
 * Profile's editors and onboarding's own step presentations, read from each registry's dynamic
 * imports, so a step body's CSS is held out of the onboarding page as an editor's is.
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BODY_REGISTRIES, registryBodies } from './body-registries.ts';

describe('registryBodies', () => {
	it('resolves a relative component import against the registry', () => {
		const source = `const a = () => import('./GoalsEditor.svelte');
			const b = () => import("./steps/NameStep.svelte");`;
		expect(registryBodies('src/routes/onboarding/[[step]]/bodies.ts', source)).toEqual([
			'src/routes/onboarding/[[step]]/GoalsEditor.svelte',
			'src/routes/onboarding/[[step]]/steps/NameStep.svelte'
		]);
		expect(registryBodies('src/lib/ui/profile/editors.ts', `import('../x/Y.svelte')`)).toEqual([
			'src/lib/ui/x/Y.svelte'
		]);
	});

	it('resolves a component imported through #lib/', () => {
		expect(
			registryBodies(
				'src/routes/onboarding/[[step]]/bodies.ts',
				`import('#lib/ui/profile/A.svelte')`
			)
		).toEqual(['src/lib/ui/profile/A.svelte']);
	});

	it('leaves out static imports and modules that are not components', () => {
		const source = `import Step from './Step.svelte';
			import { EDITORS } from '#lib/ui/profile/editors.ts';
			const helpers = () => import('#lib/ui/profile/basics.ts');
			const types = () => import('./steps/types');`;
		expect(registryBodies('src/routes/onboarding/[[step]]/bodies.ts', source)).toEqual([]);
	});

	it('finds the bodies in the registries as they are: every editor and the Name step', () => {
		const bodies = BODY_REGISTRIES.flatMap((file) =>
			registryBodies(file, readFileSync(file, 'utf8'))
		);
		expect(bodies).toContain('src/lib/ui/profile/GoalsEditor.svelte');
		expect(bodies).toContain('src/lib/ui/profile/ScheduleEditor.svelte');
		expect(bodies).toContain('src/routes/onboarding/[[step]]/steps/NameStep.svelte');
		for (const file of BODY_REGISTRIES) {
			expect(registryBodies(file, readFileSync(file, 'utf8')).length, file).toBeGreaterThan(0);
		}
		for (const body of bodies) expect(existsSync(body), body).toBe(true);
	});
});
