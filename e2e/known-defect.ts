/**
 * A known defect, marked where a story meets it (docs/known-issues.md, "Season journey defects",
 * names them S1 and on). `assertion` states the right behaviour. The marker passes while that
 * assertion fails, and fails the test once it passes, so a fix is noticed and its marker removed
 * instead of the story quietly asserting the wrong behaviour. A programming error in the check
 * itself (a TypeError, ReferenceError or SyntaxError) and a Playwright timeout (a selector that
 * found nothing in time) are thrown as they are: a broken check never stands in for a defect.
 */
import { errors } from '@playwright/test';

export async function knownDefect(
	id: string,
	description: string,
	assertion: () => unknown
): Promise<void> {
	try {
		await assertion();
	} catch (error) {
		if (
			error instanceof TypeError ||
			error instanceof ReferenceError ||
			error instanceof SyntaxError ||
			error instanceof errors.TimeoutError
		) {
			throw error;
		}
		console.log(`[known defect] ${id} still open: ${description}`);
		return;
	}
	throw new Error(`defect ${id} looks fixed: remove this marker (${description})`);
}
