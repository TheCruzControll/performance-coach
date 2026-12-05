import { describe, expect, it } from 'vitest';
import {
	activityValue,
	codesLeftUnit,
	codesNote,
	codesValue,
	deviceSentence,
	devicesValue,
	deviceValue,
	passkeyKind,
	passkeySentence,
	passkeyValue,
	signedInHow,
	signedOutOthers,
	signOutOthersLabel,
	type DeviceSession,
	type PasskeyDetails
} from './words';

// Local-time constructors: the calendar day is the same in every time zone the tests run in.
const NOW = new Date(2026, 10, 6, 12, 0, 0);
const NOV_2 = new Date(2026, 10, 2, 9, 30, 0);
const OCT_20 = new Date(2026, 9, 20, 18, 0, 0);
const LAST_YEAR = new Date(2025, 10, 2, 9, 30, 0);

const PASSKEYS = [
	{ id: 'cred-laptop', nickname: 'Laptop' },
	{ id: 'cred-phone', nickname: 'iPhone' }
];

const session = (over: Partial<DeviceSession> = {}): DeviceSession => ({
	kind: 'owner',
	method: 'passkey',
	signedInWith: 'a passkey',
	credentialId: 'cred-laptop',
	createdAt: NOV_2,
	lastSeenAt: NOW,
	lastSeenAgo: '3 h ago',
	...over
});

const passkey = (over: Partial<PasskeyDetails> = {}): PasskeyDetails => ({
	provider: null,
	synced: true,
	createdAt: NOV_2,
	lastUsedAt: null,
	lastUsedAgo: null,
	...over
});

describe('passkeyValue', () => {
	it('says when a passkey last signed in, as the server labelled it', () => {
		expect(passkeyValue(passkey({ lastUsedAt: NOW, lastUsedAgo: '3 h ago' }), NOW)).toBe(
			'Used 3 h ago'
		);
		expect(passkeyValue(passkey({ lastUsedAt: NOW, lastUsedAgo: 'just now' }), NOW)).toBe(
			'Used just now'
		);
	});

	it('gives a date from 7 days, with the year only when it is another', () => {
		expect(passkeyValue(passkey({ lastUsedAt: OCT_20 }), NOW)).toBe('Used 20 Oct');
		expect(passkeyValue(passkey({ lastUsedAt: LAST_YEAR }), NOW)).toBe('Used 2 Nov 2025');
	});

	it('says a passkey that has never signed in has not been used', () => {
		expect(passkeyValue(passkey(), NOW)).toBe('Not used yet');
	});
});

describe('passkeyKind', () => {
	it('names the password manager that holds it, with "a" or "an" by its first letter', () => {
		expect(passkeyKind({ provider: 'iCloud Keychain', synced: true })).toBe(
			'An iCloud Keychain passkey'
		);
		expect(passkeyKind({ provider: 'Google Password Manager', synced: true })).toBe(
			'A Google Password Manager passkey'
		);
		expect(passkeyKind({ provider: 'Windows Hello', synced: false })).toBe(
			'A Windows Hello passkey'
		);
		expect(passkeyKind({ provider: '1Password', synced: true })).toBe('A 1Password passkey');
	});

	it('says whether an unknown one syncs', () => {
		expect(passkeyKind({ provider: null, synced: true })).toBe('A synced passkey');
		expect(passkeyKind({ provider: null, synced: false })).toBe('A passkey on this device only');
	});
});

describe('passkeySentence', () => {
	it('says what it is, when it was added and that it has not signed in yet', () => {
		expect(passkeySentence(passkey(), NOW)).toBe(
			'A synced passkey. Added 2 Nov. Not used to sign in yet.'
		);
	});

	it('says when it was added and last used', () => {
		expect(
			passkeySentence(
				passkey({
					provider: 'iCloud Keychain',
					createdAt: OCT_20,
					lastUsedAt: NOW,
					lastUsedAgo: '3 h ago'
				}),
				NOW
			)
		).toBe('An iCloud Keychain passkey. Added 20 Oct, last used 3 h ago.');
		expect(
			passkeySentence(
				passkey({ synced: false, createdAt: LAST_YEAR, lastUsedAt: OCT_20, lastUsedAgo: null }),
				NOW
			)
		).toBe('A passkey on this device only. Added 2 Nov 2025, last used 20 Oct.');
	});

	it('says the day once when it was added and last used on the same one', () => {
		const later = new Date(2026, 10, 2, 18, 0, 0);
		expect(passkeySentence(passkey({ lastUsedAt: later, lastUsedAgo: '4 days ago' }), NOW)).toBe(
			'A synced passkey. Added and last used on 2 Nov.'
		);
		const anHourAgo = new Date(2026, 10, 6, 11, 0, 0);
		expect(
			passkeySentence(
				passkey({ createdAt: anHourAgo, lastUsedAt: NOW, lastUsedAgo: 'just now' }),
				NOW
			)
		).toBe('A synced passkey. Added and last used on 6 Nov.');
	});

	it('tells the same day of another year apart', () => {
		expect(passkeySentence(passkey({ createdAt: LAST_YEAR, lastUsedAt: NOV_2 }), NOW)).toBe(
			'A synced passkey. Added 2 Nov 2025, last used 2 Nov.'
		);
	});
});

describe('devicesValue', () => {
	it('counts the signed-in devices, this one included', () => {
		expect(devicesValue({ count: 2, recovery: false })).toEqual({ value: '2' });
		expect(devicesValue({ count: 1, recovery: false })).toEqual({ value: '1' });
	});

	it('says a live recovery sign-in instead, in the warning colour', () => {
		expect(devicesValue({ count: 3, recovery: true })).toEqual({
			value: 'Recovery sign-in',
			tone: 'warning'
		});
	});
});

describe('deviceValue', () => {
	it('says when another device was last active, as the server labelled it', () => {
		expect(deviceValue(session(), NOW)).toBe('3 h ago');
		expect(deviceValue(session({ lastSeenAgo: 'just now' }), NOW)).toBe('just now');
	});

	it('gives a date from 7 days, with the year only when it is another', () => {
		expect(deviceValue(session({ lastSeenAgo: null, lastSeenAt: OCT_20 }), NOW)).toBe('20 Oct');
		expect(deviceValue(session({ lastSeenAgo: null, lastSeenAt: LAST_YEAR }), NOW)).toBe(
			'2 Nov 2025'
		);
	});

	it('labels a recovery sign-in in words, whenever it was active', () => {
		expect(deviceValue(session({ kind: 'recovery', method: 'recovery' }), NOW)).toBe(
			'Recovery sign-in'
		);
	});
});

describe('signedInHow', () => {
	it('names the passkey a device signed in with while it is on the account', () => {
		expect(signedInHow(session(), PASSKEYS)).toBe('the Laptop passkey');
		expect(signedInHow(session({ credentialId: 'cred-phone' }), PASSKEYS)).toBe(
			'the iPhone passkey'
		);
	});

	it('never says passkey twice, for a name that already ends in it', () => {
		const named = (nickname: string) =>
			signedInHow(session({ credentialId: 'cred' }), [{ id: 'cred', nickname }]);
		expect(named('iPhone passkey')).toBe('the iPhone passkey');
		expect(named('Passkey')).toBe('the Passkey');
		expect(named('iPhone · iCloud Keychain')).toBe('the iPhone · iCloud Keychain passkey');
		expect(named('Passkeys box')).toBe('the Passkeys box passkey');
	});

	it('says "a passkey" once that passkey is gone', () => {
		expect(signedInHow(session({ credentialId: null }), PASSKEYS)).toBe('a passkey');
		expect(signedInHow(session({ credentialId: 'cred-removed' }), PASSKEYS)).toBe('a passkey');
	});

	it('keeps the server’s words for every other way in', () => {
		const other = (method: string, signedInWith: string) =>
			signedInHow(session({ method, signedInWith }), PASSKEYS);
		expect(other('setup', 'the passkey made at setup')).toBe('the passkey made at setup');
		expect(other('recovery', 'a recovery code')).toBe('a recovery code');
		expect(other('email_link', 'an email link')).toBe('an email link');
		expect(other('test', 'a test session')).toBe('a test session');
	});
});

describe('deviceSentence', () => {
	it('says when and how a device signed in, and when it was last active', () => {
		expect(deviceSentence(session(), PASSKEYS, NOW)).toBe(
			'Signed in 2 Nov with the Laptop passkey. Last active 3 h ago.'
		);
		expect(deviceSentence(session({ lastSeenAgo: 'just now' }), [], NOW)).toBe(
			'Signed in 2 Nov with a passkey. Last active just now.'
		);
	});

	it('dates a last activity from 7 days ago "on" its day', () => {
		expect(
			deviceSentence(
				session({ createdAt: LAST_YEAR, lastSeenAt: OCT_20, lastSeenAgo: null }),
				PASSKEYS,
				NOW
			)
		).toBe('Signed in 2 Nov 2025 with the Laptop passkey. Last active on 20 Oct.');
	});

	it('says what a recovery sign-in can do, and what to do if it is not the owner', () => {
		expect(
			deviceSentence(
				session({
					kind: 'recovery',
					method: 'recovery',
					signedInWith: 'a recovery code',
					credentialId: null,
					lastSeenAgo: '12 min ago'
				}),
				PASSKEYS,
				NOW
			)
		).toBe(
			'Signed in 2 Nov with a recovery code. Last active 12 min ago. It can only add a passkey, for 15 minutes. Not you? Sign it out and make new codes.'
		);
	});
});

describe('signing the other devices out', () => {
	it('counts them on the red row and in the toast', () => {
		expect(signOutOthersLabel(1)).toBe('Sign out the other device');
		expect(signOutOthersLabel(3)).toBe('Sign out the 3 other devices');
		expect(signedOutOthers(1)).toBe('Signed out 1 other device');
		expect(signedOutOthers(2)).toBe('Signed out 2 other devices');
	});
});

describe('activityValue', () => {
	it('says the device and when, or when alone', () => {
		expect(activityValue({ device: 'Safari on iPhone', at: NOW, ago: '3 h ago' }, NOW)).toBe(
			'Safari on iPhone, 3 h ago'
		);
		expect(activityValue({ device: null, at: NOW, ago: 'just now' }, NOW)).toBe('just now');
	});

	it('gives a date from 7 days', () => {
		expect(activityValue({ device: 'Chrome on Mac', at: NOV_2, ago: null }, NOW)).toBe(
			'Chrome on Mac, 2 Nov'
		);
		expect(activityValue({ device: null, at: LAST_YEAR, ago: null }, NOW)).toBe('2 Nov 2025');
	});
});

describe('codesValue', () => {
	it('counts the codes left, as the server has them', () => {
		expect(codesValue({ unused: 10 })).toEqual({ value: '10 left' });
		expect(codesValue({ unused: 4 })).toEqual({ value: '4 left' });
	});

	it('says few left in the warning colour, in words', () => {
		expect(codesValue({ unused: 3 })).toEqual({ value: 'Only 3 left', tone: 'warning' });
		expect(codesValue({ unused: 1 })).toEqual({ value: 'Only 1 left', tone: 'warning' });
	});

	it('says none left in the warning colour', () => {
		expect(codesValue({ unused: 0 })).toEqual({ value: 'None left', tone: 'warning' });
	});
});

describe('codesLeftUnit', () => {
	it('reads "code left" for one and "codes left" otherwise', () => {
		expect(codesLeftUnit(1)).toBe('code left');
		expect(codesLeftUnit(0)).toBe('codes left');
		expect(codesLeftUnit(2)).toBe('codes left');
		expect(codesLeftUnit(10)).toBe('codes left');
	});
});

describe('codesNote', () => {
	it('says each code signs you in once while four or more are left', () => {
		expect(codesNote(10)).toEqual({
			text: 'Each one signs you in once if you lose every passkey.',
			warning: false
		});
		expect(codesNote(4).warning).toBe(false);
	});

	it('says what to do in red at three or fewer, and at none', () => {
		expect(codesNote(3)).toEqual({
			text: 'Only 3 left. Make new codes before you need one.',
			warning: true
		});
		expect(codesNote(2)).toEqual({
			text: 'Only 2 left. Make new codes before you need one.',
			warning: true
		});
		expect(codesNote(1)).toEqual({
			text: 'Only one left. Make new codes before you need it.',
			warning: true
		});
		expect(codesNote(0)).toEqual({
			text: 'None left. Make new codes, or a lost passkey locks you out.',
			warning: true
		});
	});
});
