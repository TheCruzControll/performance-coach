# Known issues

Open problems, stale docs and claims nobody has verified. Add an entry when you find one, and
delete it in the change that fixes it. Each entry says what is wrong, how it was found, and what
would close it.

Last reviewed: 2026-12-04, against `main` at the merge of #663.

## Product limits

- **COROS parsers for VO2max, race predictions, training load and recovery rest on assumed
  shapes (ADR 0022).** The owner's watch is new, so COROS had not estimated them when the answers
  were captured (2026-12-07). Their fixtures are named `*.assumed*` in `tests/fixtures/coros/`.
  A line no parser knows is stored in the snapshot's `parse_warnings`, not dropped silently.
  Closed by: rerunning `node scripts/coros-capture.ts` once COROS shows those figures, and
  replacing the assumed fixtures with the captured ones.
- **COROS runs are not imported yet, and the coach cannot list COROS activities (ADR 0022).**
  The account had no recorded activity to capture, so the shape of `querySportRecords` and
  `getActivityDetail` is unknown. Closed by: a capture after the first recorded run, then S5
  and `list_coros_activities` in `plan/coros-fitness-sync.md`.
- **Runna's plan is out of reach.** Runna has no public API. Only what COROS records, the runs
  themselves, reaches the app. Closed by: nothing on our side.

- **A coach set or run cited on its own never links.** A workout is named by its client id in every
  source and link (`docs/decisions.md`), but a `set` ref the coach's history tools hand out, and a
  `run` ref, carry no `workoutId`, so `sourceAction` gives them no link; only a `workout` ref, and
  a pain report (which carries the workout's id), open History. Weekly review snapshots stored
  before this change hold the workouts' row ids in their refs; nothing renders those refs today, so
  they are left as stored. Coach answers stored before it keep their workout citations by row id,
  which still open 'Nothing here', and a conversation segment open at the deploy keeps its frozen
  memory preamble (recent days by row id) until it rolls over; bumping the prompt version would roll
  every thread over on its next turn (owner's call). Closed by: the tools adding each set's workout
  client id to its ref.
- **v2/16e's Fix rests on defaults the owner has not confirmed (spec Q1 to Q4).** Paper draws Fix on
  every past session, leading to the workout's own editing and swapping sheets. The app builds one
  correction, 'Change a set I logged wrong', on a strength session with a performed set: a run and
  a class offer none (Q3), 'I did a different exercise' is not built because no service moves
  logged sets to another exercise (Q2), a skipped set cannot be fixed (logging it would be a new
  set), and nothing is deleted from History, a set or a session (Q4). The correction is a form
  action over `editSet`, owner only and audited, so it needs a connection and does not go through
  the offline outbox; where the set was changed elsewhere meanwhile, the last save wins. Two rows
  of `docs/decisions.md` hold these. Closed by: the owner's answer, or new rows in
  `FixSheet.svelte` over a service for each.
- **Body weight's open questions rest on defaults the owner has not confirmed (`v2/18`, spec 11.1
  Q1 to Q14).** Built through `v2/18a` to `v2/18f`, each closing on the owner's answer:
  - Q1: the phase question says `If you switch, your next plan is built for a cut.`, not Paper's
    promise of a changed plan to accept: setting the phase sends nothing and a goal changes
    nothing else. A re-plan on a phase change would be its own row.
  - Q2: `Switch to a cut?` / `Switch to a bulk?`, not Paper's "slow cut" (the app's phases name no
    speed).
  - Q3: milestones are worked out, not typed in; each is a row under How. `?/editMilestones` stays,
    unused, for a screen if the owner wants one.
  - Q4: the pace word is under 0.25 % of the trend a week `slowly`, under 0.75 % `steadily`, else
    `quickly`, on the 28-day rate.
  - Q5: no period control on a phone's weight screen; the view reads the URL's period, which the
    home (or a desk's list line) changes.
  - Q6: no weight card on Today; Today's `?/logWeight` stays, unused.
  - Q7: What next opens the goal sheet at today's trend and twelve weeks on.
  - Q8: `Clear the goal`, a text link under Save goal when a goal is set (Paper draws no way to end
    one).
  - Q9: deleting a weigh-in asks once in the same sheet.
  - Q10: the goal's line is `--chart-muted`, not Paper's `#55555C` (2.68:1, under 3:1).
  - Q11: Weigh-ins at a desk is one readable column with its back link (no Paper frame).
  - Q12: Weigh-ins shows three months, then three more per Show older (Paper shows two).
  - Q13: How it's worked out stays on the weight screen (Paper draws none).
  - Q14: a body weight is one decimal everywhere it shows, the home's row included.
- **Where the `v2/18` queue row and the design disagree (spec 11.4, C1 to C4).** Each closes on the
  owner's answer: C1, the row was sized M and became six pull requests (`v2/18a` to `v2/18f`); C2,
  "recent entries … as sheets" became a page, Weigh-ins (`/progress/weight`), as Paper draws it; C3,
  the weight screens of PR 582 and PR 583 are the trend and goal maths, and the screens are new;
  C4, the weight decisions met Paper three times: editable milestones (Q3), a log card on Today
  (Q6), and a goal that changes nothing else against Paper's promised plan (Q1).
- **A set fixed in History does not reach this device's copy of a workout it finished.** Finished's
  completed state and the device's record of the workout (IndexedDB) keep the numbers as logged
  until the record is purged; History and every other screen read the corrected set from the
  server. Closed by: the finished workout's record being refreshed from the server after a fix
  (the sync files are not touched by `v2/16e`; that is a change under `verify-workout-sync`).
- **v2/17b's defaults the owner has not confirmed change when a review is written and what the list
  offers (spec Q1, Q2, Q11).** A review is written by the first load of Reviews that finds it due
  (Progress's home writes it too since `v2/17h`; Today still only reads, so Today's 'Review ready'
  line and a finished block's day lead to the list, the action or Progress first); a daily job would
  write it before any visit. A week never reviewed stays a row 'Not reviewed' that writes when tapped, up to eight, and
  an owner with no review at all is offered none. 'Ready' is Progress's 'One to read', so no review
  is ever marked read. The refusal ('Not ready', with the date) is reachable only by a race or a
  form posted without JavaScript, since the list offers no week that is not reviewable yet; the
  e2e spec fakes its answer. A block's review in the pane is v2/17f's and a weekly review's is
  v2/17c's, v2/17d's and v2/17e's. A load writes at
  most one week, the one `reviewableWeek` offers (spec 3.1), so when this week is done early (a
  Sunday after the last session) the load writes this week's review and the block's, and last week,
  if it was never opened, is a 'Not reviewed' row on that load and is written by the next one (or
  by a tap), so the same row reads as a write row and then as a review. Owner question: should one load write every due, covered week (last week too)? The
  default is one. Closed by: the owner's answer, or a change to the rules in
  `review-prompt.server.ts` and `load.ts`.
- **v2/17d's defaults the owner has not confirmed shape a weekly review's pages (spec Q6, Q7).** No
  chart is drawn on a weekly review: the diverging RPE bars and the hard-sets range bars are gone,
  and their numbers are a table under 'See the numbers' on the section's page (Q6, where the old
  review drew the charts). Each line of the week in detail opens its section's page (Q7, where
  Paper's lines lead nowhere). A baseline week's Trends line says 'Baseline established' so its note
  has a page, where spec 4.5 leaves the line out when there is no trend. Closed by: the owner's
  answers, or each default confirmed when `v2/17` merges its last sub-row.
- **v2/17f's defaults the owner has not confirmed shape a block review's pages (spec 9.3 to 9.6,
  Q6, Q7).** No chart is drawn on a block review either: the strength and running lines and the
  hard-sets bars are gone, and their numbers are a table under 'See the numbers' on each section's
  page, one under each lift's own title when there are several (Q6). Each line of the block in
  detail opens its page (Q7). Where the spec gives the shape and not every sentence the builder
  chose the words: Sessions adds 'in Base' to the week's ('22 of 24 sessions done in Base', 'Nothing
  planned or done in Base'); Goals says 'Your goal is on course' or 'is not on course yet' for one
  goal and counts 'Two of your three goals are on course' for more (a goal that spans two areas,
  strength and running, is one goal, 'on course' only when every area is, 'behind' when any is low
  or watch, else 'too soon'); Exercises says 'Both lifts stay for Build' for two;
  and a lift's head shows what it changed by, not where it began. Closed by: the owner's answers, or
  each default confirmed when `v2/17` merges its last sub-row.
- **v2/17g's defaults the owner has not confirmed shape the next block's Start and its page (spec Q8,
  Q9, Q10).** With one start on offer the amber starts it, and with two it opens a sheet whose row
  starts that block (Q8; Paper draws a sheet with no button). The start and the easier week stay
  two choices, the start in its sheet and the easier week on What changes with its own (Q9; Paper
  merges them as 'This Monday / After an easier week', which would drop skipping the easier week
  and next Monday's start). What changes is the significant changes as rows that open their why,
  the head's targets as rows, and the starting loads (each with its reason under it) and week 1
  behind two disclosures (Q10). Where the spec gives the shape and not every sentence the builder
  chose the words: a swap kept anyway says 'Stays, your pick', the lead under the exercises ends
  'Tap it to keep it anyway' ('Tap one to…' for several), the easier week's sheet reads 'Week 4, as
  planned', 'Move it to week 1' and 'Skip it', and the start sheet's note 'Your plan gets a new
  version. Earlier versions stay in History.' The start sheet's rows read 'Today, 18 November' and
  'Next Monday, 23 November' (`startWords`). Closed by: the owner's
  answers, or each default confirmed when `v2/17` merges its last sub-row.
- **v2/17h's default the owner has not confirmed: a finished block's review is the whole screen once
  per device (spec Q12).** The `pc-review-seen` cookie holds the block's lineage for 60 days (written by `setDeviceCookie`, `auth/http.ts`), set by
  Later and by opening the review (the reviews load sets it when it shows the newest block's review), so
  another browser, or one that blocks the cookie, sees the screen again until the review is opened
  there; a per-owner 'read' would need a column. A weekly review gets no full screen. Later returns to
  the home over the period it was shown on, which the spec's plain `/progress` does not. Closed by:
  the owner's answer, or the default confirmed when `v2/17` merges its last sub-row.
- **The easier week's sheet offers 'Skip it' for a deload the rules place in the block's first week,
  and the planner keeps that deload (found at `v2/17g`, and on `main` too).** `deloadChoices` in
  `next-cycle-data.ts` offers `none` for a `first` placement, but `placedDeload`
  (`src/lib/domain/programming/review/directives.ts`) keeps a first-week deload whatever the owner
  chose, so the row reads 'Skipped' and Start posts `deload=none` while the planned block still
  opens with the easier week. A last-week deload is skipped as the row says (`next-cycle.serial`,
  'skipped: …'). Closed by: not offering 'Skip it' for a first-week placement, or the planner
  honouring it.
- **The picks for the next block live in the URL only.** A tap that keeps an exercise or moves the
  easier week replaces the page's history entry (spec v2/17 9.6 and 9.8), so the browser's Back
  goes to the entries behind it, which do not hold the pick; the in-app way back carries it. The
  review says what Start will post in a line above it ('Keeping Bench press · Easier week: Skipped',
  `pickWords`), so a pick Back dropped is seen before Start posts. Closed by: the owner asking for
  the picks to survive Back (kept per review in `sessionStorage`).
- **The Exercises page says an exercise stays that the next block's first week does not plan (on
  `main` too; found at `v2/17g`).** `exercisesPage` (`review-words.ts`) reads 'Stays' for every
  exercise the block judged that `directivesFrom` does not rotate, but the next block plans its own
  list: in the season story the page says eleven stay, Bench press, Overhead press and Sliding leg
  curl among them, and week 7 plans eight. The owner can read 'Bench press · Stays', start the block and find no
  bench press on Train. `season-story.ts` therefore checks the swaps (each exercise that comes in
  is in week 7, each that goes is not) and not 'Stays'. Closed by: reading 'Stays' from the default
  preview's `exercise_kept` decisions, or wording the rows 'Not swapped'.
- **v2/12's sync-word questions are open, with the defaults built (`v2/12a`, spec Q1, Q5, Q6).**
  `Saved` is always shown beside the clock once the engine has read the outbox (Q1; Paper draws
  `Saved · 12:40` in E1, S8, B8 and R3 but the clock alone in S2 to S5, E9 and the desk frames),
  and it is not a button, since nothing waits (Q5; E1's legend says 'Tap any of them'). Offline
  says its count, `Offline, 4 waiting` (Q6; Paper's R6 draws `Offline, will sync`), and just
  `Offline` when none waits. `Sign in to sync` is a button since `v2/12c`, which opens the sheet's
  signed-out kind. Closed by: the owner's answers, or each default confirmed when `v2/12`'s last
  sub-row merges.
- **v2/12's sync-sheet questions are open, with the defaults built (`v2/12c`, spec Q2, Q3, Q4).**
  A refused change offers Fix it and Discard it, a stuck one Try again and Discard it, and a held
  end Try again alone (Q2; Paper's E3 draws all three for one change, but a refused change sent
  again unchanged is refused again, ADR 0012). The signed-out sheet opens over the signed-out
  page and shows no change or name (Q3; Paper's E7 draws it over the set, which docs/security.md
  forbids after a 401). A rest is not listed under Kept on this device (Q4; E6 lists
  `Rest after set 2 · 3:12`, but a rest is device state and is never sent). Closed by: the
  owner's answers, or each default confirmed when `v2/12`'s last sub-row merges.
- **The sync sheet's fix editor and the sign-out still leave two gaps (found in `v2/12c`'s review,
  both older than it).** The `Still not valid.` alert lands in the sheet while the Fix editor's
  dialog is still modal through its closing motion (up to 420 ms), so a screen reader may not
  announce it, and the active-workout toast has the same timing; `v2/12d` rebuilt the editors'
  own red line (`Not sent. …`), which is not this one: this is the sheet's, and stays. A 401 while
  the sheet is open destroys it through the key block in `SyncStatus.svelte`, and the dialog
  closes without returning focus, so it stays on the page's body until the next key; the word is a
  button now (`Sign in to sync`) and could take it. Closed by: drawing the line once the editor
  has closed, for the first; a focus move after `open = false`, for the second.
- **v2/17c's defaults the owner has not confirmed shape a weekly review's words and foot (spec Q3,
  Q4, Q5, Q16).** While the coach writes its words the review's statement, facts and decision stay
  and the reading says so in a sentence, where Paper's whole screen says only 'Reading your week'
  (Q3). When the words fail, the statement (computed from the numbers, not written by the coach)
  stays and the reading says 'I couldn’t write this one…', where Paper's statement itself becomes
  those words (Q4). The statement is built from rules over the stored numbers ('A full week. Two
  things should change'), not Paper's 'A strong week', since no rule judges a week strong (Q5).
  'Talk it over with the coach' is the foot's link, and the last row while the foot holds something
  else, where Paper draws it only on a review with nothing to decide (Q16). A decision to make
  holds the foot (`v2/17e`), so Refresh is the strong link at the end of the out-of-date line while
  one is open. The block review keeps its M6 hero and a
  secondary 'Talk it over with the coach' button until `v2/17f`. Closed by: the owner's answers, or
  each default confirmed when `v2/17` merges its last sub-row.
- **v2/17e's defaults the owner has not confirmed shape next week's decision (spec Q14, Q15, Q17).**
  A change's row says its choice in its own words, '85 kg to 87.5 kg' (Q14, where Paper draws
  '100 to 102.5 kg'); its sheet offers 'Go to 87.5 kg', 'Half step, 86.25 kg' and 'Leave it at 85
  kg' (Q15). The words are the part of the set that changes (`changedWords` in `load.ts`, over the
  diff's whole '3 × 5 @ RPE 8, 85 kg, rest 2:30'); a change of the load and the rest reads '85 kg,
  rest 2:30 to 87.5 kg, rest 3:00', and when nothing narrower can be told the whole words stand. A
  proposed deload is its headline, its signals, its changes and 'Accept the deload'
  with 'Keep the plan', where Paper draws none (Q17). Closed by: the owner's answers, or each
  default confirmed when `v2/17` merges its last sub-row.
- **v2/17e departs from the spec in two places the owner has not seen.** A stale or late deload's
  'Ask for a new one' is a row under the facts' list, with a hairline above it, not a row of it
  (spec 7.5): it posts Propose again, whose code is not initial JS. And the 'Open your cycle
  review' row on a review of the week before a new block leads to the reviews list, not to the
  block's own review (spec 6.5), since the load does not know its key. Closed by: the facts' list
  taking the row once the budget allows, and the block's review key joining the load.
- **v2/17c reads over two of spec 17.4's per-sub-row targets.** The reviews route's JS awaited by
  `load` is 4.5 KB against 4.0 at `v2/17c` (4.3 at `v2/17d`), and its route CSS 12.6 KB against
  12.5 (initial JS 59.9 KB against 60.0, the limits 62 and 14.5 KB hold, the precache is unchanged
  at 292 files and 1,084.6 KB; `docs/performance.md`). `v2/17e` deletes the old next-week card from
  the route's chunks but adds the facts' next-week rows to `WeeklyReview` (about +0.5 KB gzip in a
  local compile, against about 0.4 KB for `Notice`, which it no longer imports), and CI reads the
  awaited figure at 4.3 KB still and the CSS at 12.1 KB, inside the 12.5 KB target (`v2/17e`,
  run 47688374917). Closed by: CI's `pnpm budgets` reading at most 4.0 KB awaited; until then the move that is left is the stale line and its Refresh
  forms out of `WeeklyReview` (`v2/17f` or a trim).
- **v2/17d reads 0.5 KB over spec 17.4's initial-JS target, and the budget does not count `Parts`.**
  CI reads the reviews route at 60.5 KB initial JS against the 60.0 KB per-sub-row target (main
  59.9; the 62 KB limit holds), 4.3 KB awaited against 4.0 and 12.4 KB of CSS (`docs/performance.md`).
  `v2/17e` keeps the decision's rows, sheets and actions in chunks that are not initial JS
  (`NextWeek` in the body, `NextWeekSheets` on the first tap), and puts only the facts' next-week
  rows in `WeeklyReview`; CI reads `v2/17e` at 60.5 KB initial JS (run 47688374917), the same as
  `v2/17d`, so the target is still 0.5 KB out of reach and stays open. Separately, `Parts` (3.4 KB with `ChartTable`) is
  imported in `review-body.ts`, so `scripts/check-budgets.ts` leaves it out of the awaited figure,
  although a `?part=` load awaits it before hydrating; it is under the largest import the script
  counts (`WeeklyReview`, 4.3 KB), so nothing is hidden today. `v2/17f` deletes `ReviewSections`
  and `ChartBlock` and adds the block's pages to `Parts` (its goals, exercises and charts' numbers
  next to the weekly ones), and makes `scripts/check-budgets.ts` follow `importParts`
  (`AWAITED_THROUGH`), so the awaited figure counts it where it is the larger import. CI's reading
  of `Parts` is the row's to prove (`docs/performance.md`): its first head read 60.6 KB initial JS,
  as main, so the 60.0 KB target stays open. Closed by: the route reading at most 60.0 KB in CI.
- **A weekly review's foot had four loose ends (`v2/17c`), three closed by `v2/17e`.** A second tap
  on the foot's Try again no longer lands on 'Talk it over with the coach' (the foot holds, busy,
  while the reading asks again); after a Refresh the title takes the focus, or a failed Refresh's
  button does; and the foot's Refresh is `loading`, as spec 6.4 says. The notices with no action
  (the coach off, getting ready, the budget used up) and the rate limit's now have a 320 px test
  beside the failure's. Still open: the offline notice has no phone test at 393 or 320 px. Closed
  by: that test.
- **v2/11f's defaults the owner has not confirmed (spec Q11, Q18).** One 'Swap it for today' serves
  both of PRD §6's quick actions, machine unavailable and suggest an alternative, and records the
  reason `equipment_unavailable` (Q11; the alternative is `situational`, neutral). D7's confirm
  ('I'll open with: can we change today's workout?') is not built: 'Ask the coach about it' opens
  Coach with the question as before (Q18). Closes when the owner answers.
- **v2/11h's defaults the owner has not confirmed (spec Q15 to Q17).** The strength workout's
  Something hurts is Stop alone (Q15): where it hurts, how bad, a note, the gentler options for the
  area and End the workout here are gone from it, so a report there has no area or severity; the
  safer alternative is the exercise sheet's Swap it for today, and ending is the ×'s Finish here.
  The run, the class and Fix keep their pain sheet. The history sheet's line is the best estimate,
  not 'Up 10 kg in four weeks' (Q16: no trend rule yet), and it lists the heaviest weight for each
  rep count after the sessions (Q17; v2/16d had left them to Progress). The spec's own example
  reads 'take you to romanian deadlift'; the as-built `inSentence` keeps the proper adjective, so
  the sheet says 'Romanian deadlift' (D7). Closes when the owner answers.
- **v2/11k's notes have three edges nobody has asked about.** A note belongs to the exercise it was
  written on, so after a swap the set screen's row says 'Add a note' and History shows the old
  exercise's note under a row of its name alone, with the exercise done after it in its own row.
  An exercise noted and never started is that same row in History, with no sets beside its name. And
  a note's order is the device's clock: this device stamps a note after the latest it holds, which
  stops a fast clock pinning an old one, but a device that has not synced yet cannot know of a
  note another device is about to send, so two notes written offline on two devices within a clock's
  skew can order the wrong way. The coach does not read notes (spec Q19). Closes when the owner
  answers, or when the server orders ties by its own `created_at`.
- **v2/11k's precache is 0.3 KB over its sub-row cap.** The row was planned at +1.5 KB (spec section 15) and measured +1.8 KB (1,089.3 to 1,091.1 KB, run 47832013861 against 47828300484), almost all of
  it JS (+1.7 KB) in the note step, `noteExercise`, History's note line and Done's note sheet. No
  route's initial JS or CSS moved, v2/11 in all stays under its +3 KB net, and the precache is 8.9 KB
  under its limit. Closes when a row that deletes code brings the precache back, or the owner
  accepts it.
- **v2/13's questions are open, with the defaults built (`v2/13a`, spec Q1 to Q15).** A run's and a
  class's effort is 1 to 10, not Paper's 6 to 10 (Q1); a logged recovery stays correctable as a
  done row (Q2); the kept time comes from the stopwatch (Q3, next); time-only segments log no
  distance (Q4); Done has no coach sentence and says 'saved' only on Finished (Q5); last week's
  segments are not shown (Q6); the target intensity stays in the hint (Q7); 'Add something to
  track' is for a session of your own (Q8); F9's start is not rebuilt (Q9); What kind is How was
  it?'s first row (Q10); Save ends the class (Q11); Swap and Ask the coach move to the class's ×
  menu (Q12) and stay in What happened? on a run (Q13); Leave it out clears an effort (Q14); a
  run's before-you-start screen follows v2/10's Q1 (Q15). The run's screens show since `v2/13d`;
  the class's since `v2/13e` and `v2/13f`. Closed by: the owner's answers, or each default
  confirmed when the row's last sub-row merges.
- **The run's screens are proven by e2e this machine could not run (v2/13d).** The walks, the
  desk geometry and the axe audits in both themes are written (`workout-run.serial`,
  `workout-run-clock`, the journeys and `perf-workout`), and CI is their first run; `/design` has
  no specimen of the run's screens (spec 16.2, which keeps them out of the precache). Closed by:
  CI's green run on the pull request, and a specimen if the owner asks for one.
- **The class's screens are proven by e2e this machine could not run (v2/13f).** The live screen,
  How was it?, Save ending the class, the desk geometry (Finish at y 522 to 594) and the axe audits
  in both themes are written (`workout-other.serial`, `journey-run-muay-thai.serial`,
  `season-story`, `workout-start.serial`, `perf-workout`), and CI is their first run. `/design`
  shows the class clock (`Stopwatch` xl) and no screen of the class. Closed by: CI's green run on
  the pull request.
- **Two checks of the class's spec have no test (v2/13f).** Spec 19.2.4 item 5 says a refused
  other.log "now arrives with the finish": a Save whose other.log the server refuses, with the
  finish held back in the same batch, Finished saying it needs attention, and Fix reached from
  there. `workout-other.serial`'s refused-other.log test injects the bad other.log while the class
  is live, because the screen cannot make one (a planned class offers only its plan's metrics), so
  no e2e makes Save itself send a refused one. Save while offline (the finish
  stays, Finished holds until sync) has no e2e either. And `perf-workout`'s class walk (Finish,
  the stepper, the effort, Save: 5 taps) runs in the perf workflow, not in any pull-request job,
  so the class's INP at 4x CPU is unmeasured until that workflow runs on the head. Closed by: an
  e2e that rewrites Save's request, an offline Save case, and a perf run.
- **`v2/13f` took bytes instead of giving them (+4.0 KB).** Spec 16.2 expected about -10 KB;
  measured by CI at the head with main merged in (run 47807496833), the precache is 290 files and
  1,088.1 KB against main's 294 and 1,084.1 KB (run 47806204557), because the three prerendered
  workout pages now inline `IconButton`'s 2.7 KB of CSS (the top line and the Shell are one
  chunk, so SvelteKit's `find_deps` reaches it statically) and `Stopwatch`'s xl rules (0.5 KB)
  three times (`docs/performance.md`). That head, with main merged in, left 11.9 KB of the 1,100
  KB limit; main itself after the merge is 1,085.8 KB (run 47813305819), which leaves 14.2 KB.
  Closes when a later row gives bytes back, or `TopLine` loads its `IconButton` after the first
  paint.
- **Code the header left behind (v2/13f).** `WorkoutMenu`'s More trigger with its Finish, Settings
  and Discard buttons, `SyncStatus`'s pill variant, `hasLoggedSet` and `ownSessionLine` have no
  caller on a page now. Closed by: deleting them with their tests.
- **A run's recovery ends in silence (v2/13d).** The strength view buzzes, plays the tone and holds
  the screen awake as a rest ends, when the settings ask; the run's resting screen shows 'Recovery
  over' and says it politely to a screen reader, and does no more. Spec 5.3 names no feedback.
  Closed by: the run view reusing the strength view's rest feedback (`feedback.ts`).
- **A current row's trailing words are not in 600 (v2/13c).** MenuRow's `current` makes its words
  600 and its trailing words the text colour, not the weight; Segments' Now and All exercises'
  current row follow it. Paper's F4 draws both in 600. Closed by: reading Paper's All exercises
  and giving `.row[aria-current] .trailing` the weight.
- **Add a segment's picked row says `aria-current="step"`, not `"true"` (v2/13c, spec 7.2).**
  MenuRow's `current` sets `step`, as Segments and All exercises do, and an axe audit of the open
  sheet passes with it. Closed by: a value for `current` on MenuRow, if the owner wants `true`.
- **A run segment below 1024 px sits in the Shell's 40 rem column, not the full width (v2/13d, spec
  19.2 item 8).** Spec 19.2 says the segment fills the width below a desk; the Shell draws every
  workout page in a centred readable column of 40 rem there (`Shell.svelte` `.body`), so Done sits 28
  px inside that column (`workout-run.serial` measures it so). Filling the width would change
  strength's `/workout` from 640 to 1023 px too. Closed by: the owner's answer, a Shell change for
  both views if the full width is wanted.
- **Correcting a run segment's time moves the difference into the segment at hand (v2/13a, Q3).**
  The kept time is the run's stopwatch less every logged segment's time, with no stored
  per-segment start, so a corrected time changes what the next Done logs, and a paused stopwatch
  (the × menu's Pause) pauses it. The run's total time stays the stopwatch's. Closed by: a stored
  segment start, if the owner wants the exact time kept.
- **A run's stored pace counts time-only segments with no distance (v2/13a, Q4).** A warm-up, a
  timed recovery or a cool-down logs its time and no distance, so `run_records`' generated pace
  (time over distance) reads slower than any segment run. Done shows 'Interval pace' for an
  interval run, from the intervals alone, but History and the stored row keep the run's. Closed
  by: a separate row that leaves time-only segments out of the stored pace (a migration).

- **v2/17a's words rest on defaults the owner has not confirmed (spec Q5, Q11).** The weekly
  statement is composed from the stored numbers by rule ('A full week. Two things should change'),
  where Paper writes 'A strong week', which no rule judges. The review the list calls ready is the one
  Progress's Reviews row names 'One to read' (a recent block's, else this week's, else last week's),
  so no read state is stored and nothing marks a review as read. A start's words use the first
  planned day's own name ('This Wednesday, 4 November'), where Paper's examples are Mondays, and
  'Next Monday, 9 November' for the coming week's Monday from any day, where spec 4.1 says 'This
  Monday' within six days. The list shows its words since `v2/17b`; the review's own pages show
  the rest from `v2/17c` to `v2/17g`. Closed by: the owner's answer, or a change to the rules in
  `review-words.ts`.
- **v2/16b's list rests on defaults the owner has not confirmed (spec Q6, the waiting label).** A
  History row's figure ('3 sets', '1.4 km') is read by screen readers only, not drawn, because
  Paper draws one length at the row's end (Q6). The waiting group's label says 'Waiting to send,
  saved on this device' where Paper's words say 'phone' (the app says 'device', as v2/10 does).
  Two rows of `docs/decisions.md` hold both. Closed by: the owner's answer, or a change to
  `past-list.ts` (the figure) and `WorkoutList.svelte` (the label).
- **v2/16c's past session rests on defaults the owner has not confirmed (spec Q5, Q7).** Paper draws
  a past session with no stat cells, so every figure the page showed (duration, working sets,
  volume, pace, heart rate, session RPE, load in AU, each set's RPE and marks, the estimated 1RM,
  every record with what it beat, swap reasons, pain actions and notes, the plan line by line) is
  under 'Every set and number' / 'Every number', closed (Q5). A run's repeats are one row per
  segment as logged, where Paper groups six 800 m repeats into one row and leaves the recoveries
  out (Q7). Two rows of `docs/decisions.md` hold both. Closed by: the owner's answer, or a change
  to `pastDetail` (`history.server.ts`) and `WorkoutDetail.svelte`.
- **v2/16d's last-times sheet rests on defaults the owner has not confirmed (spec Q8, Q9).** The one
  sheet is Paper's board 7 for every entry point: Paper's board 5 draws it a second way (the
  exercise's name, 'Up 10 kg in four weeks', each set's reps), which is not built, and the sheet
  drops each set's line and the Rep PRs (they are on that session's History page and the exercise's
  Progress page). Two rows of `docs/decisions.md` hold these (board 7 for every entry point, and
  each state as one line). Closed by: the owner's answer, or a change to `history-words.ts` and
  `ExerciseHistorySheet.svelte`.
- **v2/05g defaults the owner has not confirmed change what the review says (spec Q14, §4.11).**
  The review is a line per answer: Paper's four (Goals, Training, Week, Where), then a derived
  line for each other step answered (Name, Lifts, Running, Muay Thai, Injuries, Exercises, Body),
  then Not told. Not told is read from what is stored, not from the steps skipped: injuries has no
  skip, and a skipped step Profile filled is told. Specifics' word there names only the parts in
  play, "running", "Muay Thai" or both, where the spec's word is "running and Muay Thai" (the
  deployed journey's half marathon reads "Running"). Three goals read "A, then B, then 1 more",
  and each goal past the second adds one; injuries all better now read "Nothing to work around";
  a lift's line is its 1RM by name, an estimate marked ≈. A Start coaching refused for a change
  made elsewhere is said by the red line and the focus on the button, which the lede describes
  for a screen reader, with no alert. Rows in `docs/decisions.md`. Closed by: the owner's answer,
  or a change to the rows.
- **v2/05f defaults the owner has not confirmed change what injuries and the exercises offer
  (spec Q6, Q9, Q21).** Injuries has no skip link: with none told, Continue stores none and marks
  the step completed, where the old Skip marked it skipped (a crafted skip is still taken); the
  review's Not told (v2/05g) lists injuries while none is stored. Its add line reads "Add
  another" under one or more current injuries, and "Add an injury" when only injuries better now
  are listed (derived). Each injury, and each exercise's search, is Profile's (Q6). Each exercise
  is a line led by More or Less with a remove × (Q21: Paper draws no way to remove one); the
  search asks "Which do you like?" or "Which would you swap out?" (derived; Paper draws the first),
  its back link "Favourites". Rows in `docs/decisions.md`. Closed by: the owner's answer, or a
  change to the rows.
- **v2/05e defaults the owner has not confirmed change what the week stores (spec Q2, Q6).**
  Onboarding's days a week are the days ticked: every save of the step stores their number, so
  ticking all seven means seven sessions. Where Profile saved fewer than the days ticked (five of
  six), each path does this before Start coaching: Continue on Days stores the days ticked, six,
  even with nothing changed, and Session length, Time of day and Classes are reached only through
  it, so any pass through the week (the review's Edit) rewrites the five; Back or Finish later
  from Days left as it was saves nothing and keeps the five; Back or Finish later after a change
  saves, and stores the days ticked. With no day ticked Days cannot go on, and Back or Finish
  later leave its days as stored (derived). Profile → Schedule keeps both fields; the journeys set
  five of six there after onboarding. A class is Profile's class screen as a sub-screen (Q6), every
  field kept; its line reads its days and time as Profile's does ("Thursday, evening"), where the
  spec writes "Thursday evening". "Tell me something else about your week" is muted while empty,
  with no "Add" (derived), and "It varies" reads "It changes week to week" in Time of day only.
  On a stepper under about 21 rem (a 320 px phone) the session length's numeral is smaller than
  112 px, so 300 fits between the ± (derived). Rows in `docs/decisions.md`. Closed by: the owner's
  answer, or a change to the rows.
- **v2/05d defaults the owner has not confirmed change what running, Muay Thai and equipment store
  (spec Q7, Q10).** Kit opens with the gym type's usual kit ticked while nothing is ticked, so
  Continue stores that list (`GYM_PRESETS`), where the old step stored only what the owner ticked;
  the generator adds a gym type's usual kit to what is ticked anyway (`buildProgrammingInput`), so
  unticking one of them changes no plan, in onboarding or in Profile. The list stays when the gym
  type changes later in Profile, which ticks nothing over it: the old gym's kit is still assumed
  with the new one's (a commercial gym's machines after a switch to minimal, say). With no gym type
  picked, or No gym, nothing is ticked and Kit's lede is "Tick what you can use." (derived). An
  empty number row's stepper starts at a suggestion, stored only by Use: In a week 20 km (12 mi),
  Runs a week 3, Longest run 10 km (6 mi), Easy pace 6:00 a km (9:40 a mile), max, resting and
  threshold heart rate 185, 60 and 165 bpm, Muay Thai sessions 2 and sparring 1 a week, fights 0.
  Each number in Running and Muay Thai is whole (the stepper's step: 1, or 5 s for the pace), so a
  decimal typed is rounded to it, though Profile's fields keep one decimal; one Profile saved off
  the step (24.5 km, a 5:47 pace) is kept, and steps by its own last place. A question's skip puts
  its own answers back as stored, as they loaded or as a Continue on it (or on a later question)
  stored them on this visit (spec §3.9 says as loaded, which let the step's last save write the
  loaded answers over stored ones): it keeps what is stored and drops what changed since, and
  what a Continue on an earlier question only carried along (v2/05e). Where's skip after its own
  Continue stored a gym type puts the step back as it loaded and saves it, so the step reads done,
  not skipped. Rows in `docs/decisions.md`. Closed by: the owner's answer, or a change to the rows.
- **Two v2/05a defaults the owner has not confirmed change what the owner can do (spec Q15, Q17).**
  The review has no Finish later (Back alone), and a return visit to `/onboarding` offers Pick up
  there under the welcome's question. Both are rows in `docs/decisions.md`. Closed by: the owner's
  answer, or a change to the row.
- **Two v2/05b defaults the owner has not confirmed change how goals are entered in onboarding
  (spec Q4, Q5).** "Several goals at once" is gone: goals are added one by one through "Add another
  goal", each ranked below the ones before. Onboarding's goals have no arrows and no drag handle: a
  goal moves only by "Make it the first goal" in its action sheet, so any order takes up to one
  move per goal (Profile keeps its arrows and handle). Both are rows in `docs/decisions.md`. Closed
  by: the owner's answer, or a change to the row.
- **A v2/05c default the owner has not confirmed changes what strength's skip stores (spec Q8).**
  Onboarding's strength skip link, "Skip, week one will find them", is the answer "I don't know my
  numbers": it stores `baselines_unknown` and completes the step, where the old Skip stored nothing
  and marked the step skipped. It shows only while no lift is in the step, and the "I don't know"
  row is not shown in onboarding (Profile keeps it). A main lift the step added, opened and left
  without an answer, leaves the step, and one half-entered is dropped with it (§4.4: nothing
  half-filled is posted); a saved lift stays, and a save refuses blank numbers on its row (v2/05d).
  A row in `docs/decisions.md`. Closed by: the owner's answer, or a change to the row.

- **At a desk, onboarding's column is anchored at its top, not centred both ways (v2/05a, spec
  §3.6).** Paper's "Onboarding question" and "Onboarding review" centre the 480 px column in the
  window; the build anchors it under the header, so the segments and title stay put while a body
  loads. Found in the first fix round of v2/05a: the centred column moved the segments and title
  when an editor arrived, and the review's Start coaching sat below the window. The desk column is
  also the window's height (v2/05a's amendment, spec §3.6): a body taller than the room left
  scrolls inside the column, and the page does not scroll at a desk. That is not Paper's frame.
  v2/05g kept it: Kit's whole list, many classes or 30 favourites are still taller than a window,
  and a body arriving under an unbounded column moves Continue (the CLS limit). The decisions are
  rows in `docs/decisions.md`. Closed by: the owner's answer to Q-A (centred both ways, or anchored
  at the top), and a row that replaces the bounded frame.
- **At 200 % text, onboarding's bounded desk frame leaves its body little room (v2/05a).**
  Everything in the column but the body is fixed: 32.25 rem on a step with a two-line title, a lede
  and a skip link (518 px at 100 %; the welcome 24.125 rem). At 200 % zoom a 2560 × 1440 screen's
  window is about 1280 × 650 CSS px, still a desk, so the body gets about 130 px: under two rows of
  an editor, the rest scrolling inside it. The body's floor is 7.5 rem (120 px at 100 %, 240 at
  200 % text size): in a window shorter than that and the rest (36 rem, 576 px at 100 %) the step
  outgrows the window and the page scrolls, Continue below the fold, rather than the body shrinking
  to nothing. Computed from the CSS, not measured. Found in the review of v2/05a's frame. Closed
  by: the row that replaces the bounded frame (v2/05g kept it; the entry above).

- **A browser without passkeys sends the owner to a recovery code it cannot finish.** The
  sign-in screen's "Not in this browser" state (v2/04a, Paper's "A browser without passkeys")
  offers "Use a recovery code", but a recovery session can only make a new passkey, which that
  browser cannot: the code is spent, and `/recover/passkey` then says the browser can't use
  passkeys. The pre-v2 notice had the same flaw. Built as drawn, the spec's default (Q2 in
  docs/decisions.md). Closes when the owner decides whether that state offers only "Copy the link
  for Safari", or keeps both.
- **The wrong-code line states the 24-character format only.** `/recover`'s line for a code the
  server refuses, "A code is 24 letters and numbers" (v2/04b, Paper's "Wrong code"), is the rule
  for new codes. Codes issued before that were 16 characters (`LEGACY_CODE_LENGTH` in
  `src/lib/server/auth/recovery-codes.ts`) and still work, but a refused older code is told the
  format is 24 characters, which is not true of it. The default is Q9 in docs/decisions.md.
  Closes when the owner picks the alternative (naming the older set too) or replaces the set.
- **A body save from a second source fails briefly during the weight-tracking deploy.** For the few minutes before the new code is live, or after a rollback past it, the old body save meets the one-per-day index (`body_weight_entries_owner_day_uq`): a Profile save on a day that already has an onboarding weigh-in answers 500 and saves nothing. It closes once the new code serves, which replaces the day's entry.
- **Sessions logged after they were done, and finished before S4's fix, keep the stopwatch's
  seconds as their duration.** Finish used to start the duration from the stopwatch alone, so a
  Muay Thai class logged as 90 minutes and finished a minute after Start stored 60 seconds
  (`workouts.duration_s`), and a run its seconds of typing beside 36 minutes of segments. History,
  training time, training load, Muay Thai load, monotony and the load ratio read those rows short.
  A finish now starts from the time logged in the session when the stopwatch ran less
  (`workoutDuration` in `src/lib/domain/workout/summary.ts`). Stored rows are not raised when
  read: a row cannot tell the stopwatch's figure from a duration the owner typed, which is kept as
  typed, and History reads the row too, so only the load would change. Closes when the owner has
  listed the completed workouts whose `duration_s` is under their class's minutes or their run's
  segments added, and set each one they confirm to that time in one reviewed update.
- **A stored workout's load still has more than one reading.** History's list and detail, the
  coach's `get_recent_workouts` list and detail, and Progress read a row through one rule
  (`countedLoad` in `src/lib/domain/analytics/workload.ts`): its own duration, else its run's time
  or its class's minutes, and its own session RPE, else its run's or its class's. The detail sets
  its summary's duration and load by it on the server (`getWorkoutDetail` in
  `src/lib/server/services/workouts/history.ts`). Two readers differ, found fixing S12. The finish
  summary on the device (`summarizeWorkout` in `src/lib/domain/workout/summary.ts`) takes the
  session RPE alone, so a workout finished with no session RPE shows no load there beside
  History's; that module loads in the browser, where `workload.ts` may not
  (`scripts/analytics-client-imports.test.ts`). Its duration is the time logged as `loggedSeconds`
  adds it, which reads a run's segments when they add to more than its own time, where History
  and Progress read the run's own time. And the coaching memory's trends (`trendsOf` in
  `src/lib/server/services/analytics/index.ts`, over `getSessionsInRange`) count the workout's own
  duration and RPE only. Closes when the rule sits in a module the browser may load and both
  call it.

- **Stored weekly reviews keep a weight goal's old rate words.** A weight goal now has no weekly
  rate in its final week, nor once the trend has reached its target (`goalStatus` in
  `src/lib/domain/analytics/weight-goal.ts`), where the review used to say "needs −14 kg/week" or,
  to a loss goal's owner already under the target, "needs +0.3 kg/week". Since `v2/18c` a maintain
  goal's gap is said rounded up (`roundUp`), where the review said it to the nearest tenth (a gap
  of 0.52 kg read "0.5 kg behind", and reads "0.6 kg behind"), and a trend 0.03 kg short of a
  target reads "target reached". None of these bumped `ANALYTICS_VERSION` (`src/lib/domain/analytics/version.ts`),
  though docs/architecture.md asks for a bump with any definition change, so a review stored
  before them keeps those words until a new fact makes it stale. Found fixing S9. Owner question:
  bump it in its own change? PR 675 (draft, held for the owner) is that bump, and a bump marks every
  stored review stale, M3's included. Closes when `ANALYTICS_VERSION` is bumped in its own change.
- **The coach cannot ground a negative figure, so a signed change may be flagged.** The grounding check (`src/lib/domain/coach/grounding.ts`, the number pattern) reads a figure as written and has no minus sign, so `get_performance_trends`' signed delta and percentage can be flagged as ungrounded when the model quotes them with the sign. `get_body_weight` avoids this: it returns each change as an unsigned size with a direction (up, down or flat), and the answer says "down 0.4 kg a week".
- During a run, This hurts on segment 51 or later is refused, because a pain report's position is
  capped at 50 (`src/lib/domain/workout/schemas.ts`); the owner can only discard it. Runs plan up
  to 100 segments, so this needs an unusually long run.
- A zone 2 bike session counts in the planned running volume. The generator sizes the week's run
  volume before some easy runs become bike sessions, so the next block's run volume may start lower
  than planned. Unconfirmed.
- A run swapped to the zone 2 bike counts as two workouts in the week's count. The bike's minutes
  count as running training time and load, as planned zone 2 bikes do, never as running distance.
- Swap to the bike is offered whatever equipment the owner has: the device does not hold the
  equipment list.
- **A next block's first week is planned against no week before.** The schedule stage
  (`src/lib/domain/programming/stages/schedule.ts`) starts the load of the week before from nothing
  in a next-block generation, so the previous block's last week is not counted when the new block's
  first week is repaired and judged. Found reading the stage for m7r/03. The previous block is
  `previous.block` in `src/lib/domain/programming/next-block/generate.ts`. Closes when that week is
  passed into the stage as the week before, and a next block's first week is judged against it.
- **`v2/12d` is 0.5 KB over its precache share.** CI measured its first head at 292 files and
  1,054.8 KB decoded (run 47772556842), +1.0 KB over the merge base's 1,053.8 KB, where the row's
  share was 0.5 KB; its fix round adds a few small helpers more. No cheap give-back was found (see
  `docs/performance.md`). It leaves under 46 KB of the 1,100 KB limit for the rest of the
  redesign. Closes when a later row gives bytes back, or the limit moves with the owner's say.
- **At a desk the workout's screens are centred, so Done moves between them (`v2/10e`).** Paper
  11 "Workout" centres the 390 px column down the room under the top line (spec 3.1), so each
  screen sits by its own height: an exercise's first set, whose name is drawn, puts Done 27 px
  lower than its later sets do, and the resting screen's Start next set sits elsewhere again. On
  a phone every screen is anchored at the foot, so nothing moves (spec 15.3);
  `e2e/workout-flow.e2e.ts` checks that on the phone only. Found building v2/10e. Closes when the
  owner confirms the centred column, or asks for the phone's foot anchor at a desk too.
- **Eight files still style their own underlined links; screen rows move them to `.text-link`.**
  The links in running text are styled by each file: ProposalCard, RichText, Notice,
  ReplanNotice, the proposal detail, and the three Train
  pages. (Toaster adopted `.text-link` in `v2/02c`.)
  Closes when each screen row adopts `.text-link` (or `Button variant="link"` for a standalone action).
- **Adjust's v2 defaults the owner has not confirmed (`v2/08b2`; spec Q1, Q3, D8).** Adjust steps
  a target effort as RPE in halves, as a plan stores it, where Paper's weight sheet draws reps in
  reserve ('2 reps left'); a run's Fastest pace, Slowest pace and Effort stay three rows, where
  Paper's 'Pace and effort' is one choice of named paces (Easy, Steady, Tempo) the app does not
  store. Paper's 'Last week 70 for 5, 5, 5, 4' and 'This is about 35 min' under the stepper are not
  built: the sheet has no last week's sets and no length for a changed run, so it says 'Planned
  8 km'. Adjust's two old hints ('How hard it should feel, 10 the hardest', 'Every segment of the
  repeat group runs this many times') go with the steppers' panel. Closes on the owner's answers.
- **Adjust steps a value stored between its steps onto its step (`v2/08b2`).** Adjust's steps
  hold what the planner writes as a rule (`src/lib/ui/program/adjust-fields.ts`), but some stored
  values fall between them: a session cut to fit a shorter window
  (`src/lib/domain/programming/timefit.ts`) keeps whole metres and seconds (5818 m), a class an
  owner enters can last any whole minute, and a share of a 1RM that results moved (a weekly review
  or the next block, `src/lib/domain/programming/results.ts`) is the load it moved to over the
  1RM, to four places (0.7273), where Distance steps by 50 or 100 m, Time by 15 or 30 s, Length by
  5 min and a share by 0.5 %. Such a value is posted as stored while it is only looked at, as
  `NumberStepper` commits only what was typed; its first step lands on the step (5900 m, or 5700 m
  down), and a number typed between steps is rounded to one. Closes if the owner wants steps
  counted from the value stored.
- **Move's red line raised under 'Why' may go unannounced (`v2/08b1`).** A save Move cannot make
  from Add a reason's step (no connection, a refused day) inserts its `move-error` alert while the
  body is hidden, and a screen reader may not read an alert that is only revealed. Adjust and Swap
  draw theirs in the frame after the body shows again (`v2/08b2`). Closes when Move does the same.
- **Move reads a day's sessions from one joined line (`v2/08b1`).** `getMoveTargets`
  (`src/lib/server/services/programs/edits.ts`) words a day's sessions as one string joined with
  ' · ', and `moveOption` (`src/lib/ui/program/session-words.ts`) splits it again to say 'with Easy
  run and Muay Thai class', so a session whose own title holds ' · ' reads as two. Found by the
  review of `v2/08b1`; `v2/08b2` leaves it, since the spec allows no service change. Closes when
  the service also returns the titles as a list and `moveOption` reads that.
- **Move lists only the days it can reach (`v2/08b1`; spec D7).** Paper's Move draws a passed day
  as a quiet 'Friday · already gone' row. The services offer only the days a session can move to,
  and `ChoiceGroup` has no disabled option, so passed days are left out, as before. Closes on the
  owner's answer.
- **A session's own target effort is not on its page (`v2/08a3`).** A strength session's "Target
  RPE 7 · Moderate" and a one-part run's session RPE were on the old page and are on neither the
  new page nor a step; each lift's own target RPE is in its step's summary ('3 sets of 5 at 70 kg,
  RPE 7'). Also gone: the pace implied by a run part sized by both distance and time, and what an
  extra set's computed load is a share of. Found by the review of `v2/08a3`. Whether the page
  should carry a session-level target effort again is the owner's question: Paper draws none, and
  `v2/08a4` adds none. Closes on the owner's answer.
- **A skipped session does not say why, and a done one has no verdict (`v2/08a4`; spec D6, D8).**
  Paper's skipped session draws a 'Why' row ('Sore calf'), but a skip's reason is stored only in
  its decision's why sentence (still so after `v2/08b1`'s Skip sheet, which posts the same
  reason), so the page's 'See it in Changes' row leads to it. Paper's done
  session draws the coach's verdict ('Squat moved well, so I'll plan 105'), for which the app has
  no data. Closes when a skip keeps its reason on its own and a done session has a verdict to
  show.
- **The session page's v2 defaults the owner has not confirmed (`v2/08a3`; spec D3, D4, Q4).**
  An exercise's row is its sets and load, everything else one tap away; a run part keeps its pace
  and its zone in bpm under its value, which Paper's interval rows do not draw; and a run's and a
  class's page keep Start, which Paper draws on neither. Closes on the owner's answers.
- **A run's and a class's Change has no whole-session swap.** Paper's Change for a run offers
  'Swap it for something else' (an easy bike ride, a rowing machine, a hill walk). No service swaps a
  planned session for another kind, so Change offers Move, Make it shorter or easier and Skip
  (`v2/08a2`, spec Q2). Closes when the owner answers Q2 and a service exists for it.
- **At a desk the week sits beside the session's page, not the session beside Train (`v2/08c`;
  spec Q5).** Paper's board 11 draws Train with today's session picked in a column at its right.
  The app keeps the session its own route: from 1024 px its page shows its week at the left, and
  `/train` stays one column with nothing picked. Sharing one layout between Train and the session
  would move Train's page into a `(week)` layout group, which needs the owner's yes. Closes on the
  owner's answer.
- **The desk's split leaves out what Paper draws without data (`v2/08c`; spec D8, D12).** The
  session's column has no line under its title (board 11's 'Five exercises, all at last week's
  weights', a verdict the app has no data for), and the week beside it no note line and no More,
  which stay on Train. Closes when the coach has a verdict to show, or the owner wants the week's
  line beside a session.
- **The split's text starts 180 px from the rail at 1440 px, not Paper's 200 (`v2/08c`).** The
  session's measure is 65.5 rem, Paper's 440, 56 and 496 px inside the shell's 28 px gutters, and
  the shell centres a measure that wide beside the rail, as it does Profile's; the spec's 62 rem
  left no room for the gutters, so the columns would have run 56 px past `<main>` and scrolled
  sideways at 1024 px. Closes if the owner wants the text 200 px out, with a measure that ignores
  the gutters.
- **A change shows who and why, not Was and Now.** Paper's change (4 · Train row 8) draws Was,
  Now, Why and a heads-up, but versions store a summary and decisions, not before-and-after values,
  so `/train/history/<n>` shows Who and each decision's Why, and the week as it was before it.
  Closes when a version records what each decision changed from and to.
- **`ListRow` still takes `icon` and `tone`, and draws neither.** v2 rows have no icon tiles, so
  both props are deprecated and accepted for the screens that still pass them.
  Closes when the last screen row drops them and `src/lib/ui/components/ListRow.svelte` removes them.
- **`EmptyState` and `Notice` still take `icon` (and `tone`), and draw neither.** Closes when the
  last screen row drops them.
- **An own session's discipline is Muay Thai whatever its type.** The ad-hoc kit has always
  recorded `muay_thai`; a mobility or conditioning session started from "What kind" counts there.
  Closes when the ad-hoc kit maps a type to its discipline.
- **A part of the workout that fails to load on hover shows "App updated" (found in v2/10b, older
  than it).** At a desk, offline, with nothing precached, pointing at a set row fetches its
  editor; when that fails, `src/routes/workout/lazy.ts` treats it as a new version. The installed
  app on a phone has no hover and precaches these parts. Two e2e specs fetch them ahead to avoid
  it.
- **Start rest is not in the workout (Q5, the default built by v2/10b).** Pause, Resume and Start
  the rest again are the clock's sheet's rows (v2/11a) while a rest runs,
  on the resting screen, a set not saved included; with auto-start off, a set starts no rest and
  the workout offers none (Train's More keeps its rest timer). Closes on the owner's answer to Q5.
- **Finish workout in Finish here? opens Done, not a finish (Q8, the default built by v2/11b).**
  The ×'s Finish here asks 'Finish here?' when planned sets are open, and its Finish workout opens
  Done, whose own Finish commits, so the note and the minutes stay one tap away. The alternative is
  to commit at once (one tap fewer, no note or minutes there). Closes on the owner's answer to Q8.
- **`/design` → Workout does not show the clock's sheet (v2/11a).** Its spec (§20) asks for a
  specimen of `ClockSheet` beside the set's sheets, running and paused with a rest held; the build
  left `WorkoutPanel.svelte` alone while `v2/13a` edits it. Until then the sheet is audited and
  screenshotted through the workout's own e2e (`workout-rest.e2e.ts`) only. Closed by: a specimen
  in `WorkoutPanel.svelte` with its `design-workout` and `a11y-suite` rows, built after `v2/13a`
  merges (the opener, `design-workout.ts`'s `SET_SHEETS` and the panel's test).
- **A set that goes straight on asks no effort (Q6, the default built by v2/10b).** A superset
  member before the round's end, a set with no rest and the last set show no resting screen, so
  their effort stays empty until the owner sets it in the editor. Closes on the owner's answer to Q6.
- **A set no longer gets its planned effort when none is picked (an owner question, v2/10b).**
  Before, Done saved the plan's target effort (RPE) with every set unless the owner changed it.
  Now Done saves no effort, and the resting screen asks for one. Until one is picked, three things
  read differently: the set counts as a hard set (a set with no effort always does, so a target
  of 6 or 6.5 now counts as hard); its estimated max is worked out from the reps alone, as if the
  set went to failure, which gives a lower number; and the share of sets with an effort in the
  weekly summary goes down. With auto-start off, no set is asked at all. Picking an effort later,
  on the resting screen or in the set's editor, puts that set right. The workout's own effort,
  the finish's average since v2/10g, leaves the set out. Keep the empty effort, or save the
  target until one is picked? Closes on the owner's answer.
- **While resting, plates, history and the exercise's options are out of reach (an owner
  question, v2/10b).** The resting screen is the whole screen, so the plate calculator, the
  exercise's history and its options (swap, something hurts, skip) can only be reached by ending
  the rest with Start next set, and an ended rest cannot be brought back. Since v2/10d they are the
  set screen's (the label line, Sets so far, the hint). Should the resting screen keep a way to
  them? Closes on the owner's answer.
- **The set screen names the target as effort; rows, the editor and History say RPE (Q4, the
  default built by v2/10a and shown from v2/10d).** The hint leads with the plan's target as
  'Effort 8' and the resting screen asks for effort, as Paper draws; PRD §7 asks for the target
  RPE on the display. Closes on the owner's answer to Q4.
- **Zero reps cannot be typed into the numbers sheet when no reps were given (v2/10d).** The
  reps' stepper already draws 0, so typing 0 changes nothing and nothing is stored: Use still asks
  for the reps. Pressing + and then − stores 0. Closes when typing the drawn value stores it.
- **A hold lasts as long as its tab (Q12, the default built by v2/10f).** A timed set's Start
  keeps the hold in the tab's sessionStorage (`src/lib/client/workout/hold.ts`), so a reload
  resumes its count; closing the tab, or a phone closing the app, ends it with nothing logged, and
  the set is to Start again. A hold the device keeps would be a device action in the store, which
  the offline sync's model check covers. Closes on the owner's answer to Q12.
- **A strength workout's effort is the average of its rated sets (Q2, the default built by
  v2/10g).** Done asks no session question, as Paper F1 draws: the finish sends the mean of the
  working sets' effort, rounded half up, as the session RPE (`averageEffort` in
  `src/routes/workout/finish.ts`), and shows it as Average effort. A set never rated is left out:
  the last set and a set that goes straight on show no resting screen (Q6), so their effort counts
  only once it is set in the editor before Finish, and a workout with no set rated stores no
  session RPE, which leaves its load empty in History and Progress. Closes on the owner's answer
  to Q2.
- **A weighted hold with no weight set cannot be held (v2/10f).** Start asks for the weight in the
  numbers sheet, whose button for a timed set logs it at once ('Log 20 × 0:45', spec 5.1) rather
  than keeping the weight for a hold. A hold with an added weight, or with none, is not affected.
  Closes when a timed set's numbers sheet keeps its numbers for the hold that follows.
- **A hold's 'Time' is not heard under a sheet (v2/10f).** The polite status that says 'Time' as a
  hold reaches its target is in the set screen (`HoldClock`), so while a modal sheet is open over
  it (What happened? and the sheets it opens) a screen reader hears nothing; the pulse and the
  tone still come as the settings allow. Found in v2/10f's review. Closes when the target is said
  from a region a modal sheet leaves heard (the page's `up-next-said`, or one the sheets share),
  with an e2e that hears 'Time' with What happened? open.
- **A hold of more than an hour logs more than the set editor's time reaches (v2/10f).** Stop
  logs up to a day (86,400 s, the log's limit), while the numbers sheet's and the set editor's
  time stop at 1:00:00 (`AMOUNT_STEPS.seconds.max`, 3,600 s); how the editor shows a longer set
  is unchecked. Found in v2/10f's review. Closes when the editor's bound and a hold's agree, or an
  e2e shows a longer set editing cleanly.
- **What v2/10f's tests do not prove.** Stop keeping an added weight with the seconds (every hold
  tested has none); the screen kept awake while a set is held; the prepaint painting Start at a
  timed set, and nothing on a reload mid-hold (unit-tested only); the hold's boxes across Start,
  Stop and the ticks (the time's text is tabular; an hour on, its box is checked); and no focus ring on
  Stop after a pointer's Start where the browser ignores `focusVisible: false` (the engines'
  heuristics, unseen). Found in v2/10f's review. Closes with an e2e for each.
- **Before you start adds one tap to every planned strength start and every planned run (Q1, the
  default built by v2/10h, and v2/13g for the run).** A planned strength or run link opens the
  overview, read once from the kit, and its Start writes the workout; Today's Start no longer
  starts it at once, and a class and an ad-hoc start still do. Opening Today's session page
  instead would break starting with no signal. Closes on the owner's answer: keep the tap, or
  drop the overview (`BeforeStart.svelte`, and `StartFlow.svelte` starts the workout as
  `startPlanned` does).
- **A run's Before you start says the plan and no more (v2/13g).** Paper's `last week` lines
  are not built (v2/13's spec leaves them out), a repeat group of two work segments reads
  `4 × 400 m + 200 m` and drops its pace. The line under the title counts minutes by the plan's
  targets, as Swap's bike does (`minutesToRun`), and says them only when every part, recoveries included,
  has a time (its own, or its distance at its pace); a plan with a part that has a distance and no
  pace, or only an effort, shows the distance alone when every part has one, else nothing. A kit
  saved on this device before the plan changed lists the old plan until Today saves it again
  (the "plan changed" sheet, v2/11i, in `docs/decisions.md`). No e2e starts a run offline from a
  saved kit, taps Start twice, or reads the run's words in miles; those paths are shared with the
  strength overview, and the miles are a unit case. Closes with the owner's word on the plan's
  detail, and an offline run case in `workout-start.serial`.
- **A `workout.abandon` write that fails for a start the server accepted drops the page to the
  empty state while the device keeps the workout (v2/11i, found in its second review).**
  Pre-existing: neither v2/11i nor v2/13g changed it, and no e2e drives it. It is recorded from
  the review's note and was not reproduced here. Closes with a fix that keeps the page on the
  workout and says the write was not saved, and an e2e that refuses the write.
- **Before you start says less than the session page (v2/10h).** Its load column is the
  prescribed weight, 'find it' on a baseline set, and empty otherwise: the session page's 'RPE 8'
  and '72%' are not said, since the overview reads the kit on the device, which carries neither
  as words. A superset's label is part of the name ('A1 Pull-up'), not Paper's smaller word.
  Closes when the kit carries the session page's words or the owner asks for them.
- **A kit saved before v2/10h has no estimate in Before you start.** The line under the title
  reads 'Five exercises' with no ' · about 60 min' until the device saves the kit again (Today
  does on idle; the workout page refreshes the kit it started from). `estMinutes` is optional, as
  every field added after v1. Closes by itself as kits are saved again.
- **Before you start hides the Shell's top line by a rule in the start flow's stylesheet
  (v2/10h).** The rules (`main.workout:has(.before-start)` in `BeforeStart.svelte`) sit in the
  start flow's chunk, not the Shell's stylesheet, which every workout page inlines and
  precaches. The chunk is kept out of the server build (`+page.svelte`), so its stylesheet is
  precached once, as its file, and not inlined into `/workout`'s page too. They hold only while
  the overview is the one screen of the body. Closes if the Shell grows a state for it.
- **The precache has little room left after v2/10h (v2/10h).** The first head measured 289
  files and 1,101.3 KB against 1,100 KB, 1.3 KB over, because the stylesheet was inlined into
  `/workout`'s page as well as precached; keeping the import out of the server build brought it to
  289 files and 1,099.6 KB (run 47637889323), 0.4 KB under. The precache rows
  below it were held back. Returned since, with nothing offline changed: the root layout's
  stylesheet, which every page inlines and none requests, `/offline`'s inlined copy of
  `OfflineToday`'s CSS, and the unused brand strokes, about 22 KB and 3 files
  (docs/performance.md; the measured figure is the budgets job's on that pull request). What is
  left was code that does nothing offline: web-vitals (PR 830) and zod with the training and
  workout schemas, which only the sync sheet's Fix loads, for a check the server makes anyway
  (`perf/schemas-not-precached`); both are now cached on first use (`CACHED_ON_FIRST_USE`). An audit
  of the rest found only offline-core code, fonts and the workout's sheets, which offline logging
  needs. Closes when a later row needs more than the room the budgets job then shows.
- **Another tab can start the overview's session while it shows (v2/10h).** Start in tab A,
  then Start in tab B: tab B's write is refused and it offers 'Discard and start' for the very
  workout the owner is logging in tab A, where a fresh link would resume it. The overview can
  stay open for minutes, which widens a window that was milliseconds. Closes when `StartFlow`
  answers a conflict whose `plannedLineage` is the session's own by resuming it
  (`workoutPath(active.kind)`), with an e2e over two tabs.
- **After Change, the overview lists the session as the saved kit had it (v2/10h).** The kit
  saved on this device is read without asking the server, and nothing re-saves it when the
  session page edits the session, so Start from the session page's own Start lists the swapped
  exercise as it was, and the workout page then offers 'The plan changed'. Closes when the
  overview fetches the fresh kit in the background once, online, and swaps it in while Start has
  not been tapped, or the session page saves the lineage's kit after an edit.
- **'Use the new plan' and Back's word (v2/10h, owner's call).** 'Use the new plan' on 'The
  plan changed' reopens `/workout?start=`, which now stops at Before you start, so it needs a
  second Start. Back reads '‹ Today' (Paper) but goes back where the owner came from in the app,
  the session page. Both follow the spec's defaults. Closes on the owner's answer.
- **A1 stays v2/09b's page, A2 is a page, A5's sentence is neutral (v2/11i, Q1, Q2, Q6).** Paper's
  A1 is 'Nothing in progress' with today's plan first; the app keeps 'What did you do'. Paper's A2
  is a sheet over the overview that names the new session ('Discard it and start full body'); the
  app answers the conflict on a page before any overview, and its link says 'Discard it and start
  this one', since the session is not known before its kit is read. Paper's A5 starts 'I edited
  this session'; the sentence says it 'changed after this device saved it', as the edit may be the
  owner's own. Each closes on the owner's answer.
- **All exercises counts a kit's warm-up sets in its totals (v2/11d, found while building it).**
  `StrengthView`'s `ExerciseItem.total` is the kit's set count, warm-ups included, as `flow.ts`
  counts a slot's planned sets, but the set screen's 'Set 2 of 4' counts working sets only. An
  exercise with a warm-up set can read '1 of 5 sets' on All exercises and 'set 1 of 4' on its
  set. Closes when both count the same sets (v2/11f or a later row), with a test over a kit that
  has a warm-up.
- **A row tapped on All exercises during a rest does not show that exercise (v2/11d review).** The
  `goTo` reducer leaves `device.rest` alone, so the resting screen stays the whole screen, with the
  focus on the page, and Start next set then goes back to the rest's exercise
  (`restCleared`). The spec is silent on a tap during a rest; the old sheet did the same. Closes
  when a tap during a rest either ends it or is honoured by Start next set, on the owner's call.
- **Paper's desktop plate words differ from the phone's** ('What goes on the bar', 'Plates at this
  gym'); the app uses the phone's ('Plates per side', 'Bar and plates'), at every width. Closes
  when Paper agrees, or with v2/25.
- **Today's setup card is still the pre-v2 card (v2/25b).** Paper's 'Setup not finished' has no
  card: 'Finish setup' stands at the foot of the column (Hubot 56/60) over 'Four of nine steps done
  · about three minutes left', one coach sentence and a full-width 60 px button that names the next
  step; at a desk it is the same statement with a 260 px button. The app draws the card
  (`panels/Setup.svelte`: a bordered box, an amber 'First step' badge, a progress bar, 'Start
  setup'). `v2-05` Q1 queued this as `v2/06c` with the Build card and Build my program, a row the
  queue never listed, and the builder had no Paper values for the words (the time left, the coach
  sentence) or the nine-step count. Several e2e pin the card's words and room (`today.serial`,
  `today-desktop.serial`, `today-panels.serial`, `shell`). Closes when `v2/06c` is queued and built
  from Paper, with those specs updated.
- **A workout in progress on another device says no exercise or set (v2/25b).** Paper's subtitle is
  'In progress · back squat · set 3 of 4'; the app's is 'In progress on another device' and its
  sentence says 'Started on another device at 7:12 am'. `GET /api/workouts/active` lists only the
  workout's row (`ActiveWorkout`, no exercise or set position), so Today cannot say more. Closes
  when the list carries the current exercise and set, and the subtitle follows Paper (an e2e,
  `journey-strength.serial`, pins today's words).
- **A faint accent wash paints the top of every screen (v2/25b).** `AppShell.svelte`'s
  `.shell::before` is a radial accent gradient; Paper's canvas is flat, and `design-system.md` says
  flat, no glow. On a desktop it stops short of the scrollbar gutter, so a faint seam shows at the
  top right. A shared file, so Today's row left it. Closes when the shell drops the wash.
- **Cards, stat tiles, chips and segmented controls remain on screens until their v2 screen rows.**
  `v2/02d` flattened them and the tabs and badges too: no fill, pill, tint or amber, with their
  padding, borders and line boxes held, so no screen moves. v2 draws none of them, so each screen row
  removes the ones its screen does not need. `Badge` keeps its icon-side padding (`.with-icon`) so an
  icon badge keeps its width; the row that drops the pill drops it too. Closes when the screen rows
  have removed them.
- **A toast clears a profile section's Save bar through a selector in `Toaster.svelte`.**
  `[data-testid='save-bar']` stands in until the section screen sets `--toast-lift` itself.
  Closes in `v2/22` (`src/routes/(app)/profile/[section]/SectionScreen.svelte`).
- **Today's day for a block to review leaves out Paper's session count and lift change ('33 of 36
  sessions · squat up 12.5 kg').** Counting a finished block's sessions costs a read per week;
  `v2/17` (block review) can add it (`blockEndWords` in `src/routes/(app)/today/day-words.ts`).
- **After Today's Continue here finds the workout gone, the resume line still holds it.** Today
  resets `resumeState.found` only, so the line's own `found` stays remote; if a later refresh of
  Today fails, Today stops claiming and the line can offer Continue here for that gone workout
  until it looks again (`src/routes/(app)/today/panels/Program.svelte`).
- **Today's coach sentence is chosen from the plan's own words, not written per session.** It is
  the session's move, its baseline week, the week's kind or the session's exercises
  (`coachLine` in `src/routes/(app)/today/day-words.ts`); Paper's per-session sentences ('Six
  hard 400s with a slow jog between each one') need a coach-written note on the plan.
- **Today shows no clock time for a class ('7:00 pm'), and no exercise or set for a workout in
  progress.** Sessions store a time of day, not a clock time, so the day and its line say 'This
  evening' and the length only; a workout in progress reads 'In progress on this device' or 'on
  another device', as neither its exercise nor its set is on the summary Today reads.
- **On an iPhone a reload or a closed tab still loses the new recovery codes with no prompt.**
  Since `v2/23d` Recovery codes sets a `beforeunload` prompt while the new set shows, as setup's
  codes do, so a desktop browser asks first; iOS Safari shows no such prompt, and a reload while
  a request for a set is still on its way asks nothing. The owner who loses them makes another set
  (docs/security.md, Making new codes). Closes only if the codes are kept somewhere that outlives
  the page, which the security model forbids.
- **Security's new codes are one column at every width.** Spec 10.6a asks for two columns from
  a 40 rem container (`v2/23c`), but in the shell the column never gets that wide: 36.5 rem at
  most below 1024 px (the 40 rem column less its gutters) and 32.5 rem at a desk. The rule that
  could never apply has gone, so the codes are one column everywhere. Closes when the owner picks
  a threshold the column reaches (each column must still hold three groups of the widest letters,
  which `expectRecoveryCodesFit` checks) or settles on one column.
- **Devices' red rows do nothing before the page has started.** A row (`ListRow`) is a button
  that submits its form from script, so Sign out the other devices, unlike the old submit
  button, needs the page's JavaScript; a device's own Sign it out sits in a sheet, which always
  did. Closes if `ListRow` can render a submit button.
- **Security's sheets differ from Paper in four small ways (`v2/23a`, `v2/23c`).** Their sentences
  are `BottomSheet`'s 15/22 where Paper draws 17/26; at a desk Profile's list has no owner line or
  'Profile' title above it, as on Appearance and About; at a desk Remove keeps the phone's words
  and two rows where Paper draws 'Remove the Laptop passkey?', a quiet red button and a 'Keep it'
  link (spec Q8: the phone's words say the devices that used it are signed out); and Name this
  passkey's hint is `TextField`'s 15/22 secondary where Paper draws 13/18 tertiary. Closes with
  `v2/25`.
- **The unsent-changes sheet is drawn twice in Paper, and the app has one (`v2/23d`, Q3).** Board
  9 (Security) says "Sign out and lose 3 changes?" and "haven't reached the server"; board 1 (the
  recovery screen's Cancel sheet) says "two changes" in words and "haven't been sent yet".
  `SignOutPendingSheet` serves both screens, so since `v2/23d` both say board 9's words, with
  "this device" for its "this phone" (`src/lib/ui/sign-out-words.ts`); its stay row stays
  semibold, as board 1 draws it and `v2/04b` decided, where board 9 draws it at 400. Closes when
  the owner picks one drawing for both, or asks for each screen's own words.
- **A Security sheet does not open when its code cannot load (offline).** The sheets are fetched
  on first intent (`import('./SecuritySheets.svelte')`) and cached on first use, not precached;
  offline before that, the tap does nothing and says nothing (as before `v2/23a`). Closes when the
  screen says so, or the sheets are precached.
- **The composer on a phone (v2/19c).** About 60 px sits between the last message and the composer
  where the design draws 28; text still scrolls in view in the strips beside and under the pill;
  and a toast sits 10 px over the composer's band, which is 18 px over the pill. Whether Stop
  raises the keyboard on an iPhone is unchecked on a device: it moves focus to the field only when
  the button had it.
- **A block the policy could not check loses its kind (`v2/19b`).** The stream sends a fact or a
  metric the output policy could not check as a note (`block_replaced`, reason `ungrounded`), and
  the wire carries no kind for it, so the screen shows 'Not checked against your data' with no kind
  word. The owner cannot tell it was a fact or a metric. Closes when the stream carries the kind the
  policy replaced (a protocol change, which v2/19b does not make).
- **The unchecked sentence shows twice (`v2/19b`).** The policy's replacement note begins with
  'Not checked against your data.', and the screen adds the line 'Not checked against your data'
  under the words, as the spec gives it. Closes when the owner or the server decides which one stays.
- **The kind word is kept, though Paper drops it (`v2/19b`, Q1).** PRD §12 asks for facts, metrics
  and recommendations to be told apart; the default keeps the kind as one tertiary word at the start
  of each block. Closes when the owner answers Q1.
- **Lists are rows, not columns (`v2/19b`, Q2).** Paper's 'Numbers as rows' has a date, a value and a
  detail per row; the answer grammar carries no table, so a list is a row of its own words. Closes
  when the answer grammar carries tables (a server change).
- **A rate limit does not answer by itself when its wait ends (`v2/19d`, Q4).** Paper's 'Too fast'
  says "I’ll answer this one when the wait ends"; nothing in the app asks again on its own, so the
  reply says 'You can ask this again when the wait ends.', the composer counts down, shut, and the
  reply then offers Try again. Closes when the owner answers Q4.
- **The daily limit's Usage row says 'Limit reached', not the figure (`v2/20a`, Q6).** Paper draws
  'Usage · $5.00 of $5.00'; the stream's budget ending carries no spend, and one answer can take
  spend past the cap, so the row says why it is shown and the Usage page (`/coach/usage`) says the
  figure. Closes when the owner answers Q6.
- **Every answer adds a caption to each run (`v2/20a`, Q7).** Paper draws three columns per answer
  and four all-time rows; each run keeps its model and why it stopped as a 13/18 caption under its
  time (a 64 px row), and the totals' other numbers (cache writes, model calls, the slowest answers,
  each ending and tool, the unpriced) sit under a closed 'Every number'. A lookup's caption is
  only 'No model call'. The row no longer shows a run's own tokens (in, out, cache read and
  written) or tool calls, which the deleted sheet did; `GET /api/coach/runs` still returns them
  and the totals are under 'Every number'. Closes when the owner answers Q7, or when a page for
  one run (the trace, `plan/trace-evals/`) shows them.
- **`BottomSheet`'s `wide` prop has no caller (`v2/20a`).** Only the deleted usage sheet set it
  (a 56rem dialog from 1024 px for its table), so the prop and its `.wide .sheet` rule are dead
  code in every route's CSS. Closes when a sheet needs a table again, or when the prop and the
  rule are removed.
- **What the coach knows rests on defaults the owner has not confirmed (`v2/20b`, `v2/20c`, Q1, Q2,
  Q3, Q4, Q11).** Each row is a record in its own words, not Paper's coach-voiced sentence (Q3); the
  page is one Profile screen, `/profile/coach`, reached from History and from Profile (Q4), titled
  'What the coach knows' everywhere (Q11); what Profile holds only offers 'Change it in Profile',
  and Forget this is offered only for a pain report, a decision and a turned-down proposal (Q1);
  Forget leaves the record out of the coach's memory and keeps it where it was (Q2). Closes when the
  owner answers each, or asks for the other default.
- **What the coach knows is placed as Profile's other screens are, not as the spec draws it
  (`v2/20b`).** The spec puts its list at x = 288 and its title at x = 800 and 110 px down at a
  desk (Paper's 48 px of padding, a 22 px place for the hidden back link, then 40, in the readable
  column's measure). Profile's split is centred at its own measure (`--content-profile`), so as
  shipped the list starts at 240.5 px in a 1440 px window, and every Profile screen's title is
  40 px down. This one matches About this app's, so a move between them keeps the list and the
  title still, and its e2e checks the list's x and the title's x and y against About's. Closes when
  the owner asks for Paper's 288, 800 and 110 px, which moves every Profile screen.
- **A trend whose source is a date has no sheet, so what it holds is shown nowhere else (`v2/20b`,
  `v2/20c`).** A decision has a sheet since `v2/20c` (who made it, the day and why, with Forget), so
  the closing condition's first half is met. A trend's source is a date, which has no screen, and
  it cannot be forgotten, so its row stays a plain fact: its `detail` ('Going up') is drawn
  nowhere, and on a phone its `from` ('Your log') sits under the words, where spec 4.7.1 says a
  sheet says it. Closes when the owner answers whether a trend should have a sheet.
- **A forgotten record can only be brought back from the line that appears when it is forgotten
  (`v2/20c`).** The page draws a forgotten row as one line with Undo until it is left or reloaded;
  after that the list does not show it, and nothing lists what was forgotten (spec 4.7.2: 'A reload
  after Forget shows the list without the item'), so the owner cannot undo from the app, though the
  row is one `DELETE` away (`rememberMemoryItem`). Closes when the owner asks for a place that lists
  what the coach was told to forget.
- **A forgotten record leaves only the coach's memory snapshot and its pain list (`v2/20c`, Q2).**
  The coach's other tools (`get_workout`, the proposals, the plan's decisions) read history
  directly, as the spec decides, so a forgotten record can still be found if the coach asks for
  the workout, the plan or the proposal. Closes when the owner asks for those tools to leave a
  forgotten record out too.
- **`GET /api/coach/memory` has no reader in the app now (`v2/20b`).** The page reads the same view
  in its own load, so the endpoint, which answers `{ asOf, items }`, is kept only as the spec says
  (D20) and is covered by its integration test. Closes when the owner decides the endpoint goes,
  or something reads it.
- **History's Usage row has no value yet (`v2/20a`).** Paper's About your coach row says '$1.84
  today'; History's load does not read the day's spend until `v2/20f` rewrites it. Closes with
  `v2/20f`.
- **A partial stored as failed says the coach's side failed, whatever the cause (`v2/19d`).** The
  store keeps only 'Failed' for a timed-out answer, so after a reload, or once a later Retry has
  ended, its line reads 'The coach service had a problem.' On the turn that timed out the screen
  says 'The answer took too long.' under it instead. A proposal that arrived in that answer is still
  shown after it and can be accepted or declined (`v2/19f`). Closes if the store keeps the turn's
  error.
- **A dropped stream can say 'The answer was interrupted.' for a moment (`v2/19d`).** When the
  connection drops but the server finishes the answer, the turn ends interrupted, its red line is
  announced, and once the stored messages are read (a moment later) the finished answer takes its
  place with no ending. The badge it replaced showed the same moment, unannounced. Closes if the
  turn waits for the stored answer before saying an interruption.
- **'Back tomorrow' lasts only while that answer is on screen (`v2/19d`, D13).** The composer is
  shut after the daily limit while the turn that met it is the conversation's last; another
  conversation, or the Coach tab opened again, reads 'Ask your coach' and a question there meets
  the limit again (the server still refuses it).
- **Focus on a shut composer's reply is unchecked on a device (`v2/19f`).** When the daily limit
  or a rate limit shuts the composer that had focus, focus moves to the reply's first row or link,
  or to the reply itself while a rate limit waits with none, once the reply is drawn (a first
  question on /coach can be refused before the conversation's code has arrived). Only a reply
  this visit saw arrive moves it, once; returning to that conversation does not. After a key the
  reply shows the focus ring. The reply is also a polite live region, so whether VoiceOver reads
  it twice is unchecked on an iPhone.
- **Where focus goes after a proposal changes in the conversation is checked on Chromium only
  (`v2/19f`).** A decision moves it to the card's sentence; a revision that replaces a card while
  focus is on it does the same; an Accept that did not save keeps it on its button, which reads
  Try again. Each happens only while focus is nowhere else. WebKit gives a tapped button no
  focus, so on an iPhone VoiceOver's place after each is unchecked.
- **The countdown is a placeholder (`v2/19d`, D14).** Section 11 asks for its changing seconds to be
  `aria-hidden`; a placeholder cannot hide part of itself. It is not a live region and the shut
  field takes no focus, so a screen reader does not hear it tick; the reply's hidden 'You can ask
  again at 14:05.' says when, once.
- **An alert said inside a closing sheet is unchecked on a device (`v2/19d`).** A Not now that
  does not save lands as its sheet closes; the sheet says the failure from inside (`sheet-alert.ts`)
  and that copy goes when the sheet closes, a few hundred milliseconds later. Whether VoiceOver
  finishes it is unchecked on an iPhone.
- **A streaming answer's sheet cannot reload itself after two failures (`v2/19b`).** The `?sources=`
  reload names the answer's stored message id, which a live answer has only once it completes. Until
  then a failed sheet keeps the chunk-failed toast with Try again.
- **The greeting asks Paper's three questions, not the app's four (`v2/19a`, Q14).** `Suggestions.svelte`
  shows 'How has my bench moved this month?', 'Should I add weight to my squat?' and 'What should I
  focus on next week?'. PRD §12's examples were four, and the owner's answer decides whether the four
  return. Closes when the owner answers Q14.
- **An archived conversation is brought back from its own page, not from a row (`v2/20e`, Q10).**
  The old Archived sheet had Unarchive on each row; Paper's page draws no action on a row ('Open one
  to bring it back'), so a row only opens the conversation, where Bring it back is the one button.
  Bringing back several is one open and one press each. Closes when the owner answers Q10 (a
  per-row action would be one more control on the page).
- **An Archived page opened with a cursor that is no archived conversation reads 'Nothing archived
  yet' (`v2/20e`).** `?before=` is the cursor Show older reads without navigating, so no link
  leads there; a bookmarked URL whose conversation was brought back since lists nothing, as
  History's does. Closes if the owner ever bookmarks one, or with a shared cursor rule in
  `listThreads`.
- **The Coach route is at 61.1 KB of its 62 KB gate, over the spec's 60.6 KB target (`v2/20e`).**
  CI measured it at 61.1 KB after the row (run 47691479170), 60.9 KB on main: +0.2 KB for the top
  line's archived branch and the composer's switch, with the foot already in `Thread`'s lazy chunk.
  The next row that touches the route starts with 0.9 KB of room. Closes when a row takes weight
  off the route (the conversation's code or its notices moved into a lazy chunk).
- **A Bring it back answered on a page other than its conversation does not reach it (`v2/20e`).**
  A late answer acts only on the conversation's own page, so no focus moves and nothing reloads
  there; the one page it does load again is the Archived page (so the row goes). On another page, a
  list read while the write was in flight (History's Conversations) may keep a stale row until it is next
  loaded: not data loss, and the next visit reads the stored state.
- **What changes is one table, not Paper's four shapes (`v2/19e`, Q7).** Paper draws 'Wed · Full
  body · 3 sets, not 4', 'Distance · was 8 km · 6 km' and 'Lifting · 4 days, heavier'; a row
  carries a label, before and after in the server's words, so every row is Now and After, with its
  weekday under the label on the proposal's page when the rows fall on more than one day. Closes
  when the owner answers Q7 (the phrases need server words).
- **'Ask for a new one' is offered only on a stale re-plan (`v2/19e`, Q13).** Paper draws it on any
  superseded proposal; Propose again exists only for a stale re-plan. Closes when the owner
  answers Q13.
- **A decided proposal keeps its Why behind 'What it would have changed' (`v2/19e`).** Paper's
  decided pages draw no Why; the closed row holds it after the table and the impact, so a decided
  proposal still says why it was made, as the page did before. Closes when the owner says whether
  it goes.
- **Not now is one sheet for both answers (`v2/19f`, Q3).** Paper draws one field and 'Keep my
  plan', whose lead promises a new version; the app keeps both answers: Keep my plan rejects with
  the words as the reason, and a link, Ask for a new version, sends them to the coach as Ask for
  changes, only while the coach can answer (not while an answer runs, nor while the daily limit or
  a rate limit's wait shuts the composer). From a proposal's page that link opens the conversation
  with the sheet and the words in it (kept in this tab's session storage, and with a sheet whose
  code failed to load until it opens, for that proposal only), and a second press there sends
  them. Closes when the owner answers Q3.
- **After Accept the card says the app's words, not the coach's (`v2/19f`, Q8).** Paper's 'Done.
  Reverse lunges replace split squats in every Lower body session from Monday.' is a sentence no
  one writes; the card says 'Done. Applied as version 4.' with 'See it in your plan'. Closes when
  the owner answers Q8.
- **A proposal shows every row in the conversation (`v2/19f`, Q9).** Paper's caption says three
  rows; what changes is shown in full before Accept (a re-plan's are capped by the server, with
  '12 more changes not listed'). Closes when the owner answers Q9.
- **Only the newest open proposal's Accept is amber (`v2/19f`, D15).** Paper draws one proposal;
  an older open one keeps a quiet Accept that still accepts, and takes the amber one when every
  newer one is decided. A review's next cycle ('Choose a start') is not counted and stays amber.
- **A decided card in the conversation leads to its Why (`v2/19f`).** Section 7.3 drops the rows
  and Why from a decided card; Train's version says why for an applied one ('See it in your
  plan'), and every other decided card ends with 'See why', its page, where 'What it would have
  changed' keeps the Why. Paper draws 'See why' only for a superseded one. Closes when the owner
  says whether the row stays.
- **At a desk the open proposal is a sheet, not a column that stays open (`v2/19g`, Q5).** Paper's
  board 11 draws the proposal in a 457 px column beside the conversation, open with nothing
  pressed. From 1024 px a proposal is a row that opens BottomSheet's 496 px right-hand panel, a
  modal dialog that never opens by itself, with BottomSheet's own header (Paper's `Proposal` line
  over the title is not drawn, D23). A column that stays open is a new layout (`data-layout="split"`
  on the conversation). Closes when the owner answers Q5.
- **A proposal whose answer was stored as failed has no e2e (`v2/19f`, `v2/19g`).** The
  test-support faults fail every model call (`error`, `overloaded`) or time out a slow script, and
  no script proposes and then fails, so no seed stores a proposal after an answer stored as
  failed; `turnMs` landing between the proposal's tool call and the answer's end would be a race.
  Thread's `render.test.ts` and `thread-order.test.ts` cover it at unit level. Closes with a mock
  script that proposes and then fails (`src/lib/server/agent/provider/mock-scripts/test.ts`) and a
  spec that uses it.
- **A decision that fails while the panel shows another proposal is not said (`v2/19g`).** Accept
  one proposal in the panel, close the panel before the answer and open another's: if the first
  does not go through, its row reads 'Didn’t save' once the panel closes, but nothing announces
  it, as the conversation is inert under the panel and the panel says only its own proposal. It
  takes two decisions on their way at once with the panel switched between them.
- **A desk's row says nothing while a decision is on its way (`v2/19g`).** After the panel has
  closed with an Accept or Not now still going, the row reads 'Proposal' until the answer lands;
  the status line beside it says 'Accepting…' to a screen reader. Paper draws no busy row. Closes
  when the owner says whether the row shows it.
- **Where focus goes at a desk is checked on Chromium only (`v2/19g`).** Opening the panel focuses
  it (its Try again when the row says 'Didn’t save'), a decision moves focus to its sentence in the
  panel, and closing the panel gives focus back to the row, or to the card in a window narrowed
  below 1024 px. Safari on a Mac gives a clicked button no focus, so after a click there focus is
  not given back to the row when the panel closes. The owner's desk browser is Chrome.
- **Past proposals shows the newest five, then Show older (`v2/20f`, Q8).** Paper draws two or three
  and no Show older; decided proposals grow all season, so the first page holds five and Show older
  reads 20 at a time. Closes when the owner answers Q8.
- **Waiting for you lists up to 20 proposals, with no Show older (`v2/20f`, D7).** A 21st waits until
  one is decided. Closes when the owner has more than 20 waiting at once, or asks for a Show older
  there.
- **The Coach notices keep an `empty` kind only for `/design` (`v2/20f`, departure 2).** History
  says 'No conversations yet' in its own line, so the app no longer draws the greeting-below notice
  ('Ask about your training below…'), yet `coach-notices.ts` and `/design`'s `notice-empty` specimen
  keep it, which the spec's 20f row allows 'if unused' to drop. It stays so the specimen counts do not
  move in this row. Closes when a row drops the kind, the specimen and their design-coach count together.
- **Past proposals are newest proposed first, not newest decided (`v2/20f`).** Spec 4.1 says 'past by
  decision, newest first (the services' orders, unchanged)'; the service pages by created time, as
  `get_coach_proposals` does, and a decided-time order would change both. The two differ only
  when an older proposal is decided after a newer one. Closes when the owner asks for it (a
  `closed_at` keyset, the `owner_closed_idx` index exists).
- **A proposal's page reads History's list on a phone, where it is not shown (`v2/20g`).** The load
  cannot tell a phone from a desk, so every proposal's page reads History's first page too (five
  more reads, after the proposal's) and draws it hidden below 1024 px. Closes when the page can
  ask for the list only at a desk (a lazy read of `/coach/history`'s data), if the extra reads
  show in a budget.
- **History's group labels stay `h2` beside a proposal (`v2/20g`).** The list's title is an `h2`
  there (the proposal's is the one `h1`), and 'Waiting for you', 'Conversations', 'Past proposals'
  and 'About your coach' are `h2` too, siblings of it, not under it. Closes if the owner wants the
  labels one level down.
- **A review's proposal is no longer labelled in History's rows (`v2/20g`).** The rows say a title
  and a day or a state; the proposal's own page and card still say 'From your weekly review' or
  'cycle review'. The desk's old list showed the label until this row. Closes when the owner asks
  for the label on a row.
- **The home's rows are decided from the chosen period's weeks, not from the period or before it.**
  Design 4.3 shows a row when its view has something "in the period or before it". The home's
  Running, Muay Thai, Training load, Recovery and Body weight rows (`screens/home.ts`) are decided
  from what the period holds, because the overview has no "ever" flag and the home adds no query.
  A view with history only before a short period is left off the home until a longer period is
  chosen (v2/14b). Closes when the overview says whether a view was ever logged, or 4.3 is changed
  to match. The Strength row shows once a strength set was ever logged, and its words read the
  period: "No max yet" when the period has lifting but no lift with an estimated max, and "None in
  these weeks" when nothing was lifted in it, even for an owner whose maxes from before it stand;
  4.3 gives no row words for either case (v2/14b, v2/14c).
- **An off-plan line on Train names itself date first; plan lines lead with what they show.** The
  off-plan line (`src/routes/(app)/train/cards.server.ts`) is a group, not a link, so the label
  rule does not apply. Closes when both use one name shape.
- **`BaselineCallout`'s two-column form may be unreachable at the 28 px gutter.** No screen is
  known to give it 35rem, and no e2e asserts it. Closes when it is retuned or removed.
- **A section's sub-screens (an injury, a class, a tick list) have no URL of their own.** Browser
  Back leaves the section, asking first if there are changes, and the sub-screen's back link is
  the way back within it (v2/22a, `src/lib/ui/profile/subscreens.svelte.ts`). Revisit with
  shallow routing in `v2/25`.
- **Save shows on a sub-screen too, and a save's error on the main screen is not marked there.**
  When the error is on the section's main screen, nothing on the sub-screen is marked, though the
  notice says 'Check the highlighted fields' (`src/routes/(app)/profile/[section]/SectionScreen.svelte`).
  This comes from the v2/22a frame. Found in review of `v2/22d`. Closes when a save's error marks the
  field on the screen the owner is on, or the notice names the screen that holds it.
- **Exercises' search falls back to the 16 suggestions when the library can't load, and says
  nothing.** Offline, or with no answer from `/api/exercises` in 5 s, Add one… searches the
  device's suggestions (`src/lib/ui/profile/ExerciseSearch.svelte`); the owner's own words still
  save. Found building `v2/22d`.
- **The exercise search's field may not raise the keyboard on iOS Safari.** The field is focused in
  a `requestAnimationFrame` on mount, after the tap that opens Add one…, not inside the tap itself.
  Safari may not raise the keyboard for that focus, so the owner may need to tap the field
  (`src/lib/ui/profile/ExerciseSearch.svelte`). Found in review of `v2/22d`. Closes when a real
  iPhone raises the keyboard as the sub-screen opens, or the focus moves into the tap's own handler.
- **A new injury's screen closes when it is first saved; the list shows it again.** A sub-screen
  stays open after Save, but a new injury's draft key (`new:1`) becomes its stored id once saved, so the remounted editor cannot find the screen it had open and goes back to the list
  (`src/lib/ui/profile/InjuriesEditor.svelte`). Found building `v2/22b`. A new class does the
  same, back to Classes, where its row is (`src/lib/ui/profile/ScheduleEditor.svelte`, `v2/22e`).
  Closes if a save hands back each new row's id against its draft key, so the screen can follow
  it.
- **Adding a lift or a discipline is a pick from a list of radios, which `ChoiceGroup` otherwise
  keeps for recording an answer.** Paper draws "Add a lift" and "What else do you train?" as
  pick-one sheets. Arrow keys step through them without adding; a tap, Enter or Space adds the
  one picked and opens its own sheet (`src/lib/ui/profile/BaselinesEditor.svelte`,
  `src/lib/ui/profile/ExperienceEditor.svelte`). Found building `v2/22c`. Closes if `v2/25` makes
  them rows of buttons, or the owner accepts the pattern.
- **Goals still reorder with the arrows and the handle; Paper's long press and two-field form are
  not built (owner decision, 2026-11-23).** With two or more goals each row is as tall as its two
  stacked 44 px arrows (92 px), not Paper's 60 px; a lone goal's row is 60 px
  (`src/lib/ui/profile/GoalsEditor.svelte`, `src/lib/ui/profile/GoalSheet.svelte`).
- **Paper says 'Done in September' and 'Dropped in August'; the read model keeps no closing date,
  so Past goals says 'Done' and 'Dropped'.** The action sheet's line under a past goal's title is
  'Done.' or 'Dropped.' too (`src/lib/ui/profile/goals.ts`, `pastWhen`, `goalLine`).
- **A taper splice's deload is judged by the tail's first range.** A taper spliced into a block
  (`splice` in `src/lib/domain/programming/periodisation/replan.ts`) gives the tail a new lineage,
  so the Strength view, the weekly review and the cycle review read the tail's own bands: its
  deload is judged by the tail's first range × the deload's factor, not by the range the block it
  was cut from set. Found in m7r/06 reading `blockBands` in
  `src/lib/domain/programming/planned-targets.ts`. Closes when a deload in a spliced tail is judged
  by the range its block set, or a test pins the first range as the intended judgement.
- **A first program's marathon blocks, and a first block that is a marathon or half taper, carry no running targets (`targets.running`), so their race work, long-run targets and race week without a long run reach only next blocks and re-plans.** A first program's half base, build and peak blocks do carry them. Found building m7r/07 and checked again in m7r/08 (`src/lib/domain/programming/running.ts`). Closes when a first program's marathon and taper weeks carry their running targets.
- **Heart-rate zones in bpm show only on the session screen.** The live run workout
  (`src/routes/workout/run/run-log.ts`) shows 'Zone 2' without bpm, and the coach's diff, a re-plan's
  changes, a session edit's change line (`segmentWords` in
  `src/lib/server/services/programs/edits.ts`) and `/design` read 'HR zone 2'
  (`src/lib/domain/training/describe.ts`). The plan's
  `hr_zones_set` decision keeps the rates of the day it was built, so after the owner edits them it
  can differ from the session screen until the next plan. Found building m7r/10. Closes when the
  workout shows bpm and the words agree.
- **A fight-camp week can lose a conditioning session twice over.** The other stage counts room the way placement does and leaves out what does not fit (`generator.camp_left_out`). Placement then treats conditioning as hard Muay Thai, so in a week where every free day sits next to a heavy lift it can drop the one the camp kept (`placement.every_day_clashes`). See journey with no classes in `placement.test.ts`. The owner sees both decisions. Found building m7r/09 (`src/lib/domain/programming/other.ts`). Closes when the camp's room count asks placement's clash rules, or conditioning is placed before the lifts.
- **In a tight fight-camp week, a held strength goal gives the camp no session.** A held lifting dose is M3's two-session maintenance split, and the camp takes a strength session only while the sessions left keep every major group at the week's `setsPerGroup` minimum (`generator.camp_room`). One session of that split never does, so in a week with no free day for them the camp's pad work, conditioning, technique and sparring are left out with `generator.camp_left_out`: recorded, not planned. journey's and multiGoal's camps show it (`src/lib/domain/programming/generate-combat.test.ts`). Found building m7r/09 (`src/lib/domain/programming/other.ts`). Revisit when doubles or a three-session maintenance split are allowed.
- **The camp counts a held goal's sets before the volume and progression stages.** So its check is strict in full weeks and loose in light ones: in a light week it compares the scaled minimum with sets not yet scaled down, so a tight fight week could take a lift and end below the band the analytics judge it by. No scenario does today. Found building m7r/09 (`src/lib/domain/programming/other.ts`). Fix by checking after the volume stage.

- **A send can be 'busy' behind a summary made ahead, in two cases.** The send waits for a
  summary still being made only when that summary is the owner's newest run (`settle` in
  `src/lib/server/agent/rollover.ts`): a run started since on another conversation, or a review's
  write-up, ends the wait and the send finds the summary still live. And after a crash mid-summary
  the run stays `running`: the next send waits the full 75 s, and is busy until the run is 210 s
  old. Closes when the wait reads this conversation's summary run and honours the stale limit.
- **A thread summary's note that fails to save fails the send.** The summary run is marked failed
  and the turn ends with an error, though a summary is meant never to fail a turn. The next send
  summarises again.
- **A block re-planned for new priorities before S6's fix stays cut in two.** A version whose
  generator starts `perfo-replan/1+` may hold the block it re-planned as two rows of the same
  phase: the weeks before the re-plan under the block's lineage, the rest under a new one. No
  data is repaired, so such a program reads as it did: the plan lists both ('Fight camp · Week 1'
  done, 'Fight camp, now · Weeks 2 to 6'), Today's block end counts the second's weeks, and its
  cycle review covers the second only. Not checked against production (no agent reads it). A
  later re-plan in the same phase carries the second on, not the first. Closes when a check of
  production finds no such version, or the program holding one ends.

- **A goal's action sheet, four small faults.** A status change the goal schema refuses says only
  'That didn’t save. Try again.' and not which field (`GoalActions.svelte`; Change the details
  shows it). A screen reader hears 'Keep it' and not the question when Delete it asks. A change
  that fails after the sheet is closed says nothing. And 'It varies' picked with other times reads
  'Morning, it varies' in Schedule's When answer. Found reviewing v2/22e; none loses data.
- **Two chart defaults from the Progress design are applied, not yet confirmed (v2/14a).** Paper's
  highlighted bar is the latest complete week, not the week in progress (Q8: a plain column's ink
  and the 'so far' outline follow it). Past bars take `--chart-muted`, 3.7:1 dark and 3.1:1 light
  on the canvas, not Paper's `#55555C` at 2.7:1 (Q13). Closes when the owner confirms both, or
  asks for others (docs/decisions.md, 2026-12-05).
- **`getWeekSoFar` has no screen (`v2/14c`).** Progress's This week left the page; the service stays
  for Today to use later. Closes when a screen reads it, or the service is removed.
- **Progress's v2/14 questions and contradictions (`v2/14c`).** Q1 to Q14 and C1 to C4 of the v2/14
  spec are open owner questions, each with the default built (docs/decisions.md, 2026-12-05). Q14's
  two cited titles keep their names until the first full run after v2/14g; their bodies say what
  they check now. `main-screens.desktop`'s "is wide: …" sees the home of an owner with this week
  at most, one readable column, so the split it is cited for (prd-07 7.7, prd-16) is proven by
  `progress.serial`'s "the list sits left of the lead …"; the renames move the citation there.
- **Progress at a desk, defaults not yet confirmed (`v2/14g`).** Built from spec 8
  (docs/decisions.md, 2026-12-05). A view at a desk has no back link, as Paper draws none: the
  list is beside it, and the rail's Progress is the way home, which opens the home over 12 weeks,
  not the period shown. The list names the views at every width, not Paper's lifts (Q10), and the
  home's recent rows are weekly points, not sessions' top sets (D14). The home in a state (nothing
  yet, the first week, an empty period), a home that failed to load, and a view whose home failed
  or is in a state are one readable column with no list; nothing yet stands 272 px down that
  column, under the period line Paper does not draw (`v2/14d`, below). The view's or the
  lead's subject is a line over the sentence at a desk only, and the column starts 48 px down at
  every desk width, as Today's. A view whose list failed, a view in the first week and a failed
  view beside its list are each pinned by a desktop test in `progress.serial`. Closes when the owner
  confirms them or asks for others.
- **Progress's detail pages, defaults not yet confirmed (`v2/15`, first built by `v2/15a`).** The
  How it's worked out page of every view and the home (`/progress/{view}/how`) is built from the
  spec's defaults, not the owner's answers. Q5: the period line is drawn on it, though Paper draws
  none on How, as its figures follow the period. Q13: the cited e2e titles keep their words while
  their bodies walk How's page. D1: the views' pages are one route, `[view]/[detail]`, not a
  `?show=` on `/progress`. D2: `/progress` sends a summary of each screen, without its How. D3: How
  lists its technical figures under "The figures", a label Paper's frame does not draw. A view or
  detail that does not exist is a 404 (`/progress/general/how` too: the old id's alias is
  `/progress?view=general` alone). A How page is not readable offline: it is a server-loaded
  route that is not precached, so offline the link, and the back link and the browser's Back from
  it (client navigations whose data request fails), land on the (app) error boundary's offline
  state, where the disclosure it replaced was readable once Progress had loaded; the exercise page
  behaves the same way. Only a period switch on the page is cancelled offline. CI measured the
  budgets: `/progress` is at 60.8 KB of its 62 KB initial JS and the precache at 292 files and
  1,096.0 KB of 300 and 1,100 (docs/performance.md), so little room was left for the later
  sub-rows; it reached 61.7 KB, and `perf/progress-headroom` took it to 60.3 KB (CI's budgets, −1.4 KB,
  1.7 KB of room) for `v2/17h` and `v2/18d`: `v2/17h` took 0.8 KB (61.1 KB) and `v2/18d` 0.7 KB (61.8 KB, CI run 47802006615), so 0.2 KB was left
  for `v2/18e` and `v2/18f`. Focus after Try again and after a period switch whose read fails are as on
  `/progress`. `v2/15b` adds the chart as numbers (`/progress/{view}/numbers`) with these
  defaults: D4, every table twin is kept, closed, under 'Every chart’s numbers' on that page, not
  under How; its rows are every slot of the lead chart's twin (the week in progress and the weeks
  with no value, a lift's weeks before its first estimate, and Muay Thai's and Consistency's weeks
  before the first workout or the first week with something due, included; the weekly distance and
  training time, on Running, Training load and the home, start with the owner's first workout, as
  their charts do, where the twin lists the whole period), each row's number the one the twin
  shows, a sum's zero (a week off) said as a gap, a week with sessions but no recorded time said
  'No time recorded' (quiet, no number); a screen with no chart is titled 'As numbers' (a failed
  read takes its view's title) and says 'Nothing to count yet in these weeks.' with no twin. By
  month the week in progress is one row, 'This week', before the months, and a month's adherence
  adds the counts of its complete weeks (those whose Thursday is in it). **Owner question (by
  month):** a complete month's number is its weeks' mean (`byMonth`'s reducer, the chart's own),
  not a monthly total, while spec 6 words the lead 'How far you ran each month' and the row 'November
  24 km'; a reader takes 24 km for November's total. Options: word the lead 'Your average week, each
  month', or total the months. Consistency's month row says the summed 'x of y' while its number
  is the mean weekly rate, so the two differ when weeks have different sessions due. A failed
  numbers read is titled by its view ('Strength · Progress') while its hidden h1 says 'As numbers'.
  Only 'Everything' past two years buckets by month. Closes when the
  owner confirms these or asks for others, and when a detail page is held offline or Back offline falls back to
  history; the later sub-rows of `v2/15` add their own Q and D items to this entry. `v2/15c` makes
  each Look closer row a link to its page (`/progress/{view}/{detail}`) with these defaults: Q10,
  Muscle groups' label over its rows is 'Hard sets last week' ('Hard sets this week so far' before
  a week is complete), as the app judges the last complete week, not a mean week; Q12 and D6,
  Weekly volume, Effort and New records, which Paper does not draw, take Muscle groups' shape (a
  sentence, then rows); D7, a page the view has no closer for in the period (the view is in a
  state, or the period holds nothing of it) says the view's state words, else 'Nothing to show
  here for the last 12 weeks', with a row back to the view; All lifts' page is the plain list the
  disclosure was, under the title 'Lifts' with no search, until `v2/15e`. `v2/15d` words Running's and
  Recovery's pages with these defaults: Q8, Best efforts' Easy heart rate is '146 bpm' with no
  change; D9, Longest run has no day (the service gives the period's longest distance, not its
  run); Heart rate tracked on too few runs to average says 'Heart rate needs a few more runs to
  average', the spec having no words for it ('isn’t tracked' would be untrue); Weekly volume's first
  week says 'You’ve done 12 hard sets so far this week' and a mean under 0.05 a week says 'You do
  fewer than 0.1 hard sets a week', words the owner has not seen; Your notes counts the period's
  check-ins and the week in progress's, as its row does. Weekly volume's 'more' and 'fewer than
  before' follow the hard sets' direction, not whether more is good. Best efforts lists each distance's best
  effort, then each reported race after them (all the races after all the best efforts, as the
  spec reads); over Everything a reported race with no day and nothing dated says 'You raced a
  10K' with no time, words the spec has not given; a race dated after today reads as its date,
  is never the newest, and with nothing else the sentence says 'No best effort'. Pace by run
  type names the pace the Running view's clause names (its rowed types' order), else the first
  that moved. The way back is the browser's Back after a link, a goto or one step Forward from the
  view; after a Back (a page returned to from the page after it, as How from its numbers) it is a
  link, which opens the view at the top, as SvelteKit's `afterNavigate` does not say what the
  entry before a Back arrival is. A Look closer page is read
  from the server like How's, so offline it is the (app) error boundary's offline state, where the
  disclosure was readable once Progress had loaded. `v2/15f` (the lift's words, drawn by `v2/15g`) adds: Q1, the
  lift's chart and sentence are the estimated max (so its change equals Strength's row), the best
  set of each week is Week by week; Q4, a new lift waits in weeks, as Strength says; Q11 and D12,
  the profile's maxes and tags are in How, and a lift with no estimate says so. Where the spec's
  states could say something untrue it is narrower: 'empty' needs no session of the lift in the
  period; 'new' is a lift whose trend has too little data, and it counts the trend's weeks ('Two
  more weeks' beside 'So far you have four'); a lift with one estimate in the 4 weeks whose
  12-week trend has a verdict is 'thin' (the sentence, no wait line, no chart, and the draw of
  `v2/15g` must handle that fifth state); and a new lift with a session but no complete estimate
  says 'So far you have none', not 'You haven’t done it yet'. A lift's Week by week lists every
  week of the period, so a long period of a lift begun last month has many 'No back squat this
  week' rows. A lift not measured in reps (a carry, a plank, a hold) has no estimate, says 'it’s
  measured in distance, not reps' (or time), has no Best set row, and its week or session says
  its load or only 'Done', its numbers lead is 'Your plank each week', How explains no best
  set, and a lift that can hold no record says 'The plank keeps no records.': Paper does not
  draw one and the words are a default. A record from
  another year says the year ('2 Nov 2025'), a derived choice. 'Best set so far' for an empty
  period is the heaviest set of the lift's latest five sessions, which can be below its best.
  `v2/15e` redraws All lifts' page (the plain list above is gone) with these defaults: Q6, a lift
  done without a load is a row of its sessions in the period ('3 sessions') with no change;
  Q9, `TextField` gains an optional leading icon (its magnifier is drawn at 18 px with a 2.33
  stroke in the 24 grid, which is Paper's 1.75 px at 18 px) and the sprite a `search` icon; D13,
  the search ignores case and accents and its count is announced. The list and its counts are
  the period's weeks and this week, at 4 weeks too (the 12-week trend only shapes a lift's figure).
  The first week of lifting, and a period with no lift after lifting before it, say the view's
  words with this week's lifts under them and no search; a lifter who has not lifted has none. A
  loaded lift with too few estimates in the period reads as Strength's row does ('no estimate
  yet'), not as a lift done without a load. A search that finds nothing offers the list over
  Everything, a period with no lift the next longer one. A 'Look back over …' row of this page
  hands the focus to the new page's title; the home's `look-back-longer` row, and the others
  that replace a page, still leave it on the body.
- **A Progress view opened by its link reads the home too (`v2/14g`, spec 8.1).** The list beside
  a view is the layout's read of the home, which runs on every load of `/progress` and on a period
  switch, on a phone too, where the list is not drawn. The overview service reads the strength,
  running and general dashboards inside it, so a view's own dashboard is read twice in that
  request, once for the list and once for the view. A view picked from the list reads the view
  alone; going back to the home reads it again after it shows (home-read.ts), a second request as
  v2/14f's page made one. `pnpm db:explain` gates the deep link's page data (the home and Strength
  at 'all' together) but only records its time, as its harness runs the two reads in turn on one
  connection. Closes if the two reads share one facts loader per request, or the owner prefers a
  phone that reads only what it draws.
- **A view the home does not list has no row marked as the page (`v2/14g`).** At a desk the list
  beside a view shows the home's rows, and the home lists Running only with distance in the period
  and Recovery only with a judged note in it (`screens/home.ts`), where spec 4.3's table shows
  Running for a run ever. A view opened by its URL or a coach link with nothing in the period (no
  runs in the last 4 weeks) sits beside a list with no `aria-current` row. Found in the v2/14g
  review. Closes when the home lists a view by 4.3's rule, the list keeps the shown view's row
  (which 4.3 does not draw), or the owner accepts it.
- **Progress's failed screen is not an alert, and Try again leaves no focus (`v2/14g` review).**
  "Your progress didn’t load" replaces a view without `role="alert"`, so a screen reader is not
  told when a view picked from the list at a desk fails; after Try again succeeds the button is
  gone and the focus falls to the page, so the next Tab starts at the skip link. Today's "Couldn’t
  load today" and Profile's sections behave the same, so Progress was left to match them. Closes
  when the app's failed screens take one rule (an alert when it appears after a navigation, the
  focus on the new heading after Try again) and Progress follows it.
- **Progress's Strength and Running defaults, not yet confirmed (`v2/14e`).** Built from spec 6.1
  and 6.2 with these choices (docs/decisions.md, 2026-12-05): a lift short of a trend says "Two
  more weeks", not 6.1's "sessions", as its trend counts weekly estimates; the answer under Best
  efforts and races names the app's distances ("10K in 48:12", not "10 km"); Heart rate answers
  with the easy runs' average and, without one, the first run type's, named ("146 bpm, long
  run"); Pace by run type lists every type, the kept hooks (`pace-type`, `pace`) on a type's first
  row only, and holds the pace twins, which How then leaves out (each twin drawn once, not twice
  as 6.2 lists them); a pace row's change is per km or mile in the owner's unit; a muscle group's
  status sits in the 64 px change column and wraps; a view with nothing in the period says so of
  the period ("No runs in the last 4 weeks", S3) when its own kind was logged before it, and "No
  runs yet" (S1) when it never was (v2/14f: each view asks for its own first day, `firstOf`).
  The running service still reads the first workout of any kind at every period, as v2/14e made
  it (one query on the view and the coach's running reads), though the view now reads its own
  day beside it. The Strength sentence reads the strength verdict over every key
  lift, without the overview's check that a strength session falls in the trend's weeks. Closes
  when the owner confirms them or asks for others.
- **Progress's Muay Thai, Training load, Consistency and Recovery defaults, not yet confirmed
  (`v2/14f`).** Built from spec 6.3 to 6.6 (docs/decisions.md, 2026-12-05). Three questions for
  the owner, each built with the default named: with no plan, Consistency says the sessions a week
  ("You train 5 sessions a week, with no plan to count against") where spec 6.5 says the period
  total (the sessions tile's value); Recovery's second sentence comes only when a measure moved
  (none when all hold); and under one class a week Muay Thai's sentence says the count ("One class
  in these weeks"). Other choices: a figure said "a week" counts the weeks since the owner's first
  workout, a week off among them a 0, so a weekly chart can start "0 km a week in August" for a
  lifter who began running later; a plan that starts this week reads "…, and your plan is counted
  after Sunday"; Your notes counts check-ins ("12 check-ins"), with the latest written notes under
  it; an owner back this week after a break longer than the period is told the period was empty,
  with this week's rows (spec 7 has no words for a return); Muay Thai's minutes are those of the
  sessions typed Muay Thai, which its rows count, not 6.3's combat share of training time by
  discipline; Recovery's Everything starts at its first note when that is before the first
  workout, its trends still from the first workout; Training load's and Consistency's How add
  "Up, level, down" (and Training load the time trained's method) to the items 6.4 and 6.5 list;
  the rows of a list with no change column, unless wide, take the value at the row's end, up to
  60 % of it; a first week's rows are each view's own (classes, sessions, time, check-ins so far,
  or done of due). The Look closer and How keying is proven by a switch from Strength to Running,
  as no period of the twelve-weeks history changes a view's Look closer rows. Closes when the
  owner confirms them or asks for others.
- **Running's trends read the weeks before the owner's first workout as weeks without a run.**
  The running service zero-fills its trend weeks (`trendOf` over `weeklyRunning`), where the
  general service leaves the weeks before the first workout out of every trend (`sinceFirst`). An
  owner who began five weeks ago can read "You run 20 km a week now, more than before", the
  "before" being seven weeks before they began. Found in the v2/14f review round, putting the one
  rule for "a week" into the running service's means, which now count from the first workout.
  Closes when the running trends start at the first workout too.
- **Progress shows its period line to a new owner (`v2/14d`).** Spec 7 (S1, "Nothing yet") draws
  no period line. The line stays in every state, as the chip row did, because `e2e/offline.e2e.ts`
  asserts it on an owner whose history that spec does not set. Closes when S1 drops it with that
  assertion moved to a seeded owner, or the owner keeps it.
- **A stepper shows a value off its step rounded to the step (`NumberStepper`).** It is stored
  exactly and kept through a focus that types nothing, but 24.5 km on a whole-km step shows 25,
  and − and + land where rounding puts them: 24.5 goes up to 26 and down to 24. Found in the
  review of PR 758, which kept only the commit rule. Closes with a decision on how such a value
  is shown and stepped.
- **A key step while typing in a stepper drops what is typed next (`NumberStepper`).** An arrow,
  Page, Home or End key pressed while editing ends editing, but the input keeps focus, so digits
  typed after it are never stored (focus Weight, press ArrowUp, type 90, Tab: 90 is lost). On
  `main` before PR 758 too. Closes when a key step leaves the field editing.
- **A hover preload of a link into Progress can write a due review and hide Today's line (v2/17h).**
  Progress's home load writes the reviews that are due (`ensureDueReviews`), and SvelteKit runs a
  page's load when it preloads a link on hover or touch. A link to `/progress` (a
  Today card's) hovered while a week or block review is due writes that review before the owner
  opens Progress, so Today's 'This week, Review ready' line is gone on the next visit to Today
  (it shows only while the review is unwritten). Nothing is lost: the review exists, and Progress's
  Reviews row opens it. Found in the review of PR 887. Closes when the write moves out of a load
  that a preload can run (a form action, or `data-sveltekit-preload-data="tap"` on those links).

## Season journey defects

Found by the season journey (`e2e/season-story.ts`, run by `e2e/season.serial.e2e.ts` and
`e2e/season-desktop.serial.e2e.ts`). The story marks each open one where it meets it with
`knownDefect` (`e2e/known-defect.ts`): the marker asserts the right behaviour, passes while that
fails, and fails the story with "defect S… looks fixed: remove this marker" once it holds. Delete
the entry and its marker in the change that fixes it. Closed: S1 by v2/18c (Progress's Body weight
view), S4 by #670, S5 by #668, S7 by #669, S8 by the change that has the results stage restate the
starting load of each lift it moves (`src/lib/domain/programming/stages/results.ts`), so the next block's preview states the share
the block starts at, and S3 by the change that has the weekly review's running rule judge each run
in the unit it is planned in (`src/lib/domain/programming/review/next-week.ts`), so a week run
short of its runs planned by time shortens next week's runs, in whole minutes, and S10 by the change
that carries the fight week's strength limit on its targets (`strengthLimit`, from `fightCampWeeks`
in `src/lib/domain/programming/periodisation/fight-camp.ts`) to placement
(`src/lib/domain/programming/placement.ts`), so the fight week plans strength only on the days
before the fight's last 4 and leaves the rest out with a decision, and has event protection judge
strength in those days (`src/lib/domain/programming/evaluate/concurrent.ts`), and S6 by the change
that has a re-plan for new priorities whose season goes on in the phase under way carry the block
across its start on as one block (`kept` in `src/lib/domain/programming/periodisation/replan.ts`),
stored under the block's lineage from its first Monday (`src/lib/server/services/programs/replan.ts`),
so the plan lists the block once, Today counts all its weeks and its cycle review reads it whole.

- **S2. No screen records recovery notes (sleep, soreness, energy).** `recordRecoveryNote`
  (`src/lib/server/services/training/log.ts`) is called only by test fixtures
  (`src/lib/server/test-support/analytics-fixtures/dashboards.ts`); no route or component writes
  `recovery_notes`. The fatigue rules read soreness of 4 or more and sleep under 6.5 h
  (`src/lib/domain/programming/rules/results.ts`), so two of the 'high' fatigue signals can never
  come from the owner. PRD §10 (recovery notes) and §11 (the weekly review's recovery and
  fatigue). Reproduce: finish any workout, then look on its finish sheet, Today, Progress and
  Profile for somewhere to say "slept 5 hours, sore 4 of 5". Marked in act 5 (a recovery control
  on Today or a finish sheet). Closes when the owner can record one and the review reads it.
- **S9. Open product question: does a class of unknown intensity count as hard Muay Thai?**
  PRD §5: "Don't blindly schedule heavy squats right before hard Muay Thai". The season's owner
  enters a Muay Thai class on Tuesday and Thursday evenings and leaves its intensity at "Not
  sure". The app assumes moderate (`DEFAULTS.commitment_intensity` in
  `src/lib/domain/programming/rules/defaults.ts`, target RPE 6), and its rule guards only hard
  Muay Thai (`heavy_lower_before_hard` in `src/lib/domain/programming/interference.ts`). So the
  camp's build and peak weeks (2 to 5) put Strength A, a back squat top set at RPE 8 and 81 % of
  the estimated 1RM, on the Monday before Tuesday's class, and Strength B, deadlifts at RPE 8, on
  the Wednesday before Thursday's: eight pairs. The weeks' evaluations, which Train's week notes
  list, hold no finding on them. Whether a 90-minute class the owner was not sure about counts as hard is the
  product question; the owner never said it was moderate. Reproduce: onboard with a strength goal
  and a Tuesday and Thursday evening Muay Thai class, intensity "Not sure", build, and open week 2
  on Train. Marked in act 1 (no heavy lower-body session the day before or earlier the same day as
  a class, unless its week states the trade-off), which is stricter than the PRD's words and the
  app's rule: the app follows its own rule here. Closes when the owner decides: guard a class of
  unknown intensity (then the plan moves the work or Train states the trade-off), or keep the rule
  to hard Muay Thai (then the check and its marker are removed).

## Stale documentation

- **A desktop test's title says "a card" (v2/05a).** `e2e/onboarding-desktop.serial.e2e.ts`'s
  welcome test is still titled "each step a card with its actions in view", because
  `scripts/traceability/rows/m-2.ts`, `prd-01.ts` and `prd-02.ts` cite that title. The step is a
  480 px column now, with no card. Closed by: renaming the test and those three rows together.

- **milestones.md lists M8 and M9 as Planned.** M6's and M7's rows and criteria are updated. The
  git history holds merged slices for M9; the current counts are in [progress.md](progress.md). No
  evidence is recorded against M9's criteria. Closes when each milestone's criteria are run and the
  table is updated.
- **The README repository map marks the coach as "(M5)" and the offline store as "(M4)"**, as if
  both were still to come. Both folders hold shipped code.
- **The app icons and favicon still use the old lime.** `static/favicon.svg`,
  `static/icons/*.svg` and the PNGs in `static/icons/` carry the volt lime `#c8f031`. Their canvas
  `#0a0a0b` matches Instrument v2's canvas again, as the theme colour and manifest do. The rail no
  longer draws the brand mark (`v2/03c`); its strokes stay in `static/brand/`. Closes when an
  icons row regenerates them with `pnpm icons`.
- **The PRD still asks for an emailed sign-in link (section 13).** `docs/product-requirements.md` is
  the owner's brief, kept verbatim. The owner dropped the link on 2026-11-07 and changing the
  owner's email on 2026-11-28; [decisions.md](decisions.md) is what holds.

## Verification gaps

- **No e2e opens the Fix editor on a refused skip (`v2/11g` fix round).** A refused `set.skip` opens
  the editor on the undo step: the dialog stays named 'Fix set n' and 'Undo skipping set n?' is a
  line under the red 'Not sent.' one. No sync spec raises a refusal of a skip
  cheaply (a skip carries a place and a unit, no value to bound), so that screen is read from the
  markup only. Closed by: a refusal the server gives a skip, injected in `workout-sync.serial`.
- **What CI's e2e run must still prove on logging a weight (`v2/18d`).** Proven by CI's e2e run on
  the fix round's head (run 47802006615: 23 of 23 in `e2e/progress-weight.serial.e2e.ts`): Log, the
  replaced day, Which day?, An earlier day, offline, the failed chunk and its Try again, the first
  weigh-in, the dialog at a desk, the × and Back and Forward and a future date, each sheet step
  with axe in both themes. The budget there was `/(app)/progress` 61.8 KB of 62 and a precache of
  294 files and 1,084.1 KB of 300 and 1,100, +2.3 KB on main's 1,081.8 KB. **CI's WebKit leg does
  not run this spec** (its serial job ran the journeys and the season's files), so the parts that
  differ on WebKit stay unproven until `verify-coach` runs the spec on WebKit or a person tries it
  on an iPhone: the focus after a sheet that a tap opened (a tap focuses no button, so
  `BottomSheet` records no opener, and the sheet itself puts the focus on Log or the weigh-in
  that was changed), the date field's `oninput` clearing its error, and the × press. The spec's `Starts from yesterday’s 80.0 kg` for an earlier day reads `today’s` in the
  spec's own order of tests (today already holds a weigh-in by then): the test says `today’s`.
- **What CI's e2e run must still prove on changing a weigh-in and Weigh-ins (`v2/18e`).** Written
  and not run here (no Playwright on this machine), in `e2e/progress-weight.serial.e2e.ts`: an entry
  opens the sheet at its weight and day and Change saves it (same id), Delete asks once (Keep it
  goes back with the focus on Delete this entry, Delete for good deletes and the focus goes to the
  first row), a weigh-in deleted behind the sheet says it is already gone, Earlier entries opens
  Weigh-ins by month with Show older three months at a time (the focus on the first row it
  brought), a change and a delete from Weigh-ins, the failed read and Try again, the failed chunk,
  and the desk's one readable column, with axe in both themes on each open step. Not proven: the
  same WebKit parts as above for the entries' buttons (a tap that focuses nothing, then the
  sheet's focus return); a second failed fetch of the sheet reloads with `?tool=weight`, which
  Weigh-ins ignores (the owner taps the weigh-in again) and which opens the log, not a weigh-in,
  on Body weight. `db:explain`'s `/progress/weight, 3 months` and the budgets job are CI's
  (CI run 47820000516, the fix round's head: `/(app)/progress` 61.8 KB of 62, `/progress/weight`
  53.1 KB, the precache 290 files and 1,085.7 KB; run 47814457341 read 52.9 KB before the rows'
  Spinner and pointer wiring). `v2/18f` kept its page-side code to one Goal button and `ListRow`
  props (docs/performance.md). When an entry
  is tapped on the home and the sheet's code is still on its way, the spinner shows on Log, not on
  the entry (`busy={logSheet.busy}`): a fix would add bytes to the home's chunk. The home's entry
  buttons (`FigureRows`) have no press tint (spec 3.5 asks for the `ListRow` tint on press; spec
  13.4's fallback allows `FigureRows`, which only changes the name's colour on a fine pointer's
  hover); Weigh-ins' rows have it.
- **What CI's e2e run must still prove on the goal (`v2/18f`).** Written and not run here (no
  Playwright on this machine), in `e2e/progress-weight.serial.e2e.ts` ("the goal (A)" and the desk's
  Goal): Set a goal opens the sheet at today's trend, Enter commits a typed goal and the rate line
  follows, a loss asks once about a cut (Switch sets the phase, the focus lands on Goal, which ends
  the phone's top line), Keep holding my weight leaves the phase, By takes a date after today and
  gives the focus back to By, What next holds a reached goal with no phase question, Clear the goal
  ends it (the focus on Set a goal), and at a desk Goal ends the column's name line and opens a
  480 px dialog, with axe in both themes on each step; and on Weigh-ins, the focus on the first row
  after Try again. Fix round 1 adds: Keep, then Switch in the same moment, posts no phase; closing
  the phase question with Escape or the × keeps the goal, says `Goal saved` and writes no phase;
  Goal is 44 px wide. Holding at the trend to one decimal is a maintain goal, proven on Postgres
  (`tests/integration/weight/goals.test.ts`). Not proven by any test: a goal's answer that comes
  back after the sheet closed (Escape, the scrim, × or Back while Save goal, Switch or Clear the
  goal is saved) says its words, as the sheet closes or at once after (the smaller of the two fixes
  the review offered: the close is not refused while saving, which would need a new `BottomSheet`
  prop); the midnight restart's focus on the control that opened the step it left, and its wait
  for a refused weight or day; `Clear the goal` keeping the focus when it fails; Switch described
  by the question's words. A second failed fetch of the sheet reloads Progress with `?tool=weight`,
  which opens the log, not the goal the owner asked for (Goal, Set a goal or What next): carrying
  the mode would add bytes to the home's chunk, which has 91 B left; the owner taps Goal again. WebKit is unproven as for `v2/18d` (a tap focuses no button: the sheet's own
  `land()` puts the focus on Goal, Set a goal or Log). Not proven by any test: the phase question
  surviving the owner's day turning while it is open (the midnight restart waits for it, and for a
  failed save's line), which needs a clock moved under an open sheet. Goal is one button that CSS
  places at the phone's top line and the desk column's name line (spec 3.2 and 7 draw one in each,
  `weight-goal-link` and `weight-goal-aside`): the home's budget had room for one. Earlier entries
  now fetches the sheet's code as it is pressed too (the rows after the entries share one
  `ListRow` call), which Weigh-ins then uses.
- **v2/11e is over the budget plan on `/workout` and on the precache.** CI on its fixed head (run 47790093376) against main at `231807da` (run 47783481199): `/workout` 58.5 to 59.3 KB (+0.8 KB,
  §15 allows +0.3 KB), `/workout/run` 58.2 to 58.9 KB (+0.7 KB) and the precache 1,077.3 to
  1,080.2 KB (+2.9 KB, §15 allows +1.5 KB); the limits are 62 KB and 1,100 KB
  (docs/performance.md). The strength view hosts the picker's and the form's screens in the
  initial chunk. `v2/11f` took the precache back by 2.2 KB (1,081.8 KB on the builder's Node
  build of its base, to CI's 294 files and 1,079.6 KB, run 47804023303) and left `/workout` at
  58.9 KB JS and 8.7 KB CSS and `/workout/run` at 58.5 KB. Closed by: a later row's deletion
  taking `/workout` back (`v2/11h`'s and `v2/11i`'s), or the owner accepting it.
- **What CI's e2e run must still prove on Body weight's How (`perf/progress-headroom`).** The
  room for `v2/17h` and `v2/18d` is measured: `/(app)/progress` at 60.3 KB of 62, so 1.7 KB of room
  (CI run 47769440978; `v2/17h` took 0.8 KB and `v2/18d` 0.7 KB, so 0.2 KB is left for `v2/18e` and `v2/18f`), the precache 290 files and 1,045.0 KB (docs/performance.md, "Room on
  Progress's home"). Not proven
  until the e2e run on the pull request, in `e2e/progress-weight.serial.e2e.ts` ("How's code") and
  `e2e/design-charts.e2e.ts`: that the browser keeps the server's How as sent (an opened table
  twin stays open and the chunk is not fetched), that a client navigation's empty How is busy and
  a missing chunk reloads the page on opening How, that after a period change at a desk How is busy
  and holds none of the last period's rows until its code arrives, and that Try again keeps its
  focus offline. Nothing else rests on an estimate. Unit tests cannot hydrate (no DOM in `unit`),
  so `PlainChart`'s focus move after a successful retry (WebKit only: Chromium reloads) is proven
  by no test at all. **WebKit is unproven for these specs** (the next entry).

- **WebKit is unproven for Body weight's How and Progress's plain chart (`perf/progress-headroom`).**
  The specs that cover them, `e2e/progress-weight.serial.e2e.ts` ("How's code", both tests) and the
  plain chart's Try again in `e2e/design-charts.e2e.ts`, run in `serial-chromium` and
  `iphone-chromium` only: CI's WebKit run is the PRD journeys and the season's phone file
  (`NIGHTLY_WEBKIT` in `scripts/ci-legs.ts`; `LEGS` in `e2e/projects.ts` allows more, CI does not
  run them). So how WebKit hydrates the kept markup, empties it on a period change and takes the
  focus after Try again has not been run. Closes when a scheduled leg runs these two files on the
  iPhone WebKit project, or a person tries them on an iPhone.

- **The leaving sheet's Discarding step shows its busy and error states only on a start that
  never landed (v2/11b).** Discarding an ordinary workout folds the abandon into the view at once,
  so the workout turns empty and the menu closes before the write settles: a failed abandon write
  shows the store's not-saved state, never A7's red line. The busy row and the line are reachable
  only through a refused or stuck start (`store.discard`, `store.tryAgain`), which only
  `start.test.ts` covers, at unit level; no e2e drives them from the menu. Closed by: an e2e that
  seeds a refused start and fails the discard, or removing the two states from A7.
- The Add session sheet has no e2e or verify-coach coverage yet.

- **`e2e/reviews-sections.serial.e2e.ts` hit `deadlock detected` once in `afterAll`'s
  `resetReviews` (v2/17b, CI run 47645446749, shard 2/4, passed on retry).** The list's loads now
  write, so a load still in flight when the TRUNCATE in `resetPrograms` ran is the likely cause;
  that is not confirmed, and nothing in the spec guards against it yet (a wait for the load state
  does not, since a client navigation's requests come after the page's network first settled).
  Closes when the shard shows no deadlock over ten runs, or when the cause is found and named here.

- **`/design` → Workout has no specimen of the last set, Done or Finished (v2/10g).** The spec
  (18.5) asks for L1 and `FinishScreen` plain, with a new best and in each Finished state there;
  the row built them in the workout only. L1 is markup in `src/routes/workout/StrengthView.svelte`,
  not a component a panel can show, and `FinishScreen` focuses its heading as it mounts. axe runs
  on each screen, both themes, in the real workout (`e2e/workout-finish.serial.e2e.ts`), but the
  a11y suite and the design specs do not see them, and nothing in CI asks for them. Found building
  v2/10g. The follow-up is a row of its own after v2/10g: make L1 a component, let `FinishScreen`
  mount without taking the focus, and show L1, Done plain, Done with a new best and each Finished
  state in `src/routes/design/WorkoutPanel.svelte`. Closes when that row merges with
  `e2e/design-workout.e2e.ts` and `e2e/a11y-suite.ts` covering them.

- **The exercise state's heading is the exercise's name, not its statement (v2/10g).** Spec 12
  draws 'Stopped', 'Skipped' or 'All 4 sets done' as the screen's `h2` (Hubot 32/38); the build
  draws it the same way but in a `p` with `role="status"`, and gives the `h2` to the exercise's
  name, visually hidden, as the set screen names its region
  (`src/routes/workout/StrengthView.svelte`). It looks as drawn; a screen reader moving by heading
  hears 'Back squat' rather than 'Stopped'. Found in v2/10g's review. Closes when
  the owner picks one, or a later row makes the statement the `h2` and names the region with
  `aria-label`, with `e2e/workout-substitute.serial.e2e.ts` and `e2e/workout-pain.serial.e2e.ts`
  reading it.

- **No test shows a phone's quick double tap on onboarding's Back counting as one (`v2/05e`).**
  Back on a question that is not the first, a sub-screen's Back, the step's Back link and the
  skip link ignore a click whose `detail` is above 1, so the second tap of a double tap goes back
  no further and skips nothing more. `e2e/onboarding.serial.e2e.ts` proves it for a mouse's double
  click in Chromium; the onboarding specs do not run in WebKit, and nothing shows that iOS Safari
  reports a quick second tap with `detail` 2. Found in the `v2/05e` review. Closes with a WebKit
  case that taps twice, in a spec the WebKit serial leg runs, or a check on an iPhone.

- **Swap's streaming and failed lines are checked by a server render only (`v2/08b2`).** While
  the alternatives stream, Swap says 'Finding lifts that do the same job…'; if they could not be
  read, 'Couldn’t find the alternatives.' and Try again. No e2e holds or fails the session load's
  streamed alternatives, so `src/lib/ui/program/SwapSheet.test.ts` checks both lines' words and
  roles as the server renders them, and no browser drives Try again, sees it hand the focus to the
  first alternative, or audits either line with axe. Closes when an e2e can hold or fail the
  stream.

- **No test hears a red line raised under 'Why' (`v2/08b2`).** Adjust and Swap draw a failure
  raised while the host's 'Why' step hides their body in the frame after the body shows, so its
  alert is inserted where a screen reader reads it; Playwright cannot tell an announced alert from
  one that is not, so only the code says so. Closes with a screen-reader run in `verify-coach`.

- **Move's 'No day left this week' is checked on `/design` only (`v2/08b1`).** The seeded programs
  start next week, so every session has a day left to move to; `e2e/design-program.e2e.ts` checks
  the sheet's body with none left (its title, sentence and Skip it this week, axe in both themes),
  and `session-words.test.ts` its words. The host's title for it and Skip it this week opening Skip
  in the app are not driven end to end. Closes when an e2e seeds a session with no day left.

- **No signed-in route has run on Vercel's runtime before the owner uses it.** CI builds the Vercel
  output but never runs it, and the post-deploy smoke is signed out. The golden path
  (`e2e/deployed/journey.deployed.ts`) is built for a preview on a throwaway Neon branch, and its
  local control passed on 2026-12-04 (docs/testing.md, "Deployed runs"), but the preview run needs
  the owner and has not happened. Until it does, these are unproven: the Vercel adapter's functions
  serving the signed-in screens, Neon over the network, the preview's passkey relying party on its
  `*.vercel.app` host, the Protection Bypass reaching the service worker's own fetches, offline sync
  through Vercel, and a coach turn completed and stored through a function (the run does not show
  the answer arriving in pieces: it waits for the finished answer). Closes when the preview run passes, or
  its failures are written up here against the control's pass on the same commit.

- **A streamed data load the service worker serves is never reported finished on the page.** In
  scheduled run 47404061725's traces, every `text/sveltekit-data` response the worker handed the
  page (Profile's layout streams its answers) stayed unfinished in Chromium's network log, while
  the worker's own fetch of each finished in 6 to 23 ms; JSON ones finished. So
  `Response.finished()` never settles on one, and `e2e/profile-goals.serial.e2e.ts` waits for the
  request that reaches the server instead. Unconfirmed: whether the page's reader reaches the
  stream's end (`src/lib/client/sw-network.ts` passes the response through). No screen was seen
  to hang. Closes when a desktop spec shows Profile's list answers updating after a save with the
  worker in control, or a trace shows the page's copy finishing.

- **Progress's main thread after `v2/14g` is unmeasured.** Spec 15.4 asks for one local run of
  `e2e/perf.e2e.ts` "/progress blocks the main thread ≤ 250 ms while loading" after v2/14g, which
  adds the layout's read and draws the list and the recent weeks on the home. It was not run: the
  build machine has 8 GB, and CI runs no performance project. Closes when that spec is run once
  after the merge (`E2E_PERF_ALONE=1 pnpm test:e2e --project=perf`) and its median is recorded in
  docs/performance.md.
- **No test checks that a period switch on a view at a desk moves nothing (`v2/14g` review).**
  `progress.serial` checks the home's period switch and a view picked from the list for layout
  shift, but not a period switch made on a view beside the list. Closes when that test measures it.

- **A plain chart's ends stand 26 px (phone) and 28 px (desk) below its plot, not Paper's 10 and 12.**
  `ChartFrame`'s `.frame` is a grid with `gap: var(--space-4)` and `.frame.plain` does not reset it,
  so the 16 px gap adds to the ends' own `margin-top` (`.ends`, and `ProgressScreen`'s split rule).
  Every plain chart on Progress has it since `v2/14`, Body weight's among them (`v2/18c` left it
  out of its `expectGaps`, which measure the other gaps of its spec). Closes when its own row sets
  the plain frame's gap to 0 (keeping the twin table's spacing) and `progress.serial` and
  `progress-weight.serial` add 'plot to ends' (10 on a phone, 12 at a desk) to their `expectGaps`.
- **The coach's weigh-in Undo card has no e2e test.** The mock provider has no script that logs a
  weigh-in, so no e2e turn can reach the card. Integration tests cover the event, the Undo answers
  and the card on reload (tests/integration/coach/weight-log.test.ts and screen-load.test.ts); the
  card's button is covered by the phase unit test only. Closes when a mock script logs a weigh-in
  and an e2e clicks Undo on the card.

- **The new fonts' CLS is not re-measured.** Mona Sans and Hubot Sans, with their metric-matched
  fallbacks, replace Geist and Geist Mono. The CLS of the audited routes has not been measured
  on them, so the expected value of about 0 is unproven. Closes when the routes in
  docs/performance.md are measured again.
- **M4 is not signed off.** The owner's screenshot review is pending and the real-device
  checklist's workout item (docs/testing.md, item 8) has not been run.
- **Glass effects are judged only on a real device.** Neither browser paints `backdrop-filter` in
  CI's headless iPhone projects, so the e2e screenshots cannot catch a regression there.
- **Performance is measured in the lab only.** Lighthouse and the main-thread budgets pass, but
  there are no real-device or RUM p75 numbers yet. M8's criterion on Core Web Vitals depends on
  them.
- **Production still connects as `neondb_owner`** until the owner switches `DATABASE_URL` to
  `coach_app_prod` (docs/deployment.md, 'Least-privilege runtime role'). The owner's direct URL
  also stays in Vercel's runtime environment. Closes on the switch, for the first part.

- **A move does not see an unsynced offline workout.** A workout started offline from a start kit
  of the old version, and not yet synced, is not counted when a move checks for logged workouts.
  After the move it syncs against a session the current version no longer has.

- **A swap can end the run without starting the bike.** If the app is killed between the two
  saves, or the bike's save fails, the run is finished and no bike session exists. Nothing logged
  is lost; start a session by hand.
- **A bike taken over on a second device has no planned minutes.** It is pinned to the run's
  planned session, so the other device loads the run's kit.
- **A fight less than 3 weeks out gets no camp, so no strength limit.** Strength can still be
  planned in the 4 days before it, though never on the fight's day, which every plan keeps free. The
  evaluator flags it as a finding to avoid; the generator does not prevent it.
- **The fight camp is sized before the strength limit applies.** The camp (`roomLeft` in
  `src/lib/domain/programming/other.ts`) fits its sessions while both lifts still count in the
  fight week, and counts the fight's day as room; the lifts are dropped later. A technique session
  the camp leaves out (`generator.camp_left_out`) stays out in a week that then has free days.
  Placement's own count does not leave such a day in a week holding a fight: each session it leaves
  out tries again once the week is placed, and takes a day still free. A Monday to Friday fight's
  fight week is the week before its own, holding the strength limit and no fight; placement counts
  there as it did before the fight's day was kept free, the lifts the limit drops as room (no
  session was left out beside a free day in such weeks of 960 swept plans).
- **Repair outside the generator does not see the fight week's strength limit.** The weekly
  review's evaluation, Train's findings and the coach's periodisation tool pass the week's kind
  without its targets, so a suggested move can put a fight-week lift after the fight (never in its
  last 4 days, which the evaluator refuses). The next-week review's fallback, used when the
  context cannot be read, knows nothing of events, so it neither judges a fight's last days nor
  keeps its day free.
- **A session can be planned on a race's day.** Only a fight's day is kept free
  (`fight_camp.fight_day`): no rule keeps a race's day clear, and a race the plan's blocks reach
  can share its day with a generated session. Moving hybrid's marathon to the Saturday of week 3,
  inside its first block, plans the long run on race day; on other weekdays an easy run or
  strength lands there. Event protection only keeps heavy lower body 5 days away. Closes when the
  taper rules say what a race's day holds and placement keeps to it.
- **The long run can land on the day after a fight.** The fight's day is kept free and the
  weekend is the long run's, and no rule keeps the day after a fight light (event protection
  judges only the days up to an event), so a Saturday fight's week plans the long run on the
  Sunday: multiGoal's and longSeason's plans do
  (`src/lib/domain/programming/periodisation/scenarios.ts`).
- **The coach's periodisation tool in 'basic' mode does not keep a fight's day free.** When the
  week's context cannot be read, the tool judges the week by checkWeek alone (`checked: 'basic'`
  in `src/lib/server/agent/tools/periodisation.ts`), which knows no events, so a session on a
  fight's day is not flagged.
- **A fight logged as sparring is flagged on its own day.** The weekly review judges the week's
  logged workouts with its events. The fight-day guard leaves them alone (`performed` in
  `src/lib/domain/programming/evaluate/concurrent.ts`), but the sparring guard counts the event's
  own day as 0 days before it, as it did before the fight-day rule, so a fight logged with the kind
  sparring is listed as sparring too close to the fight. Logged as any other kind, it is not.
- **A fight early in its week can leave its Muay Thai no day.** Generated Muay Thai goes on a day
  before the week's first fight, so a Monday fight, or a Tuesday or Wednesday fight whose days
  before it already hold Muay Thai, leaves the rest out with 'no day before the fight is left this
  week' while lower goals' runs and lifts stay after it. The fight week's Muay Thai is planned
  without counting the days before the fight.
- **Every session left out ends 'Lower-priority sessions give way first'** (the `session_dropped`
  template, `src/lib/domain/programming/decisions/templates/placement.ts`), though a session can be
  left out while a lower goal's stays when it had no day it could take: no day before the fight,
  every day left breaking a rule, or no day before a fight's last 4 for a lift. The reason says
  which; the closing sentence does not hold there. In a week with no fight no session takes
  another's day, as before the fight's day was kept free, so a session whose every day left breaks
  a rule is left out even where a lower goal's session holds a day it could take. Changing the
  sentence changes the words of every plan's decisions, weeks with no fight included, so it is the
  owner's call.
- **A fight week could leave a session out beside a day it could take.** A session takes a lower
  goal's day by having one session below it give way, so a day two of them keep from it together,
  one by a rule and one by the room, stays out of its reach. Placement then gives the reason the
  week as it stands bears out, not that lower-priority sessions gave way, and still makes the plan
  (`src/lib/domain/programming/placement.ts`). No owner's plan is known to reach it: none of
  about 44,000 swept plans did, and `src/lib/domain/programming/generate-fight-day.test.ts` builds
  it at placement's boundary. Closes when more than one lower session may give way at once.
- **Two fights in one week can put Muay Thai on the day before the second.** Placement keeps the
  week's Muay Thai before its first fight, but the schedule stage's event protection, moving a lift
  out of the second fight's last days, swaps it with a technique session, which lands on the day
  between the fights (hybrid's owner with strength first, then fights on the Wednesday and
  Saturday of week 2, four days a week from a Thursday start). Before the fight's day was kept free
  that technique had no day.
- **A block whose hardest building week holds a fight moves its weeks with no fight for it.** A
  block's building weeks share the days repair gives its hardest building week
  (`src/lib/domain/programming/stages/schedule.ts`). Repair keeps a fight's day free, so when that
  week holds a fight it can choose other moves than before the rule, and weeks with no fight near
  them take those moves, with the `schedule_repaired` decisions, `event_protection` among them,
  citing them. Placement plans those weeks as before. hybrid's goals with Stay strong first, a
  second fight on 2026-12-18, its Muay Thai a fight on 2026-12-13 and the marathon last, six days
  Monday to Sunday and a Muay Thai class on Tuesday and Thursday evenings, from 2026-11-09: the
  camp's peak week holds the first fight on its Sunday, so weeks 1 to 4 move Strength B to Tuesday
  and the easy run to Wednesday, for 'Too close to your event … Muay Thai on Sunday', a fight weeks
  away, and the tempo run to Thursday, where before the rule they moved only the long run, to
  Sunday. Of 9,000 swept plans, 5 changed so, each with two fights 2 to 6 days apart. A fight
  week's `event_protection` move reached the block's other weeks before the rule too. Whether a
  week holding a fight may set a block's shared days is the owner's call.
- **A dropped fight-week lift's reason can read wrongly.** With no day allowed at all it still
  says 'the days before them have room for no more', and the week's sets-per-group band is not
  lowered for a fight week that holds one lift or none.
- **A meet's taper outline marks the wrong week.** Inside a meet's taper outline block, the
  season marks the week before the meet as `taper`. The generator places the actual one-week taper
  in the meet week. Outline blocks hold no stored weeks yet, so nothing is shown wrong today. It may
  matter when the next block fills that outline in.

- **The cycle review's deload choices cover the last-week deload only.** "Skip the deload" does
  not remove a deload the rules or the season put in week 1. "Move it to the last week" can leave
  a season deload in week 1 as well, which gives two. A deload the owner moved to week 1 is
  explained with the rules' "fatigue to clear" wording.

- **M7 still adds CPU and round trips to Train's load.** On CI's two-year dataset M7 added
  134.7 ms to the median of Train's load (142.3 ms with M7, 7.7 ms without) on run 45247017050,
  the run of #634, and from 126.7 ms to 187.2 ms on three other runs that day, against the plan's
  +10 ms. Measured locally on 2026-12-05 (docs/performance.md, "What Train's M7 time is made of"),
  most of it was not waiting on reads: of the +88 ms it added there, about 31 ms was its 40
  statements and about 51 ms was CPU, 40 ms of it the scheduler's dry run for a "clears this"
  sentence the week never showed. That dry run now runs only when a heads-up can show it, which
  took the explain pair (one client) locally from +87–93 ms to +29–31 ms, and on the pool Train
  reads its parts together: in a harness that times Train alone, M7's share went from +85 to
  +42 ms on a pool of 5, and from +88 to +53 ms on one client.
  On CI the explain pair read +33.5 ms (41.8 ms with the findings, 8.4 ms without) on run
  47504256339, the first full run of main after the change: one run, on one client, so it shows the
  dry run skipped and not the reads together.
  What is left: the evaluation context's 27 statements run in turn in one read-only transaction,
  which running reads together cannot shorten, so on Neon M7 still puts about 29 round trips on
  Train's path (simulated; Train has not been timed on Neon); a week with a heads-up still runs
  the dry run, whose load model takes about 2 ms a candidate week; and one load reads the
  version's weeks five times, its blocks three times and the profile row three times. Reading
  together has a cost of its own: one Train load can hold all 5 of an instance's pool connections
  at once, so another request on that instance waits for one (up to the 5 s acquire timeout). It is not
  gated, since performance is not tested. Closes when Train is timed on Neon and the owner accepts
  the cost, or the evaluation context reads in fewer statements.

- **The Playwright journey that runs M7 across disciplines has passed on one weekday only.** M7's
  criterion 2 asks for one: onboarding with several goals, a program checked against the rules,
  its warnings, a priority change, a re-plan proposal, Accept and a new version. The season
  journey (`e2e/season-story.ts`) runs the chain on the iPhone viewport and in a desktop window,
  in scheduled and manual CI runs only, not on pull requests, and on WebKit too for the iPhone
  file (`NIGHTLY_WEBKIT` in `scripts/ci-legs.ts`). Each run logs the weekday it ran on
  (`[season] today:`). Its path differs by weekday and it has passed in CI on `main` on a Saturday
  (run 47555666151) and a Sunday (run 47640140168); Monday to Friday wait for their nightlies and
  WebKit for its first scheduled run. Closes when it has passed on all seven weekdays and once on
  WebKit.

- **A deload's review still points at the stale proposal after Propose again.** The review keeps
  naming the proposal it was made from, so going back shows "This deload is out of date" for as long as
  the review names it. Propose again then answers with the open or applied proposal, so nothing is
  applied twice, but the card lags. Found while building m7/51's deload card
  (`src/routes/(app)/progress/reviews/[[key]]/next-week-actions.svelte.ts`). Closes when the review
  names the proposal that replaced its stale one, or the card reads that one.

- **The weekly review's body-weight finding is not on the review page.** The week's pages are only
  the sections in `SECTION_IDS` (`src/routes/(app)/progress/reviews/[[key]]/sections.ts`; `Parts.svelte`
  since v2/17d), so `goals` is stored and read by the coach but not a part. Closes when a page draws it.

- **An edited weigh-in older than the review's eight weeks does not make the review stale.** The
  Sunday trend runs over every weigh-in, but the digest covers the window's weigh-ins and the goal,
  so such an edit can move the trend slightly without the review saying so. The review also reads
  the active goal when it is computed, not the goal in force on its Sunday. Closes when the digest
  covers every weigh-in up to the Sunday and the review reads the goal in force then.

- **A weekly review with no body-weight finding does not go stale when a weigh-in is back-dated into its window.** Such a review was digested without weigh-ins, so the view judges it without them, which keeps reviews stored before the finding from going stale on deploy (migration 0036 stamped every weigh-in's `updated_at`). A weigh-in logged into its window later is therefore not shown as a change, and the view offers no refresh; a refresh still computes the finding. Closes when the digest of such a review covers the weigh-ins in its window too, without making reviews stored before the deploy stale.

- **M6's performance slice was closed unmerged, so the Progress and review screens have no
  main-thread, Lighthouse or chart-body budget on `main`.** m6/59 would have put those screens in
  the main-thread guard and Lighthouse, and added the chart-body check to `pnpm budgets`. It was
  closed on 2026-11-22, after the owner decided not to test performance in CI. Found reading the M6
  plan against `main` and `scripts/check-budgets.ts`. Closes when perf specs for the Progress and
  review screens exist (or m6/59's are revived), are run locally, and the numbers are recorded in
  docs/performance.md ("M6 (analytics and reviews)").

- **The `/progress` overview at 'all' misses its 150 ms page-load target.** Its median is 192.0 ms
  (p95 204.9 ms) on the explain run 45220282661, which is under the 300 ms gate. Found by that run,
  recorded in docs/performance.md ("M6 (analytics and reviews)"). On run 45247017050, the run of
  #634, it was 171.0 ms (p95 182.4 ms). Closes when a measured head puts the median under 150 ms,
  or the owner changes the target.

- **Chart chunk sizes are not measured.** `pnpm budgets` reports each route's totals and not its
  chart chunks, so no chart's gzip size is recorded. Closes when the budget output or
  docs/performance.md lists each chart body's size.

- **About this app's Backups row is unverified in a browser.** Its pending state's height (no layout
  shift), its warning colour's contrast in both themes and its 320 px fit are reasoned, not
  measured: m9/52 added no e2e (owner's CI-cost rule). The e2e server has backups configured
  (`e2e/global-setup.ts`), so the row there reads the run log's state, not `Not set up`.
  Its words also depend on the log: `e2e/cron.e2e.ts` writes a succeeded run, so the row reads
  "6 h ago" only when that spec ran first in the same database, and the screen gallery, a run of
  its own, reads whatever `backup_runs` holds. Closes when the a11y sweep or the gallery seeds a
  warning state, or the owner checks it on the phone.
  (`src/routes/(app)/profile/+page.svelte`)
- **Tests that leave their case to WebKit never run in CI.** Eight tests of the main group skip on
  Chromium for WebKit to cover, among them `e2e/signout.e2e.ts`'s sign-out,
  `e2e/launch-webkit.e2e.ts` and the three in `e2e/signout-pending.e2e.ts`, but CI runs WebKit for
  the PRD journeys and the season's phone file only (`NIGHTLY_WEBKIT` in `scripts/ci-legs.ts`). Full run 47500211323 skipped
  each in every project that has it, so the traceability matrix holds row M2.6 unproven. Found
  recording that run's per-test outcomes. `e2e/reauth.e2e.ts`'s device test, the step-up prompt
  over a device's sheet, is WebKit-only too, so no CI leg runs it; the same file's Chromium test of a
  stale session signing a device out (`v2/23a`) covers that path in the full run's main legs.
  Closes when a scheduled leg runs the iPhone WebKit project for those files and a recorded full
  run passes them.

## Working on this repo

- **The repo needs Node 22 and refuses anything else.** `.npmrc` sets `engine-strict`, so a pnpm
  script run under another Node version fails before it starts. Check `node -v` first when a
  `pnpm` command fails with an engine error.
- **Every merge to `main` deploys production**, migrating the database first. Branch protection
  requires five checks and no review. Do not merge as a side effect of other work.
- **The empty `email_sign_in_links` table remains.** The email sign-in link's code was removed on
  2026-11-28 (docs/decisions.md), but no migration drops or rewrites data without the owner's
  approval. The table and its Drizzle schema stay (`src/lib/server/db/schema/auth.ts`), nothing
  writes it, backups exclude it and `pnpm auth:reset-owner` still empties it. `auth_sessions` still
  accepts the `email_link` method and `auth_events` the `email_link.*` types, and logs still redact
  `OWNER_EMAIL` and `RESEND_API_KEY`, which the app no longer reads. Closes when the owner approves
  a migration that drops the table and trims both lists, and removes the three variables from Vercel
  if they were ever set.
- **The unit project's 15 s test timeout is still a stopgap.** Three plan generator tests passed 5 s
  in one CI run, so `vite.config.ts` gives unit tests 15 s. The generator's schedule stage now takes
  half the time (docs/performance.md, "Plan generator"): the slowest generator test fell from 2.7 s
  to 1.4 s on a 4-CPU machine, but CI ran at least twice as slow when the tests overran, which
  leaves too little room under 5 s. Closes when the slowest generator test stays under 2.5 s in
  CI's unit job across several runs and the timeout goes back to the default.
- **A coach fixture's seed is timed against a fixed second.** `e2e/coach-support.serial.e2e.ts`
  (the test at line 67) asserts each fixture seeds in under 1,000 ms; two took 1,218 and 1,611 ms
  in run 47596452919, while five full runs shared CI's runners, and failed it. Found reviewing
  main's latest full runs. Closes when the limit is measured against CI's spread across runs, or
  the timing moves to a performance spec and the e2e checks only what the seed holds.

## Coach trace and evals plan

The plan in `plan/trace-evals/` was written 738 commits before the current `main`. Its file
pointers and its "nothing here is built yet" claim need re-checking before anyone builds from it.
These are the open questions recorded in its README. None is settled.

- Whether live model responses hold readable thinking text. Fixtures and the mock carry empty
  thinking with signatures.
- How well the LLM judge agrees with the owner's ratings.
- How often recorded tool outputs match a new run's tool calls during replay.
- Whether Vercel crons every 5 minutes and Neon branch creation fit the project's plans and
  limits.
- Whether any tool reads pain reports older than 28 days.
- The plan cites skills under a `~/dotfiles` path that must exist on the machine that executes it.
