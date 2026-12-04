/**
 * Every row of the matrix and every context entry: each file in this folder exports `ROWS` and
 * `CONTEXT` for the PRD section or the milestone it is named for.
 */
import type { Context, Requirement } from '../types.ts';
import * as prd01 from './prd-01.ts';
import * as prd02 from './prd-02.ts';
import * as prd03 from './prd-03.ts';
import * as prd04 from './prd-04.ts';
import * as prd05 from './prd-05.ts';
import * as prd06 from './prd-06.ts';
import * as prd07 from './prd-07.ts';
import * as prd08 from './prd-08.ts';
import * as prd09 from './prd-09.ts';
import * as prd10 from './prd-10.ts';
import * as prd11 from './prd-11.ts';
import * as prd12 from './prd-12.ts';
import * as prd13 from './prd-13.ts';
import * as prd14 from './prd-14.ts';
import * as prd15 from './prd-15.ts';
import * as prd16 from './prd-16.ts';
import * as prd17 from './prd-17.ts';
import * as prd18 from './prd-18.ts';
import * as prd19 from './prd-19.ts';
import * as prd20 from './prd-20.ts';
import * as prd21 from './prd-21.ts';
import * as prd22 from './prd-22.ts';
import * as m1 from './m-1.ts';
import * as m2 from './m-2.ts';
import * as m3 from './m-3.ts';
import * as m4 from './m-4.ts';
import * as m5 from './m-5.ts';
import * as m6 from './m-6.ts';
import * as m7 from './m-7.ts';
import * as m8 from './m-8.ts';
import * as m9 from './m-9.ts';

const FILES = [
	prd01,
	prd02,
	prd03,
	prd04,
	prd05,
	prd06,
	prd07,
	prd08,
	prd09,
	prd10,
	prd11,
	prd12,
	prd13,
	prd14,
	prd15,
	prd16,
	prd17,
	prd18,
	prd19,
	prd20,
	prd21,
	prd22,
	m1,
	m2,
	m3,
	m4,
	m5,
	m6,
	m7,
	m8,
	m9
];

const order = (id: string) => {
	const [section, n] = id.split('.') as [string, string];
	return (
		(section.startsWith('M') ? 100 + Number(section.slice(1)) : Number(section)) * 1000 + Number(n)
	);
};

export const ROWS: readonly Requirement[] = FILES.flatMap((file) => file.ROWS).sort(
	(a, b) => order(a.id) - order(b.id)
);
export const CONTEXT: readonly Context[] = FILES.flatMap((file) => file.CONTEXT);
