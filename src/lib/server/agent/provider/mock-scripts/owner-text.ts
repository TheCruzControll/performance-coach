/**
 * The owner-text matcher the mock coach's script groups share. It matches the owner's words only:
 * a drafter's request ('Kind: …') quotes them too, and its draft is answered by its own script, so
 * a draft must not play one of these.
 */
export const owner = (pattern: RegExp) => (text: string) =>
	!text.startsWith('Kind: ') && pattern.test(text);
