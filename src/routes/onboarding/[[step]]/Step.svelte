<!--
  @component
  One onboarding step in the Instrument v2 frame (docs/design-system.md, Onboarding; the v2/05
  spec §3): a header with Back and Finish later, thin segments (one per step that applies, the
  review not among them), the question's title and lede, the question's body (the step's own
  presentation, such as the Name step's, or its Profile editor: bodies.ts), and the actions: an
  error line, the one Continue, the skip link. The body, its form state and validation load on
  demand, with Profile's draft and schema (no body is in the route's initial JavaScript); until it
  loads the body is empty and marked busy, and when it cannot load the step says so, with a way on.

  Continue on a question that is not the step's last saves it with `then=stay` and shows the next
  one; on the last it saves as before, marks the step done and goes on (or back to the review).
  On goals it is disabled until a goal is open: each goal saves on its own, from its sheet. The skip
  link skips the whole step, or, on strength, gives the step's own answer "I don't know my numbers"
  and saves it, offered only with no lift (questions.ts, `does: 'answer'`); the body is told it is
  asked as a step (`setup`), and lays itself out as Paper's first run draws it.
  Back and Finish later save a changed step first, without marking it done, and leave even when it
  cannot save yet. Opened from the review's Edit, Back, Continue and Skip return to the review. A
  return visit's resume line and its "Pick up there" link sit under the welcome's question. An
  editor may open sub-screens of its own (subscreens.svelte.ts): while one is open, Back reads the
  sub-screen's back words and closes it, and its title and lede take the question's place.

  From 64 rem the step is a 480 px column centred across the window and anchored at its top, below
  the header band, with Back and Finish later at the window's corners, the segments 2 px tall and
  the button 260 px wide, and no sticky actions. The column is the window's height (the bounded
  desk frame of the v2/05a amendment, an interim until 05g): the body takes the room that is left
  and scrolls inside the column, and the actions sit under it, in the window. The page does not
  scroll at a desk, unless the window is too short for the rest of the step and the body's floor
  (7.5 rem): then the page scrolls, rather than the body shrinking to nothing (docs/known-issues.md).
-->
<script lang="ts">
	import { onMount, tick, type Component, type ComponentProps } from 'svelte';
	import { goto } from '$app/navigation';
	import type { SectionForm } from '#lib/client/section-form.svelte.ts';
	import { RUNNING_DISCIPLINES } from '#lib/domain/profile/catalog.ts';
	import { previousStep, STEP_INFO, type OnboardingStep } from '#lib/domain/profile/onboarding.ts';
	import type { Goal, TrainingProfile } from '#lib/domain/profile/types.ts';
	import Button from '#lib/ui/components/Button.svelte';
	import Icon from '#lib/ui/components/Icon.svelte';
	import { loadSummary, type SectionContext, type SectionEditor } from '#lib/ui/profile/editors.ts';
	import type ProfileSummary from '#lib/ui/profile/ProfileSummary.svelte';
	import type { SectionKey } from '#lib/ui/profile/sections.ts';
	import { provideSubScreens } from '#lib/ui/profile/subscreens.svelte.ts';
	import { fromReviewHref, stepHref, todayHref } from '../paths';
	import { questionsFor, resumeLine, type InPlay } from '../questions';
	import { bodyFor } from './bodies';
	import { StepQuestions } from './questions.svelte.ts';

	interface Props {
		step: OnboardingStep;
		/** The steps that apply, in order, and those already completed or skipped. */
		steps: OnboardingStep[];
		completed: OnboardingStep[];
		skipped: OnboardingStep[];
		/** The Profile section this step edits (null on review) and what its load returned. */
		key: SectionKey | null;
		saved: unknown;
		context: SectionContext | null;
		/** On review: the whole training profile. */
		profile: TrainingProfile | null;
		/** Opened from the review's Edit: Back, Continue and Skip return to the review. */
		fromReview: boolean;
		/** On a return visit to the welcome: the furthest step advanced, to pick up at. */
		resume: OnboardingStep | null;
		/** `?q=`: the question to open, when the step asks it. */
		question: string | null;
	}

	let {
		step,
		steps,
		completed,
		skipped,
		key,
		saved,
		context,
		profile,
		fromReview,
		resume,
		question
	}: Props = $props();

	const index = $derived(steps.indexOf(step));
	const previous = $derived(fromReview ? 'review' : previousStep(steps, step));
	const finished = (s: OnboardingStep) => completed.includes(s) || skipped.includes(s);
	/** One segment per step that applies, the review not among them (§3.3). */
	const segments = $derived(steps.filter((s) => s !== 'review'));
	/** A section saved as a whole (goals save one at a time, from their sheet). */
	const savesSection = $derived(key !== null && key !== 'goals');
	/** The sub-screens the step's editor opens: the innermost one's header takes the question's. */
	const subs = provideSubScreens();

	/** Which disciplines are in play: the specifics step asks running and Muay Thai only then. */
	const inPlay: InPlay = $derived({
		running: (context?.disciplines ?? []).some((d) => RUNNING_DISCIPLINES.includes(d)),
		muayThai: (context?.disciplines ?? []).includes('muay_thai')
	});
	const questions = new StepQuestions(() => questionsFor(step, inPlay));
	// `?q=` opens its question, when the step asks it (again when the URL's question changes).
	$effect.pre(() => questions.show(question));
	const shown = $derived(questions.current);
	/** Back goes to the question before on a step with several; to the step before otherwise. */
	const hasBack = $derived(Boolean(subs.top) || !questions.first || previous !== null);

	let Editor = $state<SectionEditor['Editor'] | null>(null);
	let Summary = $state<Component<ComponentProps<typeof ProfileSummary>> | null>(null);
	let form = $state<SectionForm<unknown> | null>(null);
	let failed = $state(false);
	let alert = $state<HTMLElement>();
	let heading = $state<HTMLElement>();
	let body = $state<HTMLElement>();
	let afterSave: SectionEditor['afterSave'];

	/** The step's section as it stands: the body's draft once loaded, what was saved until then. */
	const section = $derived(form ? form.value : saved);

	/**
	 * Whether a goal is open, from the goals as they stand: each saves on its own, from its sheet,
	 * into the editor's value. It picks the question's lede (§3.10), and until one is open the
	 * goals' Continue is disabled (Paper, "Goals empty"), the server's check behind it.
	 */
	const hasOpenGoal = $derived.by(() => {
		if (key !== 'goals') return false;
		return Array.isArray(section) && (section as Goal[]).some((g) => g.priority !== null);
	});
	/** Continue waits for the body, and on goals for an open goal. */
	const blocked = $derived(!form || (key === 'goals' && !hasOpenGoal));

	/**
	 * A skip link that is an answer of the step's own (strength's "I don't know my numbers"): read
	 * from what was saved until the body loads, so the link does not come or go as it arrives.
	 */
	const answer = $derived(shown.skip?.does === 'answer' ? shown.skip.answer : null);
	const skipShown = $derived(
		Boolean(shown.skip) && (!answer || (section != null && answer.offered(section)))
	);
	const answered = $derived(answer !== null && section != null && answer.given(section));

	const lede = $derived(
		resume
			? resumeLine(resume)
			: shown.ledeWithGoal && hasOpenGoal
				? shown.ledeWithGoal
				: shown.ledeAnswered && answered
					? shown.ledeAnswered
					: shown.lede
	);
	const label = $derived(shown.button ?? 'Continue');

	// A new question or sub-screen opens at its top. At a desk the body is what scrolls (the page
	// does not, so `window.scrollTo` cannot reach it), and it would keep the last one's scroll.
	$effect(() => {
		void [shown.id, subs.top?.id];
		if (body) body.scrollTop = 0;
	});

	onMount(async () => {
		try {
			const [editor, summary, { SectionForm }, { warmValidation }] = await Promise.all([
				// Left out of the server build, which renders an empty body (as on Profile): while the
				// server can reach a body, SvelteKit links its CSS into the page.
				import.meta.env.SSR || key === null ? null : bodyFor(step, key),
				import.meta.env.SSR || key !== null ? null : loadSummary(),
				import('#lib/client/section-form.svelte.ts'),
				import('#lib/client/profile-form.ts')
			]);
			form = editor
				? new SectionForm(editor.draft(saved, context!), editor.schema, editor.payload)
				: new SectionForm<unknown>({});
			Editor = editor?.Editor ?? null;
			Summary = summary?.default ?? null;
			afterSave = editor?.afterSave;
			warmValidation();
		} catch {
			failed = true;
		}
	});

	/**
	 * Messages about the step as a whole (no goal yet), else the form's own. On review, what
	 * Start coaching needs is shown on the block it belongs to instead.
	 */
	const messages = $derived.by(() => {
		if (!form) return [];
		if (key === null && Object.keys(form.errors).length) return [];
		const own = savesSection ? [] : Object.values(form.errors);
		return own.length ? own : form.failed ? [form.failed] : [];
	});

	/** Opened from the review's Edit, the action is told so: it then redirects to the review. */
	const target = (action: '?/save' | '?/skip' | '?/complete') =>
		fromReview ? `${action}&then=review` : action;

	async function go(action: '?/save' | '?/skip' | '?/complete') {
		if (!form) return;
		const sent = JSON.parse(JSON.stringify(form.value)) as unknown;
		// A question that is not the step's last is saved as it stands; the step is not done yet.
		const stay = action === '?/save' && !questions.last;
		const outcome = await form.submit(target(action), stay ? { then: 'stay' } : undefined, {
			validate: action === '?/save' && savesSection
		});
		// The redirect to the next step has been followed: the device's units follow a welcome.
		if (outcome.ok && action === '?/save') afterSave?.(sent);
		if (outcome.ok && stay) {
			questions.next();
			window.scrollTo({ top: 0 });
			await tick();
			heading?.focus();
			return;
		}
		// A message about the step as a whole (no goal yet, no connection) takes focus, as a field
		// error does: the button pressed was disabled while it posted, which dropped focus.
		await tick();
		if (!outcome.ok && !document.querySelector('[aria-invalid="true"]')) alert?.focus();
	}

	/**
	 * The skip link: the whole step (`?/skip`), or the step's own answer set in the draft and saved
	 * as the step (`does: 'answer'`), so it is stored and the step completed as by Continue.
	 */
	async function skipStep() {
		if (!form || form.busy) return;
		answer?.give(form.value);
		await go(answer ? '?/save' : '?/skip');
	}

	/**
	 * Back and Finish later: a changed step saves first, as an edit (the step is not marked
	 * done). A half-filled step that cannot save yet leaves all the same, quietly: its errors
	 * neither show nor take focus on the way out. Unchanged, the link simply goes. Opened from
	 * the review, Back's save redirects to the review (its link's href), not the step before.
	 */
	async function leave(event: MouseEvent, then: 'back' | 'later', href: string) {
		const newTab = event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey;
		if (!form || !savesSection || !form.dirty || newTab) return;
		event.preventDefault();
		if (form.busy) return;
		const sent = JSON.parse(JSON.stringify(form.value)) as unknown;
		const outcome = await form.submit(target('?/save'), { then }, { quiet: true });
		if (outcome.ok) afterSave?.(sent);
		// Saved on the way back: the redirect to the step before (or the review) has been followed.
		if (outcome.ok && then === 'back') return;
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- stepHref/todayHref resolve()
		await goto(href);
	}
</script>

<!-- Data preloads on tap, not hover: the step before has its Back in the same place, under the
     pointer this click leaves, and a hover preload there would fetch the data of the step before
     that for nobody (WebKit reports it as a page error when a page load cancels it). A failed
     step takes the statement's placement whatever its question's (§3.8), so never the foot's. -->
<div
	class="step"
	data-step={step}
	data-question={shown.id}
	class:foot={shown.layout === 'foot' && !failed}
>
	<header class="top" class:solo={!hasBack}>
		{#if subs.top}
			<!-- A sub-screen of the step's editor: back to the screen under it, inside the step. -->
			<button type="button" class="back-link" onclick={() => subs.close()} data-testid="sub-back">
				<Icon name="chevron-left" size={16} />{subs.top.back}
			</button>
		{:else if !questions.first}
			<button
				type="button"
				class="back-link"
				onclick={() => questions.previous()}
				data-testid="step-back"
			>
				<Icon name="chevron-left" size={16} />Back
			</button>
		{:else if previous}
			<a
				class="back-link"
				href={stepHref(previous)}
				onclick={(event) => leave(event, 'back', stepHref(previous))}
				data-sveltekit-preload-data="tap"
				data-testid="step-back"
			>
				<Icon name="chevron-left" size={16} />Back
			</a>
		{/if}
		{#if step !== 'review'}
			<a
				class="later"
				href={todayHref()}
				onclick={(event) => leave(event, 'later', todayHref())}
				data-testid="finish-later">Finish later</a
			>
		{/if}
	</header>

	<!-- The foot layout's room sits above its question; a failed state's segments stay at the top. -->
	{#if shown.layout === 'foot' && !failed}<div class="room"></div>{/if}

	<div class="question">
		<div
			class="progress"
			role="progressbar"
			aria-label="Setup progress"
			aria-valuemin={1}
			aria-valuemax={segments.length}
			aria-valuenow={step === 'review' ? segments.length : index + 1}
			aria-valuetext={step === 'review'
				? 'Review'
				: `Step ${index + 1} of ${segments.length}: ${STEP_INFO[step].title}`}
			data-testid="step-progress"
		>
			{#each segments as s (s)}
				<span
					class="segment"
					class:done={finished(s)}
					class:current={s === step}
					data-step={s}
					data-done={finished(s)}
				></span>
			{/each}
		</div>
		{#if !failed}
			<h1
				class="title"
				tabindex="-1"
				bind:this={heading}
				data-question-title
				data-subscreen-title={subs.top ? '' : undefined}
			>
				{subs.top ? subs.top.title : shown.title}
			</h1>
			{#if subs.top?.lede}
				<p class="lede">{subs.top.lede}</p>
			{:else if lede}
				<p class="lede" data-testid={resume ? 'resume-line' : undefined}>{lede}</p>
			{/if}
		{/if}
	</div>

	<!-- A failed state has one room, above its statement (spec §3.8), whatever the layout. -->
	{#if shown.layout === 'centre' && !failed}<div class="room"></div>{/if}

	{#if failed}
		<div class="room"></div>
		<div class="statement" data-testid="editor-error">
			<h2>This step didn’t load</h2>
			<p>Check your connection. Everything you’ve answered so far is saved.</p>
			<!-- A reload: the browser keeps a failed module fetch for the life of the page. -->
			<Button size="lg" block onclick={() => location.reload()}>Try again</Button>
		</div>
	{:else}
		<div
			class="body"
			class:with-lede={Boolean(lede)}
			aria-busy={!form}
			bind:this={body}
			data-testid="section-editor"
		>
			{#if Editor && form}
				<Editor
					bind:value={form.value}
					errors={form.errors}
					context={context!}
					heading={shown.title}
					setup
				/>
			{:else if Summary && form && profile}
				<Summary {profile} {steps} errors={form.errors} href={fromReviewHref} />
			{:else}
				<span class="visually-hidden">Loading {shown.title}…</span>
			{/if}
		</div>

		<!-- The foot layout has its room above the question alone (one room, §3.2). -->
		{#if shown.layout !== 'foot'}<div class="room"></div>{/if}

		<div class="actions" class:foot={shown.layout !== 'top'}>
			{#if messages.length}
				<p class="error" role="alert" tabindex="-1" bind:this={alert} data-testid="step-error">
					{messages.join(' ')}
				</p>
			{/if}
			<Button
				size="lg"
				block
				loading={form?.busy}
				disabled={blocked}
				onclick={() => go(key === null ? '?/complete' : '?/save')}
				data-testid="step-continue">{label}</Button
			>
			{#if shown.skip && skipShown}
				<!-- The whole step's skip, or strength's answer (`does: 'answer'`); a question's own skip
				     comes with the sub-row that asks several questions in a step (v2/05d). -->
				<Button
					variant="ghost"
					size="sm"
					disabled={!form || form.busy}
					onclick={skipStep}
					data-testid="step-skip">{shown.skip.label}</Button
				>
			{/if}
			{#if resume}
				<Button variant="ghost" size="sm" href={stepHref(resume)} data-testid="resume-link"
					>Pick up there</Button
				>
			{/if}
		</div>
	{/if}
</div>

<style>
	/* The phone: one column, the question under the header, the actions at the foot. */
	.step {
		display: flex;
		flex-direction: column;
		min-height: calc(100dvh - var(--safe-top));
	}

	.top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: 2.75rem;
		padding-top: var(--space-3);
	}

	.top.solo {
		justify-content: flex-end;
	}

	/* The global back link, with its top margin and a button's frame taken away. */
	.back-link {
		margin-top: 0;
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
	}

	.later {
		display: inline-flex;
		align-items: center;
		min-height: var(--touch-target);
		font: var(--type-secondary);
		color: var(--color-text-secondary);
		text-decoration: none;
	}

	@media (hover: hover) and (pointer: fine) {
		.later:hover {
			color: var(--color-text);
		}
	}

	.room {
		flex: 1;
	}

	.question {
		padding-top: var(--space-8);
	}

	.step.foot .question {
		padding-top: 0;
	}

	/* Segments: the done ones and the current one in text tones, the rest in surface-3. */
	.progress {
		display: flex;
		gap: var(--space-1-5);
		padding-bottom: var(--space-5);
	}

	.segment {
		flex: 1 1 0;
		max-width: 1.75rem;
		height: 3px;
		border-radius: var(--radius-xs);
		background: var(--color-surface-3);
	}

	.segment.done {
		background: var(--color-text-tertiary);
	}

	.segment.current {
		background: var(--color-text);
	}

	.title {
		margin: 0;
		font: var(--type-title);
		letter-spacing: var(--tracking-display);
		color: var(--color-text);
	}

	.title:focus {
		outline: none;
	}

	.lede {
		margin: var(--space-2) 0 0;
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	/* A container, so the review's summary lays out by the room it has. */
	.body {
		container-type: inline-size;
		padding-top: var(--space-4);
	}

	.body.with-lede {
		padding-top: var(--space-6);
	}

	/* Name's field is 28 px under its title (Paper, "Name"); under a resume line, 24 as any body. */
	.step.foot .body:not(.with-lede) {
		padding-top: var(--space-7);
	}

	/*
	 * Below 64 rem the foot layout holds the Name body's height while its code loads (the server
	 * renders the body empty), so the question over it does not rise when it arrives: the padding
	 * above, the field's 56 px (TextField), 16 px, then the units line, as tall as Change's 36 px
	 * box (Button sm) (steps/NameStep.svelte). The other questions sit at the top, where a body
	 * arriving under them moves nothing above it; at a desk the body has its room either way.
	 */
	@media (width < 64rem) {
		.step.foot .body {
			min-height: calc(var(--space-7) + 3.5rem + var(--space-4) + 2.25rem);
		}

		.step.foot .body.with-lede {
			min-height: calc(var(--space-6) + 3.5rem + var(--space-4) + 2.25rem);
		}
	}

	/* The actions stay at the foot of the column, over a fade of the canvas. */
	.actions {
		position: sticky;
		bottom: 0;
		z-index: var(--z-sticky);
		display: grid;
		gap: var(--space-5);
		margin: 0 calc(-1 * var(--gutter));
		padding: var(--space-6) var(--gutter)
			max(var(--space-11), calc(var(--safe-bottom) + var(--space-2-5)));
		background: linear-gradient(to bottom, transparent, var(--color-canvas) var(--space-6));
	}

	.actions.foot {
		padding-top: var(--space-8);
	}

	.error {
		margin: 0;
		font: var(--type-secondary);
		color: var(--color-danger);
	}

	/* The skip link and the resume link are text buttons, centred under the button. */
	.actions > :global(.btn[data-variant='ghost']) {
		justify-self: center;
	}

	.statement {
		display: grid;
		gap: var(--space-2);
		margin: 0 calc(-1 * var(--gutter));
		padding: var(--space-8) var(--gutter)
			max(var(--space-11), calc(var(--safe-bottom) + var(--space-2-5)));
	}

	.statement h2 {
		margin: 0;
		font: var(--type-statement);
		letter-spacing: var(--tracking-statement);
		color: var(--color-text);
	}

	.statement p {
		margin: 0;
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.statement :global(.btn) {
		margin-top: var(--space-8);
	}

	/*
	 * From 64 rem the step is a 480 px column centred across the window, the window its canvas:
	 * Back and Finish later at its corners, the segments short and thin, the actions in the flow
	 * (no sticky foot), and the button 260 px wide under the form. The bounded desk frame (the v2/05a
	 * amendment, an interim until 05g): the column is the window's height and anchored at its top,
	 * below the header band (the header's top, 40 px, its 44 px height, then 32 px), so the segments
	 * and the title stay put while a body loads in. The body takes the room that is left and
	 * scrolls inside the column; the actions sit under it, in the window. Every rule here is at a
	 * desk only: the phone's layout is above.
	 */
	@media (width >= 64rem) {
		.step {
			display: flex;
			flex-direction: column;
			width: 30rem;
			max-width: 100%;
			block-size: 100dvh;
			min-height: 0;
			margin: 0 auto;
			padding-top: calc(var(--space-10) + var(--safe-top) + var(--touch-target) + var(--space-8));
			padding-bottom: 3.875rem;
		}

		.top {
			position: absolute;
			inset: calc(var(--space-10) + var(--safe-top)) calc(var(--space-12) + var(--safe-right)) auto
				calc(var(--space-12) + var(--safe-left));
			padding-top: 0;
		}

		/* The body is the only part that flexes: the spacers are gone, so they cannot halve it. */
		.room {
			display: none;
		}

		.question {
			flex: none;
			padding-top: 0;
		}

		/*
		 * The room a body has, whatever its content: empty while its code loads, so the actions do
		 * not move when the editor arrives. Its scroll is the column's own; the margin and padding
		 * keep a control's focus ring (2 px, 3 px outside it) inside the body, and the column's
		 * edges where the title's are. The scroll padding makes focus bring a control in with its
		 * ring showing, not on the scrollport's edge. The gutter is reserved, so a scrollbar that
		 * appears does not narrow the editor. Its floor is a row and a half of an editor (7.5 rem, no
		 * token): in a window too short for that and the rest of the step (a short window, 200 %
		 * text), the step outgrows the window and the page scrolls, rather than the body shrinking
		 * to nothing (docs/known-issues.md).
		 */
		.body {
			flex: 1;
			min-height: 7.5rem;
			overflow-y: auto;
			overscroll-behavior: contain;
			scrollbar-gutter: stable;
			scroll-padding: var(--space-2);
			margin-inline: calc(-1 * var(--space-2));
			padding-inline: var(--space-2);
			padding-bottom: var(--space-2);
		}

		.progress {
			gap: var(--space-2);
			padding-bottom: var(--space-8);
		}

		.segment {
			max-width: none;
			height: 2px;
			border-radius: 1px;
		}

		/* Under the body, never shrunk: the body gives up the room, not the actions. */
		.actions {
			flex: none;
			position: static;
			justify-items: start;
			margin: 0;
			padding: var(--space-9) 0 0;
			background: none;
		}

		.actions.foot {
			padding-top: var(--space-9);
		}

		.error {
			width: 16.25rem;
		}

		.actions :global(.btn.block),
		.statement :global(.btn.block) {
			width: 16.25rem;
		}

		.actions > :global(.btn[data-variant='ghost']) {
			justify-self: start;
		}

		.statement {
			flex: none;
			justify-items: start;
			margin: 0;
			padding: var(--space-9) 0 0;
		}
	}
</style>
