# Log a strength workout

The owner starts today's session, logs each set with weight, reps and RPE, rests, swaps an exercise
when a machine is taken, and finishes. The workout is then in History and Today reads Done.

## Sub-features

- `start` opens today's session from Today.
- `log-set` records weight, reps and RPE for the top set and the back-offs.
- `rest-timer` runs after a set and survives a refresh to within a second.
- `plates` opens the plate calculator from the exercise sheet: the set screen's exercise line opens
  a dialog named after the exercise, whose row 'Plates for 97.5 kg' (the set at hand's weight;
  'Plates for this bar' with none yet, and never another exercise's weight) opens 'Plates per
  side' over it at that weight; with no set at hand it is the exercise's own heaviest working set. Only an
  exercise loaded with a bar or plates has the row (the leg press does; the plank and the pull-up
  do not). Closing the calculator returns the focus to the row. Walk: `verify run
  e2e/workout-plates.e2e.ts`.
- `swap` is the exercise sheet's 'Swap it for today': 'Swap leg press' with 'Just for today. Your
  plan stays the same.', each alternative a row over a line ('Same movement · needs machines · last
  time 140 kg × 8 reps'), then 'Add my own'. A pick replaces the exercise for today only, as
  "machine unavailable" (reason `equipment_unavailable`), without saving a preference or making a
  new program version. With nothing that fits it reads 'Nothing fits right now', why, 'Add my own
  exercise' and 'Skip power clean'. Walk: `verify run e2e/workout-substitute.serial.e2e.ts`.
- `restore` brings back the exercise, every set, the rest and the stopwatch after a refresh.
- `clock-sheet` opens from the top line's clock, running or paused: the workout's title, '12:40 on
  the clock · everything saved', All exercises, Add an exercise, Pause or Resume the clock (Reset
  when paused), the rest's Pause and Start again while one is held, and Rest and sounds over it.
  Walk: `verify run e2e/workout-rest.e2e.ts` (its clock tests).
- `leaving` is the top line's × (named 'Leave the workout'): 'Leave lower body & pull?' with Come
  back to it later (to Today, the workout kept), Finish here and Discard it. Finish here with
  planned sets open asks 'Finish here?' (what it keeps and leaves as not done) before Done; Discard
  it says what it does, with a red Discard it and Keep going. A press on the sheet after Escape or
  Keep going discards nothing. Walk: `verify run e2e/workout-leave.e2e.ts`.
- `all-exercises` is the clock sheet's All exercises row, now a screen in the set's place: the
  workout's title, '3 of 16 sets · 12:40', a row per exercise with what it says at its end ('Set 2
  of 4' on the current one, Done, '3 × 10') and Add an exercise; the top line shows '‹ Back squat'
  in the ×'s place with no clock. Escape or the way back returns to the set with the focus on the
  clock; a row shows that exercise with the focus on its heading; the page's title is 'All
  exercises · Performance Coach' meanwhile. Walk: `verify run e2e/workout-flow.e2e.ts` (its All
  exercises tests) and `verify run e2e/workout-strength.desktop.e2e.ts`.
- `add-exercise` is the clock sheet's Add an exercise row (and All exercises' last row, and an empty
  session's one button), a screen in the set's place with a × in the top line and no clock: the
  heading 'Add an exercise', a field ('Name, or short name like RDL'), a row a result with its
  equipment under the name, 'Keep typing to narrow n more'. 'rdl' finds Romanian deadlift by its
  alias; a name that matches nothing reads 'Nothing called yoke walk.' with 'Add yoke walk as my
  own', which opens 'Your own exercise' (Name 'yoke walk', rows for Measured in, Load and Movement,
  Muscles and gear, and 'Add it'). Picking, or Add it, ends on that exercise's set; × and Escape
  return to where it was opened from (the picker keeps its search; the clock; All exercises); with
  no list on the device and offline it says so with Try again. An ad-hoc session with nothing in it
  reads 'No exercises yet' with 'Add an exercise'. Walk: `verify run
  e2e/workout-add-exercise.serial.e2e.ts` and `verify run e2e/workout-custom-exercise.serial.e2e.ts`
  (one at a time).
- `finish` ends the workout and shows it in History and in the exercise's own history: a sheet
  titled '{exercise}, last times', the best estimate as its line ('Best estimated max 123.5 kg'),
  one line a session (its day, its heaviest load or 'Bodyweight' or the longest hold, its sets'
  reps as '5, 5, 5, 5'), Show older, the heaviest weight for each rep count in the same shape,
  'See trends' and 'Ask the coach'. Walk: `verify run e2e/exercise-history.serial.e2e.ts`.
- `this-hurts` is one choice: 'Stopping is always fine', a sentence ('I’ll mark the rest of leg
  press as skipped and take you to Romanian deadlift.'), one button 'Stop leg press', and a
  footnote whose link 'add it to your injuries in Profile' opens Injuries; no area, severity, note,
  gentler options or End the workout here, and never push-through wording. Stop marks the rest
  skipped, files a report with no area ({ area: null, action: 'stopped' }), moves to the next
  exercise and leaves the focus on its name. It is reached from What happened? ('Something hurts'),
  and, with no set screen or an extra set, from the exercise sheet's own 'Something hurts' and 'Skip
  this exercise' rows (an exercise added to the session has What happened?, so no rows). The
  safer alternative is the exercise sheet's 'Swap it for today'. Walk: `verify run
  e2e/workout-pain.serial.e2e.ts`.
- `dislike` is the exercise sheet's 'Don’t give me this again': 'Pick a replacement' (the same
  rows, 'You confirm before anything changes.'), then 'No more Romanian deadlift?' with 'Today
  you’ll do {pick}, and your plan uses it from today. You can undo this in Profile.', a secondary
  'Stop giving it to me' and a link Cancel (the focus is on Cancel; the sentence is the dialog's
  description). The pick list has no 'Add my own' unless nothing fits. It removes the exercise from
  next week and lists it in Profile; Cancel changes nothing. Walk: `verify run
  e2e/workout-substitute.serial.e2e.ts` and `verify run e2e/journey-strength.serial.e2e.ts`.
- `exercise-note` is the exercise sheet's 'Add a note' (the row reads 'Change the note' once there
  is one), between Plates and Ask the coach: the step 'A note on back squat' has one field (no
  drawn label, focused, 500 characters at most) and 'Save note'. Save stores one note and closes;
  the same text sends nothing; Escape and × close without saving; emptied, it clears the note and
  the row reads 'Add a note' again. Offline the note waits in the outbox and the row says 'Change
  the note' at once. A swapped exercise starts with no note. Done's own 'Add a note' opens the same
  shape, titled 'A note on lower body & pull'. After Finish, History's detail shows the note as
  one line under the exercise's row. Walk: add a note on the squat, reopen it, Finish, open the
  workout in History; `verify run e2e/workout-note.serial.e2e.ts`.

## How to get to it (user POV)

- Today, then Start workout.
- Train, open today's session, then Start.
- The resume bar, when a workout is already in progress.
- `/workout?start=<lineage>` for a session of a program week.

## Driving it with verify-coach

`verify run e2e/journey-strength.serial.e2e.ts`

The spec seeds the `workout-day` program for this week (`seedProgram` in
`e2e/program-support.ts`), then drives only the screens. It runs journeys 1 and 5 on the iPhone
viewport and again in a 1440 by 900 window. Proof is each set's row in Postgres with its final
values, the restored state after the refresh, the History entry, and the captured screens.

## Gotchas

- Serial: it resets and rewrites the one owner's training profile, so it cannot share a run with
  the functional specs.
- Every `/api/coach` request is aborted in this spec. Logging must never depend on the coach, and
  the spec asserts that no agent run was recorded.
- The service worker is blocked here because the coach requests are intercepted with `page.route`.
  Offline behaviour is proven in the offline journey instead.
