/**
 * An exercise's name inside a sentence (Instrument v2, spec 5.4): 'Swap bench press for', 'Never
 * give me bench press again'. Lower case, as the spec writes it, except a word in capitals, which
 * lower case would misspell: an owner's 'RDL', the 'T' of 'T-bar row'. Pure, so the words are
 * unit-tested; Swap's sheet and its host's title read it.
 */
export function nameInSentence(name: string): string {
	// Each word, and each part of a hyphenated one: kept when it has capitals and no small letters.
	return name.replace(/[^\s-]+/g, (word) =>
		/\p{Lu}/u.test(word) && !/\p{Ll}/u.test(word) ? word : word.toLowerCase()
	);
}
