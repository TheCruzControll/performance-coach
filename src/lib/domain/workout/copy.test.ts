import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { BODY_AREAS, EQUIPMENT } from '../profile/catalog';
import * as copy from './copy';
import source from './copy.ts?raw';

/** What the pain copy must never say (the brief: never 'push through'). */
const PUSH_THROUGH =
	/push (through|on)|work through|power through|tough it out|keep going|no pain,? no gain|ignore (the )?pain|shake it off/i;
/** Words that name a diagnosis, which the app never makes. */
const DIAGNOSIS = /diagnos|tendin|tear|sprain|strain|fracture|impinge/i;

/** Every string literal and template piece in copy.ts's source, import paths aside. */
function literals(text: string): string[] {
	const file = ts.createSourceFile('copy.ts', text, ts.ScriptTarget.Latest, true);
	const found: string[] = [];
	const visit = (node: ts.Node) => {
		if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
		if (
			ts.isStringLiteralLike(node) ||
			ts.isTemplateHead(node) ||
			ts.isTemplateMiddle(node) ||
			ts.isTemplateTail(node)
		) {
			found.push(node.text);
		}
		ts.forEachChild(node, visit);
	};
	visit(file);
	return found;
}

/** Arguments every exported function is rendered with, so each of its branches is scanned. */
const SAMPLES: Record<string, unknown[][]> = {
	needsLine: [[[]], [['machines']], [[...EQUIPMENT]], [[...EQUIPMENT], true]],
	dislikeConfirmation: [
		['leg press', 'hack squat', true],
		['leg press', 'hack squat', false]
	],
	gentlerHeading: BODY_AREAS.map((area) => [area]),
	'PAIN_STOP.stop': [['leg press']],
	'PAIN_STOP.sentence': [
		['leg press', 'romanian deadlift'],
		['leg press', null],
		['leg press', 'romanian deadlift', false],
		['leg press', null, false]
	]
};

/** Every string a value holds or renders; a function without samples fails the test. */
function rendered(value: unknown, path: string): string[] {
	if (typeof value === 'string') return [value];
	if (typeof value === 'function') {
		const samples = SAMPLES[path];
		if (!samples) throw new Error(`copy.test.ts has no sample arguments for ${path}`);
		return samples.flatMap((args) => rendered(value(...args), `${path}()`));
	}
	if (value && typeof value === 'object') {
		return Object.entries(value).flatMap(([key, v]) => rendered(v, path ? `${path}.${key}` : key));
	}
	return [];
}

const LITERALS = literals(source);
const RENDERED = rendered(copy, '');
const EVERY = [...LITERALS, ...RENDERED];
const PAIN = [
	...rendered(copy.PAIN_COPY, 'PAIN_COPY'),
	...rendered({ PAIN_STOP: copy.PAIN_STOP }, ''),
	...rendered(copy.SEVERITY_COPY, 'SEVERITY_COPY'),
	...rendered({ gentlerHeading: copy.gentlerHeading }, '')
];

describe('the quick-action copy', () => {
	it('scans something real: the patterns catch each phrase they name, and the module has its words', () => {
		for (const phrase of [
			'Push through it',
			'push on',
			'Work through the pain',
			'power through',
			'Tough it out',
			'Keep going!',
			'No pain, no gain',
			'no pain no gain',
			'Ignore the pain',
			'ignore pain',
			'Shake it off'
		]) {
			expect(PUSH_THROUGH.test(phrase), phrase).toBe(true);
		}
		for (const word of [
			'diagnosis',
			'Tendinitis',
			'a tear',
			'sprain',
			'strained',
			'fracture',
			'impingement'
		]) {
			expect(DIAGNOSIS.test(word), word).toBe(true);
		}
		expect(LITERALS.length).toBeGreaterThan(40);
		expect(RENDERED.length).toBeGreaterThan(LITERALS.length / 2);
	});

	it('never suggests carrying on through pain, in any string written or rendered', () => {
		expect(EVERY.filter((s) => PUSH_THROUGH.test(s))).toEqual([]);
	});

	it('never names a diagnosis', () => {
		expect(EVERY.filter((s) => DIAGNOSIS.test(s))).toEqual([]);
	});

	it('points a lasting problem to Profile → Injuries, and sharp or persisting pain to a professional', () => {
		expect(copy.PAIN_COPY.injuries.link).toBe('Add it to Profile → Injuries');
		expect(copy.PAIN_COPY.injuries.text).toMatch(/keeps coming back/);
		expect(copy.PAIN_COPY.injuries.text).toMatch(/plan works around it/);
		expect(copy.PAIN_COPY.professional).toMatch(/sharp/);
		expect(copy.PAIN_COPY.professional).toMatch(/persists/);
		expect(copy.PAIN_COPY.professional).toMatch(/doctor|physiotherapist/);
		expect(PAIN).toContain(copy.PAIN_COPY.professional);
	});

	it('words Something hurts as one choice, Stop, naming where it goes (S7)', () => {
		const { title, stop, sentence, footnote } = copy.PAIN_STOP;
		expect(title).toBe('Stopping is always fine');
		expect(stop('leg press')).toBe('Stop leg press');
		expect(sentence('leg press', 'romanian deadlift')).toBe(
			'I’ll mark the rest of leg press as skipped and take you to romanian deadlift.'
		);
		expect(sentence('leg press', null)).toBe(
			'I’ll mark the rest of leg press as skipped. That was the last exercise.'
		);
		// Every set done: nothing to skip, so it does not say it will skip the rest.
		expect(sentence('leg press', 'romanian deadlift', false)).toBe(
			'Nothing is left to skip in leg press. I’ll take you to romanian deadlift.'
		);
		expect(sentence('leg press', null, false)).toBe(
			'Nothing is left to skip in leg press. That was the last exercise.'
		);
		// The footnote keeps the safety intent: a lasting problem to Profile, sharp pain to a professional.
		const words = `${footnote.before}${footnote.link}${footnote.after}`;
		expect(footnote.link).toBe('add it to your injuries in Profile');
		expect(words).toMatch(/keeps coming back/);
		expect(words).toMatch(/Profile/);
		expect(words).toMatch(/sharp/);
		expect(words).toMatch(/lasts|persists/);
		expect(words).toMatch(/doctor|physio/);
		for (const text of [title, stop('leg press'), words, sentence('leg press', null)]) {
			expect(PUSH_THROUGH.test(text), text).toBe(false);
			expect(DIAGNOSIS.test(text), text).toBe(false);
		}
		expect(PAIN.some((s) => s.startsWith('Stop'))).toBe(true);
	});

	it('offers Stop first in words as in the rules, and names End the workout here', () => {
		expect(copy.PAIN_COPY.stop.label).toBe('Stop this exercise');
		expect(copy.PAIN_COPY.end.label).toBe('End the workout here');
		expect(PAIN.some((s) => s.startsWith('Stop'))).toBe(true);
	});

	it('words every slot state', () => {
		expect(copy.SLOT_STATE_COPY).toEqual({
			planned: null,
			added: 'Added',
			swapped: 'Swapped for this session',
			wont_prescribe: "Won't be prescribed again",
			skipped: 'Skipped',
			stopped: 'Stopped'
		});
	});

	it('words What happened? as plain rows, a title and no line under any (v2/13b)', () => {
		const { title, differently, pain, coolDown, swap } = copy.SESSION_ACTION_COPY;
		expect(title).toEqual({ run: 'What happened?', other: 'What happened?' });
		expect([differently, pain.label, coolDown]).toEqual([
			'I ran it differently',
			'Something hurts',
			'Skip to the cool-down'
		]);
		expect([swap.run.label, swap.other.label]).toEqual([
			'Swap to a zone 2 bike',
			'Swap to a lighter session'
		]);
		expect(Object.keys(pain)).toEqual(['label']);
		expect(Object.keys(swap.run)).toEqual(['label', 'note']);
		expect(Object.keys(swap.other)).toEqual(['label', 'note']);
	});

	it('asks before a dislike, saying what changes today and in the plan (C8)', () => {
		expect(copy.dislikeConfirmation('leg press', 'hack squat', true)).toBe(
			'Today you’ll do hack squat, and your plan uses it from today. You can undo this in Profile.'
		);
		expect(copy.dislikeConfirmation('leg press', 'hack squat')).toBe(
			copy.dislikeConfirmation('leg press', 'hack squat', true)
		);
		expect(copy.dislikeConfirmation('leg press', 'hack squat', false)).toBe(
			'Today you’ll do hack squat in place of leg press. You can undo this in Profile.'
		);
	});

	it('words the swap step and Nothing fits (C6, C7)', () => {
		expect(copy.ALTERNATIVES_COPY.machine_unavailable.note).toBe(
			'Just for today. Your plan stays the same.'
		);
		expect(copy.ALTERNATIVES_COPY.dislike).toEqual({
			title: 'Pick a replacement',
			note: 'You confirm before anything changes.'
		});
		expect(copy.ALTERNATIVES_COPY.empty).toEqual({
			title: 'Nothing fits right now',
			note: 'No alternative suits your equipment, injuries and preferences.'
		});
	});

	it('says what each alternative needs', () => {
		expect(copy.needsLine([])).toBe('No equipment needed');
		expect(copy.needsLine(['dumbbells', 'bench'])).toBe('Needs Dumbbells, Bench');
	});

	it('lower-cases the equipment inside a line of several parts, keeping names', () => {
		expect(copy.needsLine(['barbell', 'squat_rack'], true)).toBe(
			'Needs barbell & plates, squat rack'
		);
		expect(copy.needsLine(['machines'], true)).toBe('Needs machines');
		expect(copy.needsLine(['ski_erg', 'pads'], true)).toBe('Needs SkiErg, Thai pads');
	});
});
