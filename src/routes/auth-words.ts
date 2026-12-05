/**
 * The sign-in screen's words (Instrument v2, v2/04a; Paper, 1 · Get in and its frames on board
 * 12), so the screen holds no sentence logic: the line for each way a passkey sign-in fails, the
 * signed-out lines by what this device kept, and the wrong address. The recovery screens' words
 * (v2/04b) and the setup screens' (v2/04c) are at the end of this module. A line that names the
 * device is a pair, the phone's words and a desk's ("this phone", Face ID; "this computer",
 * Touch ID), which DeviceWords swaps in CSS at 1024 px.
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

/** A recovery session ran out before a new passkey was made (S9, `/?recovery=ended`). */
export const RECOVERY_ENDED = {
	lede: 'That took longer than 15 minutes, so the code is spent. Start again with another one.',
	useAnother: 'Use another code'
} as const;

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

/** Enter a recovery code (R1). */
export const RECOVER = {
	title: 'Enter a recovery code',
	lede: onDevice(
		(device) => `Each code works once. After this you’ll make a new passkey for ${device}.`
	),
	back: 'Sign in',
	code: 'Recovery code',
	submit: 'Continue',
	noCodes: 'No codes left?'
} as const;

/**
 * The line for a code the server does not accept (R2). The server's own words are not shown for
 * it: the check is the code's shape, and that is what the owner needs to read.
 */
export const WRONG_CODE =
	'That code didn’t work. A code is 24 letters and numbers. Dashes and spaces don’t matter.';

/** No codes left (R3): nothing on this device can sign in, so the account is reset by hand. */
export const NO_CODES = {
	back: 'Recovery code',
	title: 'No codes left',
	lede: onDevice(
		(device) =>
			`Then nothing on ${device} can let you in. The account has to be reset by hand, and the deployment notes say how.`
	),
	kept: 'Your training stays as it is.'
} as const;

/**
 * The new-passkey screen (P1, P2): the codes left, in words, and what the owner does next. From
 * three codes or fewer the lede says to make a fresh set in Security; the count is grey either way.
 */
export function codesLeftLede(remaining: number): Line {
	const left =
		remaining === 0
			? 'No recovery codes left'
			: remaining === 1
				? 'One recovery code left'
				: `${capital(inWords(remaining))} recovery codes left`;
	if (remaining <= 3) {
		return `${left} · The code got you in. Once you’re back, make a fresh set of codes in Security.`;
	}
	return onDevice(
		(device) => `${left} · The code got you in. A passkey for ${device} unlocks everything else.`
	);
}

/** The new-passkey screen's title, actions and its Cancel (P1 to P3). */
export const NEW_PASSKEY = {
	title: 'Make a new passkey',
	create: 'Create passkey',
	cancel: 'Cancel and sign out'
} as const;

/**
 * First-time setup (U1, U2, v2/04c): the owner's one passkey. Its lede names the device's unlock,
 * Face ID on a phone and Touch ID at a desk. The button's waiting and retry labels are SIGN_IN's,
 * and a failed ceremony's line is SOMETHING_WRONG or the error's own words.
 */
export const SETUP = {
	title: 'Make it yours',
	lede: {
		phone:
			'A passkey opens this coach with Face ID. There is no password, and nobody else can sign up.',
		desk: 'A passkey opens this coach with Touch ID. There is no password, and nobody else can sign up.'
	} satisfies DeviceLine,
	name: 'Your name',
	nameMissing: 'Enter your name first.',
	create: 'Create passkey',
	/** A browser without WebAuthn (U2): the title is UNSUPPORTED's, and the lede is this one. */
	unsupportedLede: 'It can’t use passkeys. Open this link in Safari on your iPhone.'
} as const;

/** The link was used, or it is not one this coach takes (U3): the same words for every 404. */
export const SETUP_CLOSED = {
	title: 'This coach has an owner',
	lede: 'The setup link works once, and it has been used. If that was you, sign in.',
	signIn: 'Go to sign in'
} as const;

/** The recovery codes, shown once (U4). */
export const SETUP_CODES = {
	title: 'Keep these safe',
	lede: 'If you lose every passkey, one of these gets you in once. They are only shown now.',
	done: 'I’ve saved them',
	copy: 'Copy all ten',
	download: 'Download them'
} as const;

/** Leaving before the codes are saved (U5): the sheet's words, and the line if it will not open. */
export const LEAVE_CODES = {
	title: 'Leave without saving them?',
	description: 'These codes are never shown again. Without one, a lost passkey locks you out.',
	stay: 'Go back and save them',
	leave: 'Leave anyway',
	openFailed: 'Couldn’t open this. Try again.'
} as const;
