/**
 * Form actions for What the coach knows (v2/20c, profile/coach `?/forget` and `?/remember`): the
 * owner's check, the rate limit ('coach.action'), the record as the form names it, then the
 * service's forget or remember. The form is `type` (what kind of record: FORGETTABLE_SOURCES) and
 * `id` (its uuid, or for a program's decision its numeric id), read here and checked again by the service, which stays the authority.
 * - done → { forgotten: { type, id } } / { remembered: { type, id } }: the page changes the row
 *   (a line with Undo, or the row back) and reads nothing again
 * - a type that is not forgettable or an id that does not fit its kind → `fail(400, { error: 'invalid' })`
 * - rate-limited → `fail(429, { error: 'rate_limited' })`
 * - any other failure is recorded (app_errors) and answered `fail(500, { error: 'failed' })`, so
 *   the sheet or the line can say it did not go through and send the same request again
 * A signed-out or recovery session is 401. A refusal answers a failure, never a success.
 */
import { fail, isHttpError, type ActionFailure, type RequestEvent } from '@sveltejs/kit';
import { FORGETTABLE_SOURCES, type ForgettableRef } from '../../domain/coach/memory';
import { authRequest, isAuthError } from '../auth/index';
import { enforceRateLimit } from '../auth/rate-limit';
import { CoachInputError, type CoachDeps } from '../services/coach/shared';
import { forgetMemoryItem, rememberMemoryItem } from '../services/coach/memory';
import { recordServerError } from '../services/errors';
import { isForgettableId } from '../services/ids';
import { ownerId } from './read';

/** The route the actions belong to, as app_errors names it. */
const ROUTE_ID = '/(app)/profile/coach';

type MemoryEvent = Pick<
	RequestEvent,
	'locals' | 'request' | 'url' | 'getClientAddress' | 'cookies'
>;

export interface CoachMemoryActionDeps extends CoachDeps {
	/** Where a failure is recorded (app_errors): the app's database unless given. */
	errorsDb?: CoachDeps['db'];
}

export type CoachMemoryResult =
	| { forgotten: ForgettableRef }
	| { remembered: ForgettableRef }
	| ActionFailure<{ error: 'invalid' | 'rate_limited' | 'failed' }>;

/** The record the form names, or null when it is not one the owner may forget. */
export async function readRef(request: Request): Promise<ForgettableRef | null> {
	let form: FormData;
	try {
		form = await request.formData();
	} catch {
		return null;
	}
	const type = form.get('type');
	const id = form.get('id');
	const known = FORGETTABLE_SOURCES.find((source) => source === type);
	if (known === undefined || !isForgettableId(known, id)) return null;
	return { type: known, id };
}

async function act(
	part: 'forget' | 'remember',
	event: MemoryEvent,
	deps: CoachMemoryActionDeps
): Promise<CoachMemoryResult> {
	const owner = ownerId(event.locals);
	try {
		await enforceRateLimit('coach.action', 'global', authRequest(event), deps);
	} catch (err) {
		if (isAuthError(err) && err.code === 'rate_limited')
			return fail(429, { error: 'rate_limited' });
		throw err;
	}
	const ref = await readRef(event.request);
	if (!ref) return fail(400, { error: 'invalid' });
	try {
		return part === 'forget'
			? { forgotten: await forgetMemoryItem(owner, ref, deps) }
			: { remembered: await rememberMemoryItem(owner, ref, deps) };
	} catch (err) {
		if (isHttpError(err)) throw err;
		if (err instanceof CoachInputError) return fail(400, { error: 'invalid' });
		await recordServerError(
			{
				error: err,
				kind: 'app',
				status: 500,
				requestId: event.locals.requestId,
				method: event.request.method,
				path: event.url.pathname,
				routeId: ROUTE_ID,
				context: { part }
			},
			{ db: deps.errorsDb ?? deps.db }
		);
		return fail(500, { error: 'failed' });
	}
}

/** `?/forget`: the record leaves the coach's memory; the record itself stays. */
export const forgetAction = (event: MemoryEvent, deps: CoachMemoryActionDeps = {}) =>
	act('forget', event, deps);

/** `?/remember` (Undo): the record is in the coach's memory again. */
export const rememberAction = (event: MemoryEvent, deps: CoachMemoryActionDeps = {}) =>
	act('remember', event, deps);
