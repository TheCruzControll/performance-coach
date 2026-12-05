/**
 * The sign-in screen's words (Instrument v2, v2/04a; Paper, 1 · Get in and its frames on board
 * 12), so the screen holds no sentence logic: the line for each way a passkey sign-in fails, the
 * signed-out lines by what this device kept, and the wrong address. A line that names the device
 * is a pair, the phone's words and a desk's ("this phone", Face ID; "this computer", Touch ID),
 * which DeviceWords swaps in CSS at 1024 px.
 *
 * Pure, and it must not load the passkey code at runtime: the recovery screens share these words,
 * and `/recover` may not load WebAuthn (`WEBAUTHN_ROUTES`, scripts/check-budgets.ts). The error
 * kind is a type-only import.
 */
import type { PasskeyErrorKind } from '#lib/client/passkeys.ts';
import { inWords } from '#lib/ui/count-words.ts';

/** Words that name the device: a phone's, and a desk's from 1024 px. */
export interface DeviceLine {
	phone: string;
	desk: string;
}

/** A line of a screen: the same words at every width, or a pair by device. */
export type Line = string | DeviceLine;

const onDevice = (say: (device: string) => string): DeviceLine => ({
	phone: say('this phone'),
	desk: say('this computer')
});

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The sign-in question, its lede and its actions (S1 to S4, S7, S8). */
export const SIGN_IN = {
	title: 'Is this you?',
	lede: 'This coach belongs to one person. Your passkey opens it.',
	signIn: 'Sign in with passkey',
	tryAgain: 'Try again',
	waiting: 'Waiting for your passkey',
	cancel: 'Cancel',
	lostPasskey: 'Lost your passkey?',
	useCodeInstead: 'Use a recovery code instead'
} as const;

/** While the browser asks for the passkey (S2). */
export const WAITING: DeviceLine = {
	phone: 'Look at your phone. Face ID is asking.',
	desk: 'Look at your computer. Touch ID is asking.'
};

/** A browser without passkeys (S5): the way through is a recovery code, or Safari. */
export const UNSUPPORTED = {
	title: 'Not in this browser',
	lede: 'It can’t use passkeys. Open the coach in Safari on your iPhone.',
	useCode: 'Use a recovery code',
	copyLink: 'Copy the link for Safari',
	copied: 'Link copied',
	copyFailed: 'Couldn’t copy the link.'
} as const;

/** The title of an address passkeys cannot use (S6). */
export const WRONG_ADDRESS = 'Wrong address';

/** A failure with no words of its own. */
export const SOMETHING_WRONG = 'Something went wrong. Try again.';

/**
 * The one red line for a sign-in that failed (S3, S4), by the passkey error's kind and message;
 * `null` for an error that is not a passkey error. Every kind has a line: none is silent.
 */
export function signInError(kind: PasskeyErrorKind | null, message: string | null): Line {
	switch (kind) {
		case 'rejected':
			return onDevice(
				(device) => `That passkey doesn’t open this coach. Try the one saved on ${device}.`
			);
		case 'rate-limited':
			return 'Too many tries. Wait a minute, then try again.';
		case 'network':
			return 'Can’t reach the server. Check your connection and try again.';
		case 'cancelled':
			return 'Passkey request cancelled. Try again when you’re ready.';
		case 'expired':
			return 'That request expired. Try again.';
		default:
			return message || SOMETHING_WRONG;
	}
}

/** Signed out, and this device holds nothing of the owner's (S7). */
export const SIGNED_OUT: DeviceLine = onDevice(
	(device) => `Signed out · Nothing of yours is left on ${device}. Your passkey opens it again.`
);

/** Signed out, with `count` workout changes this device has not sent yet (S8). */
export function keptLede(count: number): DeviceLine {
	const one = count === 1;
	const changes = `${capital(inWords(count))} workout ${one ? 'change is' : 'changes are'}`;
	return onDevice(
		(device) =>
			`Signed out · ${changes} still on ${device}. Sign in to send ${one ? 'it' : 'them'}.`
	);
}

/** S8's quiet action: delete the kept changes instead of sending them. */
export const deleteKeptLabel = (count: number) => `Delete ${count === 1 ? 'it' : 'them'} instead`;

/** An address passkeys cannot use, and the one they can when the server knows it (S6). */
export interface Unavailable {
	reason: string;
	signInUrl: string | null;
}

/** S6's lede: where the passkey works, or the server's reason when it names no address. */
export function wrongAddressLede({ reason, signInUrl }: Unavailable): string {
	return signInUrl ? `Your passkey only works at ${new URL(signInUrl).host}.` : reason;
}

/** S6's button, to the address the passkey works at. */
export const openAddressLabel = (signInUrl: string) => `Open ${new URL(signInUrl).host}`;
