/**
 * Checks the rows of some sections only, while the matrix is being written:
 * `node scripts/traceability/check-sections.ts 7 8 M4` loads every rows file in rows/ and prints
 * the errors that belong to PRD §7, §8 and milestone M4. Exits 1 when there are any.
 */
import { readdirSync } from 'node:fs';
import { fsTree } from '../lib/docs-tree.ts';
import { check, counts } from '../traceability.ts';
import { FULL_RUN } from './full-run.ts';
import type { Context, Requirement } from './types.ts';

const wanted = process.argv.slice(2);
const folder = new URL('./rows/', import.meta.url);
const rows: Requirement[] = [];
const context: Context[] = [];
for (const name of readdirSync(folder).filter((n) => /^(prd|m)-.*\.ts$/.test(n))) {
	const file = (await import(new URL(name, folder).href)) as {
		ROWS: Requirement[];
		CONTEXT: Context[];
	};
	rows.push(...file.ROWS);
	context.push(...file.CONTEXT);
}
const mine = (error: string) =>
	wanted.some(
		(s) =>
			error.startsWith(`${s}.`) ||
			error.startsWith(`PRD §${s}:`) ||
			error.includes(`criterion ${s}.`)
	);
const errors = check(rows, context, fsTree(), { strict: false, run: FULL_RUN }).filter(mine);
const own = rows.filter((row) => wanted.includes(row.id.slice(0, row.id.indexOf('.'))));
console.log(errors.join('\n') || 'no errors');
console.log(`${own.length} rows in ${wanted.join(', ')}:`, counts(own));
process.exit(errors.length ? 1 : 0);
