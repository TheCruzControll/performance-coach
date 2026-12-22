/** The acceptance checks stay available to the traceability matrix offline. Linear owns status. */
import { describe, expect, it } from 'vitest';
import { fsTree } from './lib/docs-tree.ts';
import { criteriaBySection } from './lib/milestones.ts';

describe('acceptance criteria', () => {
	it('keeps each numbered check with its section, including continuation lines', () => {
		const text = [
			'## M1 — First',
			'1. Scope, not a check',
			'Acceptance criteria:',
			'1. Check one',
			'   continued',
			'2. Check two',
			'## Other',
			'1. Unrelated',
			'## M2 — Second',
			'Acceptance criteria',
			'1. Check three'
		].join('\n');
		expect([...criteriaBySection(text)]).toEqual([
			['M1', ['1. Check one continued', '2. Check two']],
			['M2', ['1. Check three']]
		]);
	});

	it('preserves the numbered checks for all nine sections of the brief', () => {
		const text = fsTree().read('docs/acceptance-criteria.md')!;
		const sections = criteriaBySection(text);
		expect([...sections.keys()]).toEqual(['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9']);
		const minimum = [10, 8, 4, 4, 5, 3, 2, 2, 3];
		for (const [index, checks] of [...sections.values()].entries()) {
			expect(checks.length).toBeGreaterThanOrEqual(minimum[index]!);
			checks.forEach((check, i) => expect(check.startsWith(`${i + 1}. `)).toBe(true));
		}
	});

	it('points readers to Linear without keeping another status table', () => {
		const text = fsTree().read('docs/acceptance-criteria.md')!;
		expect(text).toContain('https://linear.app/niko-cruz/project/performance-coach-5ab897bf0400');
		expect(text).not.toMatch(/^\|.*Milestone.*Status/m);
	});
});
