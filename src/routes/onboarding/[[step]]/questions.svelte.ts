/**
 * Which question of a step is up (questions.ts): the one shown, and moving between a step's
 * questions. No request is made by moving: each Continue on a question that is not the step's
 * last saves it with `then=stay` (the caller), and the next one shows.
 */
import type { Question, QuestionId } from '../questions';

export class StepQuestions {
	readonly #all: () => Question[];
	/** The id shown; null (or an id the step does not ask) shows the first question. */
	#shown = $state<QuestionId | null>(null);

	/**
	 * @param all the step's questions, read when used (they depend on what is in play).
	 * @param opening the question to open at (`?q=`), shown from the start if the step asks it, so
	 *   the server renders it too, and hydration does not swap the first question for it.
	 */
	constructor(all: () => Question[], opening: string | null = null) {
		this.#all = all;
		this.show(opening);
	}

	get list(): Question[] {
		return this.#all();
	}

	get current(): Question {
		const list = this.list;
		return list.find((q) => q.id === this.#shown) ?? list[0]!;
	}

	get first(): boolean {
		return this.list.indexOf(this.current) === 0;
	}

	get last(): boolean {
		return this.list.indexOf(this.current) === this.list.length - 1;
	}

	/** Show the question `id` if the step asks it (a `?q=` from the review, say). */
	show(id: string | null): void {
		const found = this.list.find((q) => q.id === id);
		if (found) this.#shown = found.id;
	}

	next(): void {
		if (this.last) return;
		this.#shown = this.list[this.list.indexOf(this.current) + 1]!.id;
	}

	previous(): void {
		if (this.first) return;
		this.#shown = this.list[this.list.indexOf(this.current) - 1]!.id;
	}
}
