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

/** A passkey as Security's list gets it (listPasskeys, with `lastUsedAgo`). */
export interface PasskeyDetails {
	/** The password manager that holds it ("iCloud Keychain"), when its AAGUID is a known one. */
	provider: string | null;
	/** Backed up, so on every device the owner's account syncs to. */
	synced: boolean;
	createdAt: Date;
	lastUsedAt: Date | null;
	lastUsedAgo: string | null;
}

/** "3 h ago", or a date from 7 days ago ("2 Nov"). */
const when = (ago: string | null, at: Date, now: Date) => ago ?? shortDate(at, now);

/** A passkey's row on Security (6.1): when it last signed in ("Used 3 h ago"), or that it never has. */
export function passkeyValue(passkey: PasskeyDetails, now: Date): string {
	return passkey.lastUsedAt
		? `Used ${when(passkey.lastUsedAgo, passkey.lastUsedAt, now)}`
		: 'Not used yet';
}

/**
 * What kind of passkey it is (6.5): its password manager's ("An iCloud Keychain passkey", "a" or
 * "an" by the name's first letter), else whether it syncs.
 */
export function passkeyKind(passkey: Pick<PasskeyDetails, 'provider' | 'synced'>): string {
	if (passkey.provider) {
		return `${/^[aeiou]/i.test(passkey.provider) ? 'An' : 'A'} ${passkey.provider} passkey`;
	}
	return passkey.synced ? 'A synced passkey' : 'A passkey on this device only';
}

/**
 * A passkey's sheet (6.5): what kind it is, when it was added, and when it last signed in, said
 * once when both fall on the same day.
 */
export function passkeySentence(passkey: PasskeyDetails, now: Date): string {
	const kind = passkeyKind(passkey);
	const added = shortDate(passkey.createdAt, now);
	if (!passkey.lastUsedAt) return `${kind}. Added ${added}. Not used to sign in yet.`;
	if (shortDate(passkey.lastUsedAt, now) === added) {
		return `${kind}. Added and last used on ${added}.`;
	}
	return `${kind}. Added ${added}, last used ${when(passkey.lastUsedAgo, passkey.lastUsedAt, now)}.`;
}

/**
 * Security's "Signed-in devices" row: how many devices are signed in, this one included; while
 * a recovery sign-in is live, says so instead, in the warning colour.
 */
export function devicesValue(devices: { count: number; recovery: boolean }): RowValue {
	return devices.recovery
		? { value: 'Recovery sign-in', tone: 'warning' }
		: { value: String(devices.count) };
}

/**
 * Security's "Recovery codes" row (6.2): how many are left. Few or none is a warning in words:
 * "Only 3 left", "None left". The count is the server's (recoveryCodeStatus), never counted here.
 */
export function codesValue(codes: { unused: number }): RowValue {
	const n = codes.unused;
	if (n === 0) return { value: 'None left', tone: 'warning' };
	if (n <= 3) return { value: `Only ${n} left`, tone: 'warning' };
	return { value: `${n} left` };
}

/** The codes screen's unit, beside its numeral: "codes left", or "code left" for one. */
export const codesLeftUnit = (n: number) => (n === 1 ? 'code left' : 'codes left');

/**
 * The codes screen's sentence under its numeral (6.2): each code signs you in once, or, with three
 * or fewer left, a red line that says what to do (`warning`).
 */
export function codesNote(n: number): { text: string; warning: boolean } {
	if (n === 0) {
		return { text: 'None left. Make new codes, or a lost passkey locks you out.', warning: true };
	}
	if (n === 1) {
		return { text: 'Only one left. Make new codes before you need it.', warning: true };
	}
	if (n <= 3) {
		return { text: `Only ${n} left. Make new codes before you need one.`, warning: true };
	}
	return { text: 'Each one signs you in once if you lose every passkey.', warning: false };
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
