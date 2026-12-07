import { describe, expect, it } from 'vitest';
import { HELD_KEY_CONTROLS, isHeldPress } from './held-key.ts';

/**
 * A stand-in for a DOM element, with the one method the guard calls. `closest` reads
 * HELD_KEY_CONTROLS the way the browser does for the two shapes it holds: an element's own test
 * id, and a radio input inside a group with a test id.
 */
function element(own: { testid?: string; tag?: string; type?: string; group?: string }) {
	return {
		closest(selector: string) {
			for (const alternative of selector.split(', ')) {
				const plain = /^\[data-testid="([^"]+)"\]$/.exec(alternative);
				if (plain && own.testid === plain[1]) return this;
				const radio = /^\[data-testid="([^"]+)"\] input\[type="radio"\]$/.exec(alternative);
				if (radio && own.group === radio[1] && own.tag === 'input' && own.type === 'radio')
					return this;
			}
			return null;
		}
	};
}

const press = (target: unknown, over: Partial<Parameters<typeof isHeldPress>[0]> = {}) => ({
	repeat: true,
	key: 'Enter',
	target,
	...over
});

describe('a held key', () => {
	const controls = {
		'Done on a run segment': element({ testid: 'log-segment' }),
		'Start on a recovery or a rest': element({ testid: 'start-next' }),
		'Finish on Done’s screen': element({ testid: 'finish-done' }),
		'a strength set’s Done': element({ testid: 'complete-set' }),
		'Finish after the last set’s Done': element({ testid: 'up-next-finish' }),
		'a class’s Finish': element({ testid: 'class-finish' }),
		'the top line’s ‹ Workout': element({ testid: 'keep-going' }),
		'an effort radio': element({ tag: 'input', type: 'radio', group: 'effort' })
	};

	it.each(Object.entries(controls))(
		'is ignored on %s: Enter and Space repeating press nothing',
		(_, control) => {
			expect(isHeldPress(press(control))).toBe(true);
			expect(isHeldPress(press(control, { key: ' ' }))).toBe(true);
		}
	);

	it('is a deliberate press when it is fresh: a second Enter never waits', () => {
		const done = controls['Done on a run segment'];
		expect(isHeldPress(press(done, { repeat: false }))).toBe(false);
		expect(isHeldPress(press(done, { repeat: false, key: ' ' }))).toBe(false);
	});

	it('is not held back on a stepper: its − and + repeat while Enter is held', () => {
		// NumberStepper's buttons carry no test id (only the stepper around them does), in every sheet
		// that has one (the set, the settings, the run's entry).
		const minus = element({ tag: 'button' });
		const plus = element({ tag: 'button' });
		expect(isHeldPress(press(minus))).toBe(false);
		expect(isHeldPress(press(plus))).toBe(false);
		expect(isHeldPress(press(plus, { key: ' ' }))).toBe(false);
	});

	it('leaves every other key and every other element alone', () => {
		const done = controls['Done on a run segment'];
		expect(isHeldPress(press(done, { key: 'ArrowDown' }))).toBe(false);
		expect(isHeldPress(press(done, { key: 'Tab' }))).toBe(false);
		expect(isHeldPress(press(element({ tag: 'input', type: 'radio', group: 'sets' })))).toBe(false);
		expect(isHeldPress(press(null))).toBe(false);
		expect(isHeldPress(press({}))).toBe(false);
	});

	it('names only the controls that move the screen', () => {
		expect(HELD_KEY_CONTROLS.split(', ')).toHaveLength(8);
		expect(HELD_KEY_CONTROLS).not.toMatch(/\bbutton\b/);
	});
});
