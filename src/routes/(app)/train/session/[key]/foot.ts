/**
 * The session page's one action at its foot (Instrument v2, Paper 4 · Train "A session"): Resume
 * when it is the workout in progress on this device, as the resume bar's idle probe read it
 * (device-workout.svelte.ts); otherwise the server's way in (start-link.ts), worded here: Start, in
 * amber, on the session's own day, and a quiet Start it today on any other. A done session has
 * none, its link row opens the workout, even when a workout left on the device still names it.
 * Only this page imports it, so it ships in the page's own chunk: importing start-link.ts's
 * resumeLink would cost the route a shared chunk.
 */
import type { IsoDate } from '#lib/domain/calendar.ts';
import type { DeviceActive, StartLink } from '#lib/ui/program/start-link.ts';

/** The foot's one action: its test id, its words, where it goes, and whether it is amber. */
export interface FootAction {
	id: 'resume-workout' | 'start-workout';
	label: string;
	href: string;
	primary: boolean;
}

/** What the foot reads of the session the page shows. */
export interface FootSession {
	lineage: string;
	date: IsoDate;
	/** The owner's today: Start leads on the session's own day. */
	today: IsoDate;
	/** The server's way in; null on an older version or once skipped. */
	start: StartLink | null;
}

/** The action at the foot, or none: done, skipped or an older version. */
export function footAction(
	session: FootSession,
	active: DeviceActive | null | undefined
): FootAction | null {
	const { start } = session;
	// Checked before Resume: a done session's lineage can still be a stale workout's.
	if (!start || start.id === 'done-workout') return null;
	if (active?.plannedLineage === session.lineage) {
		return { id: 'resume-workout', label: 'Resume', href: active.href, primary: true };
	}
	if (start.id !== 'start-workout') return null;
	const today = session.date === session.today;
	return {
		id: start.id,
		label: today ? 'Start' : 'Start it today',
		href: start.href,
		primary: today
	};
}
