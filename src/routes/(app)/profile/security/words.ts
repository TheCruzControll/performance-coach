/**
 * The Security screens' derived words (Instrument v2, Paper 9 · Profile, "Security" and
 * "Security 2"): what a row says and what a sheet explains. Pure, so each is unit-tested.
 *
 * Times keep the screen's rule: the server labels relative times with its `now` ("just now",
 * "3 h ago", "yesterday", "4 days ago"; null from 7 days), and the browser formats a date from
 * there in this device's time zone ("2 Nov", "2 Nov 2025").
 */
import { shortDate } from '#lib/ui/time.ts';

/** A signed-in session as the Devices screen gets it (listSessions, with `lastSeenAgo`). */
export interface DeviceSession {
	kind: string;
	method: string;
	/** The server's words for how it signed in ("a passkey", "a recovery code"). */
	signedInWith: string;
	/** The passkey it signed in with, while that passkey is on the account. */
	credentialId: string | null;
	createdAt: Date;
	lastSeenAt: Date;
	lastSeenAgo: string | null;
}

export interface PasskeyName {
	id: string;
	nickname: string;
}

/** A row's value and its tone: `warning` draws it in the warning colour, its words saying why. */
export interface RowValue {
	value: string;
	tone?: 'warning';
}

/** "3 h ago", or a date from 7 days ago ("2 Nov"). */
const when = (ago: string | null, at: Date, now: Date) => ago ?? shortDate(at, now);

/**
 * Security's "Signed-in devices" row: how many devices are signed in, this one included; while
 * a recovery sign-in is live, says so instead, in the warning colour.
 */
export function devicesValue(devices: { count: number; recovery: boolean }): RowValue {
	return devices.recovery
		? { value: 'Recovery sign-in', tone: 'warning' }
		: { value: String(devices.count) };
}

/** Another device's row on Devices: when it was last active, or that it is a recovery sign-in. */
export function deviceValue(session: DeviceSession, now: Date): string {
	return session.kind === 'recovery'
		? 'Recovery sign-in'
		: when(session.lastSeenAgo, session.lastSeenAt, now);
}

/**
 * How a device signed in: the passkey by name while it is still on the account ("the Laptop
 * passkey"). A name that already says passkey ("iPhone passkey", the default for a passkey with no
 * known provider) is not said twice.
 */
export function signedInHow(session: DeviceSession, passkeys: readonly PasskeyName[]): string {
	if (session.method === 'passkey' && session.credentialId) {
		const passkey = passkeys.find((p) => p.id === session.credentialId);
		if (passkey) {
			const name = passkey.nickname;
			return /\bpasskey$/i.test(name) ? `the ${name}` : `the ${name} passkey`;
		}
	}
	return session.signedInWith;
}

/** A device's sheet: when and how it signed in, when it was last active, and a recovery's limits. */
export function deviceSentence(
	session: DeviceSession,
	passkeys: readonly PasskeyName[],
	now: Date
): string {
	const active = session.lastSeenAgo ?? `on ${shortDate(session.lastSeenAt, now)}`;
	const sentence =
		`Signed in ${shortDate(session.createdAt, now)} with ${signedInHow(session, passkeys)}. ` +
		`Last active ${active}.`;
	return session.kind === 'recovery'
		? `${sentence} It can only add a passkey, for 15 minutes. Not you? Sign it out and make new codes.`
		: sentence;
}

/** Devices' red row. */
export const signOutOthersLabel = (others: number) =>
	others === 1 ? 'Sign out the other device' : `Sign out the ${others} other devices`;

/** The toast after signing the others out (unchanged words). */
export const signedOutOthers = (count: number) =>
	`Signed out ${count} other ${count === 1 ? 'device' : 'devices'}`;

/** An activity row's value: the device and when, or when alone. */
export function activityValue(
	event: { device: string | null; at: Date; ago: string | null },
	now: Date
): string {
	const at = when(event.ago, event.at, now);
	return event.device ? `${event.device}, ${at}` : at;
}
