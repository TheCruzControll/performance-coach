<!--
  @component
  The open proposal beside the conversation at a desk (Instrument v2, v2/19g, spec 9.2, Q5): from
  1024 px each proposal in the conversation is a row (ProposalCard's, with `onopen`), which opens
  it here, in BottomSheet's right-hand panel (496 px at the window's right, on the canvas with a
  hairline at its left), titled by the proposal in 32/38 with its ×. Its body is ProposalCard's
  `panel` layout: 'Nothing changes until you accept.', what changes, the heads-ups, 'Why, and what
  stays the same', then Accept and Not now in a 260 px column; decided, its outcome and the row it
  leads to. It never opens by itself.
  The conversation (Thread.svelte) holds every decision's state and passes it in, so the card in
  the conversation, this panel and a window resized across 1024 px read the same one: nothing is
  lost and nothing is sent twice. Its Accept is amber for the conversation's newest open proposal
  only (`primary`), as the card's is. Not now opens its dialog over this one; Escape closes the one
  on top only. Like every sheet it is a modal dialog: focus starts on it, named by its title (on
  its Try again when it opens on a decision that did not go through), and goes back to the row
  when it closes; `onclosed` tells the conversation it is no longer covered. Below 1024 px (a
  window narrowed with it open) it is a bottom sheet. What the conversation says under the card
  while the panel covers it goes in `children` (Not now's code failing to load, with Try again).
  Loaded with the card's code, on demand, so neither it nor its styles are in the route's initial
  JavaScript or CSS.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { ProposalCardView } from '#lib/domain/coach/cards.ts';
	import BottomSheet from '../components/BottomSheet.svelte';
	import ProposalCard from './ProposalCard.svelte';

	interface Props {
		open: boolean;
		card: ProposalCardView;
		/** Accept, by id only. */
		onaccept?: () => void;
		/** Not now: the conversation opens its sheet over this one. */
		onreject?: () => void;
		accepting?: boolean;
		rejecting?: boolean;
		/** The last decision did not go through, and sending it again may. */
		failed?: boolean;
		/** The decision that did not go through was an Accept. */
		failedAccept?: boolean;
		onretry?: () => void;
		/** No connection: nothing can be decided until it is back. */
		offline?: boolean;
		/** Its Accept is amber: the conversation's newest open proposal (spec 7.2). */
		primary?: boolean;
		/** The owner closed it (Escape, ×, a click beside it); `open` is already false. */
		onclose?: () => void;
		/** It has closed, by any means, and focus is back on the row. */
		onclosed?: () => void;
		/** Said under the card, inside the panel. */
		children?: Snippet;
	}

	let { open = $bindable(), card, onclose, onclosed, children, ...decisions }: Props = $props();
</script>

<BottomSheet
	bind:open
	title={card.title}
	desktop="panel"
	{onclose}
	{onclosed}
	data-testid="proposal-panel"
>
	<ProposalCard layout="panel" {card} {...decisions} />
	{@render children?.()}
</BottomSheet>
