<!--
  @component
  Words that name the device: the phone's ("this phone", Face ID) below 1024 px and a desk's
  ("this computer", Touch ID) from 1024 px, as Paper draws them (1 · Get in, and board 12). Both
  are rendered and swapped in CSS, as the layout is (no JavaScript reads the window). The hidden
  one is `display: none`, so assistive tech reads one; `textContent` holds both, so an e2e check
  reads these with `useInnerText`.
-->
<script lang="ts">
	interface Props {
		phone: string;
		desk: string;
	}

	let { phone, desk }: Props = $props();
</script>

<span class="phone">{phone}</span><span class="desk">{desk}</span>

<style>
	.desk {
		display: none;
	}

	@media (width >= 64rem) {
		.phone {
			display: none;
		}

		.desk {
			display: inline;
		}
	}
</style>
