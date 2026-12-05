<!--
  @component
  Where a prefilled question came from ('From your workout'), at the foot of the column above the
  composer it fills (v2/19a, section 3.4): one quiet line, no pill and no icon.
-->
<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<p class="context" data-testid="context-chip">
	<span class="visually-hidden">Asking about:</span>
	{label}
</p>

<style>
	.context {
		margin: auto 0 0;
		padding-bottom: var(--space-5);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}
</style>
