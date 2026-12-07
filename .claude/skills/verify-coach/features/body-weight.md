# Body weight

Progress has a view for the owner's weight: one sentence that says whether it is going where they
want it, one chart of the trend (with the goal's line quiet under it), the two newest weigh-ins
(each opens a sheet to change or delete it), the way on to every weigh-in and, behind one tap, how
every figure is worked out. The home's Body weight row is the way in.

## Sub-features

- `sentence` says the weight's own change, or the goal's verdict, or how long until a trend (the
  first week), or since when there is no weigh-in (stale), or that nothing is logged.
- `chart` is the trend as one plain line, ending at the last weigh-in, with the goal's line under
  it when there is a goal; the numbers are under "How it’s worked out" ("See the numbers").
- `entries` are the two newest weigh-ins, a day and a weight each; one opens the sheet to change it
  (the stepper at its weight, over its own day, which stays) or `Delete this entry`, which asks
  once (`Delete this weigh-in?`, `Delete for good` or `Keep it`) before it deletes.
- `earlier` is `Earlier entries`, under them once there are more than two: it opens Weigh-ins.
- `weigh-ins` (`/progress/weight`) lists every weigh-in by month, newest first, three months and
  `Show older` for three more; each opens the same sheet. A read that fails says so with Try again.
- `period` is the home's: the view reads it from the address, and a desk changes it in the list.
- `log` is the button at the foot (`Log today’s weight`, `Log your first weight`): one sheet with a
  stepper for a day. The day line opens `Which day?` (today and three days back, `has 80.0 kg` on
  the days that have one) and `An earlier day` (a date); a day that has a weigh-in is replaced, and
  the hint and the button say so. Saved, it toasts what it did and the screen shows it.

The goal comes with v2/18f; add its sub-features here when it lands.

## How to get to it (user POV)

- Progress, then the Body weight row (when a weigh-in is in the period).
- On Body weight, Log at the foot of the screen opens the sheet; at a desk it is a 480 px dialog.
  A weigh-in under the chart opens it to change; Earlier entries leads to Weigh-ins.
- At a desk, Progress shows the list of views beside the screen: Body weight is one of them.
- A coach answer about weight links to `/progress?view=weight`.

## Driving it with verify-coach

`verify run e2e/progress-weight.serial.e2e.ts`

The spec seeds weigh-ins through the app's own form action (`/progress?/logWeight`) and a goal
by SQL, then reads the screen: the sentence, the ends of the chart, the rows and the figures under
How, and logs weigh-ins through the sheet (the stepper, the day, an earlier day, offline), changes
and deletes one (and one deleted behind the sheet's back), and reads Weigh-ins by month (Show
older, the failed read with the `pc-test-fail=progress-weigh-ins` cookie, the desk's column).
Fixtures A to F and H (five months, every third day) are named in the spec's header (G lands with
v2/18f).

End state: the spec logs weigh-ins and inserts one goal, so `body_weight_entries` holds the
weigh-ins it logged (the log tests' A ends with 22 rows, one on `T − 30`; the change tests' A with
18 after a change, a delete and a row deleted by SQL; H with 49 after a change and a delete) and
`weight_goals` the goal (the desk's last case deletes both). The next spec starts from
`resetTrainingProfile`, which deletes both.

## Gotchas

- The owner's day comes from the profile's zone (SQL), never from the machine's clock: a weigh-in
  on `T − 1` is the owner's yesterday.
- Without a weigh-in the home has no Body weight row and the view says "No weight logged yet".
- A stale trend (no weigh-in for over 7 days) says since when, and no goal verdict.
- The sheet's code is fetched on intent: a test that holds or fails that chunk blocks the service
  worker (`serviceWorkers: 'block'`) and matches the chunk by a string only it holds (`Which day?`,
  or `Change this weigh-in` on Weigh-ins).
- The change tests start from a fresh A (their own `beforeAll`): the log tests have already
  logged on today and `T − 30`, and the first row would not be yesterday's.
- A month is the owner's calendar month: near the 1st the newest weigh-in (`T − 3`) may be in the
  month before, so the tests count the months from the days, not from today's date.
- The home draws its entries with `FigureRows` and Weigh-ins with `WeightRows`: both carry
  `weigh-in` and `data-day`.
