import { browser } from '$app/env';
import { EDITORS, loadSummary } from '#lib/ui/profile/editors.ts';
import type { PageLoad } from './$types';

/**
 * The step's code, awaited by SvelteKit before the step renders (Step.svelte): the step's editor
 * from the same registry as Profile (EDITORS, by key, so a step loads its own editor only), or the
 * review's summary, and the form state's class. Awaiting it here means a step's first paint has its
 * body, so nothing moves when the editor arrives. Browser only: the server renders the step without
 * it, as before, so no editor's CSS is linked into the page (`browser` is a constant in each build,
 * as in Coach's and Progress's loads).
 */
export const load: PageLoad = async ({ data }) => {
	if (!browser) return { ...data, code: null, failed: false };
	try {
		const [editor, summary, { SectionForm }, { warmValidation }] = await Promise.all([
			data.key === null ? null : EDITORS[data.key](),
			data.key === null ? loadSummary() : null,
			import('#lib/client/section-form.svelte.ts'),
			import('#lib/client/profile-form.ts')
		]);
		// The validation chunk fetches on idle, once the step is on screen (profile-form.ts).
		warmValidation();
		return {
			...data,
			code: { editor, Summary: summary?.default ?? null, SectionForm },
			failed: false
		};
	} catch {
		return { ...data, code: null, failed: true };
	}
};
