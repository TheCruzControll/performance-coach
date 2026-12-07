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
  one (Running then Muay Thai, Where then Kit, the week's Days to Classes); the answers it sent for
  that question and the ones before it are then what the step holds as stored. On the last it
  saves as before, marks the step done and goes on (or back to the review). Every save sets what
  the body says follows from the answers first (the week's days a week, the days ticked), and a
  save that does not go through takes that back, so the draft is as the owner left it. Back on
  a question that is not the first shows the one before, with no request; the second tap of a
  double tap does not go back a question more. A refused save opens the question that holds the
  field, and closes a sub-screen that hides it. On goals Continue is disabled until a goal is
  open: each goal saves on its own, from its sheet; on Days until a day is ticked, and it says how
  many ("Six days, continue"). The skip link
  (questions.ts) skips the whole step, or once a Continue on this visit stored part of it (Where's,
  before Kit) puts the step back as it loaded and saves it; or skips the question, its own fields
  put back as stored (as they loaded, or as a Continue on this visit stored them), and on the last
  one skips the step when nothing in it was changed or stored, else saves it; or, on strength,
  gives the step's own answer "I don't know my numbers" and saves it, offered only with no lift,
  the draft as it was again if that save fails. The second tap of a double tap is not a skip of
  the question it showed. The body is told it is asked as a step (`setup`) and which question is
  shown (`question`), and lays itself out as Paper's first run draws it. `?q=` opens a question
  of the step (the review's rows open Days, Where, Running or Muay Thai by it), from the server's
  render on; it only shows it.
  Back and Finish later save a step that differs from what the server holds first, without marking
  it done (Days with no day ticked as stored), and leave even when it cannot save yet; whether they
  save is decided before the days a week are set, so a week left as it was keeps them; what they
  save is posted as a copy, the screen left as it was until the page goes. Opened from
  one of the review's rows, Back, Continue and Skip return to the review; opened at a later
  question (`?q=muay-thai`), Back on that question returns to the review too. The review's body is
  a line per answer (steps/ReviewList.svelte), and what Start coaching needs and is missing (no
  open goal, no days a week, or either named by its refusal) is its row's red line: the lede says
  how many things are left and describes the button, which says the first one's words ("Pick your
  days") and goes to it, taking the focus when Start coaching was refused. A return visit's resume
  line and its "Pick up there" link sit under the welcome's question. An editor may open
  sub-screens of its own (subscreens.svelte.ts): while one is open, Back reads the sub-screen's
  back words and closes it, and its title and lede take the question's place; another question
  closes them.

  From 64 rem the step is a 480 px column centred across the window and anchored at its top, below
  the header band, with Back and Finish later at the window's corners, the segments 2 px tall and
  the button 260 px wide, and no sticky actions. The column is the window's height (the bounded
  desk frame of the v2/05a amendment, kept by 05g: Kit's whole list, many classes or favourites are
  taller than a window): the body takes the room that is left and scrolls inside the column, and
  the actions sit under it, in the window. The page does not
  scroll at a desk, unless the window is too short for the rest of the step and the body's floor
  (7.5 rem): then the page scrolls, rather than the body shrinking to nothing (docs/known-issues.md).
-->
<script lang="ts">
	import { onMount, tick, untrack, type Component, type ComponentProps } from 'svelte';
	import { goto } from '$app/navigation';
	import type { SectionForm } from '#lib/client/section-form.svelte.ts';
	import { previousStep, STEP_INFO, type OnboardingStep } from '#lib/domain/profile/onboarding.ts';
	import type { Goal, TrainingProfile } from '#lib/domain/profile/types.ts';
	import Button from '#lib/ui/components/Button.svelte';
	import Icon from '#lib/ui/components/Icon.svelte';
	import type { SectionContext, SectionEditor } from '#lib/ui/profile/editors.ts';
	import type { SectionKey } from '#lib/ui/profile/sections.ts';
	import { provideSubScreens } from '#lib/ui/profile/subscreens.svelte.ts';
	import { fromReviewHref, stepHref, todayHref } from '../paths';
	import {
		gapsLede,
		inPlayFor,
		questionOf,
		questionsFor,
		restoreFields,
		resumeLine,
		reviewGaps,
		savedOnLeaving,
		settleDraft,
		storeAfter,
		storeOf,
		ticksUsualKit,
		type InPlay,
		type StepStore
	} from '../questions';
	import { bodyFor, loadReview } from './bodies';
	import { StepQuestions } from './questions.svelte.ts';
	import type ReviewList from './steps/ReviewList.svelte';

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
		/** Opened from one of the review's rows: Back, Continue and Skip return to the review. */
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
	const id = $props.id();

	const index = $derived(steps.indexOf(step));
	const previous = $derived(fromReview ? 'review' : previousStep(steps, step));
	const finished = (s: OnboardingStep) => completed.includes(s) || skipped.includes(s);
	/** One segment per step that applies, the review not among them (§3.3). */
	const segments = $derived(steps.filter((s) => s !== 'review'));
	/** A section saved as a whole (goals save one at a time, from their sheet). */
	const savesSection = $derived(key !== null && key !== 'goals');
	/** The sub-screens the step's editor opens: the innermost one's header takes the question's. */
	const subs = provideSubScreens();

	/** The specifics step asks running and Muay Thai each while in play or saved. */
	const inPlay: InPlay = $derived(
		inPlayFor(context?.disciplines ?? [], key === 'specifics' ? saved : null)
	);
	// `?q=` opens its question, when the step asks it: from the start, so the server renders it too,
	// and again when the URL's question changes.
	const questions = new StepQuestions(
		() => questionsFor(step, inPlay),
		untrack(() => question)
	);
	$effect.pre(() => questions.show(question));
	const shown = $derived(questions.current);
	/**
	 * Back shows the question before on a step with several, but not on its first, nor on the one
	 * the review opened (`?q=`, spec §7): there it leaves the step, to the review.
	 */
	const backInStep = $derived(!questions.first && !(fromReview && shown.id === question));
	const hasBack = $derived(Boolean(subs.top) || backInStep || previous !== null);

	let Editor = $state<SectionEditor['Editor'] | null>(null);
	let Review = $state<Component<ComponentProps<typeof ReviewList>> | null>(null);
	let form = $state<SectionForm<unknown> | null>(null);
	let failed = $state(false);
	let alert = $state<HTMLElement>();
	let actions = $state<HTMLElement>();
	let heading = $state<HTMLElement>();
	let body = $state<HTMLElement>();
	let afterSave: SectionEditor['afterSave'];
	/** What a save that stays brings up to date in the draft about what is stored (bodies.ts). */
	let afterStore: SectionEditor['stored'];
	/** What every save of the step sets in the draft first (the week's days a week: bodies.ts). */
	let settle: SectionEditor['settle'];
	/** The body's draft as it loaded (JSON): what a skip of the whole step puts back (skipStep). */
	let loaded = '';
	/**
	 * What the step holds about what is stored (questions.ts): what a skipped question's fields go
	 * back to (as loaded, then as each Continue that stays stored the questions up to its own), and
	 * what the server holds (the whole section each such Continue posted), which Back and Finish
	 * later compare the draft with.
	 */
	let store: StepStore = { asStored: '', held: '' };
	/** A question of the step has been saved on this visit (`then=stay`). */
	let stored = false;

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
	/**
	 * The button's words for the section as it stands, where the question says more than Continue
	 * (Days: "Six days, continue"), or null while it cannot go on (no day ticked). Read from what
	 * was saved until the body loads, so the words do not change as it arrives.
	 */
	const fitted = $derived(shown.buttonFor ? shown.buttonFor(section) : undefined);
	/** Continue waits for the body, on goals for an open goal, and on Days for a day ticked. */
	const blocked = $derived(!form || (key === 'goals' && !hasOpenGoal) || fitted === null);

	/**
	 * A skip link that is an answer of the step's own (strength's "I don't know my numbers"): read
	 * from what was saved until the body loads, so the link does not come or go as it arrives.
	 */
	const answer = $derived(shown.skip?.does === 'answer' ? shown.skip.answer : null);
	const skipShown = $derived(
		Boolean(shown.skip) && (!answer || (section != null && answer.offered(section)))
	);
	const answered = $derived(answer !== null && section != null && answer.given(section));

	/**
	 * On review: what Start coaching needs and is missing, from the profile as it loaded and from
	 * its refusal (§4.11). The lede counts them, and the button is the first one's way there,
	 * described by the lede: a refused Start coaching focuses it, and a screen reader then hears
	 * what is left, not only the link's name (spec §10.1, 05g).
	 */
	const gaps = $derived(key === null && profile ? reviewGaps(profile, form?.errors) : []);
	const gap = $derived(gaps[0] ?? null);

	const lede = $derived(
		resume
			? resumeLine(resume)
			: gaps.length
				? gapsLede(gaps.length)
				: shown.ledeWithGoal && hasOpenGoal
					? shown.ledeWithGoal
					: shown.ledeAnswered && answered
						? shown.ledeAnswered
						: shown.ledeUnticked && !ticksUsualKit(section)
							? shown.ledeUnticked
							: shown.lede
	);
	const label = $derived(gap?.words ?? fitted ?? shown.button ?? 'Continue');

	// A new question or sub-screen opens at its top. At a desk the body is what scrolls (the page
	// does not, so `window.scrollTo` cannot reach it), and it would keep the last one's scroll.
	$effect(() => {
		void [shown.id, subs.top?.id];
		if (body) body.scrollTop = 0;
	});

	onMount(async () => {
		try {
			const [editor, review, { SectionForm }, { warmValidation }] = await Promise.all([
				// Left out of the server build, which renders an empty body (as on Profile): while the
				// server can reach a body, SvelteKit links its CSS into the page.
				import.meta.env.SSR || key === null ? null : bodyFor(step, key),
				import.meta.env.SSR || key !== null ? null : loadReview(),
				import('#lib/client/section-form.svelte.ts'),
				import('#lib/client/profile-form.ts')
			]);
			form = editor
				? new SectionForm(editor.draft(saved, context!), editor.schema, editor.payload)
				: new SectionForm<unknown>({});
			store = storeOf(form.value);
			loaded = store.asStored;
			Editor = editor?.Editor ?? null;
			Review = review?.default ?? null;
			afterSave = editor?.afterSave;
			afterStore = editor?.stored;
			settle = editor?.settle;
			warmValidation();
		} catch {
			failed = true;
		}
	});

	/**
	 * Messages about the step as a whole (no goal yet), else the form's own. On review, what
	 * Start coaching needs is the red line of the row it belongs to instead (`gaps`).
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

	/**
	 * Another question of the step (§3.7): the sub-screens of the one before closed, the page at its
	 * top and the new question's title focused.
	 */
	async function showQuestion(move: () => void) {
		subs.reset();
		move();
		window.scrollTo({ top: 0 });
		await tick();
		heading?.focus();
	}

	/** A field marked invalid is on screen (the one a refused save's focus goes to). */
	const invalidShown = () => document.querySelector('[aria-invalid="true"]') !== null;

	/**
	 * Post the step (or its question); whether it went through. A save on a question that is not
	 * the step's last stays on the step, unless it `leaves` it (Where's skip, once Where is stored).
	 */
	async function go(action: '?/save' | '?/skip' | '?/complete', leaves = false): Promise<boolean> {
		if (!form) return false;
		// The answers a save stores as the step says them: the week's days a week, the days ticked.
		// Taken back if the save does not go through, so the draft is as the owner left it.
		const unsettle = action === '?/save' ? settleDraft(form.value, settle) : () => {};
		const sent = JSON.parse(JSON.stringify(form.value)) as unknown;
		// A question that is not the step's last is saved as it stands; the step is not done yet.
		const stay = action === '?/save' && !questions.last && !leaves;
		const asked = questions.list.slice(0, questions.list.indexOf(shown) + 1);
		const outcome = await form.submit(target(action), stay ? { then: 'stay' } : undefined, {
			validate: action === '?/save' && savesSection
		});
		if (!outcome.ok) unsettle();
		// The redirect to the next step has been followed: the device's units follow a welcome.
		if (outcome.ok && action === '?/save') afterSave?.(sent);
		if (outcome.ok && stay) {
			// What was sent is stored now, all of it: Back and Finish later compare with it. The draft
			// knows it (a heart rate stored is cleared by blanking it), and a question's skip puts
			// back what is stored, not what loaded: for the questions up to this one. A later one's
			// answers went along in the post, but it was not answered yet, so its skip still puts
			// back what it held (storeAfter).
			afterStore?.(form.value, sent);
			afterStore?.(sent, sent);
			store = storeAfter(store, sent, asked);
			stored = true;
			await showQuestion(() => questions.next());
			return true;
		}
		// A field another question of the step asks (Running's, from Muay Thai's Continue): that
		// question opens with its error (§3.8), before the form's focus reaches the field.
		const holder = outcome.ok ? null : questionOf(questions.list, Object.keys(outcome.errors));
		if (holder && holder.id !== shown.id) {
			subs.reset();
			questions.show(holder.id);
		}
		await tick();
		// Start coaching refused for something missing (a change made elsewhere since the review
		// loaded): the button now says what and goes there, and takes the focus (§4.11).
		if (!outcome.ok && gap) {
			actions?.querySelector<HTMLElement>('[data-testid="step-continue"]')?.focus();
			return false;
		}
		// A field of the question shown, under one of its sub-screens (a heart rate under Recent
		// races): the sub-screen closes, so the field's red line is there when the focus reaches it.
		if (holder && subs.top && !invalidShown()) {
			subs.reset();
			await tick();
		}
		// A message about the step as a whole (no goal yet, no connection) takes focus, as a field
		// error does: the button pressed was disabled while it posted, which dropped focus.
		if (!outcome.ok && !invalidShown()) alert?.focus();
		return outcome.ok;
	}

	/**
	 * The skip link (questions.ts): the whole step (`?/skip`), or, once a Continue on this visit
	 * stored part of it (Where's, before Kit), the step put back as it loaded and saved, so the
	 * skip keeps nothing of the visit (the gym type picked is not what is assumed); this question
	 * (`does: 'question'`), its own fields as stored (as they loaded, or as a Continue on this visit
	 * stored them: a skip of a question already stored keeps what is stored), then the next
	 * question, or on the step's last a skip of the step when nothing in it was changed or stored,
	 * else its save; or the step's own answer set in the draft and saved as the step (`does:
	 * 'answer'`), so it is stored and the step completed as by Continue. A skip whose save does not
	 * go through leaves the draft as it was: nothing unsaved reads as an answer, or is saved by a
	 * later Back.
	 */
	async function skipStep(event: MouseEvent) {
		// The second tap of a double tap (or a double click): the first one skipped, and this one
		// lands where the next question's skip now is. A question's skip makes no request, so the
		// link never goes busy to stop it.
		if (event.detail > 1) return;
		if (!form || form.busy || !shown.skip) return;
		if (shown.skip.does === 'question') {
			const fields = shown.fields;
			const before = JSON.stringify(form.value);
			restoreFields(form.value, JSON.parse(store.asStored), fields);
			if (!questions.last) return showQuestion(() => questions.next());
			const changed = JSON.stringify(form.value) !== store.asStored;
			if (!(await go(changed || stored ? '?/save' : '?/skip'))) {
				restoreFields(form.value, JSON.parse(before), fields);
			}
			return;
		}
		if (shown.skip.does === 'step' && stored) {
			const fields = questions.list.flatMap((q) => q.fields);
			const before = JSON.stringify(form.value);
			restoreFields(form.value, JSON.parse(loaded), fields);
			if (!(await go('?/save', true))) restoreFields(form.value, JSON.parse(before), fields);
			return;
		}
		const undo = answer?.give(form.value);
		if (!(await go(answer ? '?/save' : '?/skip'))) undo?.();
	}

	/**
	 * Back inside a step (a sub-screen's, or a question's to the one before), once a tap. The second
	 * tap of a double tap (or a double click) lands where the first one's Back still is, now the
	 * Back of the question before: it would go back a question more, skipping the one the first tap
	 * showed. Back makes no request, so it never goes busy to stop it. `detail` counts a mouse's
	 * clicks (e2e: a double click); whether a phone's quick second tap counts as one is not proven.
	 */
	function backTap(event: MouseEvent, back: () => unknown) {
		if (event.detail > 1) return;
		void back();
	}

	/**
	 * Back and Finish later: a step that differs from what the server holds saves first, as an
	 * edit (the step is not marked done), a question that cannot go on as it stands (Days with no
	 * day ticked) as stored (savedOnLeaving). A half-filled step that cannot save yet leaves all
	 * the same, quietly: its errors neither show nor take focus on the way out. Unchanged, the link
	 * simply goes. Whether it saves is decided on the draft as the owner left it, and only then
	 * does the step settle what it sends, as every save does: a week left as it was keeps a days a
	 * week Profile set below the days ticked, where a Continue, which always saves, stores the days
	 * ticked (spec Q2). What it saves is a copy, posted as it is: the screen keeps the draft as the
	 * owner left it until the page goes. Opened from the review, Back's save redirects to the review
	 * (its link's href), not the step before.
	 */
	async function leave(event: MouseEvent, then: 'back' | 'later', href: string) {
		// The second tap of a double tap (or a double click): the first one went, or was Back on a
		// step's second question, which showed its first and put this link under the finger. It
		// leaves nothing (backTap).
		if (event.detail > 1) {
			event.preventDefault();
			return;
		}
		const newTab = event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey;
		if (!form || !savesSection || newTab) return;
		const saving = savedOnLeaving(form.value, questions.list, store);
		if (saving === null) return;
		event.preventDefault();
		if (form.busy) return;
		// The copy is posted, not put on screen: the draft shown stays as the owner left it while
		// the save is on its way (Days with no day ticked does not show the stored days again).
		settle?.(saving);
		const sent = JSON.parse(JSON.stringify(saving)) as unknown;
		const outcome = await form.submit(target('?/save'), { then }, { quiet: true, value: saving });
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
			<button
				type="button"
				class="back-link"
				onclick={(event) => backTap(event, () => subs.close())}
				data-testid="sub-back"
			>
				<Icon name="chevron-left" size={16} />{subs.top.back}
			</button>
		{:else if backInStep}
			<button
				type="button"
				class="back-link"
				onclick={(event) => backTap(event, () => showQuestion(() => questions.previous()))}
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
				<p class="lede" id="{id}-lede" data-testid={resume ? 'resume-line' : undefined}>
					{lede}
				</p>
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
					question={shown.id}
					setup
				/>
			{:else if Review && form && profile}
				<Review {profile} {steps} {gaps} />
			{:else}
				<span class="visually-hidden">Loading {shown.title}…</span>
			{/if}
		</div>

		<!-- The foot layout has its room above the question alone (one room, §3.2). -->
		{#if shown.layout !== 'foot'}<div class="room"></div>{/if}

		<div class="actions" class:foot={shown.layout !== 'top'} bind:this={actions}>
			{#if messages.length}
				<p class="error" role="alert" tabindex="-1" bind:this={alert} data-testid="step-error">
					{messages.join(' ')}
				</p>
			{/if}
			<!-- On review with something missing, a link to the first gap: it needs no body loaded,
			     and the lede, which says how many things are left, describes it. -->
			<Button
				size="lg"
				block
				loading={form?.busy}
				disabled={gap ? false : blocked}
				href={gap ? fromReviewHref(gap.step, gap.question) : undefined}
				aria-describedby={gap ? `${id}-lede` : undefined}
				onclick={gap ? undefined : () => go(key === null ? '?/complete' : '?/save')}
				data-testid="step-continue">{label}</Button
			>
			{#if shown.skip && skipShown}
				<!-- The whole step's skip, the question's (`does: 'question'`), or strength's answer
				     (`does: 'answer'`). -->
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
		/* Paper breaks a title where its line ends, not into balanced halves (base.css balances). */
		text-wrap: wrap;
	}

	.title:focus {
		outline: none;
	}

	.lede {
		margin: var(--space-2) 0 0;
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	/* A container, so a body lays out by the room it has. */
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
	 * line (Change, drawn 22 px tall, its hit area larger: steps/NameStep.svelte). The other questions sit at the top, where a body
	 * arriving under them moves nothing above it; at a desk the body has its room either way.
	 */
	@media (width < 64rem) {
		.step.foot .body {
			min-height: calc(var(--space-7) + 3.5rem + var(--space-4) + 1.375rem);
		}

		.step.foot .body.with-lede {
			min-height: calc(var(--space-6) + 3.5rem + var(--space-4) + 1.375rem);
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
	 * amendment, kept by 05g): the column is the window's height and anchored at its top,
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
			align-items: flex-start;
			min-height: 0;
			padding-top: 0;
		}

		/*
		 * Paper's links are 22 px lines, their top at 40 px (text centred at 52); the 44 px hit area
		 * is the ::after, reaching 11 px above and below the line.
		 */
		.back-link,
		.later {
			position: relative;
			min-height: 1.375rem;
		}

		.back-link::after,
		.later::after {
			content: '';
			position: absolute;
			inset: calc((1.375rem - var(--touch-target)) / 2) 0;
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
