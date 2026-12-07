<!--
  Security → Recovery codes (Paper, 9 · Phones · Security › Recovery codes, and Security 2 › New
  codes). The answer is how many codes are left, the server's count in a 112 px numeral; three or
  fewer says so in red. "Make new codes" asks for a passkey when the server does (step-up), then
  shows the new set here, once, in place of the count (S3). The codes are component memory only:
  nothing stores them, and leaving the screen drops them. From 1024 px Profile's list sits beside
  it with Security open, and Back is hidden.
-->
<script lang="ts">
	import { onMount, tick, type Component } from 'svelte';
	import { beforeNavigate, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { preferences } from '#lib/client/preferences.svelte.ts';
	import Button from '#lib/ui/components/Button.svelte';
	import Icon from '#lib/ui/components/Icon.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import { returnFocus } from '#lib/ui/focus-return.ts';
	import type { ProfileAnswers } from '#lib/ui/profile/answers.ts';
	import { themeLabel } from '#lib/ui/profile/appearance.ts';
	import ProfileList from '#lib/ui/profile/ProfileList.svelte';
	import { copyCodes, downloadCodes } from '#lib/ui/recovery-codes.ts';
	import { toast } from '#lib/ui/toast.svelte.ts';
	import type { SheetRequest } from '../SecuritySheets.svelte';
	import { codesLeftUnit, codesNote } from '../words.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// Appearance's answer is this device's theme: known once the page has mounted.
	let mounted = $state(false);
	onMount(() => {
		preferences.load();
		mounted = true;
	});

	// The list's answers stream from the Profile layout's load, as on Appearance.
	let answers = $state<ProfileAnswers | null>(null);
	$effect(() => {
		const sent = data.answers;
		void sent.then((a) => {
			if (data.answers === sent) answers = a;
		});
	});

	const left = $derived(data.codes.unused);
	const note = $derived(codesNote(left));

	/**
	 * The new set, while it shows: component memory only. Set by the sheet's answer (showCodes),
	 * cleared by "I've saved them", and gone with the page. Never written anywhere else.
	 */
	let shown = $state<string[] | null>(null);
	/** A request for a new set is on its way (the sheet says so), even after backing out of it. */
	let sending = false;
	let newTitle = $state<HTMLElement>();
	let countTitle = $state<HTMLElement>();

	// ---- the sheets (make new codes, a passkey check): code-split, fetched on first intent -----
	let sheets = $state<Promise<{ default: Component<{ request: SheetRequest | null }> }> | null>(
		null
	);
	let request = $state<SheetRequest | null>(null);

	function loadSheets() {
		sheets ??= import('../SecuritySheets.svelte');
	}

	function open(next: SheetRequest) {
		loadSheets();
		request = next;
	}

	/**
	 * The sheet's answer: the new codes replace the count, in place. Focus moves to their title
	 * once the sheet has closed (it is modal, so the title cannot take focus until then), as the
	 * devices screen's title takes it when a device's row goes.
	 */
	function showCodes(codes: string[]) {
		shown = codes;
		void tick().then(() => {
			const title = newTitle;
			const nowhere = () => {
				const at = document.activeElement;
				return !at || at === document.body || !!at.closest('dialog');
			};
			if (title && nowhere()) returnFocus(title, nowhere);
		});
	}

	// Leaving with the codes still showing (a tab, a link, the browser's Back) is not blocked: the
	// owner is told they are active and that a set can be made again. The same goes while a request
	// for them is on its way: the set it makes would never be shown. A reload or a closed tab
	// leaves the page before a toast could show, so while they show the browser asks first, with
	// its own prompt, as setup's codes do (docs/security.md, "Making new codes").
	beforeNavigate(({ willUnload }) => {
		if ((shown || sending) && !willUnload) {
			toast.show('Your new codes are active. If you didn’t save them, make another set.', {
				tone: 'danger',
				duration: 6000
			});
		}
	});

	$effect(() => {
		if (!shown) return;
		const warn = (event: BeforeUnloadEvent) => event.preventDefault();
		addEventListener('beforeunload', warn);
		return () => removeEventListener('beforeunload', warn);
	});

	function copy() {
		if (shown) void copyCodes(shown);
	}

	function download() {
		if (shown) downloadCodes(shown);
	}

	/** "I’ve saved them": the codes leave the screen, and the count is the server's again. */
	async function saved() {
		shown = null;
		await invalidateAll();
		// The pressed button is gone with the codes: the count takes the focus, and is read.
		await tick();
		countTitle?.focus();
	}
</script>

<svelte:head>
	<title>Recovery codes · Performance Coach</title>
</svelte:head>

<!-- No chevron on these rows: an empty trailing snippet (DiscardSheet's trick). -->
{#snippet plain()}{/snippet}

<div class="split" data-layout="split" data-measure="profile">
	<nav class="sections" aria-label="Profile">
		<ProfileList
			{answers}
			theme={mounted ? themeLabel(preferences.theme) : undefined}
			current="security"
		/>
	</nav>

	<div class="column">
		{#if shown}
			<!-- S3: the new set, once. Its title takes the focus; no back link while it shows. -->
			<div class="new" data-testid="new-codes">
				<h1 class="new-title" tabindex="-1" bind:this={newTitle}>Your new codes</h1>
				<p class="lede">Save them now. This is the only time you’ll see them.</p>
				<ol class="codes" aria-label="Recovery codes">
					{#each shown as code (code)}
						<!-- Two lines of three groups: a six-group code never fits a phone row on one. -->
						{@const cut = Math.ceil(code.length / 2)}
						<li class="code" data-testid="recovery-code">
							<span class="value"
								><span class="line">{code.slice(0, cut)}</span><span class="line"
									>{code.slice(cut)}</span
								></span
							>
						</li>
					{/each}
				</ol>
				<div class="rows">
					<ListRow title="Copy them" trailing={plain} onclick={copy} data-testid="copy-codes" />
					<ListRow
						title="Download them as a file"
						trailing={plain}
						onclick={download}
						data-testid="download-codes"
					/>
				</div>
				<div class="done">
					<Button block size="lg" onclick={saved} data-testid="codes-done">I’ve saved them</Button>
				</div>
			</div>
		{:else}
			<a class="back-link" href={resolve('/(app)/profile/security')} data-testid="back-to-security">
				<Icon name="chevron-left" size={16} /> Security
			</a>
			<div class="answer">
				<!-- The answer is the heading: its name reads "10 codes left". -->
				<h1 class="count" tabindex="-1" bind:this={countTitle} data-testid="codes-remaining">
					<span class="numeral">{left}</span> <span class="unit">{codesLeftUnit(left)}</span>
				</h1>
				<p class="sentence" class:warning={note.warning} data-testid="codes-note">
					{note.text}
				</p>
			</div>
			<div class="foot">
				<ListRow
					title="Make new codes"
					onpointerdown={loadSheets}
					onclick={() =>
						open({
							kind: 'regenerate',
							onCodes: showCodes,
							onSending: (on) => (sending = on)
						})}
					data-testid="regenerate-codes"
				/>
			</div>
		{/if}
	</div>
</div>

{#if sheets}
	{#await sheets then { default: SecuritySheets }}
		<SecuritySheets bind:request />
	{/await}
{/if}

<style>
	/* ---- the count (S2) ---- */
	.answer {
		display: grid;
		gap: var(--space-4);
	}

	/* The numeral: 112 px, the one thing on the screen (Paper's line-height 112 over the role's). */
	.count {
		display: flex;
		align-items: baseline;
		gap: var(--space-3);
		margin: 0;
		font-weight: inherit;
	}

	.numeral {
		font: var(--type-numeral-xl);
		line-height: var(--leading-none);
		letter-spacing: var(--tracking-hero);
		font-variant-numeric: tabular-nums;
		color: var(--color-text);
	}

	.unit {
		font: var(--type-row);
		color: var(--color-text-secondary);
	}

	.sentence {
		margin: 0;
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.sentence.warning {
		color: var(--color-danger);
	}

	.foot {
		padding-top: var(--space-8);
	}

	/* ---- the new set (S3) ---- */
	.new {
		display: grid;
		align-content: start;
	}

	.new-title {
		margin: 0;
		padding-top: var(--space-14);
		font: var(--type-title);
		letter-spacing: var(--tracking-display);
	}

	.lede {
		margin: var(--space-2) 0 0;
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	/* One code per row, two lines each, one column at every width (docs/known-issues.md): no box,
	   no hairlines, no index. */
	.codes {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-3);
		margin: 0;
		padding: var(--space-7) 0 0;
		list-style: none;
	}

	.value {
		display: block;
		font: var(--type-row);
		color: var(--color-text);
		user-select: all;
	}

	/* Each half of a code on its own line, broken only between groups. */
	.line {
		display: block;
		white-space: nowrap;
	}

	.rows {
		padding-top: var(--space-4);
	}

	.done {
		width: 100%;
		padding-top: var(--space-6);
	}

	/* ---- a phone's foot screen: the count and its row sit at the foot of the window above the tab
	   bar (Today's precedent). From 1024 px everything is in flow. ---- */
	@media (width < 64rem) {
		.column {
			display: flex;
			flex-direction: column;
			min-height: calc(100svh - var(--safe-top) - var(--nav-inset-bottom) - var(--space-8));
		}

		/* A flex item stretches: the back link stays as wide as its words (as on Security). */
		.back-link {
			align-self: flex-start;
		}

		.answer {
			margin-top: auto;
			padding-bottom: var(--space-8);
		}

		.foot {
			padding-top: 0;
			padding-bottom: var(--space-6);
		}

		.new {
			flex: 1;
		}

		.done {
			margin-top: auto;
			padding-top: 0;
			padding-bottom: var(--space-3);
		}
	}

	.sections {
		display: none;
	}

	@media (width >= 64rem) {
		.sections {
			display: block;
			/* Level with the open screen's top (Paper, 14: the detail column pads 48 px). */
			padding-top: var(--space-12);
		}

		/* The list says where you are, and the rail is the way out. */
		.back-link {
			display: none;
		}

		/* The numeral starts level with the list's first row: the detail column's 48 px under the
		   window's own top (Paper, 14), as the other Security pages' titles do. */
		.answer {
			padding-top: var(--space-12);
		}

		/* 32/38 at a desk, as a section's title; the numeral stays 112 px. */
		.new-title {
			font: var(--type-statement);
			letter-spacing: var(--tracking-statement);
		}

		/* "I’ve saved them" is 260 px at a desk, 40 px under the rows. */
		.done {
			width: 16.25rem;
			padding-top: var(--space-10);
		}
	}
</style>
