/**
 * Thread's `title` as the browser compiles it. page.svelte binds it (`bind:title={threadName}`)
 * while threadName is undefined, until Thread writes its name. Svelte 5 throws
 * props_invalid_value for a bindable prop that has a fallback when the bound value starts
 * undefined (svelte/src/internal/client/reactivity/props.js, `prop`), in production builds too,
 * and then Thread never mounts. So the compiled `title` prop must be bindable and carry no
 * fallback. The unit project runs in node with no DOM and lint forbids svelte/internal, so this
 * reads the compiled declaration rather than mounting Thread; the browser specs cover the mount.
 */
import { readFileSync } from 'node:fs';
import { compile } from 'svelte/compiler';
import { describe, expect, it } from 'vitest';

/** The client code of Thread.svelte, as the compiler emits it. */
const client = compile(readFileSync(new URL('./Thread.svelte', import.meta.url), 'utf8'), {
	generate: 'client',
	filename: 'Thread.svelte'
}).js.code;

/** The compiled `title` prop: `$.prop($$props, 'title', flags[, fallback])`, cut at its paren. */
function titleProp(): string {
	const start = client.indexOf("$.prop($$props, 'title'");
	if (start < 0) throw new Error('Thread.svelte compiles no title prop');
	let depth = 0;
	for (let i = start + '$.prop'.length; i < client.length; i++) {
		if (client[i] === '(') depth++;
		if (client[i] === ')' && --depth === 0) return client.slice(start, i + 1);
	}
	throw new Error('the compiled title prop is not closed');
}

/** The arguments of a call's expression, split at its own commas (nested calls kept whole). */
function argumentsOf(call: string): string[] {
	const args: string[] = [];
	let depth = 0;
	let current = '';
	for (const ch of call.slice(call.indexOf('(') + 1, -1)) {
		if (ch === ',' && depth === 0) {
			args.push(current.trim());
			current = '';
			continue;
		}
		if (ch === '(') depth++;
		if (ch === ')') depth--;
		current += ch;
	}
	args.push(current.trim());
	return args;
}

describe('Thread’s bound title', () => {
	const args = argumentsOf(titleProp());

	it('is a bindable prop, as the page binds it', () => {
		// PROPS_IS_BINDABLE is 1 << 3 in svelte/src/constants.js.
		expect(args[0]).toBe('$$props');
		expect(args[1]).toBe("'title'");
		expect(Number(args[2]) & (1 << 3)).toBe(1 << 3);
	});

	it('has no fallback, so the page can bind it while it starts undefined', () => {
		expect(args, 'a fallback would throw props_invalid_value on the bound undefined').toHaveLength(
			3
		);
	});
});

describe('Thread’s name over a proposal’s title (v2/20d)', () => {
	it('passes the conversation’s `named` to outcomeTitle, so an owner’s rename wins', () => {
		const start = client.indexOf('outcomeTitle(\n');
		if (start < 0) throw new Error('Thread.svelte compiles no outcomeTitle call');
		let depth = 0;
		let end = start;
		for (let i = start + 'outcomeTitle'.length; i < client.length; i++) {
			if (client[i] === '(') depth++;
			if (client[i] === ')' && --depth === 0) {
				end = i;
				break;
			}
		}
		const call = client.slice(start, end + 1);
		expect(argumentsOf(call).at(-1)).toBe('thread().named');
	});
});
