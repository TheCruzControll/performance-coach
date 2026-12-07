<!--
  @component
  The browser's side of InlineHow while its code is on its way: the same element with nothing in
  it. Svelte hydrates an element with no dynamic content as the server sent it, children included
  (as Today's ServedInPlace), so How stays as the server rendered it (ProgressScreen keeps it so,
  and InlineHow is not fetched, until the screen's How changes). Rendered on a client navigation
  there is nothing to keep: the element is empty, and busy until InlineHow's code arrives.

  What it keeps is the server's How for one How alone, the first it is given. When the screen's How
  changes (a period, a weigh-in) the attachment runs again, finds a How that is not the first, and
  empties the element: the old figures and rows never sit under the new chart, and the element is
  busy until InlineHow arrives, as on a client navigation. Emptied, it has nothing left to hold, so
  a failed import cannot mark the old How as the screen's again.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import type { HowBodyProps } from './inline-how.ts';

	let {
		how,
		waiting = false,
		onserved
	}: Pick<HowBodyProps, 'how' | 'waiting' | 'onserved'> = $props();

	/** The How the server's markup was drawn for: the first this element is given, once it has markup. */
	let first: HowBodyProps['how'] | undefined;

	function keep(div: HTMLElement) {
		const held = div.hasChildNodes() && (first ??= how) === how;
		if (!held) div.replaceChildren();
		untrack(() => onserved?.(held));
		div.ariaBusy = !held && waiting ? 'true' : null;
	}
</script>

<div class="how-body" {@attach keep}></div>
