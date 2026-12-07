<!--
  @component
  The browser's side of InlineHow while its code is on its way: the same element with nothing in
  it. Svelte hydrates an element with no dynamic content as the server sent it, children included
  (as Today's ServedInPlace), so How stays as the server rendered it (ProgressScreen keeps it so,
  and InlineHow is not fetched, until the screen's How changes). Rendered on a client navigation
  there is nothing to keep: the element is empty, and busy until InlineHow's code arrives.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import type { HowBodyProps } from './inline-how.ts';

	let { waiting = false, onserved }: Pick<HowBodyProps, 'waiting' | 'onserved'> = $props();

	function keep(div: HTMLElement) {
		const held = div.hasChildNodes();
		untrack(() => onserved?.(held));
		div.ariaBusy = !held && waiting ? 'true' : null;
	}
</script>

<div class="how-body" {@attach keep}></div>
