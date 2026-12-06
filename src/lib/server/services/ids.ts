/**
 * Ids from outside (form fields, route params, the coach's tool calls in M5) are checked by shape
 * before they reach a query: Postgres refuses a malformed uuid with an error (22P02) instead of
 * finding nothing, which would surface as a 500. A service answers "not found" for them itself.
 */
import { z } from 'zod';

const uuid = z.uuid();

/** A well-formed UUID: the only shape a generated primary key can have. */
export function isUuid(value: unknown): value is string {
	return uuid.safeParse(value).success;
}

const POSITIVE_BIGINT = /^[1-9]\d{0,18}$/;

/**
 * Whether `id` is well-formed for a record of `type` the owner may forget (v2/20c). The id's shape
 * follows the record's own key: a program's decision is `programming_decisions.id`, a bigint
 * identity read as text ("17"); a pain report, a coach's note and a proposal have a uuid. Shared by
 * the form (`forms/coach-memory.ts`) and the service (`services/coach/memory.ts`), so the two
 * cannot disagree on what can be forgotten.
 */
export function isForgettableId(type: string, id: unknown): id is string {
	if (typeof id !== 'string') return false;
	return type === 'decision' ? POSITIVE_BIGINT.test(id) : isUuid(id);
}
