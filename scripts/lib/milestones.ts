/** Reads docs/acceptance-criteria.md's numbered acceptance criteria, for the guards that check them. */
import { splitFences } from './docs-scan.ts';

/** Each `## M<n>` section's numbered acceptance criteria, as one string per criterion. */
export function criteriaBySection(text: string): Map<string, string[]> {
	const sections = new Map<string, string[]>();
	let current: string | null = null;
	let inCriteria = false;
	for (const line of splitFences(text).prose.split('\n')) {
		const heading = /^##\s+(M\d+)\b/.exec(line);
		if (heading || /^##\s/.test(line)) {
			current = heading?.[1] ?? null;
			inCriteria = false;
			if (current) sections.set(current, []);
			continue;
		}
		if (!current) continue;
		const criteria = sections.get(current)!;
		if (/^Acceptance criteria:?\s*$/i.test(line.trim())) inCriteria = true;
		else if (inCriteria && /^\d+\.\s/.test(line)) criteria.push(line);
		else if (inCriteria && /^\s+\S/.test(line) && criteria.length > 0) {
			criteria[criteria.length - 1] += ` ${line.trim()}`;
		} else if (inCriteria && criteria.length > 0 && line.trim() !== '') inCriteria = false;
	}
	return sections;
}
