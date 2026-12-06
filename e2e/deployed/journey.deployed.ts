/**
 * The owner's golden path on a new deployment, signed in, through the browser alone: what the owner
 * could do by hand on a preview whose database is empty (docs/testing.md, "Deployed runs"). It is
 * the one signed-in spec a deployment runs, so it uses nothing a deployment lacks: no SQL, no
 * test-only route, no request the page itself does not send (./support.ts). Every check is what
 * the screen shows, against what the test entered: the names, the sets, their totals.
 *
 * 1. Owner setup from /setup?token=<E2E_SETUP_TOKEN> with a virtual authenticator: the passkey is
 *    made for the target's own host, ten recovery codes are shown, and the owner lands on Today,
 *    signed in under the name given.
 * 2. Onboarding to the end with two goals of different disciplines (strength, a half marathon).
 * 3. Build my program from Today: Train's week 1 holds the sessions the preview showed.
 * 4. A strength session, every set of one exercise logged and finished: History shows each set,
 *    the volume and the session RPE. Then a second one logged and finished offline: the sync
 *    status counts the sets waiting, and back online it reads Synced; History keeps it after a
 *    reload, beside the first.
 * 5. The coach (the default mock: no test route picks its script): a greeting answered in full,
 *    kept after a reload; then "Move my <session> to <day>", a proposal the mock's move script
 *    drafts from the owner's words, accepted as version 2, and Train shows the session on that day.
 * 6. Sign out, sign back in with the same passkey: Today shows the same day, and History both
 *    workouts.
 *
 * It assumes only that no owner exists yet: everything it reads it made. It runs in the
 * `deployed-journey` project (e2e/projects.ts): against a deployment with E2E_BASE_URL and
 * E2E_SETUP_TOKEN, and locally as its control with E2E_DEPLOYED_LOCAL=1 E2E_DEPLOYED_JOURNEY=1
 * E2E_TLS=1. Video, trace and each step's screen are kept either way. The trace holds every request
 * as sent, the setup URL with its token and a deployment's bypass header among them: keep it to
 * yourself.
 */
import { test } from '@playwright/test';
import { DEPLOYED_JOURNEY_TAG } from '../projects';
import {
	addGoal,
	addVirtualAuthenticator,
	answerWeek,
	deviceToday,
	expect,
	expectDetail,
	expectReview,
	finishWorkout,
	gotoHydrated,
	historyAfterDone,
	keepBrowserErrors,
	literal,
	loggableExercise,
	logEverySet,
	moveOn,
	openSession,
	openTab,
	plannedExercises,
	restDays,
	sessionLines,
	setLevel,
	shoot,
	startWorkout,
	stepReady,
	syncPill,
	weekdayName,
	withoutPasskeyAutofill,
	type LoggedSet,
	type SessionLine
} from './support';

test.use({ actionTimeout: 20_000, navigationTimeout: 45_000, video: 'on', trace: 'on' });

/** Onboarding, a build, two workouts and two coach turns over a deployment's round trips. */
test.describe.configure({ timeout: 900_000 });

const OWNER = 'Journey Owner';
const CALLED = 'Jo';
const STRENGTH_GOAL = 'Stronger squat and deadlift';
const RACE = 'Spring half marathon';
const GREETING = 'Hello coach';
/**
 * The default mock's greeting (provider/mock-scripts/general.ts), word for word, as its one block
 * shows it: a note, so with no kind word in front (v2/19b).
 */
const GREETED = new RegExp(
	`^\\s*${literal(
		'Hi, I’m your coach. Ask me about today’s session, your program or how a lift is going, and I’ll answer from what you’ve logged.'
	)}\\s*$`
);

/** An ISO date `days` from now (a race date: a day either way changes nothing). */
const daysFromNow = (days: number) =>
	new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

/** A strength session of week 1, found by opening its line: its exercises, as its page lists them. */
interface Strength {
	line: SessionLine;
	exercises: Awaited<ReturnType<typeof plannedExercises>>;
}

/** What the owner asks the coach to move a session: the mock's move script matches these words. */
const moveAsk = (title: string, day: string) => `Move my ${title} to ${weekdayName(day)}`;

/**
 * A planned session the mock's move script (mock-scripts/programming-proposals.ts) picks when the
 * owner names it: the script scores each planned session of the week by the words of its title
 * longer than three letters that the message contains, and takes the first with the top score.
 */
function movable(lines: SessionLine[], day: string): SessionLine | undefined {
	const planned = lines.filter((line) => line.status === 'planned');
	return planned.find((line, i) => {
		const said = moveAsk(line.title, day).toLowerCase();
		const score = (title: string) =>
			title
				.toLowerCase()
				.split(/[^a-z]+/)
				.filter((word) => word.length > 3 && said.includes(word)).length;
		const mine = score(line.title);
		const beats = (other: SessionLine, j: number) =>
			j === i || (j < i ? score(other.title) < mine : score(other.title) <= mine);
		return mine > 0 && planned.every(beats);
	});
}

test(
	'the owner sets up, onboards, builds, logs online and offline, asks the coach and signs back in',
	{ tag: DEPLOYED_JOURNEY_TAG },
	async ({ page, context, baseURL, browserName }, testInfo) => {
		test.skip(browserName !== 'chromium', 'the virtual authenticator is a Chromium (CDP) feature');
		const token = process.env.E2E_SETUP_TOKEN;
		expect(token, 'E2E_SETUP_TOKEN: the token whose hash the target holds').toBeTruthy();
		const host = new URL(baseURL!).hostname;
		keepBrowserErrors(page, testInfo);
		await withoutPasskeyAutofill(context);
		const authenticator = await addVirtualAuthenticator(page);

		await test.step('1. owner setup: a passkey for this host, the codes, and Today signed in', async () => {
			await gotoHydrated(page, `/setup?token=${encodeURIComponent(token!)}`);
			await expect(page.getByRole('heading', { level: 1, name: 'Make it yours' })).toBeVisible();
			expect(await authenticator.credentials(), 'no passkey before setup').toEqual([]);
			await page.getByTestId('owner-name').fill(OWNER);
			await page.getByTestId('create-passkey').click();
			await expect(page.getByTestId('setup-codes')).toBeVisible();
			await expect(page.getByTestId('recovery-code')).toHaveCount(10);
			const passkeys = await authenticator.credentials();
			expect(passkeys, 'one passkey, for the target’s own host').toHaveLength(1);
			expect(passkeys[0]).toMatchObject({ rpId: host, isResidentCredential: true });
			await shoot(page, testInfo, '1-recovery-codes');
			await page.getByTestId('setup-done').click();
			await expect(page).toHaveURL(/\/today$/);
			await expect(page.getByTestId('today-setup')).toBeVisible();
			await shoot(page, testInfo, '1-today-signed-in');

			// Signed in as the owner just named, with the one passkey just made.
			await page.getByTestId('today-avatar').click();
			await expect(page.getByRole('heading', { level: 1, name: 'Profile' })).toBeVisible();
			await expect(page.getByTestId('owner-name')).toHaveText(OWNER);
			await expect(page.getByTestId('security-link')).toContainText('1 passkey');
			await page.getByTestId('back-to-today').click();
			await expect(page).toHaveURL(/\/today$/);
		});

		await test.step('2. onboarding to the end: a strength goal and a half marathon', async () => {
			await page.getByTestId('today-setup').getByTestId('today-setup-continue').click();
			await expect(page).toHaveURL(/\/onboarding(\/welcome)?$/);
			await stepReady(page, 'welcome');
			await page.getByRole('textbox', { name: 'What’s your name?' }).fill(CALLED);
			// Kilograms and kilometres: picked already, a tap on them closes the units sheet.
			await page.getByTestId('units-change').click();
			const unitsSheet = page.getByTestId('units-sheet');
			const metric = unitsSheet.getByRole('radio', {
				name: 'Kilograms and kilometres',
				exact: true
			});
			await expect(metric).toBeChecked();
			await metric.click();
			await expect(unitsSheet).toBeHidden();
			await moveOn(page, 'continue', 'goals');

			await addGoal(page, {
				title: STRENGTH_GOAL,
				discipline: 'Strength',
				focus: 'Squat and deadlift',
				measure: 'Top sets at RPE 8 go up'
			});
			await addGoal(page, {
				title: RACE,
				discipline: 'Half / marathon',
				event: 'Half marathon',
				date: daysFromNow(7 * 16)
			});
			const goals = page.getByTestId('goal-row');
			await expect(goals).toHaveCount(2);
			await expect(goals.first()).toContainText(STRENGTH_GOAL);
			await expect(goals.last()).toContainText(RACE);
			await shoot(page, testInfo, '2-goals');
			await moveOn(page, 'continue', 'experience');

			const entries = page.getByTestId('experience-entry');
			await expect(entries).toHaveCount(2);
			for (const entry of await entries.all()) await setLevel(page, entry, 'Novice');
			await moveOn(page, 'continue', 'strength');

			// Every 1RM blank: week 1 finds them. The skip link is that answer ("I don't know my
			// numbers"), stored with the step completed.
			await moveOn(page, 'skip', 'specifics');
			// Injuries has no skip link: with none told, its Continue stores none.
			for (const [step, to, button] of [
				['specifics', 'equipment', 'skip'],
				['equipment', 'injuries', 'skip'],
				['injuries', 'exercises', 'continue'],
				['exercises', 'schedule', 'skip']
			] as const) {
				await expect(page.locator(`.step[data-step="${step}"]`)).toBeVisible();
				await moveOn(page, button, to);
			}

			// The week, a question at a time: four days (the days a week are the days ticked), the
			// suggested session length, mornings, and no class. Four days a week, as before the week
			// asked its own questions: week 1 then plans two strength sessions and two runs, with
			// rest days between to move one to (step 4 logs exactly two). Six would plan three.
			await answerWeek(page, {
				days: ['Monday', 'Tuesday', 'Thursday', 'Saturday'],
				times: ['Morning']
			});
			await moveOn(page, 'continue', 'body');
			await moveOn(page, 'skip', 'review');

			// The review, a line per answer: the goals in order, Training in the catalogue's order
			// (the services sort experience into it), the four days at the suggested hour, every 1RM
			// blank; running, where, the exercises and body skipped, no injury told. No Muay Thai is
			// in play, so Not told names running alone.
			await expectReview(page, [
				['goals', `Goals ${STRENGTH_GOAL}, then ${RACE}`],
				['experience', 'Training Strength, Half / marathon'],
				['schedule', 'Week Four days, about an hour'],
				['welcome', `Name ${CALLED} · kg, km`],
				['strength', 'Lifts Week one finds them'],
				['not-told', 'Not told Running, where you train, injuries, favourites, body weight']
			]);
			await shoot(page, testInfo, '2-review');
			await page.getByTestId('step-continue').click();
			await expect(page).toHaveURL(/\/today$/);
			await expect(page.getByTestId('today-build')).toBeVisible();
		});

		let week: SessionLine[] = [];
		await test.step('3. Build my program: Train’s week 1 holds the sessions the preview showed', async () => {
			await page.getByTestId('today-build-cta').click();
			await expect(page.getByTestId('build-preview-ready')).toBeVisible({ timeout: 60_000 });
			const previewed = await page.getByTestId('build-session').locator('.title').allTextContents();
			expect(previewed.length, 'week 1 plans sessions').toBeGreaterThanOrEqual(2);
			await shoot(page, testInfo, '3-preview');
			await page.getByTestId('build-start').click();
			await expect(page).toHaveURL(/\/train$/);
			await expect(page.getByTestId('program-position')).toContainText('Week 1 of');
			await expect(page.getByTestId('session-card').locator('.title')).toHaveText(
				previewed.map((title) => title.trim())
			);
			week = await sessionLines(page);
			expect(week.map((line) => line.status)).toEqual(week.map(() => 'planned'));
			await shoot(page, testInfo, '3-train-week-1');
		});

		// Week 1's strength sessions, each found by opening its line, as the owner would look.
		const strength: Strength[] = [];
		await test.step('4. Train: the strength sessions of week 1, from their pages', async () => {
			for (const line of week) {
				await openSession(page, line);
				const exercises = await plannedExercises(page);
				if (exercises.length > 0) strength.push({ line, exercises });
				await page.getByTestId('back-to-train').click();
				await expect(page).toHaveURL(/\/train$/);
			}
			expect(
				strength.map((s) => s.line.title),
				'week 1 holds two strength sessions: one logged online, one offline'
			).toHaveLength(2);
		});

		const first = strength[0]!;
		const second = strength[1]!;
		// Each set's effort on its rest: Finish stores their average as the session RPE (v2/10g).
		const sessionRpe = { online: 7, offline: 6 };
		let onlineSets: LoggedSet[] = [];
		let onlineExercise = '';
		await test.step(`4. ${first.line.title}: every set of one exercise, finished, in History`, async () => {
			await openSession(page, first.line);
			await startWorkout(page);
			onlineExercise = await loggableExercise(page, first.exercises);
			onlineSets = await logEverySet(page, {
				kg: (i) => 40 + 5 * i,
				reps: () => 8,
				effort: sessionRpe.online
			});
			await shoot(page, testInfo, '4-online-logged');
			await finishWorkout(page);
			await historyAfterDone(page);
			await expectDetail(page, {
				title: first.line.title,
				exercise: onlineExercise,
				sets: onlineSets,
				sessionRpe: sessionRpe.online
			});
			await shoot(page, testInfo, '4-online-history');
		});

		let offlineSets: LoggedSet[] = [];
		let offlineExercise = '';
		await test.step(`4. ${second.line.title}: logged offline, synced back online, in History after a reload`, async () => {
			await openTab(page, 'Train');
			await openSession(page, second.line);
			await startWorkout(page);
			// The service worker serves the workout's code while the network is gone.
			await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
				timeout: 30_000
			});
			offlineExercise = await loggableExercise(page, second.exercises);
			const started = 'the workout’s start has reached the server';
			await expect(syncPill(page), started).toHaveText('Saved', { timeout: 30_000 });

			await context.setOffline(true);
			await page.waitForFunction(() => !navigator.onLine, null, { timeout: 10_000 });
			offlineSets = await logEverySet(page, {
				kg: (i) => 30 + 5 * i,
				reps: () => 10,
				effort: sessionRpe.offline
			});
			await expect(syncPill(page)).toHaveText(`Offline · ${offlineSets.length * 2} pending`);
			await shoot(page, testInfo, '4-offline-logged');
			await finishWorkout(page);
			const summary = page.getByTestId('workout-summary');
			const saved = summary.getByTestId('summary-saved-here');
			await expect(saved).toContainText(`${second.line.title} · saved on this device`);
			await expect(saved).toContainText('It’ll reach your history when you’re back online.');
			await expect(summary.getByTestId('view-in-history')).toHaveCount(0);
			await shoot(page, testInfo, '4-offline-finished');

			await context.setOffline(false);
			await expect(summary.getByTestId('summary-synced')).toContainText(second.line.title, {
				timeout: 30_000
			});
			await shoot(page, testInfo, '4-offline-synced');
			await summary.getByTestId('view-in-history').click();
			await expect(page).toHaveURL(/\/progress\/workouts\/[^/]+$/);
			await page.reload();
			await expectDetail(page, {
				title: second.line.title,
				exercise: offlineExercise,
				sets: offlineSets,
				sessionRpe: sessionRpe.offline
			});
			await page.getByTestId('back-to-list').click();
			const rows = page.getByTestId('workout-row');
			await expect(rows).toHaveCount(2);
			await expect(rows.filter({ hasText: first.line.title })).toContainText(
				`${onlineSets.length} sets`
			);
			await expect(rows.filter({ hasText: second.line.title })).toContainText(
				`${offlineSets.length} sets`
			);
			await shoot(page, testInfo, '4-history-list');
		});

		await test.step('5. the coach (default mock): a greeting answered in full, kept after a reload', async () => {
			await openTab(page, 'Coach');
			await expect(page.getByTestId('mock-badge')).toContainText('Practice coach');
			const composer = page.getByRole('form', { name: 'Message your coach' });
			await composer.getByRole('textbox', { name: 'Message' }).fill(GREETING);
			await composer.getByRole('button', { name: 'Send' }).click();
			await expect(page).toHaveURL(/\/coach\/[0-9a-f-]{36}$/);
			await expect(page.getByTestId('owner-message')).toHaveText(new RegExp(GREETING));
			const answer = page.getByTestId('live-answer').last();
			await expect(composer.getByRole('button', { name: 'Send' })).toBeVisible({ timeout: 60_000 });
			await expect(answer).not.toHaveAttribute('aria-busy', 'true');
			await expect(answer.getByTestId('answer-block')).toHaveText([GREETED]);
			await expect(answer.getByTestId('answer-announcer').locator('p').last()).toHaveText(
				'Answer complete'
			);
			await shoot(page, testInfo, '5-coach-answer');

			await page.reload();
			await expect(page.getByTestId('owner-message')).toHaveText(new RegExp(GREETING));
			await expect(page.getByTestId('coach-message').getByTestId('answer-block')).toHaveText([
				GREETED
			]);
		});

		await test.step('5. the coach proposes a move from the owner’s words; accepted, Train shows it', async () => {
			await openTab(page, 'Train');
			await expect(page.getByTestId('program-position')).toContainText('Week 1 of');
			const lines = await sessionLines(page);
			const today = await deviceToday(page);
			const to = (await restDays(page)).find((day) => day >= today);
			expect(to, 'a rest day of week 1, today or later, to move a session to').toBeDefined();
			const moving = movable(lines, to!);
			expect(moving, 'a planned session the mock’s move script picks by its title').toBeDefined();
			const ask = moveAsk(moving!.title, to!);

			await openTab(page, 'Coach');
			const composer = page.getByRole('form', { name: 'Message your coach' });
			await composer.getByRole('textbox', { name: 'Message' }).fill(ask);
			await composer.getByRole('button', { name: 'Send' }).click();
			await expect(composer.getByRole('button', { name: 'Send' })).toBeVisible({ timeout: 60_000 });
			const card = page.getByTestId('proposal-card').last();
			await expect(card).toBeVisible({ timeout: 30_000 });
			await expect(card.getByRole('heading', { level: 3 })).toHaveText('Move a session');
			await shoot(page, testInfo, '5-proposal');
			await card.getByRole('button', { name: 'Accept' }).click();
			await expect(card.getByTestId('proposal-state')).toContainText('Applied as version 2', {
				timeout: 30_000
			});
			await shoot(page, testInfo, '5-proposal-applied');

			await openTab(page, 'Train');
			await expect(page.getByTestId('program-position')).toContainText('Week 1 of');
			// The moved session is on its new day; every other line is where it was.
			const where = (all: SessionLine[]) =>
				all
					.map(({ href, title, date }) => ({ href, title, date }))
					.sort((a, b) => a.href.localeCompare(b.href));
			expect(where(await sessionLines(page))).toEqual(
				where(lines.map((line) => (line.href === moving!.href ? { ...line, date: to! } : line)))
			);
			await shoot(page, testInfo, '5-train-moved');
		});

		await test.step('6. sign out, back in with the same passkey: Today and History as they were', async () => {
			await openTab(page, 'Today');
			const day = page.getByTestId('today-day');
			await expect(day).toBeVisible();
			const shown = (await day.innerText()).trim();
			const [before] = await authenticator.credentials();

			await page.getByTestId('today-avatar').click();
			await page.getByTestId('security-link').click();
			await expect(page).toHaveURL(/\/profile\/security$/);
			await page.getByTestId('sign-out').click();
			await expect(page).toHaveURL(/\/\?signedOut=1$/);
			await expect(page.getByTestId('signed-out-notice')).toBeVisible();
			await page.waitForLoadState('networkidle');
			await shoot(page, testInfo, '6-signed-out');

			await page.getByTestId('passkey-signin').click();
			await expect(page).toHaveURL(/\/today$/);
			const [after] = await authenticator.credentials();
			expect(after!.credentialId, 'the passkey setup made').toBe(before!.credentialId);
			expect(after!.signCount, 'it signed in again').toBeGreaterThan(before!.signCount);
			await expect(page.getByTestId('today-day')).toHaveText(shown, { useInnerText: true });
			await shoot(page, testInfo, '6-today-again');

			await openTab(page, 'Progress');
			await page.getByTestId('workout-history-row').click();
			await expect(page).toHaveURL(/\/progress\/workouts$/);
			const rows = page.getByTestId('workout-row');
			await expect(rows).toHaveCount(2);
			await expect(rows.filter({ hasText: first.line.title })).toContainText(
				`${onlineSets.length} sets`
			);
			await expect(rows.filter({ hasText: second.line.title })).toContainText(
				`${offlineSets.length} sets`
			);
			await shoot(page, testInfo, '6-history');
		});
	}
);
