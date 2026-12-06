<!--
  @component
  One thing the coach knows (v2/20b, section 4.7.2): a sheet titled with the thing in its own words
  and described by where it came from and what else is known of it, with the way to its source as
  its one row ('Change it in Profile' for what Profile holds, 'See the workout', 'See it in your
  plan', 'See the proposal'). The row is a link: it closes the sheet with its navigation. The
  page that lists what the coach knows fetches this on first intent, so the list costs no sheet
  code (profile/coach/+page.svelte); the item is the page's own, nothing is read here.
-->
<script lang="ts">
	import BottomSheet from '../components/BottomSheet.svelte';
	import ListRow from '../components/ListRow.svelte';
	import type { KnowsItem } from './knows.ts';

	interface Props {
		open: boolean;
		item: KnowsItem;
	}

	let { open = $bindable(), item }: Props = $props();

	const description = $derived(item.from + (item.detail ? ` · ${item.detail}` : ''));
</script>

<BottomSheet bind:open title={item.title} {description} data-testid="knows-sheet">
	{#if item.link}
		<ListRow title={item.link.words} href={item.link.href} data-testid="knows-change" />
	{/if}
</BottomSheet>
