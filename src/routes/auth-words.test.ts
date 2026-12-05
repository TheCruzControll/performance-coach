import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { PasskeyErrorKind } from '#lib/client/passkeys.ts';
import {
	codesLeftLede,
	deleteKeptLabel,
	keptLede,
	NO_CODES,
	openAddressLabel,
	RECOVERY_ENDED,
	SIGNED_OUT,
	signInError,
	SOMETHING_WRONG,
	WAITING,
	WRONG_CODE,
	wrongAddressLede
} from './auth-words';

describe('the sign-in error line', () => {
	it('says a refused passkey does not open this coach, naming the device', () => {
		expect(signInError('rejected', 'This passkey is not registered here.')).toEqual({
			phone: 'That passkey doesn’t open this coach. Try the one saved on this phone.',
			desk: 'That passkey doesn’t open this coach. Try the one saved on this computer.'
		});
	});

	it('has its own words for each kind that has to wait or was stopped', () => {
		const cases: [PasskeyErrorKind, string][] = [
			['rate-limited', 'Too many tries. Wait a minute, then try again.'],
			['network', 'Can’t reach the server. Check your connection and try again.'],
			['cancelled', 'Passkey request cancelled. Try again when you’re ready.'],
			['expired', 'That request expired. Try again.']
		];
		for (const [kind, line] of cases) expect(signInError(kind, 'the server’s words')).toBe(line);
	});

	it('gives the error’s own message for every other kind, and never says nothing', () => {
		const message = 'Open the app on http://localhost (passkeys cannot use an IP address).';
		expect(signInError('unavailable', message)).toBe(message);
		expect(signInError('already-registered', 'Already here.')).toBe('Already here.');
		expect(signInError('reauth', 'Confirm it’s you.')).toBe('Confirm it’s you.');
		expect(signInError('unsupported', '')).toBe(SOMETHING_WRONG);
		expect(signInError(null, null)).toBe('Something went wrong. Try again.');
	});
});

describe('the waiting and signed-out lines', () => {
	it('names the phone’s Face ID, or a computer’s Touch ID', () => {
		expect(WAITING).toEqual({
			phone: 'Look at your phone. Face ID is asking.',
			desk: 'Look at your computer. Touch ID is asking.'
		});
	});

	it('says nothing of the owner’s is left on the device', () => {
		expect(SIGNED_OUT).toEqual({
			phone: 'Signed out · Nothing of yours is left on this phone. Your passkey opens it again.',
			desk: 'Signed out · Nothing of yours is left on this computer. Your passkey opens it again.'
		});
	});

	it('counts one kept change in words, singular', () => {
		expect(keptLede(1)).toEqual({
			phone: 'Signed out · One workout change is still on this phone. Sign in to send it.',
			desk: 'Signed out · One workout change is still on this computer. Sign in to send it.'
		});
		expect(deleteKeptLabel(1)).toBe('Delete it instead');
	});

	it('counts two to twelve in words and thirteen on in digits, plural', () => {
		expect(keptLede(2).phone).toBe(
			'Signed out · Two workout changes are still on this phone. Sign in to send them.'
		);
		expect(keptLede(12).desk).toBe(
			'Signed out · Twelve workout changes are still on this computer. Sign in to send them.'
		);
		expect(keptLede(13).phone).toBe(
			'Signed out · 13 workout changes are still on this phone. Sign in to send them.'
		);
		expect(deleteKeptLabel(2)).toBe('Delete them instead');
		expect(deleteKeptLabel(13)).toBe('Delete them instead');
	});
});

describe('the wrong address', () => {
	const reason = 'Open the app on http://localhost (passkeys cannot use an IP address).';

	it('names the address the passkey works at, and opens it', () => {
		const signInUrl = 'https://coach.example.test/';
		expect(wrongAddressLede({ reason, signInUrl })).toBe(
			'Your passkey only works at coach.example.test.'
		);
		expect(openAddressLabel(signInUrl)).toBe('Open coach.example.test');
		expect(openAddressLabel('http://localhost:5173')).toBe('Open localhost:5173');
	});

	it('gives the server’s reason, verbatim, when it names no address', () => {
		expect(wrongAddressLede({ reason, signInUrl: null })).toBe(reason);
	});
});

describe('the recovery lines', () => {
	it('counts the codes left in words, singular, none, and digits from thirteen', () => {
		expect(codesLeftLede(9)).toEqual({
			phone:
				'Nine recovery codes left · The code got you in. A passkey for this phone unlocks everything else.',
			desk: 'Nine recovery codes left · The code got you in. A passkey for this computer unlocks everything else.'
		});
		expect(codesLeftLede(1)).toBe(
			'One recovery code left · The code got you in. Once you’re back, make a fresh set of codes in Security.'
		);
		expect(codesLeftLede(13)).toMatchObject({
			phone: expect.stringMatching(/^13 recovery codes left · /)
		});
	});

	it('switches to the fresh-set words at three codes or fewer, and says none is left at zero', () => {
		expect(codesLeftLede(4)).toMatchObject({
			phone: expect.stringContaining('A passkey for this phone unlocks everything else.')
		});
		expect(codesLeftLede(3)).toBe(
			'Three recovery codes left · The code got you in. Once you’re back, make a fresh set of codes in Security.'
		);
		expect(codesLeftLede(0)).toBe(
			'No recovery codes left · The code got you in. Once you’re back, make a fresh set of codes in Security.'
		);
	});

	it('says a wrong code’s shape, and that nothing on the device can sign in with no codes', () => {
		expect(WRONG_CODE).toBe(
			'That code didn’t work. A code is 24 letters and numbers. Dashes and spaces don’t matter.'
		);
		expect(NO_CODES.lede.phone).toBe(
			'Then nothing on this phone can let you in. The account has to be reset by hand, and the deployment notes say how.'
		);
	});

	it('says the recovery session ran out, and the code is spent', () => {
		expect(RECOVERY_ENDED.lede).toBe(
			'That took longer than 15 minutes, so the code is spent. Start again with another one.'
		);
	});
});

describe('the module', () => {
	it('loads no passkey code at runtime: the error kind is a type', () => {
		const source = readFileSync(new URL('./auth-words.ts', import.meta.url), 'utf8');
		const imports = [...source.matchAll(/^import\s.*from\s+'([^']+)';$/gm)].map((m) => m[0]);
		const passkeys = imports.filter((line) => line.includes('passkeys'));
		expect(passkeys).toEqual(["import type { PasskeyErrorKind } from '#lib/client/passkeys.ts';"]);
	});
});
