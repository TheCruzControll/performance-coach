/**
 * A known defect, marked where a story meets it (.audit/defects.md names them S1 and on).
 * `assertion` states the right behaviour. The marker passes while that assertion fails, and fails
 * the test once it passes, so a fix is noticed and its marker removed instead of the story
 * quietly asserting the wrong behaviour. A programming error in the check itself (a TypeError,
 * ReferenceError or SyntaxError) is thrown as it is: a broken check never stands in for a defect.
 */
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
			error instanceof SyntaxError
		) {
			throw error;
		}
		console.log(`[known defect] ${id} still open: ${description}`);
		return;
	}
	throw new Error(`defect ${id} looks fixed: remove this marker (${description})`);
}
