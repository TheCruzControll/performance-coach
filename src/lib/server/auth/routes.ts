/**
 * Deny by default: the access policy of every route, keyed by SvelteKit route id.
 *
 * - `public`      no session needed: the sign-in screen, first-run setup, recovery sign-in, the
 *                 public auth endpoints, the health check, and the prerendered offline and
 *                 workout pages.
 * - `any-session` an owner session *or* the restricted session a recovery code grants (which
 *                 can do nothing but register a new passkey or sign out).
 * - `owner`       a full owner session. Everything else.
 * - `cron`        a scheduled job: only `Authorization: Bearer <CRON_SECRET>` opens it, GET only,
 *                 and 404 while the secret is unset (cron.ts). A session never grants it.
 *
 * The record is typed against SvelteKit's generated `RouteId` union, so adding a route without
 * classifying it fails `pnpm check`; `routes.test.ts` (unit) and `e2e/access.e2e.ts` also walk
 * `src/routes` and fail on any unclassified route. At runtime, a route id missing from this map
 * (or `null`, an unmatched URL) is treated as `owner`.
 */
import type { RouteId } from '$app/types';

export type RouteAccess = 'public' | 'any-session' | 'owner' | 'cron';

export const ROUTE_ACCESS = {
	// Sign-in, setup and recovery screens
	'/': 'public',
	'/setup': 'public',
	'/recover': 'public',
	'/recover/passkey': 'any-session',
	// Public auth endpoints (rate-limited) and the health check
	'/api/auth/signin/options': 'public',
	'/api/auth/signin/verify': 'public',
	'/api/auth/setup/options': 'public',
	'/api/auth/setup/verify': 'public',
	'/api/auth/signout': 'public', // clears whatever the device holds, signed in or not
	'/api/health': 'public',
	// Prerendered offline fallback (served statically; holds no personal data)
	'/(app)/offline': 'public',
	// Prerendered workout pages (data-free HTML; the workout lives in IndexedDB on the device)
	'/workout': 'public',
	'/workout/run': 'public',
	'/workout/session': 'public',
	// Test-only: 404 unless ENABLE_TEST_ROUTES (never allowed on a hosted deployment)
	'/api/test-support/session': 'public',
	'/api/test-support/error': 'owner',
	'/api/test-support/program': 'owner',
	'/api/test-support/analytics': 'owner',
	'/api/test-support/coach': 'owner',

	// Scheduled jobs (Vercel Cron): the bearer secret only, never a session (cron.ts)
	'/api/cron/backup': 'cron',
	'/api/cron/coros': 'cron',

	// Adding a passkey: a signed-in owner, or a recovery session replacing a lost passkey
	'/api/auth/passkeys/options': 'any-session',
	'/api/auth/passkeys/verify': 'any-session',

	// Step-up re-authentication: a full owner session confirms with one of its passkeys
	'/api/auth/reauth/options': 'owner',
	'/api/auth/reauth/verify': 'owner',

	// The app
	'/(app)/today': 'owner',
	'/(app)/train': 'owner',
	'/(app)/train/session/[key]': 'owner',
	'/(app)/train/history/[[version]]': 'owner',
	'/(app)/train/plan': 'owner',
	'/(app)/train/start': 'owner',
	'/(app)/progress': 'owner',
	'/(app)/progress/[view]/[detail]': 'owner',
	'/(app)/progress/weight': 'owner',
	'/(app)/progress/workouts/[[id]]': 'owner',
	'/(app)/progress/exercises/[id]': 'owner',
	'/(app)/progress/reviews/[[key]]': 'owner',
	'/(app)/coach/[[thread]]': 'owner',
	'/(app)/coach/proposals/[[id]]': 'owner',
	'/(app)/coach/history': 'owner',
	'/(app)/coach/history/archived': 'owner',
	'/(app)/coach/usage': 'owner',
	'/(app)/coach/usage/answers': 'owner',
	'/(app)/profile': 'owner',
	'/(app)/profile/coach': 'owner',
	'/(app)/profile/security': 'owner',
	'/(app)/profile/security/codes': 'owner',
	'/(app)/profile/security/devices': 'owner',
	'/(app)/profile/security/activity': 'owner',
	'/(app)/profile/appearance': 'owner',
	'/(app)/profile/about': 'owner',
	'/(app)/profile/coros': 'owner',
	'/(app)/profile/about/speed': 'owner',
	'/(app)/profile/goals/past': 'owner',
	'/(app)/profile/[section]': 'owner',
	'/onboarding/[[step]]': 'owner',
	'/design': 'owner',
	'/api/vitals': 'owner',
	'/api/client-errors': 'owner',

	// Coach (M5): owner-only, Origin-checked and rate-limited; one anchor per area, each slice adds
	// its line under its own.
	// turns
	'/api/coach/turns': 'owner',

	// runs
	'/api/coach/runs/[run]/cancel': 'owner',
	'/api/coach/runs': 'owner',

	// threads
	'/api/coach/threads': 'owner',
	'/api/coach/threads/[id]': 'owner',

	// proposals
	'/api/coach/proposals/[id]': 'owner',

	// memory
	'/api/coach/memory': 'owner',

	// weights: Undo of a weigh-in the coach logged
	'/api/coach/weights/[id]/undo': 'owner',

	// Reviews (M6): a review's write-up, one coach turn (owner-only, Origin-checked, rate-limited)
	'/api/reviews/narrate': 'owner',
	// COROS sign-in returns here, a top-level GET carrying the owner's session
	'/api/coros/callback': 'owner',

	// Workouts (M4): owner-only JSON, one anchor per area; each slice adds its line under its own.
	// sync
	'/api/workouts/sync': 'owner',

	// reads
	'/api/workouts/[id]': 'owner',
	'/api/workouts/active': 'owner',

	// kit
	'/api/workouts/kit': 'owner',

	// history
	'/api/exercises/[id]/history': 'owner',

	// exercises
	'/api/exercises': 'owner'
} as const satisfies Record<RouteId, RouteAccess>;

export function routeAccess(routeId: string | null): RouteAccess {
	return (routeId && (ROUTE_ACCESS as Record<string, RouteAccess>)[routeId]) || 'owner';
}

/** Where a recovery session is sent until it has registered a new passkey. */
export const RECOVERY_PASSKEY_PATH = '/recover/passkey';
