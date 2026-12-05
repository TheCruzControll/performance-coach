<!--
  @component
  The cycle review's sections after its hero (CycleReview), in a chunk of their own that loads
  after hydration (review-body.ts): the server sends them as static markup, which the page keeps
  and hydrates in place, so first paint and no-JS never wait for them, and a section opened
  meanwhile stays open.

  Goal progress, strength and endurance progression (lazy LineCharts labelled estimated),
  accumulated fatigue, volume and intensity, exercise effectiveness leading to Keep or Rotate (its
  table after its rows), and adherence with the deload need (ReviewSections). Its one part is a
  row of the review's grid, as if CycleReview rendered it itself.
-->
<script lang="ts">
	import type { CycleReviewData } from './cycle-data';
	import type { BodyProps } from './review-body';
	import ReviewSections from './ReviewSections.svelte';
	import type { SectionView } from './sections';

	let { review }: BodyProps<CycleReviewData> = $props();
</script>

{#snippet after({ table }: SectionView)}
	{#if table}
		<table data-testid="section-table">
			<thead>
				<tr>
					<th scope="col">{table.rowHeader}</th>
					{#each table.columns as column (column.label)}<th scope="col">{column.label}</th>{/each}
				</tr>
			</thead>
			<tbody>
				{#each table.rows as row, i (i)}
					<tr>
						<th scope="row">{row.label}</th>
						{#each row.values as value, j (j)}<td>{value}</td>{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}
{/snippet}

<div class="sections"><ReviewSections sections={review.sections} {after} /></div>

<style>
	table {
		width: 100%;
		border-collapse: collapse;
		font-size: var(--text-sm);
		line-height: var(--leading-normal);
	}

	th,
	td {
		padding: var(--space-2);
		text-align: start;
		vertical-align: top;
	}

	.sections:empty {
		display: none;
	}
</style>
