<!--
  @component
  The focus pages' two guards against a press that was not meant (v2/13d, fix round 1), rendered by
  the Shell once the menu has loaded (exported from WorkoutMenu.svelte), so no page's first
  JavaScript carries them. Nothing is drawn.
  - A key held down presses once: the repeats of Enter and Space on the controls that move the
    screen are ignored (held-key.ts isHeldPress, on the window in the capture phase; a stepper's
    minus and plus keep repeating). Done moves the focus to the next screen's Done or Start, so a
    held Enter would press it again and log the next segment or set at kept 0. A fresh Enter is a deliberate press and never waits (D9: keys never wait).
  - A tap that opens Done holds its pointer for half a second (`settling`, which the Shell turns
    into `pointer-events: none` on Done): the second click of a double tap on the last Done lands
    on nothing, never on Finish where Done was. It opens only when a pointerdown came within
    FRESH_TAP_MS before Done drew; a key, or a Done nothing tapped, takes no hold.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { createSettle, followsTap } from './settle.ts';
	import { isHeldPress } from './held-key.ts';

	interface Props {
		/** Done is drawn in the view's place (the Shell's `reviewing`). */
		reviewing: boolean;
		/** True while the hold is open. */
		settling?: boolean;
	}

	let { reviewing, settling = $bindable(false) }: Props = $props();

	// D9's half second, as the run's own screens keep.
	const settle = createSettle((mode) => (settling = mode !== null), undefined, 500);
	onMount(() => () => settle.stop());

	/** When the last pointerdown came (performance.now()). */
	let lastPointerDown: number | null = null;
	let reviewedBefore = false;
	// Before Done is drawn, so the hold opens with it.
	$effect.pre(() => {
		const now = reviewing;
		if (now && !reviewedBefore && followsTap(lastPointerDown, performance.now())) settle.start();
		reviewedBefore = now;
	});
</script>

<svelte:window
	onpointerdowncapture={() => (lastPointerDown = performance.now())}
	onkeydowncapture={(event) => {
		if (isHeldPress(event)) event.preventDefault();
	}}
/>
