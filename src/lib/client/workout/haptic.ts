/**
 * The iPhone's haptic tap on Done (PRD §8; v2/10d, 4.6: in the tap). A module of its own, which
 * the strength view imports itself, so the tap that logs a set taps the haptic engine in its own
 * user activation, which iOS needs, even when the set's handlers (set-actions.ts) have not loaded
 * yet and the set is written once they arrive. feedback.ts says whether the platform has it, for
 * the settings sheet (feedbackSupport, the same test as `hasHaptic` here): it keeps a copy rather
 * than importing this, so neither screen's chunk loads the other's.
 */

/** What the haptic reads from the browser. */
export interface HapticPlatform {
	navigator?: { vibrate?: unknown; maxTouchPoints?: number };
	document?: Pick<Document, 'createElement' | 'body'>;
	/** Its prototype has `switch` where `<input type=checkbox switch>` is a switch (Safari 17.4+). */
	HTMLInputElement?: { prototype: object };
}

const page = globalThis as HapticPlatform;

/**
 * A light haptic tap on an iPhone, which has no Vibration API: iOS 18 taps the haptic engine when
 * a switch (`<input type=checkbox switch>`) is toggled, so a hidden one is toggled through its
 * label and removed. iOS does so only inside a user activation (a tap's handler), and nothing else
 * happens: the switch is out of the page and the accessibility tree. False, doing nothing, where
 * navigator.vibrate exists (vibrate is that platform's way), without a touch screen or a switch
 * control, or where it throws; true says only that the switch was toggled, not that the phone
 * tapped.
 */
export function haptic(platform: HapticPlatform = page): boolean {
	const doc = platform.document;
	if (!hasHaptic(platform) || !doc?.body) return false;
	try {
		const label = doc.createElement('label');
		label.ariaHidden = 'true';
		label.style.display = 'none';
		const input = doc.createElement('input');
		input.type = 'checkbox';
		input.setAttribute('switch', '');
		input.tabIndex = -1;
		label.append(input);
		doc.body.append(label);
		try {
			label.click();
		} finally {
			label.remove();
		}
		return true;
	} catch {
		return false;
	}
}

/** A touch screen, no Vibration API and a switch control: an iPhone, not desktop Safari. */
export function hasHaptic(platform: HapticPlatform): boolean {
	const { navigator, HTMLInputElement } = platform;
	return (
		typeof navigator?.vibrate !== 'function' &&
		(navigator?.maxTouchPoints ?? 0) > 0 &&
		HTMLInputElement !== undefined &&
		'switch' in HTMLInputElement.prototype
	);
}
