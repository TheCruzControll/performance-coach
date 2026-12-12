# Progress

What is built, what is in flight, and what is next. Acceptance criteria and evidence stay in
[milestones.md](milestones.md). Update this file in the change that moves a line.

Last updated: 2026-12-07, from `main` at the merge of #903.

## Milestones

"Recorded status" is what [milestones.md](milestones.md) says. "Merged slices" counts the
distinct slice branches (`m4/57`, `m5/46`, and so on) named in the git history, so it shows where
work has landed even though the milestone has not been signed off.

| #   | Milestone                       | Recorded status                                                         | Merged slices       |
| --- | ------------------------------- | ----------------------------------------------------------------------- | ------------------- |
| M1  | Foundation & infrastructure     | Done                                                                    | one PR              |
| M2  | Auth & profile                  | Done                                                                    | 34, plus 17 desktop |
| M3  | Training data model & programs  | Done                                                                    | 42 named in history |
| M4  | Workout application             | In progress: owner screenshot review pending                            | 55                  |
| M5  | AI performance coach            | In progress: launched; screenshot review and first live-suite run open  | 55                  |
| M6  | Analytics & reviews             | In progress: 61 slice PRs merged; the performance slice closed unmerged | 61                  |
| M7  | Advanced coaching               | In progress: 67 slice PRs merged; the journey and real-device pass open | 67                  |
| M8  | Performance & design refinement | Planned                                                                 | none                |
| M9  | Final QA & production release   | Planned                                                                 | 19                  |

M4 has evidence recorded per criterion and waits only on the owner's screenshot review and the
real-device checklist's workout item. M5 has evidence recorded per criterion; its screenshot review
and first live-suite run are open. M6 has evidence recorded per criterion, with its numbers in
docs/performance.md; it is in progress because its performance slice was closed unmerged and one
page load misses its target. Its merged-slice count is its 61 merged PRs, which the branch names in
the history undercount. M7 has evidence recorded per criterion, with its numbers in
docs/performance.md: the PRD §5 examples are tested as domain rules, and all three through the
coach's mock provider. It is in progress because the multi-discipline journey, the season, has run
on one weekday only and the real-device checklist's M7 items have not been run. Its count is its
67 merged PRs, `m7/` and `m7r/`. M9 has substantial merged work but no recorded verification
against its acceptance criteria. Treat it as built and unverified until someone runs the criteria
and updates milestones.md.

## Recently merged

- **Straight hairlines under rows, and the parity pass's visible defects (`v2/25a`).** A list
  row's hairline no longer curls up at both ends: `ListRow`, `MenuRow`, `SwitchRow` and the rows
  that copy them (the coach's list on Profile, Usage's disclosures, the next block's picks) have no
  radius at rest and take it, with the hairline off, only while the tint or the ring is drawn. The
  recovery code's placeholder is 15 px (the typed code stays 17 px, so iOS still does not zoom) and
  fits a phone. Program history's list says a move as 'Long run moved to Sunday' (`changeLine`;
  the change's page keeps the whole summary) and wraps rather than cutting a line. Progress's
  Training load value is the mean week alone ('8 h 16', one line), 'a week' kept in its name. The
  coach's thread reserves the composer's band and 28 px of air, a desk's 40 px foot included. The
  recovery codes' numeral starts 48 px down on a desk. The error page's reference is its first 8
  characters, the whole id in its title. The gallery's `cycle-review-next` waits for its page.
  Units: `week-lines.test.ts`, `home.test.ts`, `error-view.test.ts`.
- **Instrument v2 a note on an exercise, and on the workout, in one shape (`v2/11k`), the last of
  eleven for `v2/11`.** The exercise sheet (C5) has a row 'Add a note', or 'Change the note' once
  there is one, between Plates and Ask the coach; it opens a step titled 'A note on back squat' with
  a field (`TextArea`'s new `hideLabel`: the label 'Note on Back squat' is read, not drawn), focused,
  and 'Save note'. Save sends one `exercise.note` with the trimmed text (`noteExercise`; null when
  emptied, which clears it) and closes; unchanged text sends nothing; Escape and × close without
  saving. It works offline: the note waits in the outbox and the row says 'Change the note' at once.
  Done's note sheet has the same shape, titled 'A note on lower body & pull' (was 'A note about this
  workout'). History's detail draws each exercise's note as one paragraph under it
  (`exercise-note-line`), read from the canonical rows by position and exercise, so an exercise
  noted and never started shows too, as a row of its name alone. Follow-ups of 11j's and 11h's
  reviews are in: a note follows its exercise (after a swap the new one has none), a note is
  stamped after its slot's latest so a fast clock cannot pin an old one, the Fix sheet says
  'Discard drops the note, and any swap, skip, pain report or note made at this place after it. Logged sets stay.', the domain README counts
  17 mutation types, `notes.test.ts` names what it proves and refuses another owner's custom
  exercise, and `workout-pain.serial` covers the pain sheet's 'Nothing is left to skip in …' and a
  double tap on Stop. e2e written, CI's to run: the new `workout-note.serial`,
  `workout-pain.serial`, `workout-finish.serial` (the note sheet's title). `precacheKb` and
  `precacheFiles` are not changed. CI measured 290 files and 1,091.1 KB (+1.8 KB, 0.3 KB over the
  row's +1.5 KB), and no route moved (`docs/performance.md`, `docs/known-issues.md`).
- **A run's Before you start says what each part asks and how long it is (`v2/13h`), from
  `v2/13g`'s review.** The line under the title gives minutes only when every part, recoveries
  included, has a time, so an effort-only or part-paced plan no longer reads short (the distance alone, or
  nothing); a repeat group with no pace says its work segment's zone or effort; the code for a
  segment with neither a distance nor a time is gone (the plan schema forbids it).
  `startFromOverview` takes the path it waits for, and the five walks that start a run pass the
  run's. The desk test of the class's Finish counts the hint's lines from the taller of the two
  stacked hints. Unit: `run-screen.test.ts`. The `v2/13f` and `v2/13g` precache figures cite CI's
  runs.
- **Instrument v2 Sets so far and the set editor in rows (`v2/11g`), the seventh of eleven for
  `v2/11`.** Sets so far (`SetsSheet.svelte`, `SetRow.svelte`, C2): 'Set n' follows the row's
  colour (tertiary on a to-do row, which draws no state word but keeps it in its name), the current
  row's numbers are 600, every row keeps the chevron's 14 px lane so the state words end on one
  line, and the last set keeps its hairline above Add a set, which sits alone in its own
  container. The editor (`SetEditSheet.svelte`, C3, C4) is titled 'Set n' ('Fix set n' from the
  sync sheet) with the load and the amount as the 60 px steppers of Changing a number, then rows:
  Missed reps ('None' for 0; `StepperRow`, 'How many reps did you miss?'), RPE ('None' or the
  number; `PickRow`, 6 to 10 in halves and 'No RPE') and Warm-up (On, Off; `SwitchRow`), then Save
  and the link Delete this set. Delete is a step of the sheet: 'Delete set n?', 'There’s no undo.
  You can log it again after.', a red 'Delete it' and 'Keep it', which has the focus and goes back
  to the editor; a skipped set opens on 'Undo skipping set n?' with 'Undo the skip' and 'Keep it
  skipped'. `deletable`, `saving` and `saveError`, the fix line and its `role="alert"` are kept.
  The 56 px pin, its container-query sizes and the chips in the editor are gone (`RpeChips` stays
  for a run's and a class's Summary and Fix). Not drawn any more: the warm-up sentence, the
  missed-reps hint and the exercise's name under the title. e2e written, CI's to run:
  `workout-sets` (and `.desktop`, whose keyboard walk now goes through the rows' sheets),
  `workout-sync.serial`, `history-fix.serial`, `design-workout`. `precacheKb` and `precacheFiles`
  are not changed.
  Fix round 1: the editor's tests read its own sheet (`:scope > .sheet`; the RPE and Missed reps
  sheets nest in its dialog), a double tap on Delete it or Undo the skip acts once, a refused skip
  keeps the title 'Fix set n', Keep it is no longer described by Undo's sentence, and the two
  rows' sheets give focus back to their row (`BottomSheet`'s `returnTo`).
- **Instrument v2 a planned run opens Before you start (`v2/13g`), the last of seven for `v2/13`.**
  A planned run's link (`/workout?start=`) stops at the screen a strength session has had since
  `v2/10h`: the title, a line under it (`About 38 min`, or `14 km · about 82 min` when every
  segment but a recovery has a distance), then the plan in lines (a repeat group of work and
  recovery is one, `6 × 400 m` over `3:45 to 4:00 per km, 1:30 recovery`; the warm-up
  `10 min, Zone 2`; a run of one segment `14 km easy` over its pace) and Start, which writes the
  one workout.start and opens `/workout/run`. One `BeforeStart` draws both; `beforeLines` and
  `beforeSubline` are in `run-screen.ts`. A class and an ad-hoc start still start at once. The
  owner's answer to Q1 (the extra tap) now covers runs as well. e2e written, CI's to run:
  `workout-start.serial` (the run's Before you start: three lines, 84 px each, axe both themes,
  nothing written until Start; the other run starts tap Start), and the walks that start a run by
  its link (`journey-run-muay-thai.serial`, `journey-weekly-review.serial`, `workout-entry.serial`)
  go through `startFromOverview`, which takes the path it waits for (`/workout`, or the run's). Unit:
  `run-screen.test.ts` (the lines and the subline), `BeforeStart.test.ts`. Budget, measured by
  CI: precache 290 files, 1,088.1 KB decoded (run 47815944119) against main's 1,085.8 KB (run
  47813305819), +2.3 KB with no new file; `/workout` and `/workout/run` JS and CSS did not
  move (`docs/performance.md`). Folded in from `v2/11i` and `v2/13f`'s reviews: a decisions row for
  the class's Pause in the × menu, the desk test's Finish y (522, from the hint's lines) in place
  of a repeated centring check, the precache figures against CI's runs, and the abandon write's
  known issue.
- **Instrument v2 a class is a live screen, and Save ends it; the workout header goes (`v2/13f`),
  the sixth of seven for `v2/13`.** `/workout/session` is in focus mode as the strength workout and
  the run are: the top line, the 390 px column, the 28 px gutter. Its live screen is Paper's F7 (the
  title, the class clock in 112 px numerals, one hint with the plan's minutes and effort, Finish
  and 'Something hurts'), and Finish, or the × menu's Finish workout, goes to How was it? with
  `‹ Workout` in the top line. Save is the one way to save and ends the class: the other.log and
  the finish in one write, then History or Finished; Something hurts reports the pain and goes
  to How was it? too. The × menu's Pause the clock (Resume the clock), Swap to a lighter
  session and Ask the coach are the live screen's, so a paused class says where it resumes. `WorkoutHeader`, `HeaderFinish`, the Shell's header branch and its grid, 40 rem
  column and 20 px gutter rules are deleted (`focus` is the Shell's required prop). `Stopwatch`
  has `variant="xl"`, and `/design` shows it. e2e written, CI's to run: `workout-other.serial`
  (the live screen, Save ending the class, the pain report, the × menu, the desk geometry; the
  'rounds changed to 7 after it synced' test is gone, the edit of a synced other.log is the
  integration test's), `journey-run-muay-thai.serial`, `season-story`, `workout-start.serial`,
  `perf-workout`, `design-workout`. Unit: `OtherView.test.ts`. Budget, measured on a build of the
  head and of main: precache 290 files, 1,085.8 KB decoded against main's 294 files, 1,081.8 KB
  (+4.0 KB, not the -10 KB the spec expected); `/workout` 58.0 KB JS and 9.0 KB CSS, `/workout/session`
  58.1 and 8.1, `/workout/run` 57.7 and 8.1 (gzip), all passing. The cost is the three prerendered
  pages, which now inline `IconButton`'s and `Stopwatch`'s xl CSS (`docs/performance.md`).
- **Instrument v2 a class's "How was it?" (`v2/13e`), the fifth of seven for `v2/13`.**
  `/workout/session` draws Paper's F8 in the page, still under the workout header (`v2/13f` takes
  the header away): the heading, the duration as a 60 px stepper, the effort question inline
  (`EffortRow`, 1 to 10 in two rows, Leave it out), What kind, the plan's metrics as rows (a
  session of your own ends with a quieter 'Add something to track'), then Save and 'Add a note' (a
  sheet for the one note). Save says `Save class`, `Save session`, or `Save changes` once saved,
  and still only logs: the finish is the header's. The tab's title reads `How was it? · Session`.
  `EffortScale`, the Effort, Notes and More to keep rows, and their words are gone. Kept for now,
  for `v2/13f` to take: the plan's line (`session-plan`, `session-line`), the status word and
  Session options. e2e written, CI's to run: `workout-other.serial` (fields only, titles
  unchanged; Leave it out's clear and the note sheet's Escape, Close, focus and one send are
  tests of their own), `journey-run-muay-thai.serial`, `season-story`'s `logOtherSession` and
  `perf-workout`'s class (four taps, were six). Unit: `session-words.test.ts`. `precacheKb` and
  `precacheFiles` are not changed; the sheets and `EffortScale` leave the class's lazy chunk, CI
  measures it.
- **Instrument v2 a note per exercise syncs as `exercise.note` (`v2/11j`), the data layer of the
  notes in `v2/11`.** A new wire v1 type (17 now, after `exercise.create`): a strength
  slot's note, null to clear, at most 500 characters, a new row each time and the slot's note the
  latest by when it was written (`SlotView.note`). It waits for a custom exercise's create
  (`order.ts`), is carried by `CanonicalWorkout.exerciseNotes` (optional, so rows an older app stored
  still read) and by a sync answer's changed rows, and reaches History's detail only; the coach's
  tools are unchanged. Server: `workout_exercise_notes` (migration 0040, its guards 0041, each
  logged table's), `apply/notes.ts`, one more query in the canonical read. A refused note lists as
  'Note on Back squat' and can only be discarded. No screen: the sheet is `v2/11k`.
  `verification/workout-sync/check.sh` passes, and the sync commit moves (ADR 0012, the skill).
  The integration, e2e and budget runs are CI's to prove.
- **Instrument v2 at a desk History sits beside the proposal you picked (`v2/20g`), the last of
  seven for `v2/20`.** `/coach/proposals/<id>` is Profile's measure from 1024 px: History's list
  (`HistoryList`, its title an `h2`, the picked proposal's row `aria-current`) and the proposal
  behind a hairline, at the x of Profile's own page (the tests read `/profile`, not numbers), the proposal's
  title the page's one `h1`. A proposal the conversation opened (`?from=chat`) has the list's `‹ Coach`
  lead back to that conversation. The page's load reads History's first page after the proposal (`history`), so a phone
  reads it too and hides it. `InboxList`, `Pending`, the filters, `PageHeader` and the inbox's list
  paging (`INBOX_PAGE`, `?more=`, `?show=`) are gone; `inbox.server.ts` keeps the detail. While the
  proposal's code loads the pane says 'Opening {title}' (one quiet line, no skeleton); a failed
  import, or a failed read of the proposal, is 'This proposal didn’t load' with Try again, and a
  failed list is 'Your conversations didn’t load' in its column. A row of the list opens another
  proposal without moving the list or its focus (`data-sveltekit-reset="false"`). Follow-ups from
  `v2/20d` to `v2/20f` closed: a late archive answered on History navigates in place with
  `reset: false` and only when no row is opening and no line is there already (else the toast), and
  a Bring it back answered while the owner is on the way to Archived loads that page again once it
  is open. Precache: `precacheKb` and `precacheFiles` are unchanged; the row adds no file and, by
  CI measured 291 files and 1,048.8 KB decoded of 1,100 KB. The proposal route's initial script is
  **57.9 KB** against main's 54.8 KB (+3.1 KB, under the 62 KB limit; the spec expected about flat)
  and `/coach/history` is 57.0 KB against 56.4: `HistoryList` is about 4.9 KB gzip compiled, with
  `OlderPages` and the Manage client, against about 2 KB for `InboxList` and `Pending`, not the 1.5
  KB the spec counted (docs/performance.md). Loading the list lazily would give that back at the cost
  of a server-rendered list at a desk, so it is not done. The e2e run, axe and the budgets after the
  review's fixes are CI's to prove.
- **Today's skipped day holds on a Monday too.** `today-plan`'s 'then the day reads Skipped'
  failed on Mondays: the `today` fixture's week 1, the baseline block, held only today's two
  sessions then, so skipping both finished the block's last week, the block was to review early,
  and a block to review is Today's day (`block-end`). The fixture now keeps an easy run in week 1
  besides today's on any weekday (Wednesday's on a Monday); `program-fixtures.test.ts` proves all
  seven weekdays. The product is unchanged. The e2e run is CI's to prove.
- **Instrument v2 History holds the conversations, the proposals and what to know about your coach
  (`v2/20f`), the sixth of seven for `v2/20`.** `/coach/history` is one list under `‹ Coach` and New
  chat: Waiting for you (the proposals waiting, each day proposed, semibold), Conversations (each its
  day, 'No conversations yet' with none), Past proposals (the newest five, then Show older: Accepted,
  Not now, Out of date) and About your coach (What it knows about you, Usage with today's spend,
  Archived conversations, the only rows with a chevron). A group with nothing is left out. One load
  (`history.server.ts`, five reads on the first page) says every word; `?before=` and `?past=` read
  one list for Show older (`OlderPages`), which is its own retry with one red line when it fails; a
  row being opened is busy ('Opening…', one quiet line, no skeleton). `‹ Coach` goes back to the
  conversation History was opened from (`?from=`). Archive from a conversation's name now lands here
  with the conversation as one line, '{name}, archived', and Undo (page state `justArchived`, kept
  over a reload and cleared from the entry with Undo; no toast); Undo stays busy until the list has
  loaded, and a late answer acts only on the page it was sent from: on History it loads the list
  again (a late archive shows the line there), elsewhere it reads nothing, and a late archive offers
  Undo in a toast. A load that fails is the statement
  'Your conversations didn’t load' with Try again. From 1024 px it is Profile's measure with an
  empty pane (`v2/20g` puts the picked proposal there). `/coach/proposals` goes to History (the
  filter nav is gone); a proposal's page keeps its address and, at a desk, its old list until
  `v2/20g` (which put History's list there). `ThreadList`, `ProposalsLink` and `LoadingRows` are gone (with `/design`'s loading-rows
  specimen); Manage's Archive raises a toast only for an answer that lands off its page and History. `coach-screens.ts` loses `inbox-empty` and
  `inbox-filter-empty` (52 states). The integration tests, the e2e run, axe and the budgets are CI's
  to prove.
- **Instrument v2 Rest and sounds is values you tap (`v2/11c`), the fourth of eleven for `v2/11`.**
  `SettingsSheet.svelte` (the clock sheet's Rest and sounds, and the run and class pages' More) is
  titled 'Rest and sounds', 'Kept on this device. A rest your plan sets always wins.': four rows
  (Main lifts, Other compounds, Isolation, Timed holds) with their length at the end ('3:00'),
  each a `StepperRow` whose sheet is 'Rest for isolation', a stepper and 'Use 1:00' with no 'I
  don't know'; then a `SwitchRow` per feedback the browser has ('Start rest after each set',
  'Sound when rest ends', 'Vibration', 'Keep the screen awake'), On in secondary or Off in
  tertiary at the end. The sentences under each row are gone, `REST_CLASS_WORDS` lost its unread
  `hint`, and a settings write that fails is one red alert line. New `SwitchRow.svelte`
  (`src/lib/ui/components`, shown on `/design` → Inputs, one on and one off); `StepperRow` gains
  `canClear` (default true). Storage and the values are unchanged. e2e: `workout-settings` edits a
  rest through its row and the sheet; the desktop walk goes row, sheet and switch by keyboard;
  `design-inputs` gains the switch row. The e2e and unit runs are CI's to prove.
- **Instrument v2 adding an exercise, and your own, are screens (`v2/11e`), the fifth of eleven for
  `v2/11`.** The clock sheet's Add an exercise, All exercises' last row and an empty session's
  button open `ExercisePicker.svelte` as a screen in the set's place (D2, D3), not a sheet: the
  heading 'Add an exercise' (the page's one h1, focused), the search field ('Name, or short name
  like RDL') and a `MenuRow` per result with the equipment it needs under its name (`MenuRow`'s new
  `line`, 72 px); 'Nothing called sled push.' and 'Add sled push as my own' when nothing matches;
  'Keep typing to narrow n more'; the offline and failed states say so with Try again. The top
  line shows a × named Close (`ActiveWorkout.aside` gains `mark: 'back' | 'close'`, `TopLine`'s
  `back` too; the Shell passes it on) and no clock. 'Your own exercise' (D4,
  `CustomExerciseSheet.svelte` with `as="screen"`, still a sheet for Fix) is the name and a row
  each for Measured in, Load and Movement (`PickRow`), a timed bout (`StepperRow`, no 'I don't
  know') and 'Muscles and gear' (`SheetRow`), then 'Add it' or 'Use it instead'; a refused save
  puts the focus on the first row at fault. × and Escape return to where the screen was opened
  from (the picker keeps its search while the form shows; the clock; All exercises' last row), and
  Add it, or a pick, ends on that exercise's set. `StrengthView` hosts both (`aside: 'exercises' |
'add' | 'own'`) and runs the add (`actions.ts` `saveOwn`, `ownTarget`); `ExerciseActionsSheet` no
  longer hosts the form (`onaddown`). An empty session is D5: 'No exercises yet', 'Add one from
  your list. It saves on this device as you go.' and one 'Add an exercise' (an h2: the top line
  holds the h1). Page titles 'Add an exercise · Performance Coach' and 'Your own exercise ·
  Performance Coach'. e2e: `workout-add-exercise` and `workout-custom-exercise` walk the screens
  (rows and sheets for the form, `screen-close`, the desktop column by keyboard), `workout-flow`'s
  picker test goes back to All exercises, `workout-start` reads D5's words. CI measured it
  (run 47784458500): `/workout` 59.4 KB gzip, +0.8 KB over the merge base's 58.6 KB, against an
  estimate of +0.3 KB, and the precache 1,081.9 KB (docs/performance.md). Fix round 1 (the
  review): the picker waits for the clock's closing dialog before it draws (`StrengthView`'s
  `dialogsClosed`), so typing at once is no longer lost to the inert page; the form's 40 px sits on
  the form, not the h1; Try again puts the focus on the search once the list arrives; a bout takes
  any whole second from 1 (`NumberStepper`'s new `snap`, `parseBout` reads a bare number as
  seconds); Add my own from the picker hands over the list the picker holds, so it cannot fail
  quietly; the Up next button's `aria-haspopup` and the sheet's dead description are gone. The
  e2e's 'sled push' is 'yoke walk' (the catalogue holds Sled push). The e2e and unit runs are
  CI's to prove.
- **Instrument v2 the exercise sheet is five sentences, and swapping is one list (`v2/11f`), the
  sixth of eleven for `v2/11`.** The set screen's exercise line opens a dialog named after the
  exercise (`ExerciseActionsSheet.svelte`, C5): Swap it for today, Plates for 100 kg, Ask the
  coach about it and Don’t give me this again, plain `MenuRow`s with a chevron (the fifth, the
  note, is `v2/11k`'s). Swap it for today is today's machine-unavailable action, so its swaps
  record `equipment_unavailable` (Q11), and it replaces Suggest an alternative; 'Swap leg press'
  says 'Just for today. Your plan stays the same.', each alternative a row over one line
  (`alternativeLine`: why it fits, what it needs, 'last time 80 kg × 5 reps'), and 'Add my own'
  hands the form to the strength view. With nothing that fits (C7) the title is 'Nothing fits
  right now', with the sentence, the blocked reasons as quiet lines, Add my own exercise and
  'Skip power clean'. Don’t give me this again lists 'Pick a replacement', then 'No more
  Romanian deadlift?' (C8) says what changes and keeps one secondary button, Stop giving it to
  me, and a link Cancel, with the focus on Cancel. The plate calculator left Sets so far's rows
  (`SetRow`'s button, `SetsRow.plates`) for the sheet's row, at the set at hand's weight, or the
  heaviest logged here with none at hand, 'Plates for this bar' with none (`platesLabel`).
  This hurts and Skip exercise left the sheet: What happened? has both. `AlternativeList` is
  rows in the Fix and the pain sheet too. The follow-ups of 11e's review are in: Try again moves
  the focus only when it has fallen to the page, the verify-coach walk says 'yoke walk', the
  add-exercise e2e checks that no dialog is open when the picker draws, and a bout of 0:47 is
  typed in the custom-exercise e2e. The e2e, integration and budget runs are CI's to prove.
- **Instrument v2 something hurts is one choice, and exercise history is a line a session
  (`v2/11h`), the seventh of eleven for `v2/11`.** In the strength workout the pain sheet
  (`PainSheet.svelte`, S7) is titled 'Stopping is always fine': a sentence that says where Stop
  goes ('I’ll mark the rest of leg press as skipped and take you to Romanian deadlift.', from
  `actions.ts`'s new `nextAfterSkip`, which the skip itself uses), one button, 'Stop leg press', and
  a footnote whose link 'add it to your injuries in Profile' opens Injuries. The report it files has
  no area, severity or note. The details fold, the gentler options and End the workout here are
  gone from it (the safer alternative is the exercise sheet's Swap, which already honours Profile's
  injuries); the run, the class and Fix keep their sheet, and `PAIN_COPY`, which the coach's safety
  words read, is unchanged (`copy.ts` gains `PAIN_STOP`, and loses `QUICK_ACTION_COPY`, which only
  its own test read). The exercise-history sheet (S10) shows the best estimate as its line under
  the title, a 60 px line a session (its day, its heaviest load, 'Bodyweight' or a hold's longest
  time, and its reps as '5, 5, 5, 5'; `historyRowWords`), Show older, the heaviest weight for each
  rep count in the same shape, See trends and Ask the coach, in History's detail and the coach
  thread alike. 11f's review follow-ups are in: the exercise sheet's Something hurts and Skip rows
  show only where What happened? is out of reach (no set screen, or an extra set), so an exercise
  added to the session no longer has them twice; Stop from the exercise sheet leaves the focus on
  the next exercise's name; PlateSheet's header and `docs/testing.md` say the Plates row; the
  plates fallback is proven by an e2e over a substituted exercise; and the precache figure is CI's
  (1,079.6 KB, not 1,078.8 KB). Its fix round: the words scanner knows `PAIN_STOP`, the history
  sheet's link is found as 'See trends', Stop acts once and says 'Nothing is left to skip' for an
  exercise with every set done, the rep bests carry an added load's '+', and `painChoices` and
  `noGentler` (no caller left) are gone. The e2e, integration and budget runs are CI's to prove.
- Every workout the coach cites or a screen links opens, by its client id. The weekly summary,
  training load and performance trends, the coaching memory's recent days, the coach's session
  volume PRs, Progress's recent sessions on an exercise and the weekly review's briefs named a
  workout by its row id, so a link opened "Nothing here" and the coach's own lookups found nothing.
  Each now carries `workouts.client_id`, in a field called `clientId`, and one integration test
  (`tests/integration/coach/source-links.test.ts`) opens every ref and link every producer hands
  out. The pain report's source is v2/20c's.
- Zod and the training and workout schemas are no longer precached: only the sync sheet's Fix loads
  them, for a check the server makes anyway, so they join `CACHED_ON_FIRST_USE` (CI run
  47682057830 measured six files and 54.9 KB less: 286 files, 1,036.0 KB). An audit of the rest of
  the precache found nothing else that is idle offline. `precacheKb` and `precacheFiles` are unchanged.
- Real-user monitoring (`vitals.ts` and `web-vitals`) is no longer precached: it is cached on first
  use (`CACHED_ON_FIRST_USE`, `scripts/lib/precache-scope.ts`), which frees 9.7 KB and two files of
  the precache (CI run 47675541150: 292 files, 1,085.2 KB decoded against main's 294 and 1,094.9), and
  `precacheKb` and `precacheFiles` are unchanged. A failed load of it offline is quiet and a later
  start retries. A phone that has never loaded the app online sends no vitals for an offline
  launch (docs/decisions.md).
- The service worker no longer downloads the latin-ext font files at install (33.3 KB): CI
  measured the precache at 287 files and 1,064.5 KB (run 47583796659 on d5ab3c27), under the
  owner's 300 files and 1,100 KB, and `main` with v2/10d and v2/14e in at 289 files and 1,067.4 KB
  (run 47590411521 on 3565321c). Online such a font is fetched when a character needs it; offline
  that character draws in the fallback, or in the family's latin face for the seven code points
  both files cover. `pnpm budgets` now lists the 25 largest precached files with their source
  modules and the totals by kind (docs/performance.md, "Budgets (enforced)").
- A re-plan for new priorities keeps the block the owner is in whole (S6): when the season goes on
  in that block's phase, the block keeps its lineage, name and first Monday, its weeks before the
  re-plan stay as they were and the new weeks follow them. The plan lists it once, Today counts all
  its weeks at its end, the coach's road and the weekly review read its weeks in one block, and its
  cycle review covers it from its first Monday. A chosen block, a taper, or a season that starts
  another phase still starts a new block. Each part of a carried block is judged by the input that
  planned it. A program re-planned before this keeps its split (docs/known-issues.md).
- The plan generator takes half the time on the M7 scenarios (multiGoal 1.2 s to 0.6 s) and gives
  the same plans, byte for byte: the schedule stage no longer recomputes each system's typical hard
  session for every day, and a week it leaves alone is evaluated once. Numbers in
  docs/performance.md, "Plan generator".
- Running the schedule stage on its own plan changes nothing, for every scenario: a deload, taper or
  other week that keeps its own days is repaired against the week before it as planned, not against
  the week whose days the block shares. journeyHybrid is back in the run-twice check.
- `docs/programming-rules.md` lists every programming rule the registry holds, 401 of them, by the
  key decisions cite: what it does, why, its severity and source, and a constant's live values.
  `pnpm docs:rules` writes it, and a unit test fails when it is stale, when a module under
  `src/lib/domain/programming/rules/` exports a number no rule names, or when code cites a key no
  active rule has. 28 coaching numbers that no decision cited are registered with it (commitment
  efforts, the shortest run and the time-based week, strength's days and working RPE, the volume
  caps, added sessions), and so are the three keys the services cite (`program.confirmed`,
  `program.start_moved`, `review.weekly`).
- The owner can enter max, resting and threshold heart rate in Profile → Running & Muay Thai and in
  onboarding, and a run session shows each segment's zone in beats per minute ('Zone 2 · 134–148 bpm',
  or 'Zone 2' with none told). A plan built with a heart rate records the zones and the method
  (threshold, then heart-rate reserve, then max); a plan without one is unchanged.
- Muay Thai follows the fight camp: each camp week plans Muay Thai up to its sessions with the
  classes counted, hard sparring up to its target with each hard class counted and none in the
  last 7 days before the fight, conditioning in 3-minute rounds when the week asks for rounds, and a
  fight week of technique and light pads before the fight. When the week runs short, the camp takes
  strength sessions of goals held at maintenance down to their dose, and only while each major
  muscle group keeps its weekly sets, never a run. Sparring and
  conditioning share what is left by turns, and a session no day holds is left out with a decision
  that says so. A Muay Thai goal that does not lead keeps technique and pads, with no sparring.
- The fight week plans strength only before the fight's last 4 days (S10): it holds the sessions
  that fit before them, on days up to the last one, and leaves the rest out with a decision, in the
  first build, a re-plan and the next block alike. Train's week note flags strength the owner moves
  into those days, saying it was their move. The fight's own day holds none of the plan's sessions,
  with or without a camp: a slot it costs the week leaves out the lowest-priority sessions, each
  with a reason read from the week as it ends, and event protection flags any session put there in
  the plan, never a workout logged on the day.
- Marathon and half blocks are built to their race plan: the long run takes its planned length and
  grows at most 1.5 km a week, a cutback week holds at most 80 % of the biggest week, the race week
  has no long run, and each week's quality sessions are its phase's race work up to its hooks' count
  (marathon pace in the long run and a threshold run in a marathon build and peak, only the
  marathon-pace long run in its taper, a threshold run and 10K-pace intervals in a half's build and
  peak). A half reads its own hooks. A running goal that trains alongside the leader holds its dose in distance mode:
  65 % of recent volume, one quality run, the long run no longer than the recent longest.
- Runs are paced from current fitness: the best race of the last 26 weeks sets every pace by its
  VDOT (Daniels' formula); a race 26 to 52 weeks old, or an undated one when no race has a date, is
  a rough guide; else the told easy pace's VDOT. A run the coach adds is paced the same way. In a
  marathon build, peak or taper week of a next block, the long run closes at marathon pace.
- Progress and the reviews judge an M7 week by the targets its own plan set: a hypertrophy week by
  its own sets per muscle group, a maintenance or fight-camp week by its dose, a secondary strength
  goal by the lower half of its band, and the average RPE by the week's own cap. M3's programs read
  as before.
- Hypertrophy weeks are built to their own sets per muscle group, rising week on week until the
  deload, and each week keeps the exercises of the week before. A strength goal that trains
  alongside the leader gets the lower half of its band (8–11 hard sets a group), and one held at
  maintenance 4–10.
- Each week's main lifts follow its block's phase: sets of 6–8, then 3–5, 1–3 and 1–2 toward a
  meet. Peak and taper weeks keep half the accessories. A strength goal held at maintenance tops out
  at RPE 8.
- The app's look starts following the Paper redesign: an amber accent, new type and square corners
  (#581). The owner has since queued Instrument v2, which replaces it.
- Each planned week is repaired across the week boundary, so a hard Sunday leads to an easier
  Monday, and a clash the planner keeps says why (#591).
- The coach can propose a block, a deload or a taper, and knows this week's block in every turn.
- Re-plan proposals say where they came from and what changes; a stale one, or a stale deload on
  the weekly review, can be proposed again.
- The cycle review plans the next block from the season, and the deload choice on the review still applies to it.
- During a run, Swap moves the rest of it to a zone 2 bike; during a Muay Thai class, Swap offers a
  lighter format.
- A least-privilege database role for the app, re-granted by every migration and restore. Production switches to it in an owner step.
- The workout screen no longer jumps between exercises or when the rest timer comes and goes,
  and the rest bar and stopwatch move together.
- During a run or a class, This hurts records the pain and ends the session; a run can skip a segment.
- A program starts only after setup, on any day the owner picks, and its start date can be moved
  from Train until the first planned day, re-planning rather than shifting.
- End a plan and build a new one, keeping every logged workout (#501).
- The coach answers again, and programs can lift and run beside timed classes (#500).
- The agent architecture rewritten from the code, with a generated tools catalogue, and the coach
  ADRs accepted (#463).
- End-to-end proof of the cycle loop and the weekly review loop, on iPhone and desktop (#414,
  #412).
- Train shows what a weekly review changed, and Today and Progress prompt for a review when a week
  or block completes (#411, #409).
- The coach writes up each weekly and cycle review, and the owner can discuss it (#407).

## In flight

- **COROS sync (ADR 0022, `plan/coros-fitness-sync.md`), on branch `feat/coros-s0-capture`, not
  pushed.** Built and tested locally: the capture script, the snapshot parsers, storage (migration
  0042), Profile → COROS (Connect, Sync now, Disconnect), the daily `/api/cron/coros` and Sync
  now, and the coach's `get_coros_fitness`. Run locally on Postgres 18 (CI's version) under Node
  26: the COROS, migration, backup and coach integration suites pass; CI has not run anything.
  Waiting on: push access to the repository, and a recorded COROS run to capture
  before runs are imported into the training log and `list_coros_activities` is built.

- **Room on Progress's home for `v2/17h` and `v2/18d` (`perf/progress-headroom`).** The chart is
  `PlainChart` and Body weight's How is code-split, so `/(app)/progress` no longer loads
  `ChartFrame` or `ChartTable`: CI measured 60.3 KB of its 62 KB, from 61.7 (−1.4 KB, so 1.7 KB of
  room for `v2/17h` and `v2/18d`), with the precache at 290 files and 1,045.0 KB, from 291 and
  1,048.7 (run 47769440978; docs/performance.md, "Room on Progress's home"). `v2/17h` then took
  0.8 KB (61.1 KB), which left `v2/18d` 0.9 KB; `v2/18d` took 0.7 KB (61.8 KB, CI run 47802006615; 61.5 KB
  on the first head), which left `v2/18e` and `v2/18f` 0.2 KB between them. How is busy and empty
  after a period change until its code arrives, never the last period's figures.
- **Instrument v2 a finished block's review is the whole screen once (`v2/17h`), the last of eight for
  `v2/17`.** Progress's home now writes the due reviews first (`loadProgress` calls the prompt with
  `write: true`), so its Reviews row reads 'One to read' on the first view. When the prompt's review
  is a block's (`ready`, composed by `readyWords`), the home is replaced by `ReviewReady.svelte`: the
  statement 'Base is finished. Your review is ready', the lead, 'Read the review' (amber) and 'Later';
  the tab bar stays. The `pc-review-seen` cookie (the block's lineage, 60 days, per device) hides it:
  `Later` (the page's `?/later` action, a 303 back to the home over the same period, with or without
  JavaScript; pending, failed and offline are the screen's own) and opening the review (the reviews
  load sets it when it shows the newest block's review). Weekly reviews get no full screen.
  `ReviewPrompt.svelte` is deleted. Nothing stored changes. The e2e specs (`review-entry.serial`'s
  'block-end, on Progress', and `reviews.serial`'s Sunday case), the budgets and the axe runs are CI's
  to prove.
- **Instrument v2 rows open or being built.** `v2/11g` (PR 898) and `v2/11h` (PR 900) merged
  through train PR 904, and `v2/13h` (PR 906) through train PR 909. `v2/11k` (PR 908) is in review.
  `v2/15g` (PR 842) is parked over the lift route's JS budget and `v2/15h` waits on it. Still to
  build: `v2/18f` (the goal, which has 0.15 KB of room on `/(app)/progress` and needs the goal's
  code kept out of the home's initial JS, or an owner decision). `v2/05`, `v2/08`, `v2/10`, `v2/11`
  (with `v2/11k`), `v2/12`, `v2/13`, `v2/14`, `v2/16`, `v2/17`, `v2/19` and `v2/20` are complete
  through train PR 904, and `v2/13h` (PR 906) through train PR 909. `v2/15g` (PR 842) is parked over the lift route's JS budget and `v2/15h` waits on it.
  `v2/11k` (PR 908) and `v2/18f` (the goal) are in review. `v2/05`,
  `v2/08`, `v2/10`, `v2/12`, `v2/13`, `v2/14`, `v2/16`, `v2/17`, `v2/19` and `v2/20` are complete
  (`plan/queue.md`).
- **A screen drawn under the finger ignores a double tap's second click (the live strength workout,
  found by the `v2/11d` review).** A fast double tap on Done landed its second click on Start next
  set or an effort chip, and one on Start next set landed on the next set's Done and logged a set
  nobody did. `settle()`, which `v2/11d` gave All exercises, is now `createSettle` in
  `src/routes/workout/settle.ts`. StrengthView opens its 400 ms window when the screen drawn in the
  set's place changes (the rest or the set, by kind and set, not the rest's clock; or Try again
  saving) within 500 ms of a `pointerdown`: the set's screens take `pointer-events: none`, so focus
  and keys never wait. A swap no tap caused (another device, a refusal, a sync) opens none. All
  exercises' close keeps its `inert` window. The window is an animation on the document's timeline,
  not a timer, so a test's paused clock does not hold it open, and it is ended if the view goes.
  Unit: `settle.test.ts`. e2e: three tests in `workout-log.e2e.ts` (a double tap on Done, one on
  Start next set, a tap after the window, read in the page's own time) and one in
  `workout-rest.e2e.ts` (Enter at once after Done), which are CI's to prove. The same-button repeat
  on the run's Log segment was left open, and `v2/13d` closed it. `precacheKb` and
  `precacheFiles` are not changed; the one small file joins the `/workout` chunk, which CI measures.
- **Instrument v2 the goal as a sheet, the phase it suggests, and each goal's way on (`v2/18f`), the
  last of six for `v2/18`.** The goal is the weight sheet's last steps (`WeightSheet`, `mode` goal):
  `Your goal` (a `Goal weight` stepper, `By` · the day ›, the rate line `That is about 0.2 kg a week
from here.` or `That holds you where you are.`, `Save goal`, and `Clear the goal` with one set),
  `By when?` (a date after today), and once a saved goal moves the weight by the tolerance and the
  server suggests a phase, `Switch to a cut?` (`Switch to a cut`, toast `Goal saved. You’re on a cut
now`, or a way to keep eating as now, `Keep holding my weight`, toast `Goal saved`; only the phase
  is set, Q1). `Goal` (named `Goal, 78.0 kg by 28 March`) opens it at the goal, with a goal and a
  weigh-in; `Set a goal` (no goal) and `What next` (the sentence says reached) open it at today's
  trend and twelve weeks on. The home's budget decided the shape: every goal word is in the lazy
  chunk or built on the server (`goalName`, `weight.more`, `ListRow` props), and Goal is one button
  that CSS places at the end of the phone's top line and of the desk column's name line
  (`/(app)/progress` 61.9 KB of 62 in CI run 47841538868; docs/performance.md). The
  open questions Q1 to Q14 and C1 to C4 are known gaps until the owner answers. Folded in from the
  `v2/18e` review: Try again on Weigh-ins puts the focus on the first row, the midnight restart no
  longer wipes a failed save's line, and `/progress/weight` is 53.1 KB. Fix round 1: nothing is
  posted once the sheet is closing (Keep, then Switch under the finger, wrote the declined phase); a
  goal starts at the trend to one decimal, so holding at the stepper's start is a maintain goal
  (`You are holding at 80, as planned`), not a gain of 0.04 kg reached at once; a goal's answer
  that comes back after the sheet closed still says its words; the midnight restart waits for a
  refused weight or day too, and gives the focus to the control that opened the step it left;
  `Clear the goal` keeps the focus while it works; Switch is described by the question's words;
  Goal is 44 px wide. The e2e run (the new tests in `e2e/progress-weight.serial.e2e.ts`) and the
  budgets job are CI's to prove.
- **Instrument v2 change or delete a weigh-in, and every one on Weigh-ins (`v2/18e`), the fifth of
  six for `v2/18`.** A weigh-in under Body weight's chart is a button that opens the log's own
  sheet (`WeightSheet`, `mode` edit): the stepper at its weight over its day, which stays, one
  button (`Change to 80.1 kg`, toast `Changed to 80.1 kg for yesterday`) and `Delete this entry`,
  which asks once in the same sheet (`Delete this weigh-in?`, `Delete for good` or `Keep it`; toast
  `Weigh-in deleted`, the focus on the first row left). A weigh-in already gone says `That
weigh-in is already gone.` and the page reads again as the sheet closes. `Earlier entries` (past
  two weigh-ins) opens Weigh-ins, `/progress/weight` (`listWeighIns`, `weigh-ins.server.ts`,
  `screens/weigh-ins.ts`, `WeightRows`): every weigh-in by calendar month, newest first, three
  months and `Show older` for three more (`?months=`, 1 to 120), each a button into the same sheet;
  nothing yet and a failed read (`pc-test-fail=progress-weigh-ins`) are statements. The home's budget
  is why the entries are `FigureRows` button rows (`onopen`, `onintent`) and Earlier entries a
  `ListRow` under its own hairline, as spec 13.4 plans: `/(app)/progress` is 61.8 KB (CI run
  47814457341; 61.84 on a local build) of 62, with 10.9 KB CSS, and `/(app)/progress/weight`
  53.1 KB (CI run 47820000516, the fix round's head) and 7.4 KB, with the precache at 290 files and
  1,085.7 KB (docs/performance.md); about
  0.15 KB is left for `v2/18f`. The sheet restarts from the new day when the page's day
  turns under it, and its focus return moved into it (the page's `logClosed` is gone). Not here: the
  goal (`v2/18f`). Fix round 1: Weigh-ins lets go of its sheet when left (`leave()`), its rows
  prefetch the sheet on pointerdown and show the tapped row busy, the focus lands after Try again
  and after a weigh-in deleted elsewhere closes, and a save in flight is not dropped by the midnight
  restart; the e2e of the sheet's chunk blocks the service worker. The e2e run (`e2e/progress-weight.serial.e2e.ts`), db:explain (`/progress/weight,
3 months`) and the budgets job are CI's to prove.
- **Instrument v2 log a weight for today or another day, from one stepper (`v2/18d`), the fourth of
  six for `v2/18`.** Body weight's foot is Log: `Log today’s weight` (`Log your first weight` with
  none), the screen's one filled button, which opens `WeightSheet` (`desktop="dialog"`: a 480 px
  dialog from 1024 px). One stepper starts at the day's own weigh-in, else the newest before it,
  else the newest, else 70.0 kg (155.0 lb); the day line opens Which day? (today and the three days
  before it, `has 80.0 kg` on those that have one) and An earlier day (a date field); a day that has
  a weigh-in is replaced, and the hint and the button (`Replace with 80.0 kg`) say so. Save posts
  `?/logWeight` (`save()`), closes the sheet, reads the page again (`refreshAll`) and toasts `Logged
80.2 kg for today` once the focus is back; offline it says `Can’t reach the server. Check your
connection.` and stays open. The sheet is its own chunk, fetched on intent (`LazySheet`, tool
  `weight`, also `?tool=weight` after a second failed fetch), and a failed fetch says `Couldn’t
open the log` above Log with Try again; without JavaScript Log says it needs it. The page adds
  only the button, the hook and what its foreground refresh and focus return need:
  `/(app)/progress` is 61.8 KB of 62 (61.1 before; CI run 47802006615; the first head read 61.5 KB),
  so 0.2 KB was left for `v2/18e` and `v2/18f`; the precache is 294 files and 1,084.1 KB in CI
  against main's 1,081.8 KB (+2.3 KB, no file). Not here: changing or deleting an entry, Weigh-ins (`v2/18e`) and the goal (`v2/18f`).
  The e2e run (`e2e/progress-weight.serial.e2e.ts`) and the budgets job are CI's to prove.
- **Instrument v2 Body weight as a Progress view (`v2/18c`), the third of six for `v2/18`.**
  `/progress?view=weight` is a view (`params.ts`, `Body weight · Progress`) and the home's Body
  weight row links to it, in one decimal and in every home state (the weight read joins the home's
  load after the review prompt; a failed one is recorded as `progressWeight` and the row is left
  out). The screen is `weightScreen`'s: the sentence, one plain line with the goal's line under it,
  the two newest weigh-ins (`WeightRows`, plain rows until `v2/18d` gives them a sheet) and How. A
  phone has no period on it (`PeriodLine`'s `periodAt`); `ProgressScreen` gains `body` and a
  `weight` foot, empty for now, and leaves How out when it has nothing to say; the screen fills the phone's window so
  nothing yet stands at the foot (on a phone: at a desk its sentence stays at the column's top).
  One vocabulary for a goal moved into the domain (`weight-goal.ts`): reached is a distance that
  rounds to 0.0 (`isReached`); a stale trend has the status `stale`, with no verdict, gap or weekly
  change to the target, and judges no milestone ahead or in the gap; a maintain goal's gap is said
  rounded up (`roundUp`). The screen, the coach's `get_body_weight` (description and
  `docs/coach-tools.md`) and its mock, and the weekly review read it from there. Offline the
  top line's words stay drawn on a phone, where the view has no period button. Merged onto `v2/15a`, Body weight has no How page (`DETAILS` gives `weight` none, so `/progress/weight/how` is a 404) and its How stays on the screen as a disclosure, which `summaryOf` keeps in its page data. Closes S1 and the
  home's Body weight row. The merged head's budgets job (run 47661473421) failed on the page alone:
  `/(app)/progress` 62.2 KB JS against the 62 KB limit (main 60.9 KB), the one job red; its
  precache passed at 291 files and 1,092.1 KB decoded (460.9 KB gzip). The fix deletes what had no
  caller: `WeightRows`' `onentry`, `ongoal` and link rows, `PeriodLine`'s `end` and
  `ProgressScreen`'s `foot` snippet (the foot's room stays). They come back with `v2/18d` to
  `v2/18f`, each within the 62 KB: `/progress` has almost no headroom, so each of those rows needs
  its own cut or a lazy split (docs/performance.md). Not here: Log today's weight, changing an
  entry, Weigh-ins and the goal (`v2/18d` to `v2/18f`). The e2e run (`e2e/progress-weight.serial.e2e.ts`)
  is CI's to prove.
- **Instrument v2 reviews write themselves, and the list is rows (`v2/17b`), the second of eight for
  `v2/17`.** Loading Reviews writes the review that is due (`ensureDueReviews` in
  `review-prompt.server.ts`, called first by `loadReviews`): with a current program, the block when it
  is reviewable, then the week the plan covers, each in its own try, so a write that fails is
  recorded (`load: 'reviews-write'`), returned and never fails the load. The services re-read the
  live review under the owner's lock, so two tabs, a second load or Today's `?/createCycle` write
  once (`tests/integration/reviews/auto-write.test.ts`, which holds the lock while two loads reach
  it). `loadReviewPrompt` takes `write: true` for v2/17h (which passes it from Progress's home; Today
  still only reads). The list has no Create button: `ReviewList.svelte` is one list
  of `ListRow`s (a review to read is the bold row 'Ready', the others say '5 of 6', `toRead` and
  `listSubline` now take the current program, read once by `loadReviews`), and a review that is not
  written is a row-shaped submit button that writes it when tapped ('Not written yet' for a due one
  whose write failed, 'Not reviewed' for an older week): 'Writing…', 'Try again' with a red alert
  line, 'Not ready' with the date and 'Offline'. The running block and this week in progress are
  the note under the list. An empty list is one statement at the foot ('No reviews yet'), a list
  that did not load the same with Try again; the screen is the split at Profile's measure from 1024
  px, with the list column at spec 12.3's positions. The review in its pane is still M6's until
  `v2/17c` to `v2/17g`, with a temporary 'All reviews' link back on a phone. Carried from v2/17a's
  review: the hard-sets chip says 'Weekly mean over the block' or names the week the mean starts
  from, a lift's Up or Down is decided on the figure its words show, and `reviewsPage`'s
  docstring says it reads three values from the snapshot column. `cycleTitle` and `CYCLE_IN_PROGRESS`
  are gone. `pnpm db:explain` now runs the loads with ensure's reads (a written review, so no
  write is timed); the e2e run and the budgets are CI's to prove. Its fix round after the first
  review: the e2e specs read a Sunday (this week and the block are written, last week is a row that
  writes when tapped) as well as any other day; the links into Reviews do not preload (a hover
  would have written a review); the list is `role="list"`, a refusal is `role="status"`, a written
  row at a desk and Try again keep the focus; and `docs/testing.md`'s manual checks 16 and 17 and
  `docs/performance.md` carry the new list and the measured figures. Its second fix round: the
  Sunday specs count the loads (a Sunday's second load writes last week, which CI showed), the
  coach's proposal, source and answer links into Reviews do not preload either, and Try again on a
  phone with a review open focuses that review's title.
- **Instrument v2 a weekly review is a statement, the coach's words and facts (`v2/17c`), the third of
  eight for `v2/17`.** `WeeklyReview.svelte` opens with its top line (the way back, the week's title
  'Week of 9 November'), then the statement in 32/38 (`weeklyStatement`, from the stored numbers:
  'A full week, and two records'), the coach's words, one out-of-date line, the facts as static
  `ListRow`s (Sessions, which says its percentage to a screen reader, and Records) and the foot,
  which holds one thing: Refresh, Try again for the words, or the link to talk it over (a row
  instead when the foot holds something else). `Reading` and `ReadingLive` replace `CoachWriteUp` and
  `WriteUpLive`: no box and no heading, six lines of room until the words are there, one sentence
  while they are written (`writingWords`, from the review's counts), and one paragraph of why there
  are none ('The numbers are here'), through the same endpoint and `write-up-client.ts` (the
  MockProvider in every test). The block review draws its words through `Reading` too and its hero
  inline (`ReviewHero` is gone) until `v2/17f`. Nothing stored changes: the statement, the facts and
  the words are composed on read from the snapshot, so a stored review reads in the new words with
  no migration and no `ANALYTICS_VERSION` bump. Still below the facts until `v2/17d` and `v2/17e`:
  the counts, the trends, the sections and next week's card, whose decision has no foot yet (its
  card carries its own buttons, so Refresh is the strong link at the line's end while it is open).
  A weekly review has its own way back, so the temporary 'All reviews' link stays for a block only.
  The e2e specs, the budgets and the axe runs are CI's to prove.
- **Instrument v2 the week in detail, and each section as a page (`v2/17d`), the fourth of eight for
  `v2/17`.** A weekly review's facts gain a row, 'The week in detail', to `?part=detail`: the week's
  days and a line for each section it has (Sessions, Trends, Effort, Hard sets, Running, Muay Thai,
  Recovery, Clashes, Records), each with its value ('Bench press felt harder', '2 classes, 1 hard')
  and each a link to its own page. A section's page says its statement, what its verdict adds, each
  item with its figures, and the chart's numbers as a table under 'See the numbers'; no chart is
  drawn. Sessions is planned, completed, skipped and missed as rows; Trends a row for each trend and
  its method under 'How it's worked out'. The pages are one route (`?part=`), read in `+page.ts`, so
  moving between a review and its pages sends no request for the server load; an unknown part, a
  part the review has not, or one on the list is the 404 page; each page has its own title and takes
  the focus on its heading. `Parts.svelte` loads only for a part (from `review-body.ts`), and if its
  code fails to load the page says so with the way back and Try again. The weekly review's counts,
  trends and sections are gone from the review itself, and `ReviewBody` is next week's card alone.
  The block review keeps its sections and charts until `v2/17f`, so `ReviewSections` and
  `ChartBlock` stay. Nothing stored changes. Reading a part leaves the review, so the next week
  card's ticks and the write-up's last view are kept for the visit (`picks.ts`,
  `write-up-client.ts`): a change left out stays out and the words are not asked for again. A part
  whose code failed to load puts the focus on its way back. The reviews route reads 60.5 KB of
  initial JS in CI, 0.5 KB over the sub-row target (`docs/known-issues.md`). The e2e specs and the
  axe runs are CI's to prove.
- **Instrument v2 next week's changes as rows, one sheet each and one Change (`v2/17e`), the fifth of
  eight for `v2/17`.** A weekly review that asks for changes says 'For next week' over a row for
  each change, with its choice as its value, worded from the part of the set that changes ('85 kg to 87.5 kg', 'Half step, 86.25 kg', 'Left as it
  is'). A row opens one sheet (`NextWeekSheets.svelte`, loaded on the first tap): why it is
  proposed, and three rows to take it, take half of it or leave it; picking closes the sheet and
  saves nothing. The amber 'Change next week' posts exactly the changes taken, as one version, and
  'Keep next week as planned' under it opens the Keep sheet (a lead that says what stays as it is,
  an optional reason, one amber button). With every change left out the amber is Keep and the link
  is gone. A change whose session has passed is a static row that says so. A proposed deload is its
  headline, its signals and its changes (`DiffRows` as a page) with 'Accept the deload' and 'Keep
  the plan'. What was decided, or why there is nothing to decide, is a row of the facts ('Next week'
  with 'Changed, version 4', 'Too late to change', and so on, then its link or line), and a stale
  or late deload's 'Ask for a new one' is a row under them. Without JavaScript each change has
  three radios, and `choicesOf` learns `leave`. `NextWeekCard` and `KeepSheet` are deleted. The
  foot's loose ends from `v2/17c` are closed: Try again holds the foot while it asks again,
  Refresh is `loading` and focus goes to the title (or back to a failed Refresh), and the decision's
  chunk that fails to load is one red line over the rows as sent, which are inert. Only a `success`
  counts as applied, and an answer that lands after the owner has left the review changes nothing
  on the page. Review's fix round: both sheets close when the page navigates (Back too), the arrow
  keys only move the selection in the change's sheet (Space or Enter picks), the rows are inert
  while a post is on its way, Change next week keeps the focus when it fails, a Keep refused after
  its sheet closed says so on the page, and Keep's success focuses the review's title. Nothing
  stored changes. The e2e specs, the budgets and the axe runs are CI's to prove.
- **Instrument v2 a block review is a statement, its facts and its detail (`v2/17f`), the sixth of
  eight for `v2/17`.** `CycleReview.svelte` opens as a week does: its top line ('Base block'), the
  statement in 32/38 (`blockStatement`: 'Base is done. Build is ready to start'), the coach's words,
  one out-of-date line (no Refresh: it shows the block as it was), and the facts as static rows
  (Sessions, the lift with the most sessions, 'Up 5 kg') over a row to 'The block in detail', whose eight
  lines (Sessions, Goals, Strength, Running, Fatigue, Hard sets, Exercises, Easier week) each open
  a page of the same route (`?part=`, `Parts.svelte`; `next` came with `v2/17g`). Goals says how many are on course, a row each; Exercises lists the swaps first ('Swap
  for cable curl'), then those that stay, with no keep taps yet; every other section is its
  statement, its items with their figures and each chart's numbers under 'See the numbers'. No
  chart is drawn. Once the next block is decided the facts say it ('Next block' 'Planned, version
  3', 'Not planned' or 'Out of date', then 'See it in your plan' or a line saying why), where
  the card and 'See version 3 in History' were; while it is to decide the old card stands in the
  What changes row's place of the facts, loaded after hydration as before, until `v2/17g`. The earlier
  cycles' list is the reviews list's rows. `ReviewSections` and `ChartBlock` are deleted, and
  `sections.ts` loses its chart heights. Nothing stored changes. The e2e specs, the budgets and the
  axe runs are CI's to prove.
- **Instrument v2 one Start, its sheet, and what changes next block (`v2/17g`), the seventh of eight
  for `v2/17`.** A block review that still has its next block to decide gains one row in its facts,
  'What changes in Build' (a page of its own, `?part=next`, `WhatChanges.svelte`, a chunk apart from `Parts` so the biggest page is not in the others' way: how long the block is and when it starts,
  each significant change a row that opens its why, the head's targets, the easier week as a row that
  opens its sheet, the starting loads and week 1 behind two disclosures), and its foot is the amber
  'Start Build on Monday' (or 'today') with 'Not now' under it (`NextBlock.svelte`, which replaces
  `NextCycleCard`). With two starts on offer the amber opens 'When should Build start?' whose row
  starts that block (`NextBlockSheets.svelte`); with one, or without JavaScript, it starts the one the
  rules chose, from the server's own form, which stands in the foot until `NextBlock`'s code arrives
  (lazy as the card was, so its styles stay out of the route's CSS; a focus the server's button had
  moves to the live one). The owner's picks travel in the address (`review-links.ts`): on the
  Exercises page a swap is a row that keeps it anyway ('Stays, your pick'; a link, no scroll, the
  focus stays) and the easier week's sheet is three links; `+page.ts` reads `?keep` and `?deload`
  as far as the review offers them, every link between a review and its pages carries them, and the
  Start form posts them as the hidden inputs `decideCycle` always read. Pending is busy, not
  loading, until the review has reloaded; a stale preview is a tertiary line and Try again. Carried
  from the reviews of 17e, 17f and PR 857: a Keep that failed after its sheet closed leaves Keep
  reading Try again (the line says to), `titleWhenFree` sits after its interface, the block's
  words in the docs say 'the lift with the most sessions', and `next-cycle.serial` refuses a Start
  after a full load of the review. Nothing stored changes. The e2e specs, the budgets and the axe
  runs are CI's to prove. CI's first run (47712823410) read 60.9 KB initial JS, 4.3 KB awaited and
  13.9 KB route CSS, and failed on padded Button text in three specs, the starting loads' closed
  disclosure in the season story, and a 404 test that the new page made false; the fix round
  repairs those, shows what Start will post above it (the Back button drops a pick, which lives in the
  URL), proves the easier week's sheet and the offline Start on an advanced lifter's block (its next block ends on an easier week on any date), and
  trims the shell `WhatChanges` shared with `Parts` from the route's CSS. CI's second run
  (47716904172) read 61.0 KB initial JS, 4.3 KB awaited and 13.6 KB route CSS, and failed on two
  tests that assumed what the date or the Exercises page's 'Stays' decided; the last fix round
  seeds the easier week the rules' way and checks the swaps only.
- **M7's season on WebKit, and its weekday on the record (`m7/57b`), the second of three for
  `m7/57`.** A scheduled or manual run's one WebKit leg now takes the PRD journeys and the season's
  iPhone file (`NIGHTLY_WEBKIT` in `scripts/ci-legs.ts`, 15 minutes; the season's desktop twin
  stays on Chromium), and the season logs and annotates the day it ran on (`[season] today:`, the
  `season-day` annotation). One integration test previews the season owner's build on seven
  consecutive days and gets the same plan
  (`tests/integration/periodisation/fight-week-strength.test.ts`). Pull requests do not run the
  season or the WebKit leg. The new leg's first run, its step time and the other five weekdays are
  CI's to show; `m7/57c` records them once Friday 11 December has passed.
- **The coach's scripted turns cover all three PRD §5 clashes (`m7/57a`).** Beside S2, heavy
  squats before hard Muay Thai, `tests/integration/coach/tools-periodisation.test.ts` now runs the
  long run (S3, legs the day before it) and the intervals (S4, the day after hard sparring), each on
  a week of its own through `runTurn` with the MockProvider. 'Does next week clash?' names the clash
  as one grounded fact citing both sessions and offers the engine's fix; 'Fix next week' proposes
  the engine's repair exactly as computed, and once accepted next week has no avoid finding. It
  adds tests only: `tests/live/seed.ts` exports its session builders, and M7.1 and PRD rows 5.36
  and 5.37 cite the four tests. Criterion 1 of M7 is met; `m7/57b` and `m7/57c` carry criterion 2.
- **Instrument v2 usage as today against the daily limit, and every answer as rows (`v2/20a`), the
  first of seven for `v2/20`.** Usage is a page, `/coach/usage`, opened from a new About your coach
  group at the end of History (`UsageButton` and `UsageSheet` are gone): one figure, what the daily
  cap counts today, over 'today, of a $5.00 daily limit', then All time, Answers, Usual wait and
  Every answer and the details, and one caption saying the figures are estimates (and what an
  unpriced model counted). `/coach/usage/answers` lists each run (when, model and why it stopped,
  how it went, what it cost), 20 at a time with Show older, then All time's rows and a closed
  Every number. Both read stored runs in their own loads (`usage.server.ts`), so a row costs no
  JavaScript; a load that fails is the statement 'Your usage didn’t load' with Try again, and
  History's row says 'Opening…' while the page loads. The daily-limit reply gains a third row,
  Usage · Limit reached. `GET /api/coach/runs` is unchanged. Q6 and Q7 are the defaults in
  `docs/known-issues.md`. The e2e run, the budgets and the explain timings are CI's to prove.
  Review fixes: a lookup's row says 'No model call' alone; a `before` that is no run of the
  owner's opens the first page; Show older says what it loaded and, on the last page, hands focus
  to the first new row; Try again, once it loads, focuses the page's heading, and says its
  statement afresh when it fails again; a run's time breaks inside its column at 320 px; the
  design page's budget notice expects its third row.
- **Instrument v2 what the coach knows as one list, in Profile and from History (`v2/20b`), the
  second of seven for `v2/20`.** What the coach knows is a page, `/profile/coach`, not a sheet over
  History (`KnowsButton` is gone): one list of the records' own words, each saying where it came
  from (Goals, Your plan, Workout and its day, You said and its day, Not now and its day) beside
  the row from 1024 px and in the row's sheet on a phone, and each with somewhere to go opening a
  sheet with one link row to its source ('Change it in Profile', 'See the workout', 'See it in
  your plan', 'See the proposal'); a decision or a trend with no screen is a plain row. History's
  About your coach gains 'What it knows about you' (Back says History), Profile's App group gains
  'What the coach knows' (Back says Profile; from 1024 px Profile's list sits beside it with the
  row current), and the page's load (`knows.server.ts`) reads the memory with no write. Nothing
  known yet is a statement with Goals and Equipment rows; a load that fails is the statement
  'What the coach knows didn’t load' with Try again. `knowsView` moved to `src/lib/ui/coach` and
  returns items; `GET /api/coach/memory` answers `{ asOf, items }`. Forget comes in `v2/20c`. Q1,
  Q3, Q4 and Q11 are the defaults in `docs/known-issues.md`. Carried from `v2/20a`'s review: Every
  answer's last page moves focus only if the owner has not moved it, the Show older test no longer
  asks for 90 s, a failed Try again's re-inserted statement is tested, and the 320 px test seeds a
  run a day back. The e2e run, the budgets and the explain timings are CI's to prove.
- **Instrument v2 forget something the coach picked up, with Undo (`v2/20c`), the third of seven for
  `v2/20`.** A pain report, a decision or a proposal turned down opens a sheet with Forget this
  (never what Profile holds), which says what it does: new conversations won’t start from it, and
  the history keeps it. The sheet closes and the row becomes one line, 'forgotten', with Undo, which
  brings the row back with focus on it; a refused forget or undo says so and goes again, and only an
  action's own success counts (a redirect is the router's). A decision gets a sheet of its own (who,
  the day, why, Forget), which closes `v2/20b`'s link-less decision follow-up. The record is never
  deleted: the table `coach_memory_forgotten` (migration `0039`, additive, owner-keyed) names it,
  the memory snapshot and the coach's pain list leave it out (after their limits, so it frees no
  slot), `MEMORY_PROFILE_QUERIES` is 10, and the actions `forget` and `remember` on `/profile/coach`
  are owner-only, Origin-checked and rate-limited (`coach.action`). The backup catalogue takes the
  table with no edit. Q2 is the default in `docs/known-issues.md`. Review's fixes: the id is checked
  by kind (`isForgettableId`: a program decision's is a number, the rest uuids), the sheet keeps the
  item it sent, Undo is per line and named by its line, and `$app/forms` comes with the lazy
  sheet. A pain report's source named its workout by the row id, so 'See the workout' (v2/20b) opened
  'Nothing here': `painReportsSince` now joins `workouts` on its primary key and the source carries
  the workout's client id, the one `/progress/workouts/<id>` and every other ref take; a late forget
  answer no longer takes focus the owner moved. The integration tests, the e2e run, the budgets and
  the explain timings are CI's to prove.
- **Instrument v2 tap a conversation's name to rename or archive it (`v2/20d`), the fourth of seven
  for `v2/20`.** On a stored, open conversation the name in the top line is a button inside the one
  heading, with a quiet chevron and a hidden line saying what it does; it is plain text on `/coach`,
  on an archived conversation, while another opens and on a failed load. It opens Manage, titled by
  the name: Rename, Archive ('Kept, read only') and Start a new chat. Rename closes Manage and opens
  its own sheet (one at a time) with the name as shown, a field and one filled Save, the only way to
  save: a refusal adds one red line and Save sends it again; done, the page loads again and focus
  goes back to the name. Archive is busy ('Archiving…'), a failure adds the red line and the row is
  the retry; done, the owner lands on History (the page state `justArchived` is set for `v2/20f`) and
  today's toast offers Undo. A name the owner gave now shows over a proposal's title (`named` in the
  conversation's load, `outcomeTitle(…, named)`). History's per-row options open the same Manage, and
  its link carries `?from=<id>` for `v2/20f`. The sheet is lazy (fetched on first touch or press),
  every action ignores a closed sheet, and a late answer lands on the conversation it was sent for:
  a late Archive answer takes the owner to History only while they are still on that conversation's
  page, and a press never opens the sheet on another conversation. The name is plain text too while a
  new conversation's first answer streams. Save stays busy until Rename has closed. Measured in CI
  (run 47681682191): the Coach route's initial JavaScript 60.1 (main) to 60.8 KB gzip (+0.7 KB, the
  spec planned about +0.3) and the precache 1,090.9 to 1,093.4 of 1,100 KB, so `v2/20e` puts its foot in the lazy
  Thread chunk from the start. No Q1 to Q11 touches this sub-row. The integration test, the e2e run,
  axe and the budgets are CI's to prove.
- **Instrument v2 archived conversations as a page, and one quiet way to bring one back (`v2/20e`),
  the fifth of seven for `v2/20`.** Archived is a page, `/coach/history/archived`, not a sheet: a
  back link to History, the title, 'Kept to read. Open one to bring it back.', then a 60 px row a
  conversation, newest archived first, with the day it was archived at its end (`listDay`: Today,
  Sunday, 12 Oct), Show older 20 at a time (its own retry; one red line when it fails), and with none
  'Nothing archived yet'. A row has no action: the conversation opens read-only, its top line
  `‹ Archived` (no History link; the name stays as the page's one heading, hidden), no composer, and
  at its foot 'Archived on 12 Oct. Bring it back to carry on.' over one quiet button, Bring it back.
  That unarchives it, loads the page again and puts focus in the composer's field; a failure is one
  red line, the button reads Try again and keeps focus, and a late answer acts on nothing once the
  owner has left. The conversation's load carries `archivedOn` (`archivedOnWords`). A load that
  fails is the statement 'Your archived conversations didn’t load' with Try again. `ThreadList`'s
  Archived conversations is a link to the page; `ArchivedSheet` and `ArchivedBanner` are gone, and
  `manage.ts` keeps `ArchivedPage` for the endpoint's GET. The foot is `ArchivedFoot`, drawn by
  `Thread` so it ships in the conversation's lazy chunk (the Coach route was 60.8 of 62 KB after
  `v2/20d`); the route itself gains the top line's archived branch and the composer's switch.
  Measured in CI (run 47691479170): the Coach route 60.9 (main) to 61.1 KB (+0.2 KB, 0.9 KB under
  the limit, the spec's 60.6 target missed), its CSS 11.6 to 11.4 KB, the Archived page 54.3 KB JS
  and 7.3 KB CSS, the precache 286 files and 1,038.6 to 1,039.6 KB decoded. Fix round 1: Bring it
  back stays busy until the page is back (a second press sends nothing), no composer shows while an
  archived conversation is left for another, a late answer that lands on the Archived page lists it
  again, and the Archived page's Show older failure, busy state and focus are proven. `coach-screens.ts` loses `archived-loading` (54 states). The
  integration tests, the e2e run, axe and the budgets are CI's to prove.
- **The precache stops holding bytes no page fetches (`perf/precache-dupes`).** The root layout's
  stylesheet (16.1 KB), which every page inlines, is left out of `shellFiles`; `ErrorView`'s
  `OfflineToday` import is kept out of the server build, so `/offline` no longer inlines its 5.9 KB
  of CSS; the brand strokes are left out of `precacheList`. About 22 KB and 3
  files come back (estimated 286 files, 1,077.6 KB; the budgets job's figure on the pull request is
  the measured one). The form validators and web-vitals stay precached, the owner's to decide
  (known-issues). The budgets job and the offline e2e specs are CI's to prove.
- **Instrument v2 a run's and a class's words, the kept time, and effort 1 to 10 (`v2/13a`), the
  first of seven for `v2/13`.** Nothing draws a run screen yet. `run-screen.ts` (new, in
  `src/routes/workout/run`) says what the segment screen, the recovery screen, the entry sheet's
  button, What happened?'s skip and Segments' rows say, and keeps the time (`keptSeconds`: the
  run's stopwatch less every logged segment's time, no new state). `finish.ts` gains a run's facts
  (Distance, Time, Interval pace or Pace), a class's (Effort, its first two metrics) and the open
  segments' sentence; `session-words.ts` the class's hint and Save words. `parseClock` moves from
  `SegmentFields` into `run-log.ts`. `EffortRow` gains `scale="ten"` (1 to 10 in two rows),
  an `error` line and `clearable` ('Leave it out'); `/design` → Workout shows it. Strength's
  effort stays 6 to 10. The run's before-you-start lines (`beforeLines`) are `v2/13g`'s, as the
  spec's split table has them. The unit run, the e2e run and the budgets are CI's to prove.
- **Instrument v2 the clock opens a sheet (`v2/11a`), the first of eleven for `v2/11`.** The
  strength workout's top-line clock no longer pauses on a tap: it opens the clock's sheet
  (`src/routes/workout/ClockSheet.svelte`), running or paused, named 'Workout clock' ('Workout
  clock, paused'). The sheet is titled with the workout, says '12:40 on the clock · everything
  saved' (ticking, from `clockLine` in the new `sheet-words.ts`), and holds the rows the × menu
  held: All exercises, Add an exercise, Pause the clock (Resume, with Reset the clock to 0:00,
  once paused), Pause or Resume the rest and Start the rest again while a rest is held, and Rest
  and sounds, which opens over it. `stopwatchTap` (`timers.ts`) is the one rule for what a
  stopwatch tap writes. The × menu keeps Come back to it later, Finish and Discard until
  `v2/11b`; the run and class pages' clock and More menu are unchanged. `/design` does not show
  the sheet yet (known-issues). CI measured the precache at 286 files and 1,080.1 KB (run
  47652827525), +3.3 KB over main's 1,076.8 KB: over the row's +1.5 KB per sub-row, and `v2/11`'s
  net +3 KB now leans on the later deletions (`v2/11d`, `v2/11f`, `v2/11h`, `v2/11i`);
  `/workout`'s initial JS is 57.5 KB (+0.1) and its route CSS and HTML are unchanged. Its first
  head's e2e run failed six rest tests: a sheet closed before its first frame waited out a
  transition that never began (`BottomSheet` now closes it at once), and a second tap on a
  closing sheet's row undid the first (`ClockSheet` ignores it). The e2e run and the unit run
  are CI's to prove.
- **Instrument v2 the × asks to leave (`v2/11b`), the second of eleven for `v2/11`.** The strength
  workout's top-line × is named 'Leave the workout' and opens three rows, no filled button, titled
  'Leave lower body & pull?' (`WorkoutMenu.svelte`, `trigger="close"`): Come back to it later (a
  link to Today), Finish here and Discard it, with 'Coming back keeps the clock and every set.
  Today holds the way in.' under them. Finish here with planned sets open goes on to 'Finish
  here?', a sentence of what it keeps and leaves as not done (`finishEarlyWords`, `openPlanned`,
  both in `sheet-words.ts`) and Finish workout, which opens Done (Q8's default), with Keep going
  under it; with none open it opens Done at once. Discard it goes on to 'Discard lower body &
  pull?': what discarding does, then a red Discard it and Keep going as rows, Keep going focused.
  Every opening is the first step. `MenuRow` gains `href` (a link), `danger`, `disabled` (dimmed)
  and `busy` (`aria-busy`); `inSentence` and `upperFirst` moved from `finish.ts` into
  `set-screen-words.ts`.
  The More menu on the run and class pages is unchanged, and a class's Swap and Ask the coach rows
  lead the three when its live screen is up (v2/13b). New: `workout-leave.e2e.ts` and its desktop
  twin; `finishFromLeaving` in `workout-support.ts` replaces the `menu-finish` walks, and
  `workout-settings.e2e.ts` gains the More menu's Settings test that v2/11a's review asked for.
  Measured precache (CI run 47670682906, on the first head): 294 files and 1,092.6 KB decoded
  against main's 1,089.5 KB, so **+3.1 KB, over the row's +1.5 KB per sub-row** (the menu's chunk
  9.6 to 12.0 KB, `finish.ts`'s 11.9 to 11.7 KB; `/workout`'s 58.1 KB of JS and 8.7 KB of route
  CSS unchanged). The fixed head measured 1,098.2 KB (run 47673059356, +3.8 KB), which leaves
  about 1.3 KB under 1,100 KB on `ff82393b`'s 1,094.9 KB, and `v2/11d`, `v2/11f`, `v2/11h` and
  `v2/11i` take back with their deletions. Its review found that Discard it still worked while the
  sheet faded: every action now ignores a closed sheet, the steps go back to the first on closing
  as well as opening, Discard it takes no touch for 300 ms after it draws (a double tap on
  Leaving's), the step's sentence is the safe control's description, a failed discard puts the
  focus back on Discard it, and S9 and Done count open sets with one function. The e2e and unit
  runs are CI's to prove.
- **Instrument v2 All exercises is a screen beside the set (`v2/11d`), the third of eleven for
  `v2/11`.** The clock sheet's All exercises row now shows `ExercisesScreen.svelte` (renamed from
  `ExercisesSheet`) in the set's place, not a sheet: the workout's title, '3 of 16 sets · 12:40'
  (the planned sets done and the clock, ticking, or the paused reading), then one row per
  exercise with its superset label and, at the end, what it says (`exerciseRowWords`): 'Set 2 of
  4' on the current one (600, `aria-current="step"`), 'Done', 'Skipped', 'Stopped', 'Swapped for
  today', 'Swapped for good', '1 of 3 sets', the plan's '3 × 10', 'Added'. Add an exercise, after
  the last row, opens the picker sheet over it (11e makes the picker a screen). The top line shows
  '‹ Back squat' instead of the × and the clock, with no sync word (`ActiveWorkout.aside`, new;
  `TopLine`'s `back` is now `{ label, testid, onclick }`). The set's screens stay mounted under it,
  hidden, so typed numbers, a rest and a hold go on. Back and Escape return with the focus on the
  clock; a row is a goTo and the focus lands on the set's heading (`tabindex="-1"` on the set
  headings); the page's title is 'All exercises · Performance Coach' while it shows. At a desk it
  is the 390 px column read from the top, its heading 40 px under the top line. `MenuRow` gains
  `quiet` and `plus`; `sheet-words.ts` gains `exercisesLine` and `exerciseRowWords`;
  `set-screen-words.ts` exports `overviewRow` (the scheme). `ExerciseList.svelte` is deleted.
  `/design` shows the screen inline under its own button. e2e: `goToExercise` and `showExercise`
  pick a row by `exercise-row-name`; new `openAllExercises` waits for the clock's sheet to settle;
  `workout-flow` gains the screen's behaviour test; the `workout-side` dialog walks became screen
  walks. CI measured the precache at 293 files and 1,095.7 KB, +1 file and +4.8 KB (run 47684502842;
  docs/performance.md), and `/workout`'s JS at 58.3 KB.
  The e2e and unit runs are CI's to prove. Review round 1: the set's screens take no touch for 400
  ms after the screen closes (a double tap's second click logged a set or an effort), the sync word
  stays while a change needs a look (a set not saved on the device is said on the screen, with its
  Try again, since the outbox never holds it), the screen's heading is the page's one
  h1, Add an exercise says it opens a dialog and fetches the picker on a first touch, and the
  /design specimen returns the focus to its button.
- **Instrument v2 starting and a changed plan say one thing each (`v2/11i`), one of eleven for
  `v2/11`.** The start flow's stopping states are one
  statement page each (Paper 5 · Workout, A2 to A4), built once in `StartFlow.svelte` and repeated
  in `SignedOutState.svelte`: a title at the foot of the window, one sentence, one filled or quiet
  button and at most one link, no icon. Another workout going says '{title} is still going', when
  it was started (`startedWords`: 'today at 7:12', 'yesterday', 'on Monday', 'on 2 Nov') and what
  Discard does, Resume {title} and 'Discard it and start this one'; it is a page, not a sheet, and
  `StartConflictSheet.svelte` is deleted. Can't start (unreachable, missing, not saved) has its
  quiet Try again or Go to Today and one link, 'Log one of your own', to the empty page, in place
  of the three ad-hoc buttons. Signed out says 'Signed out on this device' and, on the workout
  pages, what waits (`signedOutWords`: 'Two changes are waiting here. Sign in and they send, then
  your workout comes back.'). A2 and A3 draw their own '‹ Today' and hide the Shell's top line, as
  Before you start does. 'The plan changed' is `ReplannedSheet.svelte`, in `WorkoutMenu`'s module:
  a sheet asked once before the first set, in place of the notice above the set (and its desk
  placement), with Use the new plan and Keep this one. New e2e: both answers (`workout-start`),
  the desk dialog (`workout-strength.desktop`). The unit run, the e2e run and the budgets are CI's
  to prove; the estimate is a few hundred bytes more in the start flow's chunk, the Shell's CSS smaller,
  and one file fewer (`StartConflictSheet`). Q1, Q2 and Q6 are in known-issues. Fix round 1: the
  Shell loads `ReplannedSheet` (it never did, so the sheet never showed), the statement pages' rules
  no longer match the empty page's heading, the strength page has one h1 on A4, the sheet gives the
  focus to that h1 when it closes and says so when the new plan could not be started. Fix round 2:
  that focus now lands (it was still inside the closed dialog, so the sheet gave up), and a run's
  Done keeps its title when a sync answer comes after it opens (the segment screen under Done set
  its own again on every new view); `workout-run.serial` now holds that answer until Done shows.
- **Instrument v2 the run's and the class's frame (`v2/13b`), the second of seven for `v2/13`.**
  Neither page is in focus mode yet (`v2/13d`, `v2/13f`), so what the owner sees changes in two
  places: the run's and the class's Options button opens the restyled sheet, now 'What happened?'
  (plain rows with no detail lines, 'Something hurts', Skip worded by the segment, 'Skip to the
  cool-down'; 'I ran it differently' waits for the run view that gives `ondifferent`), and the
  effort scale's 'Leave it out' is underlined. Under the screens: the Shell hides the clock while a view's own back shows (`ActiveWorkout.back`, which `TopLine`
  words with `backLabel`) and always on a class, and leaves a class's Finish to its view
  (`ActiveWorkout.session` carries the class's × menu rows, which `WorkoutMenu` draws).
  `FinishScreen` has the run's Done (Distance, Time, Interval pace; the open-segments sentence;
  'How hard was the run?', 1 to 10, written as the run's own effort at once and carried by Finish
  as the session RPE), a class's Finished facts, and its own document title ('Done · Run' and so
  on). Departures: the rest rows' words live in `ClockSheet` since v2/11a moved them, so they say
  'the recovery' there, and a run's clock sheet has no Reset (the kept time would read 0). From
  13a's review: the kept time is at most a day, Segments shows a free segment at hand as a Now row
  and counts only the plan, 'Leave it out' has its underline and hover. Fix round 1 (review): Done's
  document title goes back to the workout's when Done is left (the Shell keeps it, as Svelte never
  restores a `<title>`), the Shell clears `ActiveWorkout.back` and `.session` when the view goes,
  the sheet's Back link is 44 px wide, and focus mode's layout stays in `/workout`'s page CSS
  (v2/13f moves it when the run and class pages take focus): in the Shell it was inlined into all
  three workout pages. Precache: the budgets job on the first head measured 289 files and
  1,089.9 KB decoded (460.0 KB gzip; run 47658250596), 10.3 KB over main's 1,079.6 KB, including
  v2/11a's +3.3 KB, so 13b cost about +7 KB, not the +4.5 KB estimated. Keeping the CSS in the
  page takes back 2.7 KB: 289 files and 1,087.2 KB decoded (459.7 KB gzip), measured on the fix
  round's head (run 47660548288). The unit run, the e2e run (the strength focus specs
  prove the CSS stays; workout-finish.serial the title) and the budgets are CI's to prove.
- **Instrument v2 the run's screens and sheets, built and not wired (`v2/13c`), the third of seven
  for `v2/13`.** Nothing the owner sees changes: no page imports them until `v2/13d` rewrites
  `RunView`. `run/SegmentScreen` (the label and dashes that open Segments, the XL and M numerals as
  buttons, the hint that keeps the room of the longest, Done, 'Something went differently'),
  `run/RecoveryScreen` (the resting screen's engine over the recovery's rest: Last with Change,
  Next, the button quiet until the recovery is over), `run/SegmentsScreen` (a MenuRow per
  `segmentsRows` row), `run/RunEntrySheet` (distance and time steppers in the owner's unit, the
  pace worked out as they are typed, one optional heart-rate row, one Use) and
  `run/AddSegmentSheet` (the eight kinds, the last picked marked). Done and Start answer only
  after 500 ms on their screen (`settled`, in `run-screen.ts`). `MenuRow` gains `dim` (not the
  spec's `quiet`, which v2/11d already uses for secondary words), `column` and `data-state`; 2048
  combinations of its old props render byte for byte as before (a scratch comparison against the
  previous file, not kept). Their tests render with the server, from the real domain builders
  (`tests/fixtures/run-view.ts`), with an always-open sheet standing in for BottomSheet
  (`tests/fixtures/OpenSheet.svelte`), as the server never mounts a closed sheet's body. Not here,
  for `v2/13d`: `ActiveWorkout.back` and `.resting`, the recovery's rest started on arrival,
  prefetching each sheet, and every dispatch. The budgets line (about +9 KB JS and +3 KB CSS in
  the run route's lazy chunks) is CI's to measure; nothing here is imported by the precached
  `/workout` strength path.
- **Instrument v2 a run is one segment per screen (`v2/13d`), the fourth of seven for `v2/13`.**
  `/workout/run` takes the top line (`focus`), and `RunView` is rewritten to wire 13c's screens:
  the segment (its label and dashes open Segments, its numbers the entry sheet, one Done), the
  resting screen for a recovery with a time (its rest started on arrival once per recovery,
  `ActiveWorkout.resting` set while it shows), Segments with its back link (`ActiveWorkout.back`,
  Escape too) and Add a segment, What happened? with 'I ran it differently' opening the entry
  sheet over it (Use closes both), and Done and Finished as the Shell's `FinishScreen`. Done logs
  the kept seconds in one dispatch with its `run.segment`, the totals' `run.log`, the move on and
  the next recovery's `rest.start`; with no planned segment left it opens Finish, counting what
  was skipped; a segment of your own, or one with nothing to log, opens the sheet instead. The
  run's own guard (`settled`, `SETTLE_MS`, `performance.now`) is gone: a screen a tap swaps in
  holds the pointer for 500 ms through `createSettle` (a third parameter, D9), which closes the
  double tap on Log segment recorded in `docs/known-issues.md`. `SegmentRow` is deleted. Focus
  mode's layout (`/workout`'s page CSS) moves into the Shell, shared by the two pages; the Shell
  mounts the clock's sheet for a run (no list rows, no Reset) so its clock does something; the
  sheet's Escape in the heart-rate sheet no longer closes it; the focus lands on the new screen's
  Done, Start or title once no dialog holds the page. From 13c's review: Add a segment fetches its
  sheet on a key as on a pointer (`MenuRow` `onfocus`), Segments' title takes the focus, the
  ghosts include the hint a segment shows unlogged. e2e written, CI's to run:
  `workout-run.serial` (the whole walk, What happened?, the desk column), the new
  `workout-run-clock` (the kept time and the recovery on Playwright's clock, to the second), the
  run's journey, the weekly review's easy run, the season story's `logRunSegments` and finish,
  `workout-start`, `workout-entry`, `workout-rest` (the run's clock sheet), `perf-workout` and the
  gallery's new shots. Unit: `RunView.test.ts` (which screen), `settle.test.ts`. Not touched: the
  offline sync's model-checked files, `precacheKb`, `precacheFiles`. CI measured the budgets (run
  47710846167, the first fix round's head, against main's 47703661256): precache 287 files and
  1,044.8 KB decoded to 292 files and 1,071.5 KB (+5 files, +26.6 KB: HTML +2.5, CSS +5.3, JS
  +18.7), over spec 16.2's +9 KB, because 13c's components were never in main's build and the
  form's give-back is smaller than the table's (`docs/performance.md`); `/workout` initial JS
  58.3 to 58.7 KB, `/workout/run` and `/workout/session` 58.3 KB unchanged. CI re-measures the
  final head.
  Fix round 1 (the review of the pull request): the entry sheet opens an unlogged segment with the
  kept time, as Done logs it (the plan's time only while none is kept), so Use no longer leaves the
  difference for the next segment; a key held down on a control presses it once, and a tap that
  opens Done holds its pointer for 500 ms, both in `FocusGuards.svelte` (loaded with the menu, so
  the strength page has them too); a recovery left behind unlogged clears its rest; the focus is
  put back after a sheet closes with the screen unchanged, and Segments' wish for it is read once;
  Add a segment fetches on focus; the run's tests: the entry sheet's kept time, a held Enter, a
  double tap on the last Done, Pause the recovery, Add a segment and a segment of your own, the
  note on Done read back from Postgres (row 7.28), exact History lines for time-only segments,
  Start's colour polled after its transition, the desk column measured against the layout width,
  and the run's clock sheet holding Rest and sounds.
  Fix round 2 (the last): a held key is held back only on the controls that move the screen (Done,
  Start, Finish, the effort radios; `held-key.ts`), so a stepper's - and + repeat again; the entry
  sheet's Use text and the desk test's narrow column are measured as drawn (the Shell's readable
  column below 1024 px; an owner question in known-issues); the double tap's test proves no effort
  was picked.
- **Instrument v2 saved and offline are one quiet word beside the clock (`v2/12a`), the first of
  four for `v2/12`.** The strength workout's top line says the sync status as one word of
  tertiary text, no icon and no pill, then a dot and the clock: `Saved · 12:40`,
  `Offline, 4 waiting · 12:40`. It is red only when the owner is needed (`1 needs attention`,
  `Sign in to sync`, `Add a passkey to sync`). `SyncPill` gains `variant="word"` (the pill stays
  the default, for the run and class pages' header and the resume line); `SyncStatus` passes it,
  `Shell`'s one status snippet chooses it from `focus`, and `TopLine` draws the dot, only between
  a word and a clock. `syncWords` takes Paper E1's words for both looks: `Saving`,
  `Offline, N waiting` (`Offline` with none), `Can’t connect, N waiting`, `Sign in to sync` (no
  count), `Add a passkey to sync`. The visible words are a new node on each change, inside the
  same reserved box, so a change of words shifts nothing. Sync itself is untouched (no file under
  `src/lib/client/workout` or the server changed). `/design` → Workout shows the word list
  (`sync-words`) above the pill list (`sync-pills`). The signed-out word is still text until
  `v2/12c`. The clock sheet's line (`clockLine`) keeps its own short words and reads the same
  states. Precache, measured by the budgets job: this head 294 files and 1,091.4 KB decoded
  (462.3 KB gzip, run 47669904078) against main 80c43cd2's 294 files and 1,089.5 KB (run
  47666949116): +1.9 KB and no new file, against the spec's 1 KB share, so this row is 0.9 KB
  over it (CSS +1.3, HTML +0.3, JS +0.3); `v2/12c`'s sheet rewrite is where it is taken back.
  Known issue: the three open questions (`docs/known-issues.md`). The unit run, the e2e run and
  the budgets are CI's to prove.
- **Instrument v2 the sync sheet's words (`v2/12b`), the second of four for `v2/12`.** Nothing
  draws them yet: `v2/12c` wires them into the one sheet. `changeRow` and `problemSentence`
  (`src/lib/domain/workout/describe.ts`) say one waiting or refused change as a label and its
  values (`Back squat, set 3` and `100 kg × 5`; an edit that only moved the effort says
  `Effort 9`) and its reason as a sentence with a full stop. The new
  `src/lib/ui/workout/sync-sheet-words.ts` has the sheet's kind (`sheetKind`), its titles and
  sentences for a change that did not save, the discard question, the calm list, signing out and
  the passkey, and `beforeOf`, which finds a set's earlier values in the outbox. `describeMutation`
  stays until `v2/12c` removes its last caller. Sync itself is untouched (no file under
  `src/lib/client/workout` or the server changed). The unit tests are the proof; the app's
  precache does not move, as nothing imports the new words.
- **Instrument v2 a sync problem opens one sheet (`v2/12c`), the third of four for `v2/12`.**
  `SyncIssuesSheet` is rewritten as one sheet whose kind follows the outbox (`sheetKind`): a change
  that did not save says what and why in one sentence (`Back squat, set 1 · 1,001 kg × 5. Weight:
Up to 1000 kg.`), then plain rows, Fix it, Try again and Discard it, for the oldest parked change
  with the title counting them all and a note saying what else waits; Discard asks once in the same
  dialog (`Discard 2 changes?`, Discard them in red, Keep them focused); Kept on this device lists
  what waits with nothing to tap; signed out and a recovery session are a sentence and one filled
  button, and the signed-out sheet shows no change or name. The signed-out word is now a button
  (`SyncStatus`), and a 401 still closes the sheet and its editor. `describeMutation` is gone with
  its last caller. Two follow-ups of 12b's review: `DiscardOffer` moved to
  `src/lib/domain/workout/discard.ts`, so `src/lib/ui` no longer imports from `src/routes`, and an
  abandon asks as one change (`discardCount`), where its `n` counts the changes logged in the
  workout. `/design` → Workout has a Sync sheet section: four buttons open the sheet over an
  in-memory outbox. The Fix editors keep today's `Not synced · …` and `Save` until `v2/12d`. Sync
  itself is untouched (no file under `src/lib/client/workout` or the server changed;
  `verification/workout-sync/check.sh` is not needed). Known issue: Q2, Q3 and Q4 (`docs/known-issues.md`).
  The review's first round: the sheet's rows take no touch for 400 ms after a tap draws new ones
  (`createSettle` and `followsTap`, `src/routes/workout/settle.ts`, as the set's screens do), so
  the second tap of a double tap on Discard it never reaches the red row drawn in its place, with
  or without a footnote or another row; the question stays drawn, and the rows inert and
  `aria-busy`, until an answer has run and the outbox is read again, and only then does focus
  move; the question is said through an empty alert filled when it is asked; a Save the sheet
  could not take shows a toast, and one pressed after the sheet closed still goes through. The
  offline test now opens the sheet once online: the built app precaches its chunk
  (`scripts/lib/precache-scope.ts` walks the workout pages' lazy imports and the sheet is not in
  `CACHED_ON_FIRST_USE`), and the e2e blocks the service worker, so it was the test that could not
  fetch it, not the product.
  The second round: after the last discard focus lands on the page's main (focus left on the
  closed dialog's own sheet counts as nowhere); a Save pressed twice, or a held end's Try again,
  keeps the sheet busy from the first press and says nothing for the second, and the toast
  that a Save was not kept shows only when it was not (the sheet gone, or the store refused it);
  the pressed row's focus moves to the sheet before the rows go inert.
  Precache, measured by CI's budgets on the second head (run 47718428076; main's run 47714092949):
  **292 files and 1,053.6 KB decoded, +1 file and +4.9 KB over main's 291 and 1,048.7 KB**, about
  three times this row's 1.5 KB in the spec's 10.2 (its chunk is 16.3 KB, from 11.4 KB). Routes are
  unchanged (`/workout` 58.3 KB JS and 8.8 KB CSS; `/design` 56.9 and 8.6). The overrun comes out of
  `v2/12d`'s 0.5 KB and the shared headroom, which leaves 46.4 KB under the 1,100 KB limit for the
  rest of the redesign. CI measured the final head at **292 files and 1,053.8 KB decoded**, the
  figure `v2/12d` starts from.
- **Instrument v2 a fix says why on one red line, then Save and send (`v2/12d`), the last of four
  for `v2/12`.** Every Fix editor opened from the sync sheet reads `Not sent. {why}` in danger red
  (`--type-secondary`), the refusal as `problemSentence` words it (it ends in a full stop), and
  offers `Save and send`. The set editor in fix mode is `Fix set n`, with no description and only
  the fields that can fix it: the load and the amount always, as 60 px steppers like the numbers
  sheet's, and missed reps, RPE or the warm-up toggle when the refusal names them (`fixFields`, the
  last segment of each error path, which `SyncIssuesSheet` passes). A refused skip keeps
  `Set n · Skipped` and Delete skip, with the red line. Editing a logged set, and History's Fix,
  are unchanged: `Edit set n`, every field, the 56 px pin until `v2/11`. The run, session and
  finish editors take the same line and button (`size="lg"`, no icon); the pain, custom exercise
  and swap sheets change only their string. `/design` → Workout has a `Fixing a set` button that
  opens the refused set 2's editor over the sync sheet. Three follow-ups from `v2/12c`'s review: a
  store that closes after the fix was written no longer toasts `That fix wasn’t saved.`; the
  sheet's focus is put back each frame until it lands inside the sheet, since an editor's Save
  answers while that editor is still closing (an e2e asserts it); and the rule that a refused Save
  closes the sheet is a decision row. No file under `src/lib/client/workout` or the server
  changed. The first round's fixes: a fix never shows fewer fields than it needs (a refusal that
  names no field, or only ones with no control, such as the unit, shows every field:
  `fixableFields` and `fixShows` in `set-input.ts`); the totals a run fix brings are told apart from
  the fix (`saveToast`: `The fix was saved, but its new totals weren’t.` when only they failed);
  the refusal is announced once, by its field when one shows it and else by the red line
  (`fieldsShowError`, for the summary and the session editors); and the design page's Fixing a
  set button presses only its own specimen's row. Precache, measured by CI's budgets on the first
  head (run 47772556842): **292 files and 1,054.8 KB decoded**, +1.0 KB over the merge base's
  1,053.8 KB and over this row's 0.5 KB; the second round's helpers add a little more, which CI's
  budgets measure. The overrun is in `docs/known-issues.md`; the unit run, the e2e run and the
  budgets are CI's to prove.
- **Instrument v2 Body weight, its words and screen (`v2/18b`), the second of six for `v2/18`.**
  Nothing draws it yet: the view, its page and its route are `v2/18c`. `weightScreen`
  (`src/routes/(app)/progress/screens/weight.ts`) turns the weight read into a `ProgressScreen`: one
  sentence of 22 cases (`weight-words.ts`: nothing logged, an empty period, the first week, a stale
  weight, a goal reached, past its day, held, on course, ahead and behind, then the weight's own
  change), the trend as a plain line with a point a week (a month past two years), the goal's line
  as its guide, the two newest weigh-ins as rows, and How with the figures, the milestones and the
  table. A weight is one decimal everywhere (`bodyWeightText`). `getWeightView` gains `recent` (the
  newest 60 weigh-ins with their ids), `firstOn`, `trend` and `phase`; nothing else in the read
  changes. The guide's type was `GuidedLineData` in `screen.ts` until `v2/18c`, which uses
  `LineChartData` (`v2/18a` put `guide` on it). The integration run, the unit run and the budgets are CI's to prove.
- **Instrument v2 a plain line's guide (`v2/18a`), the first of six for `v2/18`.** A plain line
  chart can carry a quiet guide under it (`guide` on `LineChartData`, drawn by `LineChart`): a 2 px
  line in `--chart-muted`, one value a slot, with no mark, no hit band, and no place in the tooltip,
  the live region or the table twin. A null breaks it and a lone point draws nothing; the plain
  scale takes its values; it is ignored when the line is not plain. Nothing uses it yet: Body weight
  (`v2/18b` to `v2/18f`) draws the goal's line with it. `/design` → Charts shows it ('Body weight
  against its goal'). It adds only to the line body, a lazy chunk the precache does not hold. The
  e2e run and the budgets are CI's to prove.
- **Instrument v2 before you start (`v2/10h`), the eighth of eight for `v2/10`.** A planned
  strength session's link (`/workout?start=`) now opens the whole session, read once, before the
  workout is written (`src/routes/workout/BeforeStart.svelte`, in `StartFlow`): Back and Change
  on its own top line, the title, 'Five exercises · about 60 min', one row per exercise (its name,
  its sets, its prescribed load or 'find it') and Start, which writes the one workout.start from
  the kit and opens the first set. It reads the kit saved on this device, so it opens with no
  signal. A run, a class, an ad-hoc start and the link of the workout in progress go straight on;
  a workout already in progress is still answered first, and Discard and start still starts at
  once. `start.ts` splits `startPlanned` into `planPlanned` and `beginPlanned` (the conflict, the
  401 purge, the `vouch` order and the one write are unchanged), and the start kit gains an
  optional `estMinutes`. Carried from v2/10g's re-review: a finished workout whose write is
  refused no longer leaves Finished waiting. The extra tap on every planned strength start is
  Q1's default and the owner's to keep or drop (known-issues). The first head's precache was 1.3 KB
  over its limit, because `StartFlow`'s stylesheet was inlined into `/workout`'s page as well as
  precached; the review's fix keeps the import out of the server build. CI measured 1,099.6 KB,
  0.4 KB under, and the e2e run, the nightly specs and the budgets are CI's to prove.
- **Instrument v2 the words History is drawn from (`v2/16a`), the first of five for `v2/16`.** The
  pure words of a past session and the list are in `past-words.ts` (a length as '58 min' or
  '1 h 02', the week and month a day belongs to and its day word, an exercise's sets and heaviest
  load, the when-line and the sentences of a session and a run, What happened, a class's rows),
  and `history.server.ts` has two builders over them, `pastRow` and `pastDetail`, unit-tested over
  real rows. The page does not use either yet, so History looks and reads as before; `v2/16b`
  draws the list from them. `getWorkoutDetail`'s planned exercises gain `working`, the planned sets
  that are not a warm-up or a ramp. Nothing is added to a route's script, styles or the precache.
  The integration test and the unit tests are CI's to prove.
- **Instrument v2 History's list (`v2/16b`), the second of five for `v2/16`.** One line a session,
  grouped by week and month: its day word ('Today', 'Wed', 'Sat 3'), the title and the length
  ('58 min', '1 h 02'), the figure ('3 sets', '1.4 km') read out only, from `pastRow` and the
  new route-local `PastRows`. The workouts finished on this device and not sent yet are the first
  group, 'Waiting to send, saved on this device', each with its length (the finish still waiting
  to send, else the server's row), read by `waiting.ts`, split from `probe.ts` so the shell,
  which the service worker precaches, carries none of it; the day and length words the browser
  says live in `past-days.ts`, which takes its week from `calendar.ts`, the one rule. Show older
  is a text row, busy and still focused while it loads, with a one-line failure. Nothing finished, and a failed read, are a statement at the foot with one button;
  nothing picked at a desk reads 'Pick a session and it shows here.'. The detail beside the list
  is still the old one (`v2/16c`). Carried from `v2/16a`'s review: an exercise with only a warm-up
  reads 'Warm-up only', a session's planned line counts the planned working sets, `detailView`'s
  output is pinned by snapshots until `v2/16c` deletes it, and `docs/decisions.md` has the three
  defaults `v2/16a` built. `workout-history.serial` and `workout-resume.serial` (its words)
  changed; the e2e run, the budgets and the integration test are CI's to prove.
- **Instrument v2 History's past session, run and class as rows (`v2/16c`), the third of five for
  `v2/16`.** A past session is its title and when-line (`Wednesday 18 November · 58 min`), then
  one row per exercise (`2 × 5–8`, `100 kg`; a tap opens its last times), one sentence against the
  plan, What happened (a record, a swap, pain and the plan, a row each) and the owner's note; a
  run is a row per segment (distance and pace) and its sentence; a class is its rows (how it felt,
  each metric, the plan). Every number the old page showed is under 'Every set and number' (a run's
  and a class's 'Every number'), closed: the stats, each set with its RPE and marks, the estimated
  1RM, records, swaps, pain, a run's segment lines and the plan line by line.
  `WorkoutDetail.svelte` is rewritten from `pastDetail`; `detailView`, `RunDetail` and
  `OtherDetail` are deleted, and `past-view.test.ts` finds each field of the v1 snapshots in the new
  view (the estimate to the half kilo, the plan's working sets, `1 h 30`, Started: the changes are
  named there). The way back to History moved into the detail and is gone beside the list. Closes
  the History half of the 0.01 kg estimate issue. Carried from `v2/16b`'s review: the Show older
  row in `docs/decisions.md` says never disabled, a comment in `past-words.ts`, and the measured
  cost of `calendar.ts` in `docs/performance.md`. Fix (`v2/16e`) and the last-times sheet
  (`v2/16d`) are not in it. `workout-history.serial`, `journey-strength`, `journey-run-muay-thai`,
  `progress.serial` (its stats fit), `exercise-history.serial` (the opener's text) and the deployed
  `expectDetail` changed; the e2e run and the integration test are CI's to prove. CI measured the
  route at the review's head (run 47652423000) at 57.3 KB of JavaScript and 12.3 KB of CSS (2.2 KB
  of headroom for `v2/16e`) and the precache unchanged at 289 files and 1,099.1 KB, before PR 804
  (`docs/performance.md`). Review's fixes: a value
  at a row's end (What happened, a class's facts) wraps instead of running past the row, the two
  values of a row are separated in its text, the e2e patterns allow a row's own spaces, and the
  detail is checked at 320 and 393 px and, with axe, at a desk.
- **Instrument v2 a lift's last times (`v2/16d`), the fourth of five for `v2/16`, built beside
  16a to 16c.** The sheet a lift's name opens, in History, on the workout's hint and from a coach
  source, is restyled in one go (`v2/11` does not touch it again). A lead, 'Best estimated max
  123.5 kg', then one 60 px row a session, newest first: its day, its working sets ('4 × 5',
  '4 × 4–5', '3 × 0:45', 'Not done') and its heaviest load ('102.5 kg', '+10 kg', '−20 kg'), by the
  exercise's own measure and load type, which the history answer already carried and its client
  type now names. A row is not a link, so it never leaves the workout. Each set's line and the Rep
  PRs are gone (every set is on that session's History page, the rep maxes on the exercise page);
  'See trends' is 'See this lift in Progress', and Ask the coach stays. Every state is one line and
  at most one thing to do: three empty rows while it loads, a red alert line with Try again,
  offline with the device's session as one row or with Try again, one line for an exercise that is
  gone or has no sets. Show older is a text row, busy and never disabled. The title reads 'Back
  squat, last times'. Carried from `v2/16c`'s review: `PastRows` puts one space, not two, between
  a name and its first value (pinned on the raw text), the narrow-screen e2e measures a value's
  words (a box that ends at the row's edge could not fail), the desk axe test is `test.slow()`,
  and the 16c figures are the review's head's (run 47652423000: route 57.3 KB of JavaScript and
  12.3 KB of CSS, precache 289 files and 1,099.1 KB before PR 804, explain 12.5 ms median, 14.8 ms
  p95). `exercise-history.serial` (the rows, the loading rows, a gone exercise, no sets, Show older
  failing, the 480 px dialog's rows), `coach-exercise-sheet.serial`, `exercise-trends-link.serial`,
  `design-workout.e2e`, `journey-strength.serial` and `season-story` changed. Review fixes: a page
  holds 20 sets, so the session its last set belongs to may go on in the next; it is left out of the
  rows until Show older brings it in whole (`settledSessions`), instead of being summarised from
  part of its sets. Focus the pressed Try again or Show older held returns to the sheet when it
  goes; the workout's opener passes the exercise's measure and load type, so offline its device
  session reads '+10 kg' as the online row does. CI's `pnpm budgets` on the final head (run 47660362497) measured
  the precache at 287 files and 1,079.0 KB decoded (456.3 KB gzip), 0.6 KB under main's 1,079.6 KB,
  and the history route at 57.3 KB of JavaScript and 11.3 KB of CSS.
- **Instrument v2 fixing a set logged wrong in a past session (`v2/16e`), the last of five for
  `v2/16`.** A strength session with a performed set ends its top line with Fix, drawn after the
  page has hydrated, which opens 'Fix this session' (`FixSheet.svelte`, a lazy chunk loaded when
  Fix is pointed at, focused or pressed): one row, 'Change a set I logged wrong', then 'Which set?'
  (the performed sets by exercise; a skipped set is not listed), then today's `SetEditSheet`
  without Delete. Save posts the set's values to the page's `fixSet` action (`forms/fix.ts`), which
  calls `fixCompletedSet` (`services/workouts/fix.ts`): in one transaction, the workout must be the
  owner's, completed and not deleted, and the set its own, performed and not deleted, then
  `editSet` writes absolute values, stores the e1RM again and audits the change as `owner`; the
  week's Strength rollup goes stale by its trigger and stored reviews keep their snapshots. Saved,
  the editor closes, the detail is read again and a toast says 'Set 2 of back squat changed'; with
  no network or a refusal the editor stays with one red line. `SetEditSheet` gains `deletable`,
  `saveError` and `saving` (optional; the workout and the sync sheet pass none and are unchanged).
  The offline outbox and the sync files are not touched. This device's copy of a workout it
  finished keeps the old numbers (`docs/known-issues.md`). Fix round 1 (the review of PR 822): only
  a `success` is saved (`fix-outcome.ts`; the guard's redirect, when the session has ended, goes to
  sign-in with no toast and the editor stays), a save of the same values closes without a toast,
  focus moves to the sheet when 'Which set?' replaces the first step, a refusal that arrives after
  the editor was closed is a danger toast, and a set's name reads 'Set 2 of Back squat, 100 kg × 5,
  RPE 8'. CI measured the first head (run 47666231452) at the precache of 292 files and 1,085.0 KB
  decoded (459.5 KB gzip), against main's 292 files and 1,084.6 KB (run 47664521070): +0.4 KB, where
  spec 16.4 allowed `SetEditSheet` 0.1 KB. The third prop, `saving`, and its red line cost the rest.
  `v2/11`'s C3 restyle of `SetEditSheet` must keep `deletable`, `saveError` and `saving`: without
  `saving` Save closes the editor before the answer and a refused fix vanishes with it. The
  integration test (`fix-set.test.ts`) and the unit tests passed locally; `history-fix.serial` and
  the axe are CI's to prove.
- **Instrument v2 last set, Done and Finished (`v2/10g`), the seventh of eight for `v2/10`.** The
  last Done starts no rest: That was the last set says the count ('Fourteen of sixteen sets, two
  skipped.') over Finish and Add an exercise. Finish, there or in the × menu, opens Done
  (`src/routes/workout/FinishScreen.svelte`) in the view's place: the title and the duration (its
  minutes a button that changes it), the planned working sets Finish leaves open (warm-ups and
  ramps aside, as the Sets fact counts them) or a new best in a sentence, then three facts (the
  sets against the plan, the heaviest weight or the new best by e1RM, to 0.5 kg, and the average
  effort) over Finish and Add a note. The top line's back link and Escape return to the workout,
  and take back a Finish still waiting for the store. Finish sends the workout.finish as before,
  the average effort as its session RPE (Q2). Finished is the same screen saying where the workout
  is (saved on this device, synced with See it in history, or not saved with Try again, which
  then puts the focus on the heading), and says nothing until this device's write answers.
  Strength no longer opens `FinishSheet` or `Summary`, which stay for runs, classes and Fix. At a
  desk Done fills the centred 390 px column. An exercise reached again with
  no set at hand shows its dashes, Skipped or Stopped with its count, or 'All 4 sets done'. The
  summary's estimates are rounded as Progress rounds them. Carried from v2/10f's review: a hold
  is dropped as the navigation leaving the workout starts, so a navigation SvelteKit turns into a
  full load drops it too. The e2e run, the nightly specs and the budgets are CI's to prove.
- **Instrument v2 How it's worked out is a page of its own (`v2/15a`), the first of eight for
  `v2/15`.** Under every view and the home the disclosure is one quiet link, 'How it’s worked out',
  to `/progress/{view}/how` (the home's `/progress/overview/how`), keeping the period. The page
  (`src/routes/(app)/progress/[view]/[detail]/`, `HowPage.svelte`) has its own title ('How it’s
  worked out · Strength · Progress'), a back link to the view (Progress on the home) and the period,
  which opens the period sheet, then 'How the numbers are worked out', the method in terms, 'The
  figures' as static rows, the lines and, until `v2/15b` moves them, the table twins. It is one
  readable column at every width; a view or detail the route does not know is a 404 (`detail.ts`),
  a failed read is 'Your progress didn’t load' with Try again, and the period switch is cancelled
  offline as on `/progress`. `/progress` and its layout send each screen's summary (`summaryOf`):
  no How in their page data. `FigureRows` gains `compact`, `valueWidth`, `changeWidth`, `strong` and
  `valueTone`, and `PeriodLine` takes any back link, its own `keep`, or no period, for the pages
  after this one. No schema change, no metric changes. CI measured it (docs/performance.md):
  `/progress` 60.8 KB of initial JS (59.6 on main), the new route 56.4 KB, the precache 292 files
  and 1,096.0 KB (288 and 1,094.4 on main), and `/progress/overview/how` at 225.6 ms median in the
  explain gate. The review's fix round leaves the review-prompt read out of the detail load.
- **Instrument v2 one lift's screen and sub-screens are worded on the server (`v2/15f`), the sixth
  of eight for `v2/15`; nothing draws them yet.** `exercises/[id]/lift.ts` builds a `LiftScreen`
  (`lift-screen.ts`) from the exercise service's figures: the sentence (Strength's one-lift
  sentence, with 'and still climbing' for a real rise ending at its highest estimate), the plain
  estimated-max chart from two complete weekly estimates, the rows (Best set, Estimated max, Last
  lifted), How it's worked out, Week by week (the best set of each week or month, gaps said), All
  records (every rep count with a record, every record broken, newest first) and the recent
  sessions. A lift is `ready`, `new` (it waits for a trend, in weeks), `empty` (the period holds
  none of its sessions) or `no_estimate` (done without a load), and what a state says belongs to
  that state alone in the type. `getExerciseAnalytics`' `prs` gains `repMax` and `mostReps`, the
  `prTimeline` filters beside `e1rm` and `volume`. `lift.ts` is imported by no route file, so route
  JS, CSS and the precache are unchanged; `v2/15g` draws it. No schema change, no metric changes.
  The review's fix round made the screen agree with itself: a lift is `new` only when its trend
  has too little data, and its wait line counts the trend's weeks (`required` less `needs`), so
  'Two more weeks' and 'So far you have four' add up at 4 weeks and by month; a lift whose
  12-week trend already has a verdict but whose 4 weeks hold one estimate is `thin` (the
  sentence, no wait line, no chart); a carry or a plank says it is measured in distance or time,
  has no Best set row and says its load or 'Done'; a bodyweight lift's records page leads with
  its most reps; a record or a PR from another year names it; and the profile's maxes are dated
  in their month by the month of their week's Thursday. `v2/15g` also deletes `load.ts`'s
  copies of the tile and the chart data, which `lift.ts` repeats.
  and 1,096.0 KB (288 and 1,094.4 on main), and `/progress/overview/how` at 132.7 ms median in the
  explain gate (225.6 ms on the first head, which still read the review prompt: the fix round
  leaves that read out of the detail load).
- **Instrument v2 a chart is its numbers on a page of its own (`v2/15b`), the second of eight for
  `v2/15`.** How it's worked out ends with one row, 'See the numbers', to `/progress/{view}/numbers`
  (the home's `/progress/overview/numbers`), keeping the period. The page (`NumbersPage.svelte`, the
  same `[view]/[detail]` route) is titled by its rows, 'Week by week' or 'Month by month', says the
  lead chart in words under it ('Your estimated back squat max each week', 'How far you ran each
  week'), then lists one row for each slot of that chart, newest first: this week first and in 600
  ('Nothing yet' when it has nothing, 'No time recorded' for sessions with no duration), each
  complete week by its Monday ('9 November', with the year when the period spans two) and a week
  with nothing in it in words ('No run this week'); by month the week in progress is still 'This
  week'. Under it,
  'Every chart’s numbers' holds each table twin, closed, in its kept test id; a screen with no chart
  has the twins alone, and with none either, one line. The twins left How, so neither How nor
  `/progress` carries them in its page data (`detailOf`, `summaryOf`); each twin's label is now
  '{title}, as numbers' (the lead's 'See the numbers' goes, the page is the numbers). Its back link
  goes to How. Each screen builder makes its rows beside its chart (`numbersOf`, `numbers` in
  `screen.ts`); Body weight, with no How page, has none. The explain gate reads
  `/progress/overview/numbers` at 'all' as it reads How's. The e2e readers of a twin go How, then
  'See the numbers' (`gotoNumbers`), and axe runs on the numbers page of each view in both themes.
  No schema change, no metric changes. CI's budgets: `/progress` 61.9 of 62 KB (0.1 KB under its
  limit), the detail route 58.2 KB, the precache 292 files and 1,085.0 KB (run 47679130858, after
  #830); the explain gate reads `/progress/overview/numbers` at 119.6 ms and 4.2 KB gzip
  (docs/performance.md). The review's fix
  round counts Consistency's months by their complete weeks and the week in progress alone, and
  gives Muay Thai's and Consistency's rows their twin's every slot.
- **Instrument v2 All lifts, every lift of the period with one search (`v2/15e`), the fifth of
  eight for `v2/15`.** `/progress/strength/lifts` is a page of its own (`LiftsPage.svelte`, the
  `[view]/[detail]` route): the title 'Lifts', one search field with a magnifier, and every lift of
  the period and this week as a row, alphabetical, each a link to its lift (`?from=lifts`, then the
  period). A lift with an estimate says its best and its change in the words of a Strength row
  (`liftChange`, shared); a lift done without a load says its sessions ('3 sessions'). Typing
  filters the rows as it goes, by name, ignoring case and accents, with a count in a polite status
  ('7 lifts'); a search that finds none says 'No lift called “squt” in the last 12 weeks' and offers
  the list over everything. The text is the page's: a period switch or Back starts it empty, and
  without JavaScript the field filters nothing and every row is there. A view in a state says its
  words with no search and this week's lifts under them, and a period with no lift 'No lifts in
  the last 4 weeks' with the next longer one. The list and its counts are the period's weeks and
  this week (at 4 weeks too), a loaded lift with too few estimates reads 'no estimate yet' as
  Strength's row does, and a 'Look back over …' row hands the focus to the new page's title. The strength service gains `allLifts` (asked for by this page alone, so no other read
  changes), each lift with its own estimated-1RM figure built as a key lift's is. `TextField` gains
  `icon`, the sprite `search`, and /design → Inputs the search field. The explain gate reads
  `/progress/strength/lifts` at 'all'. No schema change, no metric changes. The review of `v2/15c`
  left follow-ups, closed here in the e2e: the keyboard test Tabs to the Look closer row instead
  of focusing it; axe runs in both themes on a closer page's empty state and on a page that did
  not load; the list's switch from Strength to Running is checked to move How and the closer links
  to Running's; Strength's planned time in `e2e/timings.json` is CI's measured 47 s. CI proves the
  route budgets, the explain gate and the e2e.
- **Instrument v2 each Look closer row opens its page; Strength's are in words (`v2/15c`), the
  third of eight for `v2/15`.** Under Strength, Running and Recovery the Look closer rows are links
  (a title, its answer, the chevron) to `/progress/{view}/muscle-groups`, `volume`, `effort`,
  `records`, `lifts` (All lifts), `efforts`, `heart-rate`, `paces` and `notes`, keeping the period,
  where they were disclosures that closed again after Back. The page (`CloserPage.svelte`, the same
  `[view]/[detail]` route) is titled by its row ('Weekly volume · Strength · Progress'), has a
  back link to the view, then says a sentence, then its rows (a label over them where it has one),
  lines, link rows and table twins in the kept test ids. Strength's four are in words: Muscle
  groups ('Your chest gets less work than it needs. The rest is on target', rows with the hard sets
  and 'low', 'on target' or 'high', the groups off target in 600, under 'Hard sets last week'),
  Weekly volume ('You do 58 hard sets a week now, more than before'), Effort ('Your sets feel as
  hard as planned') and New records ('Nine new records in the last 12 weeks'). Running's and
  Recovery's pages say their title until `v2/15d`; All lifts' is the plain list under 'Lifts' until
  `v2/15e`. A page the period has no closer for says the view's state words, else 'Nothing to show
  here for the last 12 weeks'. `/progress` is sent each closer as its row (`summaryOf`), not its
  rows, lines and twins. No schema change, no metric changes. CI proves the route budgets and the
  e2e (the closer readers go to the page: `gotoCloser`); the leaf only loses the disclosure.
- **Instrument v2 Running's and Recovery's pages are in words (`v2/15d`), the fourth of eight for
  `v2/15`.** Best efforts and races says its newest ('Your fastest 5K came this month', 'You raced
  a 10K last month') over a row for each distance's best effort and each reported race (its time,
  and its day in the third column, a day this week as its weekday, the newest in 600), then the
  longest run and the easy heart rate, with 'No race in these weeks' as a quiet note when none is
  reported. Heart rate ('Your easy runs average 146 bpm'), Pace by run type ('Your tempo pace is
  quicker', 'Your paces are holding') and Your notes ('12 check-ins in the last 12 weeks', each
  note as text with its day under it) say theirs over their own rows. The review of `v2/15c` closes
  here: Weekly volume's sentence decides on the number (a first week says 'You’ve done 12 hard sets
  so far this week' and a mean too small to print says 'fewer than 0.1', not 'No hard sets'); a
  page's own back link is the browser's Back when the page was opened from the view, so the Look
  closer row is in view again (the link still works for a deep link and without JavaScript); a
  closer page the first week has no closer for draws the week's rows its lead points at; a long
  Look closer answer wraps at 320 px; and `docs/performance.md` and `docs/testing.md` and
  `e2e/timings.json` carry 15c's measures. No schema change, no metric changes. CI proves the route
  budgets and the e2e.
- **Trend tiles say the total they need.** A Progress tile without enough data reads 'have of need'
  with the total a verdict requires ('Not enough data yet · 4 of 6 weeks'), where it read the points
  still missing ('4 of 2 weeks'). `classifyTrend` now returns `required` beside `needs` (the
  shortfall), and every Progress view's tile reads `required`. No verdict, threshold or stored value
  changes.
- **Backup status (m9/51, m9/52).** Every backup run is logged in `backup_runs`: the daily cron and
  `pnpm backup:run --blob` open a row, expire runs abandoned for 15 minutes, and finish once as
  succeeded, failed or skipped (`src/lib/server/services/backups/run.ts`). Profile streams a Backups
  row from it (`src/lib/server/services/backups/status.ts`): how long ago and how big the last
  backup was, a calm warning when none has succeeded in 36 hours, the last run failed or none has
  run, and a neutral row when backups are not set up or the log cannot be read in 1.5 s. Neither
  `BACKUP_CLASSIFICATION` nor `e2e/text-columns.ts` exists yet:
  `BACKUP_CLASSIFICATION` is not on main, though m9/26's queue row says merged, and the
  `e2e/text-columns.ts` entry (m9/36) is not queued. Each must classify `backup_runs` as
  exclude/operational and not owner-writable when it lands.
- **Abuse limits (m9/35).** Every public POST has a rate-limit bucket (`PUBLIC_POST_BUCKETS`), every declared request body is capped in the hook (`src/lib/server/body-limit.ts`), and every cookie write goes through `src/lib/server/auth/http.ts` or `guard.ts`, each proven by a unit guard; no e2e leg was added.
- **Weight tracking, started.** The trend, weekly rate, stats and log book are in the domain
  (`src/lib/domain/analytics/weight.ts`), and the goal line, milestones, verdicts and phase
  suggestion are in `src/lib/domain/analytics/weight-goal.ts`. The data slice adds one weigh-in
  per owner per day and the weight goal and milestone tables. The owner's weigh-ins are logged,
  replaced, edited, deleted and undone (a coach write) in `src/lib/server/services/weight/entries.ts`,
  and the Weight view, Today's figures and the coach's facts are read in
  `src/lib/server/services/weight/read.ts`. The one weight goal is set, edited, cleared and kept as
  history in `src/lib/server/services/weight/goals.ts`, and the profile's target follows it. The
  coach reads the trend, rate, stats, log rows and goal through `get_body_weight`
  (`src/lib/server/agent/tools/weight.ts`). The owner's forms are in `src/lib/server/forms/weight.ts`,
  wired to Progress's and Today's actions, and the coach's Undo of a weigh-in is
  `POST /api/coach/weights/[id]/undo`. The weekly review's `goals` finding reads the week's trend
  change and the goal's verdict (`src/lib/domain/programming/review/weekly.ts`), and an edited
  weigh-in makes the review stale. The coach records a weight the owner states in their
  message (`log_body_weight`, `src/lib/server/agent/tools/weight.ts`, with the check in
  `src/lib/domain/coach/weight-statement.ts`) at once, with source `coach`; its answer says so and
  mentions Undo. The coach's Undo card (`src/lib/ui/coach/RecordedCard.svelte`) shows each weigh-in
  it logged, 'Logged 82.4 kg for today · Undo', after the run's answer and again on reload while
  the weigh-in still holds that run's write. Undo says 'Undone', or 'Nothing to undo' when the
  weigh-in is gone or changed, and a failed request can be tried again. The screens come after it.
- **M7, re-sliced.** On 2026-11-22 the parked M7 pull requests were re-sliced into 38 `m7r/`
  rows in `plan/m7-reslice.md`. By the end of that day every row that does not wait on m7r/03
  had merged, along with m7/47 to m7/51. That covers the generator's stages and season, Train's
  week findings and the season timeline, the coach's interference and trade-off reads, the whole
  re-plan path with its notice, proposal card and Propose again, the weekly review's deload, and
  the coach's block, deload and taper proposals with this week's block in every turn. m7r/03 is
  built: each block's day pattern is planned across week boundaries, and every clash a generated
  week keeps is recorded as explained (a priority trade-off or a schedule_kept decision). m7r/04 is
  built too: each week's main lifts follow its block's phase. m7r/05 too: hypertrophy weeks get
  their own sets per muscle group, and a secondary strength goal the lower half of its band. m7r/06
  too: Progress and the reviews judge M7 weeks by their own targets. m7r/07 too: runs are paced from
  the VDOT of the best recent race or the told easy pace, and a marathon block's long run closes at
  marathon pace. m7r/08 too: marathon and half blocks follow their race plan's long runs, cutbacks
  and race work, and a running goal that does not lead holds its dose. m7r/10 and m7r/09 too: heart
  rate on Profile and run sessions in bpm, and Muay Thai that follows the fight camp's sessions,
  sparring cap, conditioning rounds and fight week. m7r/03b too: the schedule stage is a fixed point,
  so a second run changes no session. m7/58 too: every programming rule, its values and its why, in
  `docs/programming-rules.md`, generated from the registry. m7/59 records where M7 stands
  (docs/milestones.md, M7) and accepts ADRs 0018 and 0019. Every re-slice row has merged; the 24 old
  M7 pull requests, PR 416 to PR 499, are still open.
- **Instrument v2 tokens (`v2/01a`).** The colours, surfaces, borders, spacing, radii and the theme
  colour follow Instrument v2 in `src/lib/ui/styles/tokens.css`, in dark and
  light; `docs/design-system.md` and `/design` show them. The 28 px gutter arrived with `v2/03a`;
  the workout keeps 20 px until `v2/10`, since at 28 px its logger grew over the exercise header
  (the effort chips now keep one line). The rest of the Instrument v2 rows are queued in
  `plan/queue.md` and wait on the tokens.
- **Instrument v2 type (`v2/01b`).** Mona Sans sets all text and every numeral, Hubot Sans the one
  display line on a screen, and the mono and uppercase labels are gone (`src/lib/ui/styles/tokens.css`,
  `base.css`, `fonts.css`). The fonts are self-hosted `@fontsource-variable/mona-sans` and
  `hubot-sans` (5.3.0), with only Mona Sans latin preloaded. `/design` shows the type scale and the
  `--type-*` roles. The 390 px layouts still need the CI e2e run and a look in a browser.
- **Instrument v2 buttons, links and icon buttons (`v2/02a`).** Button's `lg` is the 60 px amber
  primary with 16 px corners; `secondary` and `danger` are quiet surface-2 buttons, `ghost` a text
  button and the new `link` an underlined text action. IconButton is round, with `filled` on
  surface-3. `.text-link` (`src/lib/ui/styles/base.css`) styles links in running text. The workout
  logger and the set edit sheet keep their 56 px controls until `v2/10` (known-issues). The
  `/design` Buttons tab and `docs/design-system.md` show them; PR 586's ghost-hover specs are carried
  over. Phone layouts and the axe run are CI's to prove.
- **Instrument v2 fields, steppers and choice lists (`v2/02b`).** A field is 56 px on surface-2 with
  14 px corners and no border; an error is one red line under it. The stepper's ± are the round 60 px
  controls around a 64 px numeral. `ChoiceGroup`'s `card` is the v2 choice list (60 px hairline rows,
  the picked row in 600 with a check, `hintPlacement` for a short hint at the row's end), and its
  pills take the inverse fill. DayPicker and Toggle drop amber for the inverse fill. The `/design`
  Inputs tab and `docs/design-system.md` show them. The logger and the set edit sheet keep their
  pre-v2 stepper text and 56 px controls until `v2/10` (known-issues). Phone layouts and the axe run
  are CI's to prove.
- **A number left untouched keeps its value.** `NumberStepper` stores nothing when focus leaves it
  and the owner typed nothing since focus, so a value stored off its step (a 72.5 % load on a 1 %
  step, a 5:47 pace on a 5 s step) is no longer rounded by a focus that passes through
  (`src/lib/ui/components/number-stepper.ts`). What it shows, what −/+, the keys and a hold do,
  and what anything typed stores are as before (known-issues). The e2e run is CI's to prove.
- **Instrument v2 rows, sheets and toasts (`v2/02c`).** `ListRow` is the v2 list row: 60 px, a
  hairline under each row but a list's last, an optional trailing `value`, a `danger` title, and
  no icon tile (its `icon` and `tone` are accepted and not drawn). Sheets have a 36 × 4 handle, a
  Hubot 26/32 title, a bottom of the home indicator's inset plus 10 px (44 px on an iPhone with
  an inset), and a quiet ghost close.
  Toasts are a surface-2 line that stays at the top until `v2/03`. The `/design` Data and Feedback
  tabs and `docs/design-system.md` show them. Phone layouts and sheet heights are CI’s to prove.
- **Instrument v2 shell, phone (`v2/03a`).** Four tabs (Today, Train, Progress, Coach) on a canvas
  bar with a hairline, the current one in text colour and 600 with no pill. Profile is not a tab:
  Today's avatar opens it, and the rail's foot does from 1024 px. Detail pages share one back link
  (`.back-link`), and Profile has one to Today. The page gutter is 28 px everywhere but the
  workout, which keeps 20 px until `v2/10`. The resume line, the rail's look and the desktop column
  and sheets are `v2/03b` and `v2/03c`.
- **Instrument v2 resume line (`v2/03b`).** The floating resume bar is one plain 44 px line on the
  canvas, on the tab bar's hairline (at the foot of the column beside the rail from 1024 px), with
  a chevron: changes waiting to sync, Resume {title}, or a workout in progress on another device
  with Continue here on Today. `resume-state.svelte.ts` lets a screen claim the in-progress state;
  nothing claims it until Today's hero in `v2/06`. Phone layouts and the e2e run are CI's to prove.
- **Instrument v2 Profile list (`v2/21a`).** Profile is one list in groups (You, Training,
  Security), each row showing its answer, streamed from the Profile layout's load; the account
  card goes and the system card becomes status rows under About this app, Backups first. The
  titles say "and" ("Name and units"). Appearance and the desk layout are `v2/21b`, Goals
  `v2/21c`. Phone layouts and the e2e run are CI's to prove.
- **Instrument v2 Profile at a desk and Appearance (`v2/21b`).** The theme is a choice list (Dark,
  Light, Match my phone) on Profile → Appearance, with this device's weights and distances under
  it, so the Preferences card goes; the list's App group says the theme once the page has mounted.
  From 1024 px Profile's list is up to 400 px of 44 px rows with no chevrons, beside the open screen
  behind a hairline, `--content-profile` (68 rem) in all, centred right of the rail, so at 1440 px
  the list starts at 248 px (Paper draws 288). On `/profile` the open side is About this app;
  Goals open first waits for `v2/22`. Goals is `v2/21c`. The e2e run is CI's to prove.
- **Instrument v2 Goals (`v2/21c`).** Each goal is a plain row saying when it is for (14 Mar, By
  June, Ongoing, Paused), with no rank numeral, badge or chips, under a lede; Add a goal is a text
  link, and Past goals is its own screen (`/profile/goals/past`), one row away, where a goal opens
  the same sheet. With no goal, Profile offers an event or a general goal; onboarding keeps several
  at once until `v2/05`. The arrows and handle stay until `v2/22`; Today's goals went with
  `v2/06a`. The e2e run is CI's to prove.
- **Instrument v2 Today, this week to Progress (`v2/06a`).** This week (sessions, training load
  and distance against the same days last week, How it's worked out, Retry) moved unchanged from
  Today to the top of Progress, in every view, until `v2/14`; Today's goals and schedule went, as
  both live in Profile, so Today shows its state's panel alone until `v2/06b`. The e2e run and the
  budgets are CI's to prove.
- **Instrument v2 Train tools (`v2/09a`).** The plate calculator, on Train and from a set, is a
  52 px stepper, the plates as one line with a note when short, then Bar, Units and Bar and
  plates as rows (`PickRow`s, and a sheet with Bar weight and a row per plate); the rest timer is
  "Rest for" and four rows, then the rest by its class with Done resting, one line on Train while
  it runs. The e2e run and the budgets are CI's to prove.
- **Instrument v2 logging off the plan (`v2/09b`).** With no workout, `/workout` asks "What did
  you do", then "What kind", and an own session starts titled by its type; the session page is the
  duration stepper and rows for What kind, Effort (1 to 10), Notes, More to keep and Session
  options, each opening its sheet. The e2e run and the budgets are CI's to prove.
- **Instrument v2 Coach opens on a new conversation (`v2/19a`).** `/coach` is a top line (the name,
  and History at the right), the greeting 'Ask me about your training' and three questions at the
  foot over the composer, one column, and no list. The conversations, Show older, Archived
  conversations and the header's Proposals, What it knows and Usage move to History
  (`/coach/history`), a holding page as it was until `v2/20`. A conversation's name is its heading;
  the coach-off statement and 'This conversation didn’t load' are Paper's words. The e2e run and the
  budgets are proven: full run 47532829053, `/(app)/coach/[[thread]]` 58.1 KB and
  `/(app)/coach/history` 56.1 KB of initial JS.
- **Instrument v2 Coach answers as plain text, with their sources in a sheet (`v2/19b`).** An answer
  is paragraphs on the canvas: each block that is not a note opens with its kind word (Fact,
  Calculated, Recommendation, Safety), lists are rows, and 'Where this comes from' opens the
  answer's sources and methods in `SourcesSheet`, loaded on the first press. The conversation's
  bubble and the answer's widths are Paper's from 1024 px, the practice coach's line sits under each
  answer it wrote, and a weigh-in the coach logged is one line with Undo. The reviews' write-up
  reads the same plain answer. The e2e run and the budgets are CI's to prove.
- **Instrument v2 Coach composer and the line while it answers (`v2/19c`).** The composer is one
  surface-2 pill on an opaque canvas band, no glass, with one round control: Send, quiet until
  there is something to send and then amber, which becomes Stop while an answer runs; at a desk
  it is the column's 560 px, 40 px over the foot, with 14 px corners. Disabled, its placeholder
  says why ('Coach is off', 'Coach is getting ready', 'Archived'). While the coach works one quiet
  step line says 'Thinking…' or the newest step and gives way to the words, which arrive in the
  answer's own type; a step that failed stays as a line. A stopped answer says 'You stopped this
  answer' with Ask again, which puts the question back in the composer. A source's history that
  fails to load raises its toast once the sources sheet has closed, and the history it opens gives
  focus back to 'Where this comes from'. The e2e run and the budgets are CI's to prove.
- **Instrument v2 Coach: every way an answer ends, said once (`v2/19d`).** `CoachNotice` draws
  each ending in its shape: a failure (timed out, interrupted, the coach's side, a message that
  could not be sent, a piece that did not load) is its name on one red line, what to do next and
  a Try again row, announced at once; offline, the daily limit, a rate limit, a refusal, an
  unavailable coach and a conversation not found are the coach's reply in Paper's words, the daily
  limit and an unavailable coach with rows to Today's workout and The week; busy and a stopped
  answer are a quiet line with its link. The composer says 'Offline' (still open), 'Back tomorrow'
  after the daily limit and counts a rate limit's wait down ('Ask again in 40 seconds'), shut.
  A timeout is said once, under its stored partial; a question asked again has one ending, its
  newest Try again's; only the newest question's ending offers its action; this visit's answers
  stay in the order asked above a later stopped one; a failure raised while a sheet is open is
  said inside the sheet. The e2e run and the budgets are CI's to prove.
- **Instrument v2 a proposal's own page (`v2/19e`).** `/coach/proposals/<id>` on a phone is a page
  of its own: one back link ('‹ Coach' to the conversation that opened it, `?from=chat`, else
  '‹ History'), the title as its heading, one line that says where it stands, where it came from
  as a row, what changes as one Now/After table (`DiffRows`, also on the weekly review's deload card
  and the conversation's card), Why, What it does to your weeks, then one amber Accept and Not now
  at the foot. A decided proposal shows its rows (Ask for a new one, See it in your plan, Open the
  review, what it changed in a native `<details>`, Open the conversation). The conversation's card
  keeps its look until `v2/19f`. The e2e run and the budgets are CI's to prove.
- **Instrument v2 a proposal in the conversation (`v2/19f`).** A proposal is the coach's sentence,
  its rows as one Now/After table, the heads-ups, 'Why, and what stays the same' (its page, with
  the why and the impact) and one Accept, amber only for the newest open proposal, with Not now
  under it. Not now is one sheet: Keep my plan rejects it with the owner's words as the reason, and
  Ask for a new version sends them to the coach (from a proposal's page, in its conversation, with
  the words carried). Decided, the card is one sentence ('Done. Applied as version 4.', 'Not now.
  Your plan stays as it is.', 'This no longer applies. …'), which takes focus, and a row to its
  version or its page; so does a card a revision replaces while focus is on it. An Accept that did
  not save is one red line, and its button reads Try again, keeping focus. Ask for a new version
  waits while an answer runs and while a limit shuts the composer. A proposal whose answer was cut
  short is still shown and decided. The daily limit or a rate limit moves focus to the coach's
  reply as it shuts the composer, once that reply is drawn, and the reply's Try again shows on the
  tick the composer opens. Its e2e run and the budgets passed in `main`'s full run 47590411521.
- **Instrument v2 the open proposal beside the conversation (`v2/19g`).** From 1024 px a proposal
  in the conversation is one row (its title, 'Proposal' or where it stands, a chevron) that opens
  it in the 496 px right-hand panel (`ProposalPanel`, loaded with the card's code), never by
  itself: 'Nothing changes until you accept.' under its title, its rows, Why, then Accept (amber
  for the newest open proposal, as on the card) and Not now in a 260 px column; decided, its
  sentence, which takes focus. Not now's dialog opens over the panel and Escape closes the top
  one; Ask for a new version closes Not now and then the panel; closing the panel gives focus back
  to the row, or to the card in a window narrowed below 1024 px. A decision that does not go
  through after the panel has closed makes the row say 'Didn’t save', once, and the row opens the
  panel on its Try again. Below 1024 px the card shows and the row does not, switched in CSS; the
  card, the row and the panel read one state, so a resize across 1024 px keeps an open sheet, the
  words typed and a decision on its way, and sends it once; only the copy the owner acted in
  moves focus or says an alert. `/design` → Coach shows the rows and the panel's body. A proposal's page now takes focus after a decision only
  while focus is nowhere else, and draws the ring on its title and line after a key; the unsent
  question kept for a reload no longer throws where storage is blocked. Its e2e run and the
  budgets passed in `main`'s full run 47607216918.
- **Instrument v2 Profile section frame (`v2/22a`).** A section is a 40/44 title and an optional
  lede over its fields and rows; a pick-one answer is a row that opens a sheet (`PickRow`), a short
  entry a sheet of fields (`SheetRow`), and a section can open sub-screens of its own. Name and
  units is two choice lists, Body and nutrition one field and three rows, in Profile and in
  onboarding. While the editor loads the screen is its title; at a desk Save sits under a 440 px
  form. The other sections are `v2/22b` to `v2/22f`. The e2e run is CI's to prove.
- **Instrument v2 Injuries (`v2/22b`).** One row per injury with how much it limits you, resolved
  ones under Better now, and Add an injury as a link; each injury opens its own screen asking
  where, which side and how much it limits you as sheets, what to leave out as one line of words,
  and any notes, then It's better now and Remove this injury, in Profile and in onboarding. Saved
  with the section, as before. The e2e run is CI's to prove.
- **Instrument v2 Running and Muay Thai, and Exercises (`v2/22d`):** rows opening short sheets, Recent races a sub-screen; two lists added through a library search; e2e is CI's.
- **Instrument v2 Today, the day (`v2/06b1`):** one day at the foot, one Start, the week as dots.
- **Instrument v2 About this app (`v2/22f`).** About this app is its own screen (Backups, Your
  data, Speed on your devices, Version, Design system; Environment is cut), Speed answers three
  plain questions in place of the five vitals tiles, Profile's list says "All working" or what
  needs a look, "Finish setting up" leads the list until onboarding is done, and at a desk Profile
  opens About beside the list. The e2e run and the budgets are CI's to prove.
- **Instrument v2 Security, Devices and Recent activity (`v2/23a`).** Signed-in devices and Recent
  activity are screens of their own under Security, each a row there; Devices lists this device
  first and each other device with when it was last active or 'Recovery sign-in', a device's
  sheet saying how and when it signed in with Sign it out, and one red row for the others, all
  posting to Security's own actions; Recent activity is a plain row per event, a warning in red.
  The step-up sheet is restyled, and Security and its screens open in Profile's columns at a desk.
  Recovery codes, the passkey list and Back in after recovery are `v2/23b` to `v2/23d`. The e2e
  run and the budgets are CI's to prove.
- **Instrument v2 first run, the frame and the name (`v2/05a`).** Every onboarding step is one
  question in the new frame: Back and Finish later at the top (the review has no Finish later),
  thin segments above the question (one per step that applies, none for the review), the title,
  the answer, then one amber Continue and, on optional steps, a Skip link. The first question is
  just a name: under it one line says the units ("I'll use kilograms and kilometres"), and Change
  opens "Which units?", four pairs where a tap picks both; the step stores them exactly as Profile →
  Name and units does. The other steps still show their Profile editor until their own sub-row. A
  return visit to the welcome says where you stopped, with Pick up there. A step that cannot load
  says so with Try again. At a desk the step is a 480 px column whose body scrolls inside it until
  05g. Next: `v2/05g`. The e2e run is CI's to prove.
- **Instrument v2 first run, the goals (`v2/05b`).** With no goal yet the step offers an event
  with a date or something to improve, and Continue waits for one. Then the goals are lines in
  order, 'First' and 'Then', with 'Add another goal', which asks the kind first. A goal opens Make
  it the first goal, Change the details and Delete this goal; making one first stores the order
  and says so. Onboarding's own goal form is a name and lines (When, Training, Type, Target, Rules;
  or Training, Improve, Measured by, By when), each a sheet over it, saved as Profile saves a goal.
  On a phone the welcome no longer jumps when its field arrives. Next: `v2/05g`. The e2e run
  is CI's to prove.
- **Instrument v2 first run, experience and lifts (`v2/05c`).** Experience keeps its rows and
  sheets, and adds a discipline from the list's last line, 'Add something else'. Strength lists
  the four main lifts (back squat, bench press, deadlift, overhead press), each its answer or
  'Add'; a tap adds one and opens Profile's sheet for it, and one left blank goes again. Other
  lifts come from 'Add another lift'. The skip link, 'Skip, week one will find them', is the
  answer 'I don't know my numbers': stored, the step completed, shown only until a lift is in.
  Profile's Experience and Strength are unchanged, and edit what onboarding entered. Next:
  `v2/05g`. The e2e run is CI's to prove.
- **Instrument v2 first run, running, Muay Thai and equipment (`v2/05d`).** Running and Muay Thai
  are a question each, asked only for a part in play or saved: a line per number (a week's
  distance and runs, the longest run, the easy pace, the three heart rates; Muay Thai's sessions,
  sparring and fights), each opening the gym's stepper at a suggestion that is stored only by
  'Use', with 'I don't know' to clear it; then 'Add a recent race', Profile's Recent races. Each
  question's skip skips it alone, keeping what a Continue already stored, and with nothing told the
  step is skipped as before. Equipment asks where you train, then what's there, the gym's usual kit
  ticked while nothing is, with the home kit and a note as rows. Every answer is saved as Profile
  saves it, and Profile edits it.
  From the review of `v2/05c`: a saved lift whose number is cleared stays in the step and is
  refused on its row instead of being set aside, and a strength skip that cannot save leaves the
  step as it was. `StepperRow` is on `/design`. Next: `v2/05g`. Its e2e run passed in
  `main`'s full run 47590411521.
- **Instrument v2 first run, the week (`v2/05e`).** The schedule step asks four questions. Which
  days: a tick list, its button saying how many ('Six days, continue') and waiting for one; the
  days a week are the days ticked (the owner's decision; Profile keeps the two apart). How long:
  one number on the new xl stepper, in the middle of the screen. When in the day: a tick list.
  Anything fixed: a line per class, each opening Profile's class screen (now `ClassScreen`, which
  Profile's Schedule renders as before), and a line for anything else. Every answer is saved as
  Profile saves it, and Profile edits it. From the review of `v2/05d`: a later question's skip
  clears what only an earlier question's Continue carried along, and a double tap on Back goes
  back one question. From its own review: Back and Finish later save whatever differs from what
  is stored, an answer an earlier Continue carried along included, Days with no day ticked is
  left as stored, and the deployed journey answers four days, so its week 1 is the one it was.
  The xl stepper is on `/design`. Next: `v2/05g`. Its e2e run passed in `main`'s full run 47607216918.
- **Instrument v2 first run, injuries, exercises and body (`v2/05f`).** Injuries is a line per
  injury, each opening Profile's injury screen, then 'Add an injury' ('Add another' once there is
  one); it has no skip link, so with none told Continue stores none. The exercises are one list:
  each liked a line led by 'More', each to swap out one led by 'Less', each with its ×, and the
  two add lines open Profile's exercise search ('Which do you like?', 'Which would you swap
  out?'). Body is Profile's editor as it is. Their skip links say what happens instead ('Skip, no
  strong feelings', 'Skip, plan without it'). Every answer is saved as Profile saves it, and
  Profile edits it. From the review of `v2/05e`: a Continue on Days that cannot save leaves the
  days a week as stored, so a later Back changes nothing, and Back or Finish later no longer show
  the stored days again while they save. Next: `v2/05g`. Its e2e run passed in `main`'s full
  run 47607216918.
- **Instrument v2 first run, the review (`v2/05g`).** The last step is one line per answer, each
  a link to the step that asks it and back: Goals, Training, Week ('Six days, about an hour') and
  Where first, as drawn, then the name, lifts, running, Muay Thai, injuries, exercises and body
  where answered, then Not told, the optional steps with nothing stored (of running and Muay
  Thai, only the parts in play). With no goal or no days a week, that line is the one red line
  ('Add a goal', 'Pick your days'), the lede says how many things are left, and the button says
  the first and goes to it (Days through `?q=days`, which only opens a question, from the
  server's render on; Back there returns to the review). A Start coaching refused for a change
  made elsewhere turns its line red and moves the focus to the button, which the lede describes
  for a screen reader. The old block per step is gone. From the review of `v2/05f`:
  a pick that fills a list of favourites to 30 leaves the focus on the list's last × (in Profile
  too), and the cap's note reads as Profile's. The desk frame stays bounded (Kit's whole list is
  taller than a window). The e2e run is CI's to prove.
- **Instrument v2 Security, Recovery codes and new codes (`v2/23b`).** Recovery codes is a screen
  of its own: the count is the answer, from the server, with a red line at three or fewer; 'Make
  new codes' asks for a passkey first, and the new set replaces the count in place, once, with
  Copy, Download and 'I’ve saved them'. The codes live in the screen's memory only, and a leave
  with them showing gets a toast, not a block. The server's rules are unchanged. The e2e run
  (a step-up test that proves the codes in Postgres, and the already-ended device path) and the
  budgets are CI's to prove.
- **Instrument v2 Security, the list and the passkey sheets (`v2/23c`).** Security is one list:
  each passkey a row with when it last signed in, opening its sheet (what it is, Rename it, Remove
  it; the only passkey's says why it has none), Add a passkey as a link, the Recovery and devices
  rows, and Sign out as one red row. Naming and removing are sheets of their own, and the focus
  comes back to the passkey's row. Backing out of Make new codes while it is on its way no longer
  opens a passkey check over nothing, and leaving then gets the codes' toast. The server's rules
  are unchanged. Back in after recovery and naming a new passkey are `v2/23d`. The e2e run and the
  budgets are CI's to prove.
- **Instrument v2 Security, back in after recovery and the last sheets (`v2/23d`).** After a
  recovery Security is "You’re back in" once, the whole screen, whose one button opens the list in
  its place; a passkey just added asks for its name at once; the unsent-changes sheet says Paper's
  Security words on Security and the recovery screen. From the reviews of `v2/23b` and `v2/23c`: a
  sheet's title or sentence breaks a word too wide for it, Make new codes' rows touch, the codes
  screen's back link is as wide as its words, and a reload while new codes show asks first on a
  desktop browser. The server's rules are unchanged. The e2e run and the budgets are CI's to prove.
- **Instrument v2 Equipment, Strength and Experience (`v2/22c`).** Equipment is where you train
  most as a sheet and two kit rows that open tick lists of their own, 'Nothing' for no home kit; a
  lift is a row with what you know of it, its sheet taking the set or the max, when and how you
  know, and Add a lift is a sheet to pick from; 'I don't know my numbers' makes Strength one
  statement; a discipline is a row with its level, its sheet holding the level, years and
  sessions. In Profile and in onboarding. The e2e run is CI's to prove.
- **Instrument v2 Today, in progress and reviews (`v2/06b2`):** the workout in progress and a block's review are the day; a week's review is its line.
- **Instrument v2 Progress words and home, built and not drawn (`v2/14b`).** The sentences of
  Progress are in `src/routes/(app)/progress/progress-words.ts` (pure, tested per branch in
  `progress-words.test.ts`), the screen's types in `screen.ts`, and the home's one object (its
  sentence, one chart, the rows, How it's worked out) in `screens/home.ts`, tested from fixtures in
  `screens/home.test.ts`. `PERIOD_WORDS` is in `params.ts`. The overview passes four general
  figures through (`general`, no query, `ANALYTICS_VERSION` stays 1). Nothing renders these yet:
  `/progress` draws the home from them from `v2/14c` (below).
- **Instrument v2 Progress home, one sentence and a list (`v2/14c`).** `/progress` is the home:
  `ProgressScreen` (the sentence, one plain chart with its ends in words, the How section and its
  table twins), `ProgressList` (the views as `FigureRows`, Look back) and `FigureRows`, all
  route-local; `load.ts` composes the home from the overview, and the views keep their markup under
  a back link. This week (`WeekSoFar`), the overview's files and the v1 Progress trends are
  deleted. Not in this row: the period sheet (`v2/14d`), Strength and Running in the new shape
  (`v2/14e`), Muay Thai, Training load, Consistency and Recovery (`v2/14f`), the desktop list (`v2/14g`),
  and Body weight, whose read is not wired (`docs/known-issues.md`).
- **Instrument v2 Progress period, one line and a sheet (`v2/14d`).** On the home and every view
  the period is one quiet line at the top (`PeriodLine`: "Last 12 weeks", on a view after the way
  back), which opens `PeriodSheet` ("Look back over", five links, the one shown checked),
  code-split and fetched on intent through Train's `LazySheet`; a failed fetch says "Couldn’t open
  the periods" with Try again. While another period loads the screen holds its frame, dimmed, inert and busy.
  Offline the line says what is still shown; without JavaScript the five links sit under it. The
  chip row (`PeriodPicker`) left Progress and stays on the exercise page. `ChartTable` keys its
  rows by position, so a repeated month label no longer stops a page mounting. Body weight is
  still owed (`docs/known-issues.md`). Its e2e run and the budgets passed in the full run
  47590411521 on `main`.
- **Instrument v2 Progress Strength and Running, in the home's shape (`v2/14e`).** `?view=strength`
  and `?view=running` are `ProgressScreen`s built on the server (`screens/strength.ts`,
  `screens/running.ts`, words in `progress-words.ts`): one sentence (Strength from the strength
  verdict over the key lifts, Running from the distance and the first pace with a real trend), one
  plain chart (the lead lift's estimated max, weekly distance), at most five rows (the key lifts;
  the long run, the paces, runs a week), then Look closer (disclosures drawn as rows in
  `ProgressScreen`: muscle groups, weekly volume, effort, new records, all lifts; best efforts and
  races, heart rate, pace by run type) and How it's worked out, every twin kept, each once. A view
  with nothing in the period says so of the period after any earlier workout, and that it has
  none only before one. `StrengthView`, `StrengthTrends`, `RunningView` and `RunningTrends` are
  deleted; General keeps its markup until `v2/14f`, and both views are one readable column until
  `v2/14g`. Its e2e run and the budgets passed in `main`'s full run 47590411521.
- **Instrument v2 Progress Muay Thai, Training load, Consistency and Recovery (`v2/14f`).** The
  General tab is four views in the same shape (`screens/muay-thai.ts`, `load.ts`,
  `consistency.ts`, `recovery.ts`), each read from the general service: classes a week and their
  effort with the minutes a week; the time trained and where the week sits against the owner's
  usual, with last week by discipline; the sessions done of those due with adherence a week and
  the five counts (moved too); the recovery verdict with the first measure's line, the four
  measures and Look closer → Your notes. The home's rows open them; the coach links each figure
  to its own view, and `?view=general` opens Consistency for links already sent. Each view tells
  "nothing yet" from an empty period by its own first day (a strength workout, a run, a class, a
  note), read once a view, and tells an owner back after a longer break of the empty period. A
  figure said "a week" counts the weeks since the owner's first workout, on the home, on every
  view and in the running service's means. `GeneralView`, `GeneralTrends`, `view-layout.ts`, the
  route's `+page.ts` and its lazy sections are deleted. The desktop list is `v2/14g`. CI run
  47593800036 measured the precache at 285 files and 1,060.1 KB. Its e2e run and the budgets
  passed in `main`'s full run 47607216918.
- **Instrument v2 Progress at a desk, the list beside the picked view (`v2/14g`).** From 1024 px
  Progress is Profile's split: the list (the period line, the title "Progress", a subline such as
  "Nothing has slipped", the views and Look back) at the left, and beside it, behind a hairline,
  the home's lead (its subject, the sentence, the chart and its last four weeks) or the view
  picked, whose row in the list is the page. The home's How sits under the list. The route's new
  `+layout.server.ts` reads the home for the period alone, so picking a view reruns the page's
  load only, and the pages under Progress read nothing there. One DOM at every width: below
  1024 px a view's list, the subline and the recent weeks are not drawn. The home in a state and a
  view without its list are one column, nothing yet with its sentence well down it. The list's
  and a view's rows and Look back and Look closer have one naming scheme (`progress-views`,
  `progress-look-back`, `progress-rows`, `progress-look-closer`). After its review: the lead and a
  view shorter than the list keep spec 8.2's spacing at the top of their column, where the grid
  had shared the list's height among their rows; the page reads the home again on the way back
  from a view, after a failed read, or when a view is read on another day (`home-read.ts`); each
  view has its own title; the test cookie can fail the layout's read or the page's alone
  (`progress-home`, `progress-view`); and the coach's distance-only link, which no answer could
  reach, is gone. CI run 47605935189 on the first head measured `/(app)/progress` at 59.2 KB of
  initial JS and 10.3 KB of route CSS, and the precache at 286 files and 1,067.7 KB
  (docs/performance.md). The fix round's e2e run is CI's to prove.
- **Instrument v2 the words a review is read by, and the list's counts (`v2/17a`), the first of
  eight for `v2/17`.** `src/routes/(app)/progress/reviews/[[key]]/review-words.ts` (pure, tested per
  table row in `review-words.test.ts`) composes what the reviews screens will say: the titles and
  dates ('Week of 9 November', 'Base block', 'Monday 9 to Sunday 15 November', 'Four weeks, 5 October
  to 1 November', when a block starts), the weekly statement ('A full week, and two records') and the
  block's ('Base is done. Build is ready to start'), the Sessions and Records values, the detail
  pages' lines, the review the list calls ready (`toRead`, by the prompt's own rules: it calls
  `recentBlocks` and `coveredWeek` from `review-prompt.server.ts`, which `loadReviewPrompt` calls
  too), the list's subline and note, the finished block's full screen (`readyWords`) and every
  document title. A number and its unit are joined by a no-break space, as Progress joins them.
  Nothing renders them yet. `listReviews` reads each review's sessions done and planned, a block's
  name, and a block review's program and block lineage, in the same statement (`counts`, `name`,
  `programId` and `blockLineage` on `ReviewListItem`; no index changes, null on a review written
  before M6). A figure said "a week" on a block review (Hard sets, Running's km a week) counts the
  block's weeks as Progress does (`blockCountedWeeks`, over `countedWeeks`): from the Monday of the
  owner's first activity ever (`firstActivity` on `CycleReviewView`), so a later block that opens
  with a week off counts it as 0. Weekly distance's chart still draws every week of the block, as
  the stored First week, Last week and Weekly mean beside it count them; `weeklyDistanceValue`
  reads the counted ones (`countedFrom`). The next-block preview carries its block's `name`. The
  integration test `tests/integration/reviews/list-counts.test.ts` is CI's to prove.
- **Instrument v2 Schedule and goals (`v2/22e`):** fields, Days and times, Classes; a goal's actions as sentences in a sheet; e2e is CI's.
- **Instrument v2 at a desk (`v2/03c`), which completes the Instrument v2 shell (`v2/03`).** The
  rail is the canvas with a hairline, the four tabs 28 px apart and the avatar at its foot, with
  no brand mark. A readable screen is 616 px (560 of text) centred right of the rail but at most
  200 px from it to the text, so at 1440 px its text starts at 288 px; fixed chrome starts with
  it (`--column-start`). `BottomSheet` opens from 1024 px as a 480 px dialog, or with
  `desktop="panel"` as a full-height 496 px panel at the right (no caller yet; `/design` →
  Feedback shows one). The workout keeps its 640 px column until `v2/10`. The e2e run is CI's to
  prove.
- **Instrument v2 Train (`v2/07`) complete:** the whole plan and Changes (`v2/07b`); e2e is CI's.
- **Instrument v2 Train More and week note (`v2/07a2`).** More and the week's one line open lazy
  sheets (`MoreSheet`, `WeekNoteSheet`; the right-hand panel from 1024 px) in place of 07a1's
  in-place disclosures, each tool opening over More; the e2e run is CI's to prove.
- **Instrument v2 Train week (`v2/07a1`).** Train shows the week's place ("Week 3 of 14 ·
  Build") with two arrows, its title ("This week") and what is done, then one 60 px line per
  session from `WeekLines` (a day off says Rest), each linking to its session. The week's one line
  under it opens, in place, its findings, a review's changes, its kind, week 1's brief, a re-plan
  and why each day holds its session; More opens the plan, history and tools in place. Another
  week ends with Back to this week. Each state is one statement with one thing to do. The week
  strip, the pills, the cards and the program header leave Train; Train is a readable screen. The
  More sheet and the week's note sheet are `v2/07a2`; the whole plan and Changes are `v2/07b`.
  The e2e run and the budgets are CI's to prove.
- **Instrument v2 session words (`v2/08a1`), the first of `v2/08`'s seven.** The session page's
  load composes its v2 words on the server (`src/lib/ui/program/session-words.ts`): the line under
  the title on the owner's today ('Today · Morning · week 1 · about 60 min', 'Saturday · Morning ·
  moved from Mon · …', 'done in 58 min' from the workout's length, 'Thursday 12 November ·
  skipped'), each exercise's row ('4 × 5', '72.5 kg', 'find it' in a baseline week, '72%',
  'RPE 8'), its summary and detail lines, a run's or a class's rows, a skipped session's 'It was'
  row, and Change's titles with its question for the coach. The page shows only the new line, as
  its eyebrow; the rest waits for `v2/08a2` to `v2/08a4`. The e2e run is CI's to prove.
- **Instrument v2 Change (`v2/08a2`), the second of `v2/08`'s seven.** A session's edits open from
  one Change (`src/lib/ui/program/ChangeSheet.svelte`, code-split): a menu of plain rows (Move it to
  another day, Make it shorter or easier for a run or a class, Change one exercise for a strength
  session, Skip it this week) with 'Not sure? Ask the coach what to do.' under them. Change one
  exercise opens a 'Which exercise?' list; each exercise's step has its summary, its detail lines,
  Change the weight, sets or reps, and Swap it for another lift. An exercise's two pills become one
  `Change {name}` pill. Each edit opens over the menu (`EditSheetHost` now calls `onsaved`), focus
  returns to the row that asked, and an `?edit=` arrival opens the menu and then the edit. The
  page's `?edit=` words, the edit services and every toast are unchanged. Also from v2/08a1's review:
  the completed-workout rules are tested again (`completedWorkouts`), a tempo on another set is
  pinned, and season-story reads a class's length from its details. The e2e run is CI's to prove.
- **Instrument v2 session page (`v2/08a3`), the third of `v2/08`'s seven.** A session reads as
  its title and one line, then one plain 60 px row per exercise (its sets and load), run part
  (its pace and zone under its value) or class metric, and one action at the foot: amber Start on
  its day or Resume, a quiet Start it today otherwise. Back says Week, and Change sits at the top
  right only while the session can change. An exercise's row opens Change on that exercise, also
  read-only on a done, passed, skipped or older session, whose step now stays open. The chip,
  badges, stat tiles, section headings and pills go, with `ExerciseBlock`, `RunSegments` and
  `SessionDetails`; the page is one readable column until `v2/08c`. A done or passed session says
  why in one sentence; the older-version and skipped notices, the baseline callout and the error
  state wait for `v2/08a4`. The load adds the session's `date`. The e2e run is CI's to prove.
- **Instrument v2 session states (`v2/08a4`), the fourth of `v2/08`'s seven.** Every state of a
  session says so in one sentence: an older version ('Version 1 of your plan, as it was then.')
  and a skipped session ('It stays in the plan as it was. …') above the rows; a done or passed
  session, and a baseline week's strength session ('No weights yet. …'), under them. One link row
  follows: 'See the current version', 'See it in Changes' (a skipped session, whose title steps
  back and whose rows are what it was), 'See the workout' (a done session, whose rows are quiet
  with a tick and which has no action at the foot), or 'What a baseline week is for', a native
  disclosure in place of the baseline callout card, which stays on Today. A failed load is one
  statement at the foot with Try again. The page drops `Notice`, `EmptyState`, `PageHeader`,
  `Surface` and `BaselineCallout`. The e2e run is CI's to prove.
- **Instrument v2 Move and Skip (`v2/08b1`), the fifth of `v2/08`'s seven.** Move is titled 'Move
  the run to'; its days are one choice list, each weekday with what is on it beside it ('with
  Upper body · Two hard days in a row', 'a rest day', `ChoiceGroup`'s new `beside` hint), and
  picking one says what the check found in one sentence; its one button reads 'Move to Sunday',
  and 'Add a reason' opens a 'Why' step of its own. With no day left it says so and offers Skip it
  this week. Skip is 'Skip Saturday’s run', one sentence, 'Why, if you want to say' and a quiet
  'Skip it'. `EditSheetHost` now owns the footer's button (each sheet's `action()`), the reason's
  step, 'Your plan changed' with Load the latest, and plain loading and failed lines; Adjust and
  Swap keep their own reason and conflict until `v2/08b2`. The load adds `MoveOption.hint` and
  Change's `noDayLeft`, and drops the baseline callout's unused eyebrow and title. From 08a4's
  review: Try again on a failed load is never left busy and hands the focus to the session's title,
  the tab is titled with the error, a done session never offers Resume, and `?edit=exercise` opens
  only a row the page draws. No service, route or toast changes. The e2e run is CI's to prove.
- **Instrument v2 Adjust and Swap (`v2/08b2`), the sixth of `v2/08`'s seven.** Adjust is one
  stepper and rows: the field it opens on (a set's weight, else its sets; a run's distance, else
  its time, else its repeats; a class's length) is a `NumberStepper` with 'Planned 8 km' under it,
  and every other field is a row with its value, a tap away from being the stepper. A strength
  sheet is titled by its exercise and a run's or a class's by the stepper's question ('How far
  instead'); its button says what it saves ('Save 75 kg', 'Run 6 km instead', 'Save changes'). The
  fields and their words live in `src/lib/ui/program/adjust-fields.ts`. Swap is titled 'Swap bench
  press for', with 'Each does the same job. Best fit first.', its alternatives as a choice list,
  'Never give me bench press again' (explained once on) and 'Swap for dumbbell bench press'; while
  the alternatives stream it says so in one line, a failed read is one red line with Try again,
  and with none it is 'Nothing fits' with why and Update your equipment. Both lose their own reason
  field and conflict notice to the host's 'Why' step and 'Your plan changed', which finishes
  `EditSheetHost`. From 08b1's review: Today's Resume never replaces a done session's link,
  `beside`'s label column is a fixed 100 px that a picked Wednesday fits (on `/design` with every
  weekday), so its hint starts 108 px in where Paper's starts at 96, and the desktop audits wait on
  the document's animations. From this row's review: Adjust's steps hold what the planner writes
  (a share of a 1RM by 0.5 %, a pace by 1 s, a time from 10 min by 30 s), a number half typed is
  committed before another row takes the stepper, a reload that brings the same values keeps the
  steps, and a red line raised under 'Why' is drawn once the body shows; Swap's conflict clears
  its switch too, Try again hands the focus to the first alternative, and a name keeps a word in
  capitals ('Swap RDL for'). A value only looked at is posted as stored once `NumberStepper`
  commits only what was typed (#758, which merged first). Every field Adjust and Swap post keeps
  its name and action; no service, route or toast changes. Its e2e run passed in `main`'s full
  run 47590411521.
- **Instrument v2 session at a desk (`v2/08c`), the seventh of `v2/08`'s seven.** From 1024 px a
  session's page sits beside its week: at the left Train's week head (its position with the arrows
  to the weeks either side, its title and its status, without the note line or More) and its lines,
  the session's own marked and each a link to its page, busy while it loads; at the right the
  session behind a hairline, its back link hidden, its when and Change on one line over a larger
  title, and Start 260 px wide under the rows. The measure is 65.5 rem, so 440, 56 and 496 px fit
  inside the gutters. The load adds `week` (`sessionWeek` in `src/lib/ui/program/session-words.ts`),
  read with the session's other reads at once on the pool and null for an older version or when
  its read fails, which leaves the page one readable column. `WeekLines` takes the `current`
  session, which turns today's line down to 400. `/train` stays one column with nothing picked
  (Q5). Change's right-hand panel, an edit as a dialog over it and the week's line after a move or
  a skip now have their desktop checks, and a skip at a desk hands the focus to the title. From
  08b2's review: a pace jumps 15 s with Page Up and Page Down, and Adjust's notes name a share of a
  1RM that results moved as off its step too. The Changes test that failed with 'Transition was
  aborted because of timeout' waits for Back's cross-fade to end before it resizes the window. Its
  e2e run passed in `main`'s full run 47607216918.
- **Instrument v2 legacy components (`v2/02d`), which completes `v2/02`.** Cards, chips, badges,
  segmented controls, stat tiles, tabs and section headings lose their pills, fills, tint and amber
  and keep their padding and sizes, so no screen moves. A card keeps a hairline outline until its
  screen row. Each is marked legacy in its component comment; `/design`'s Data tab and its legacy
  card show them. Phone layouts and the e2e run are CI's to prove.
- **Instrument v2 failure and offline states (`v2/24b`).** Offline, server unreachable, not found
  and an unexpected error each say one sentence at the foot of the column (centred in the window
  outside the shell) and offer at most one action: none for a screen that needs a connection or a
  quiet server, as they open by themselves; Back to Today when not found; Try again, under one red
  line, for an error, with the reference. The words are in `src/routes/error-copy.ts`. Today's
  states keep the avatar, so Profile opens from them on a phone. Offline at the start URL, Today
  keeps its title, one quiet line and its saved sessions, or says it isn't saved on this device,
  with Log something else as a row. The shell's offline notice is that quiet line. Phone layouts
  and the e2e run are CI's to prove.
- **Instrument v2 toasts and inline states (`v2/24a`).** A toast is one line 10 px above the tab
  bar and the resume line (at the column's foot from 1024 px, as wide as its words), one at a
  time, with a × only when it stays; the composer lifts it, a profile section's Save bar does
  through a stop-gap selector, and the workout keeps it at the top until `v2/10`. `EmptyState` is
  one sentence, a line and one action, and `Notice` a plain line (an error's in red), neither with
  a glyph or a box. The held screen dims its last copy and shows short bars, not cards. The
  sign-out confirm asks with the count in its question. The e2e run is CI's to prove.
- **Instrument v2 sign-in (`v2/04a`), the first of three for `v2/04`.** `/` asks "Is this you?"
  with one Sign in with passkey button and one quiet link, on the new `AuthScreen` (an empty room,
  the question, its lede, the actions; at a desk one 480 px column in the middle of the window).
  Waiting (with Cancel), a refused passkey, a sign-in that has to wait, no passkeys (a recovery
  code or the link for Safari), a wrong address, signed out and changes kept are the same screen
  with their own line, an error one red line. The passkey field and the conditional UI (autofill)
  sign-in are gone, the owner's decision (docs/decisions.md). The words are in
  `src/routes/auth-words.ts`. Recovery and setup keep `AuthScreenLegacy` until `v2/04b` and
  `v2/04c`. The e2e run and the budgets are CI's to prove.
- **Instrument v2 plain charts (`v2/14a`), the first of seven for `v2/14` (Progress).** `ChartFrame`
  takes `plain`, `from` and `to`, and `table` is optional: a plain chart sits on the canvas, with
  its ends in words under it and no legend, ticks or box. `LineChart` and `BarChart` take
  `plain` (one series each). `ChartTable` takes a `label`. Nothing draws plain yet, so Progress,
  the exercise page and the reviews look as they did; `/design` → Charts shows the plain line and
  columns. Progress itself is `v2/14c` to `v2/14g`. The e2e run and the budgets are CI's to prove.
- **Instrument v2 last set, Done and Finished (`v2/10g`), the seventh of eight for `v2/10`.** The
  last Done starts no rest: That was the last set says the count ('Fourteen of sixteen sets, two
  skipped.') over Finish and Add an exercise. Finish, there or in the × menu, opens Done
  (`src/routes/workout/FinishScreen.svelte`) in the view's place: the title and the duration (its
  minutes a button that changes it), the planned working sets Finish leaves open (warm-ups and
  ramps aside, as the Sets fact counts them) or a new best in a sentence, then three facts (the
  sets against the plan, the heaviest weight or the new best by e1RM, to 0.5 kg, and the average
  effort) over Finish and Add a note. The top line's back link and Escape return to the workout,
  and take back a Finish still waiting for the store. Finish sends the workout.finish as before,
  the average effort as its session RPE (Q2). Finished is the same screen saying where the workout
  is (saved on this device, synced with See it in history, or not saved with Try again, which
  then puts the focus on the heading), and says nothing until this device's write answers.
  Strength no longer opens `FinishSheet` or `Summary`, which stay for runs, classes and Fix. At a
  desk Done fills the centred 390 px column. An exercise reached again with
  no set at hand shows its dashes, Skipped or Stopped with its count, or 'All 4 sets done'. The
  summary's estimates are rounded as Progress rounds them. Carried from v2/10f's review: a hold
  is dropped as the navigation leaving the workout starts, so a navigation SvelteKit turns into a
  full load drops it too. The e2e run, the nightly specs and the budgets are CI's to prove.
- **Instrument v2 timed sets held (`v2/10f`), the sixth of eight for `v2/10`.** A timed set's
  Done reads Start, the owner's decision: the set screen becomes the hold (`HoldClock`, in
  `src/lib/ui/workout`), the time counting up from 0:00 on the screen's one clock over a bar
  filling to the set's time, 'of 0:45' under it, and Stop logs the whole seconds held, at least 1,
  as Done logs a set. At the time, a pulse and the tone as the settings allow and a polite 'Time';
  the count goes on, and the screen stays awake while it is held when the settings ask. Start
  writes nothing: the tab keeps the hold (`src/lib/client/workout/hold.ts`), so a reload resumes it
  and logging, skipping or leaving the set drops it. The numbers sheet's Log still logs a time
  typed in. The prepaint reads Start for a timed set. From its review: a Stop within half a
  second of Start, a double tap's second, is no Stop; Stop logs at most a day; a hold is its
  exercise's alone and ends when the workout is left in the app (Minimise), a reload still
  resuming it; the focus follows to Stop after any Start; from an hour the time steps down a
  size. Carried from v2/10e's review: at a desk
  'Your plan changed' sits under the × out of the centred set's flow, so it moves nothing;
  `seedWorkout` takes the exercise's `position`, and the eight copies of `setPosition` in the e2e
  specs are one helper (`e2e/workout-support.ts`). Its e2e run, the nightly specs and the budgets
  passed in `main`'s full run 47607216918, with the precache at 285 files and 1,068.4 KB.
- **Instrument v2 set at a desk (`v2/10e`), the fifth of eight for `v2/10`.** From 1024 px the set,
  the resting screen and the exercise's state sit alone in a 390 px column (`--workout-focus`),
  centred across the window and down the room under the top line, 40 px above its foot, each block
  padding 28 px as on the phone; taller than the room (a short window, large text) the column starts
  under the top line and the page scrolls. The top line sits at the window's corners, 40 px down and
  48 px in, with no bar. The set this device kept is painted in the same column before the app
  starts, so the app replaces it in place at every desk width. The rules are `/workout`'s page CSS
  and `TopLine`'s, so the run and class pages are unchanged. Centred, Done sits 27 px lower on an
  exercise's first set than on its next (known-issues). The precache cap notes are closed: with the
  latin-ext fonts out it has 32.6 KB of room. Carried from v2/10d: `e2e/workout-start.serial.e2e.ts`
  seeds with the owner's session whatever test runs first, and `e2e/workout-rest.e2e.ts` opens its
  exercise where the device keeps the place. Its e2e run, the nightly desktop specs and the
  budgets passed in `main`'s full run 47607216918.
- **Instrument v2 set screen (`v2/10d`), the fourth of eight for `v2/10`.** The strength workout
  is focus mode: `TopLine` (the × that opens the workout menu, the sync status, the plain clock)
  takes the header's place, the gutter is 28 px, and a set is the whole screen
  (`src/routes/workout/SetScreen.svelte`, its facts in `set-screen.ts`). The label line opens the
  exercise's options, the dashes Sets so far, each numeral the numbers sheet, a hint that reads last
  time the exercise's history, and 'Something went differently' What happened?. One 72 px Done
  logs the set; its handlers (`set-actions.ts`) load after the first paint, and a Done tapped
  before them is kept, busy, and logs once. The × menu gains Come back to it later, All exercises
  and Add an exercise. Done on an exercise's last set moves the workout on after its rest and says
  where it went (`log.ts`); an exercise reached again once done shows an interim screen until
  `v2/10g`. A set this device could not save keeps the screen; on the resting screen its hint is
  the red line and its button Try again. The prepaint paints the set screen (1,064 B gzipped).
  `ExerciseCard`, `SetLogger`, `UpNext`, `Logger`, `Navigation` and the swipe, flip and
  logger-space modules are deleted, and `workout-navigation` became `workout-flow`. At a desk the
  set keeps one readable column until `v2/10e`. After review: the dashes and the label line each
  keep their whole 44 px box (a numeral's glyphs take no tap); Escape closes the numbers sheet
  from its value; a set not saved is written by Try again alone; Done on reps not given asks for
  them, and so does the numbers sheet's Use; Done's haptic is in the tap
  (`src/lib/client/workout/haptic.ts`); Start next set after an extra set goes to the exercise its
  rest names; an exercise reached again once done keeps its options; the states the set screen
  does not draw keep the gutter, the home indicator's inset and, at a desk, the readable column
  inside the gutter. The top line's right side spans its room, so the sync status arriving shifts
  nothing as the app starts. Each workout route passes the Shell its own top line, and focus
  mode's layout is `/workout`'s page CSS: with the latin-ext fonts out, the precache is 289 files
  and 1,067.4 KB decoded on main at 3565321c, run 47590228871 (docs/performance.md). Its e2e run,
  the nightly specs and the budgets passed in `main`'s full run 47607216918; the set screen's perf
  figures are a local run's.
- **Instrument v2 set sheets (`v2/10c`), the third of eight for `v2/10`.** Four sheets in
  `src/routes/workout`, each taking its data and callbacks as props: `StepperSheet` (N1, the set's
  numbers in a dialog named by the set with no title drawn, `BottomSheet`'s new `hideTitle`; N2, I
  got fewer reps), `WhatHappenedSheet`, `SetsSheet` and the interim `ExercisesSheet`, with
  `MenuRow` for their rows. None has an opener in the workout until `v2/10d`: `/design` → Workout
  opens each from a button, code-split as the workout will load it, and the a11y suite audits
  them. The workout itself is unchanged, but for 10b's review: `restingOf` lost its unused
  `unsaved`, and the rest's comments say the feedback and the menu's rows follow the rest that
  runs. The e2e run and the budgets are CI's to prove.
- **Instrument v2 resting screen and effort (`v2/10b`), the second of eight for `v2/10`.** While
  a rest that a set's Done started is held, `RestScreen.svelte` (`src/routes/workout`) is the
  whole strength screen in place of the card, the navigation and the logger: the time in 112 px
  numerals over a 3 px bar, Paused and Rest over, the effort's five radios (`EffortRow`, one
  `set.edit` of the set the rest follows, through the store), the Next row and Start next set.
  `resting.ts` says when it shows (6.1) and what the Next row names. `RestTimer.svelte` is gone;
  Pause, Resume and Start the rest again are the × menu's rows while the resting screen shows a
  rest; Start rest is gone from the workout. A stale rest (another device logged a newer set) shows
  no screen, offers no menu rows and gets no vibration, tone or wake lock; no resting screen covers
  a set this device could not save. Done by keyboard hands the focus to Start next set, and Start
  next set to Complete set (or Add a set). The Up next announcement is said when Start next set
  shows the next set. Done logs with no RPE, so the logger has no chips. F1, F2 and F5 of 10a: a
  timed set with a load says `Hold · 12 kg` on its screen and `12 kg × 0:45` in a Next row, a Next
  row's target is the words its screen shows, and `valuesOf`
  (`src/lib/domain/workout/set-values.ts`) is the one pick of a set's ten fields. The e2e run and
  the budgets are CI's to prove.
- **Instrument v2 set screen words and effort scale (`v2/10a`), the first of eight for `v2/10`.**
  `src/lib/ui/workout/set-screen-words.ts` holds the set screen's words (the label line, the
  dashes, the numerals and their hint, the rest's Next row and buttons, the effort scale, the last
  set's count), and `EffortRow` is the 52 px effort scale. `effortEdit` in
  `src/routes/workout/log.ts` is the `set.edit` of the set just logged with its `rpe`, the action
  the editor sends. Nothing in the workout changes yet; `/design` → Workout shows the scale. The
  e2e run and the budgets are CI's to prove.
- **Instrument v2 recovery (`v2/04b`), the second of three for `v2/04`.** `/recover` (the code,
  the wrong-code line, "No codes left" on `/recover?no-codes`) and `/recover/passkey` (New passkey,
  Running low, the Cancel sheet with its two rows) are on `AuthScreen`, one 480 px column at a desk.
  A recovery session that runs out sends its page to sign-in's "Recovery ran out" (`?recovery=ended`,
  the guard's one redirect, and the `signed-out` error kind). `SignOutPendingSheet` is two rows, as
  on Security. The sign-in screen's Cancel gets a regression test for a failure after it. Setup
  keeps `AuthScreenLegacy` until `v2/04c`. The e2e run and the budgets are CI's to prove.
- **Instrument v2 setup (`v2/04c`), the last of three for `v2/04`.** `/setup` is on `AuthScreen`:
  "Make it yours" with one name field and Create passkey; the ten codes on "Keep these safe" (the
  top layout, "I’ve saved them" as the acknowledgement, Copy all ten, Download them); leaving with
  the codes unsaved asks in a sheet, in place of `confirm()`; and the designed 404 "This coach has
  an owner" for every refused link (`src/routes/setup/+error.svelte`, still a 404). `AuthScreenLegacy`
  is deleted. The copy and download helpers are in `src/lib/ui/recovery-codes.ts`, shared with
  Security. The e2e run and the budgets are CI's to prove.
- **Adding a session to a program.** The builder, the storage
  (`src/lib/server/services/programs/add.ts`), Train's Add session sheet and the coach's proposal
  are built: `propose_program_adjustment` takes an `add_session` op, and accepting it is one new
  version.
- **Coach run trace and self-improving evals.** Planned, nothing built. The plan is eight PRs in
  `plan/trace-evals/plan.md`, written 738 commits ago, so its file pointers need re-checking
  against `main` before anyone builds from it. The owner must provide three secrets before the
  later PRs, listed in `plan/trace-evals/README.md`.

## Next

- Close the gaps in [traceability.md](traceability.md): it lists every requirement of the PRD and
  every milestone criterion with its proof, and who can close each one that is not proven.
- Finish M4: the owner's screenshot review and the real-device workout check.
- Finish M5: the owner's screenshot review (#405), the first live-suite run, an inbox Lighthouse
  number, and the owner's run of the coach items on the real-device checklist (docs/testing.md,
  items 9 to 13).
- Verify M6 against its acceptance criteria and record the evidence in milestones.md.
- M8: the performance and design councils, which fill the skeletons in `docs/reports/`.
- M9: security review, the restore drill, and owner sign-off on the deployed app.
