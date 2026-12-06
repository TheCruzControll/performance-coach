<!--
  A BottomSheet that is always open, for render tests: the server never mounts a sheet's content
  (the dialog opens in the browser), so a test that reads a sheet's rows swaps this in for it.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		title: string;
		footer?: Snippet;
		'data-testid'?: string;
		children: Snippet;
	}

	let { title, footer, 'data-testid': testId, children }: Props = $props();
</script>

<div role="dialog" aria-label={title} data-testid={testId}>
	<h2>{title}</h2>
	{@render children()}
	{#if footer}<footer>{@render footer()}</footer>{/if}
</div>
