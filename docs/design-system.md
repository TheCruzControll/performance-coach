# Design system

Dark-first, iPhone-first, built by hand on CSS custom properties (ADR 0005). Live reference:
**`/design`** in the running app (also linked from Profile).

## Principles

1. **Glanceable under load.** Mid-set, sweaty, one hand: big numerals, high contrast, ≥ 44 px
   targets, primary actions in the thumb zone.
2. **Quiet neutral surfaces, one amber accent for the next thing to do.** Hueless greys, hairline
   borders, and amber on the one action that comes next. Discipline colours appear only as small
   signals (dots, tags, series).
3. **No boxes.** Space groups first, then a hairline between rows; a surface only for a sheet, a
   field, a chat bubble, a toast or a round control. No shadows and no gradients: depth comes from
   the tones (Instrument v2).
4. **Motion explains.** Short, spring-eased transitions that show where things came from; all
   motion collapses under `prefers-reduced-motion`.
5. **Every state is designed.** Empty, loading (skeletons, streamed data), error, offline.
   Each says one thing and offers at most one thing to do.

## Theming

`src/lib/ui/styles/tokens.css` declares each colour once with `light-dark(<light>, <dark>)`.

| `<html>`              | Result                         |
| --------------------- | ------------------------------ |
| no `data-theme`       | **dark** (designed default)    |
| `data-theme="light"`  | light                          |
| `data-theme="system"` | follows `prefers-color-scheme` |

The choice (Profile → Appearance) is stored per device and applied before first paint by an inline
script in `src/app.html`, which also updates `<meta name="theme-color">`: `#0a0a0b` in dark and
`#f4f4f0` in light, the canvas of each theme. The manifest's `background_color` and `theme_color` are
`#0a0a0b`. With **Match my phone**, the app
keeps listening to `prefers-color-scheme` while open, so when iOS switches appearance (e.g.
automatic dark mode at sunset) the theme-color and status-bar metas follow the CSS (e2e-tested).
**Browser baseline:** `light-dark()` needs Safari 17.5+ / Chrome 123+.

## Colour

| Token                     | Dark                      | Light                     | Use                                                                    |
| ------------------------- | ------------------------- | ------------------------- | ---------------------------------------------------------------------- |
| `--color-canvas`          | `#0a0a0b`                 | `#f4f4f0`                 | the page background on every board                                     |
| `--color-surface-1`       | `#151517`                 | `#ffffff`                 | the bottom sheet and dialogs; charts (see Data visualisation)          |
| `--color-surface-2`       | `#19191c`                 | `#ecece7`                 | fields, chat bubbles, toasts, the avatar, a quiet button in a sheet    |
| `--color-surface-3`       | `#222226`                 | `#e2e2dc`                 | the stepper's ±, the composer's Send and Stop; a quiet button's hover  |
| `--color-surface-inverse` | `#f2f2ee`                 | `#111113`                 | an inverted fill, with `--color-text-inverse` on it                    |
| `--color-overlay`         | `rgb(10 10 11 / 0.7)`     | `rgb(244 244 240 / 0.7)`  | the scrim behind a sheet                                               |
| `--color-glass`           | `rgb(10 10 11 / 0.92)`    | `rgb(244 244 240 / 0.92)` | none since `v2/19c` (the composer is opaque); the token stays          |
| `--color-hairline`        | `rgb(255 255 255 / 0.07)` | `rgb(17 17 19 / 0.08)`    | between list rows, above the tab bar, the rail's right edge            |
| `--color-border`          | `rgb(255 255 255 / 0.08)` | `rgb(17 17 19 / 0.08)`    | a sheet's top edge                                                     |
| `--color-border-strong`   | `rgb(255 255 255 / 0.1)`  | `rgb(17 17 19 / 0.12)`    | focusable outlines; v2 has no bordered control                         |
| `--color-highlight`       | `transparent`             | `transparent`             | unchanged                                                              |
| `--color-text`            | `#f2f2ee`                 | `#111113`                 | titles, body, values, the active tab                                   |
| `--color-text-secondary`  | `#a3a3a8`                 | `#55555c`                 | the date line, back links, text links, field labels                    |
| `--color-text-tertiary`   | `#86868e`                 | `#66666e`                 | inactive tabs, units, table heads, the composer's placeholder          |
| `--color-text-quiet`      | `#7a7a82`                 | `#6e6e76`                 | a day with nothing planned; a disabled primary or quiet button's label |
| `--color-text-disabled`   | `#55555c`                 | `#a9a9af`                 | the planned-day ring on the week strip; never readable text            |
| `--color-text-inverse`    | `#111113`                 | `#f2f2ee`                 | text on `--color-surface-inverse`                                      |
| `--color-accent`          | `#ffb02e`                 | `#ffb02e`                 | the one amber: primary fills and the "today" dot                       |
| `--color-on-accent`       | `#1a1200`                 | `#1a1200`                 | labels on an accent fill: Start, Done, Accept, Save                    |
| `--color-on-accent-muted` | `#3d2a00`                 | `#3d2a00`                 | secondary text on an accent fill, e.g. the selected day's letter       |
| `--color-accent-hover`    | `#ffbe55`                 | `#ffbe55`                 | hover on a fill (derived: the design draws no hover)                   |
| `--color-accent-pressed`  | `#e89c1c`                 | `#e89c1c`                 | pressed (derived)                                                      |
| `--color-accent-text`     | `#ffb02e`                 | `#7a4e00`                 | amber as text; v2 never sets it, the token stays for existing uses     |
| `--color-accent-subtle`   | `rgb(255 176 46 / 0.12)`  | `rgb(135 86 0 / 0.12)`    | the tint behind an accent state                                        |
| `--color-accent-ring`     | `#ffb02e`                 | `#9a6400`                 | keyboard focus ring (≥ 3:1 on every surface)                           |
| `--color-positive`        | `#7fd49a`                 | `#1b7340`                 | not used in v2; kept                                                   |
| `--color-warning`         | `#ffb02e`                 | `#7a4e00`                 | amber, always with a word                                              |
| `--color-danger`          | `#ff5a52`                 | `#bb2c28`                 | the field error line, the error toast's icon, Discard workout          |
| `--color-danger-subtle`   | `rgb(255 90 82 / 0.14)`   | `rgb(187 44 40 / 0.1)`    | the tint behind a danger state                                         |
| `--color-info`            | `#6cb6ff`                 | `#1b66b3`                 | not used in v2; kept                                                   |

Neutrals are hueless greys (`#0a0a0b` to `#f2f2ee`). Borders are white alphas on dark and ink
(`#111113`) alphas on light: hairline 7% and 8%, border 8% and 8%, border-strong 10% and 12%. Light
is designed (board 15), not proposed.

Two contrast limits are accepted, not met, and the design draws them the same way. The accent
fill is 1.66:1 against the light canvas: amber cannot reach 3:1 on a light ground and stay amber.
Primary buttons carry their own label at 10.2:1, and selected segments sit inside a bordered
group, so the state is never carried by fill alone. Control borders (`--color-border-strong`) are
about 1.3:1 against the canvas in both themes: inputs are identified by their label and
placeholder, so the text meets WCAG 1.4.11. The outline itself is faint. Quiet buttons have no
outline: a surface-2 fill, identified by its label.

Text, measured on the canvas (dark / light, WCAG): text 17.6 / 17.1; secondary 7.9 / 6.7; tertiary
5.5 / 5.2, and 4.9 / 4.8 on surface-2. Tertiary is 4.4 / 4.4 on surface-3, below AA, as it was
before #581, so it is never set on surface-3. `--color-text-quiet` (4.7 / 4.6 on the canvas) is
below 4.5:1 on surface-2 and surface-3, and on dark surface-1, so it is for the canvas only. One
exception: the label of a disabled primary, secondary or danger button sits on surface-2, where
`--color-text-quiet` is 4.2 / 4.3:1. WCAG exempts disabled controls, and a loading button takes
tertiary instead, so no enabled control carries it.

Discipline colours (signals only — never large fills):

| Token                  | Dark      | Light     |
| ---------------------- | --------- | --------- |
| `--color-strength`     | `#f2b544` | `#b37515` |
| `--color-running`      | `#46c2f0` | `#0b80b3` |
| `--color-combat`       | `#ff6a4d` | `#d2452a` |
| `--color-hypertrophy`  | `#b28dff` | `#7a4bd6` |
| `--color-conditioning` | `#3fd6b5` | `#0e9b7c` |

v2 shows no discipline colours on its screens: a plain chart (Progress, `v2/14a`) is one series in
`--color-text` (its latest week) and `--chart-muted` (its other weeks), on the canvas.

Status: `--color-positive`, `--color-warning`, `--color-danger` (+ `-subtle`), `--color-info`.
All four are text-safe: ≥ 4.5:1 on canvas, surface-1 and surface-2 in both themes. Dark is
positive `#7fd49a`, warning `#ffb02e`, danger `#ff5a52`, info `#6cb6ff`; light is positive
`#1b7340`, warning `#7a4e00`, danger `#bb2c28`, info `#1b66b3`. Warning is its own token even
though it equals the accent in dark: the design's only warning is amber, and it is always paired
with a text label. A `Badge` draws its status word on the line with no tint, so it uses these tokens directly.

`--color-track` (the unfilled part of a progress line, and a chart's baseline: `#2a2a2e` dark,
`#d4d4ce` light) and `--color-handle` (a sheet's grab handle, 36 × 4: `#3a3a3f` dark, `#c9c9c3`
light) are the two neutrals v2 adds.

## Data visualisation

Charts take their colours from the `--chart-*` tokens, never from the discipline signals above.
Colour is checked by computation, not by eye: `src/lib/ui/charts/palette.test.ts` reads
`tokens.css` and recomputes every check below in both themes on the chart surface
(`palette-check.ts`, ported from the dataviz palette validator: OKLab/OKLCH, Machado 2009
protan/deutan simulation, ΔE as OKLab ×100, WCAG contrast). A palette change that fails it does
not ship. The order and roles live in `src/lib/ui/charts/palette.ts`.

**Series**, in one fixed order for stacks, legends and table twins (`STACK_ORDER`):

| Token                  | Dark      | Light     |
| ---------------------- | --------- | --------- |
| `--chart-strength`     | `#c08600` | `#b37515` |
| `--chart-hypertrophy`  | `#9e79e9` | `#7a4bd6` |
| `--chart-conditioning` | `#00ac8d` | `#0e9b7c` |
| `--chart-combat`       | `#ef5b3f` | `#d2452a` |
| `--chart-running`      | `#0da0cd` | `#0b80b3` |

- Light uses the discipline values. Dark is stepped into the dark lightness band (OKLCH L
  0.48–0.67): the dark signals sit at L 0.71–0.81, too light to read as marks of equal weight.
- Each series: inside the band, chroma ≥ 0.10, ≥ 3:1 on the surface. Each neighbour in the
  order: CVD ΔE ≥ 8 and normal-vision ΔE ≥ 15. Measured: worst neighbour CVD 11.1 dark and 10.3
  light; normal-vision floor 25.6 dark and 28.3 light.
- Colour follows the discipline, never its rank: a chart without some disciplines keeps the
  order and leaves them out. Strength and combat collapse under deuteranopia (ΔE 2.3), so they
  are never neighbours in the order, and every series is labelled in words.
- A series colour is never a status colour (each pair at least ΔE 2 apart; status always carries
  an icon and a word). M1's dark strength is ΔE 2.25 from warning, just above the floor of 2,
  one more reason charts use their own steps.

**Diverging pair**, for a signed difference from a target (actual minus target RPE): cool below,
warm above, a grey with no hue at zero, so on target reads as nothing to see.

| Token                  | Dark      | Light     |
| ---------------------- | --------- | --------- |
| `--chart-diverge-cool` | `#4f78e8` | `#3f74e6` |
| `--chart-diverge-warm` | `#d9507a` | `#c63d6b` |
| `--chart-diverge-mid`  | `#74747a` | `#86867f` |

- The poles: ≥ 3:1, normal-vision ΔE 27.7 light and 26.6 dark, CVD 19.9 and 17.3 (floors 15 and
  8). The midpoint: chroma < 0.02, 3.66:1 light and 3.93:1 dark.
- Each pole is at least ΔE 8 from every status and series colour (closest: light warm against
  danger, 8.6; dark warm against combat, 9.6). The pair never shares a chart with discipline
  series, and a status shown beside it is labelled in words.

**Furniture** (everything that is not data):

| Token              | Dark      | Light     | Use                                                    |
| ------------------ | --------- | --------- | ------------------------------------------------------ |
| `--chart-surface`  | surface-1 | surface-1 | what every chart sits on                               |
| `--chart-muted`    | `#6b6b71` | `#8b8b85` | a context series beside the one in colour (≥ 3:1)      |
| `--chart-grid`     | `#1f1f23` | `#ebebe6` | hairline gridlines                                     |
| `--chart-axis`     | `#2a2a2e` | `#d4d4ce` | axis rules and ticks                                   |
| `--chart-baseline` | `#55555c` | `#a3a39d` | the zero line marks stand on                           |
| `--chart-band`     | `#19191c` | `#f4f4f0` | the fill behind a target range or a highlighted period |

All greys. Grid, axis and baseline stand out in that order and stay below 3:1, so they never read
as data.

**Rules for every chart:**

- **Emphasis before colour.** One series in colour, the rest in `--chart-muted`; past that,
  **small multiples** (one small chart per discipline on a shared scale) before more hues.
- **One axis.** Never a dual axis; two measures of different scale are two charts.
- **Estimated against measured.** Hollow rings for estimated values (e1RM from a set), square
  diamonds for measured ones (a tested max), so the kind never rests on colour.
- **The week in progress** is marked 'so far': a dashed ring on lines, an outlined column on bars,
  labelled in words.
- **Table twins.** Every chart ships its title, a one-sentence summary and a `<details>` table of
  the same numbers, rendered on the server; without JavaScript the plot says 'Chart needs
  JavaScript' and the table still reads.
- **Text never wears a series colour.** Values, labels, legends and tick labels use the text
  tokens; a coloured mark beside them carries identity.
- **Surfaces.** Charts sit on surface-1 (`--chart-surface`: `#151517` dark, `#ffffff` light), never
  surface-2: light conditioning is 2.95:1 on surface-2. v2 draws its charts on the canvas, which is
  decided (v2/14c): a plain chart (`ChartFrame` `plain`, `v2/14a`) has no box and sits on `--color-canvas`.
  The palette checks cover the plain chart's ink and muted columns on the canvas in both themes
  (`palette.test.ts`); the charts still on the surface keep their box until their rows move them.
- **Plain charts** (Instrument v2, `v2/14a`). One series, drawn for the eye with its two ends in
  words under it (`from`, `to`), and its table twin wherever the screen puts it (the frame draws
  the twin only when it is given one). A line is `--color-text` with an
  end dot (10 px, ringed in the canvas); no legend, labels, ticks, markers, target band or reference
  line; a lone point between gaps is a dot, and the week in progress is left to the table. The
  scale is the series' own range. The tooltip names no estimated or measured kind (the How section
  says which figures are estimated; the table keeps it). Bars are `--chart-muted`, the latest
  complete week `--color-text`, the week in progress an outline in `--color-text` with no word on the
  plot; no legend, totals, ticks, plan or target band. Columns are 24 px on a phone and 44 px from
  1024 px, with 3 px rounded ends. A plain chart keeps its tooltip, arrow keys and live region. A
  failed plain chart says 'The numbers are in the table below.' when a table is given (v2/14c).
  A plain line may carry a **guide** (`LineChartData.guide`, `v2/18a`): one value a slot, null
  where it has none, drawn under the trend as a quiet 2 px line in `--chart-muted` (`GrayText` in
  forced colours). It has no mark and no hit band, is not in the tooltip, the live region or the
  table twin (the caller's own twin carries it), a null breaks it and a run of one point draws
  nothing. The plain scale takes its values, so it never leaves the plot. Ignored unless `plain`.
  Live on `/design` → Charts, 'Body weight against its goal'.
- **Motion.** Marks do not animate in. Hover and scrub feedback uses `--duration-fast`, a
  refetch keeps the previous frame at reduced opacity with `aria-busy`, and under
  `prefers-reduced-motion` nothing moves.
- **HTML marks** ([ADR 0016](adr/0016-hand-built-charts.md)). The SVG draws only lines, areas and
  bands: a 0–100 viewBox stretched to the plot box, 2 px `non-scaling-stroke` lines. Every mark
  with a pixel size is an HTML box placed in percent and sized in CSS (`ui/charts/marks.css`), so
  it reads the same at 320 px and at 1440 px: columns at most 24 px wide with a 4 px rounded data
  end, square at the baseline; a 2 px surface gap between stacked parts; 8 px markers with a 2 px
  ring; hit areas at least 24 px; tick labels. Nothing measures the window, and hover rules sit
  inside `(hover: hover) and (pointer: fine)`.
- **Every mark is reachable.** A line chart is one tab stop whose arrow keys move the week, read
  by a polite live region; a bar chart's marks and a row chart's rows (`RowList`, each row a 44 px
  button) take the tab stop in turn (roving), with Home, End and Escape. A tap, hover or focus
  shows the same words as the mark's name, in a tooltip kept inside the plot.
- **Forced colours.** Marks become `CanvasText`; stacked parts alternate 45° and 135° hatches,
  which the legend repeats; sides and statuses stay in words.
- **'So far' everywhere.** The week in progress is never in a total, a mean or a verdict: tiles
  give it as 'This week so far' against the same days of last week, charts as a dashed ring or an
  outlined column, and table twins as a row marked 'so far'.

## Typography

Mona Sans sets all text and every numeral. Hubot Sans sets the one display line on a screen (the
display, title, statement and sheet-title roles below), and never a numeral. There is no mono type
and no uppercase: no `text-transform` appears on the page, except the recovery-code input, which
uppercases what is typed.

| Role                          | Family     | Size / line-height (px)     | Weight           | Tracking |
| ----------------------------- | ---------- | --------------------------- | ---------------- | -------- |
| Display line (hero)           | Hubot Sans | 56 / 60                     | 600              | −0.035em |
| Page title                    | Hubot Sans | 40 / 44                     | 600              | −0.03em  |
| Statement (finding, question) | Hubot Sans | 32 / 38                     | 600              | −0.025em |
| Sheet title                   | Hubot Sans | 26 / 32                     | 600              | −0.02em  |
| Body / paragraph              | Mona Sans  | 17 / 26                     | 400              | 0        |
| Row (list title and value)    | Mona Sans  | 17 / 22                     | 400              | 0        |
| Button label                  | Mona Sans  | 17 / 22                     | 600              | 0        |
| Secondary line / link         | Mona Sans  | 15 / 22                     | 400              | 0        |
| Row label in a table          | Mona Sans  | 15 / 18                     | 400              | 0        |
| Caption                       | Mona Sans  | 13 / 18                     | 400              | 0        |
| Day letter                    | Mona Sans  | 13 / 16                     | 400 (600 today)  | 0        |
| Tab label                     | Mona Sans  | 12 / 16                     | 400 (600 active) | 0        |
| Numeral XL (set, rest clock)  | Mona Sans  | 112 / 104 (clock 112 / 112) | 600              | −0.04em  |
| Numeral L                     | Mona Sans  | 64 / 68                     | 600              | −0.04em  |
| Numeral M                     | Mona Sans  | 56 / 64                     | 500              | −0.035em |
| Numeral pace                  | Mona Sans  | 44 / 56                     | 500              | −0.03em  |
| Unit beside a numeral         | Mona Sans  | 24 / 32                     | 400              | 0        |

Two Mona Sans sizes sit beside the roles: a run segment's name ("Intervals") is 40 / 44, 600,
−0.03em, and plate counts ("25 · 15") are 32 / 38, 600, −0.025em. The sign-in question ("Is this
you?") is Mona Sans too, 56 / 60, 600, −0.035em, and 72 / 76 from 1024 px, as drawn in Paper, not
Hubot; its other states' titles ("Not in this browser", "Wrong address") are the Hubot display
line, 72 / 76 from 1024 px as well.

Numerals that update in place or line up in columns use `.tabular` (`tabular-nums`). Mona Sans is
proportional by default, so `.numeric` (a standalone value) sets `proportional-nums`. Paper cannot
set tabular numerals in these fonts without a slashed zero, so the design shows none.

Scale (`--text-*`, px): 2xs 12 · xs 13 · meta 15 · sm 15 · ui 17 · base 17 · lg 19 · xl 24 · 2xl 26 ·
3xl 32 · 4xl 40 · 5xl 56 · 6xl 64 · 7xl 112 · pace 44. Names are kept across components, so a name
can carry a different size from the one it had: `--text-meta` and `--text-sm` are both 15, and
`--text-ui` and `--text-base` are both 17. Inputs are never below 16 px (prevents iOS zoom).

Line heights: `--leading-none 1`, `--leading-tight 1.1` (40 px titles), `--leading-snug 1.1875`
(32 px statements), `--leading-normal 1.53` (17 px body). Display lines and numerals take their
line height from their role token.

Weights: `--weight-regular 400`, `--weight-medium 500` (numeral M and pace), `--weight-semibold 600`
(every display, title, statement and sheet title; button labels; numerals XL and L; the active tab
and today). `black 800` is unused. `bold 700` stays on a few titles and numerals (`PageHeader`,
`NumberStepper`) until their screen rows move them to 600.

Tracking: `--tracking-hero -0.04em` (numerals XL and L), `--tracking-display-lg -0.035em` (the 56 px
display line and numeral M), `--tracking-display -0.03em` (40 px titles and pace),
`--tracking-statement -0.025em` (32 px statements), `--tracking-tight -0.02em` (26 px sheet titles),
`--tracking-normal 0` everywhere else.

### Role tokens

Each role is one `font` shorthand in `src/lib/ui/styles/tokens.css`, so no screen re-derives a size:

```css
--type-display: var(--weight-semibold) var(--text-5xl) / 1.0714 var(--font-display);
--type-title: var(--weight-semibold) var(--text-4xl) / 1.1 var(--font-display);
--type-statement: var(--weight-semibold) var(--text-3xl) / 1.1875 var(--font-display);
--type-sheet-title: var(--weight-semibold) var(--text-2xl) / 1.2308 var(--font-display);
--type-body: var(--weight-regular) var(--text-base) / 1.5294 var(--font-sans);
--type-row: var(--weight-regular) var(--text-ui) / 1.2941 var(--font-sans);
--type-button: var(--weight-semibold) var(--text-ui) / 1.2941 var(--font-sans);
--type-button-lg: var(--weight-semibold) var(--text-lg) / 1.2632 var(--font-sans);
--type-secondary: var(--weight-regular) var(--text-sm) / 1.4667 var(--font-sans);
--type-caption: var(--weight-regular) var(--text-xs) / 1.3846 var(--font-sans);
--type-tab: var(--weight-regular) var(--text-2xs) / 1.3333 var(--font-sans);
--type-numeral-xl: var(--weight-semibold) var(--text-7xl) / 0.9286 var(--font-numeric);
--type-numeral-l: var(--weight-semibold) var(--text-6xl) / 1.0625 var(--font-numeric);
--type-numeral-m: var(--weight-medium) var(--text-5xl) / 1.1429 var(--font-numeric);
--type-numeral-pace: var(--weight-medium) var(--text-pace) / 1.2727 var(--font-numeric);
--type-unit: var(--weight-regular) var(--text-xl) / 1.3333 var(--font-sans);
```

The `font` shorthand resets `font-variant-numeric`, and it also overrides a class set on the same
element. So set `font-variant-numeric` (or `.tabular`) after `font`, and set the tracking token
from the same role as `letter-spacing`.

### Labels

There is no label style. The small line above a title is a plain secondary line: `.eyebrow`
(`src/lib/ui/styles/base.css`) is the `secondary` role in `--color-text-secondary`, Mona Sans 15 / 22,
weight 400, with no transform and no tracking. v2 screens remove most of these ("no small label
above a heading"). Field labels use the same secondary role; a table's column heads use the
caption role in tertiary.

### Links

There are two kinds, both secondary text with an underline. A link in running text (a sentence
with a link, a `RichText` link, a `Notice`'s line) takes the `.text-link` class
(`src/lib/ui/styles/base.css`): it inherits the line's font and size, its underline is
`--color-text-disabled` 1 px and sits 4 px under the text. `data-strong` makes it the strong link
of a toast's Undo or an error line's Try again: `--color-text`, 600, underlined in its own colour.
A standalone action (Add a goal, Add a passkey, Log something anyway) is `Button variant="link"`
instead: no padding, a 44 px hit area through `::after`, and the same underline. Hover and press
brighten the text and the underline to `--color-text`, on a fine pointer only.

### Fonts: loading strategy

- Self-hosted from `@fontsource-variable/{mona-sans,hubot-sans}` (5.3.0, OFL-1.1, devDependencies).
  Vite emits the woff2 files that `src/lib/ui/styles/fonts.css` references. The latin `wght` files
  are Mona Sans 39.8 KB and Hubot Sans 48.3 KB; their latin-ext files sit behind a `unicode-range`
  and are fetched only when needed. The weight axis is declared as `200 900`.
- Only the **Mona Sans latin** file is preloaded (one file, 39.8 KB): every screen paints its text
  and its numerals in Mona Sans. Hubot Sans swaps in behind its metric-matched fallback. The policy
  is in `src/lib/ui/fonts.ts` and applied in `hooks.server.ts`; the budget is ≤ 2 preloaded files
  (`pnpm budgets`).
- Metric-matched fallbacks: `Mona Sans Fallback` → local Arial/Helvetica (`size-adjust` 105%,
  `ascent-override` 103.8%, `descent-override` 30.5%, `line-gap-override` 0%), and
  `Hubot Sans Fallback` → local Arial/Helvetica (`size-adjust` 102%, `ascent-override` 106.9%,
  `descent-override` 31.4%, `line-gap-override` 0%). They are computed with fontTools at weight 400:
  the average advance over an English sample, and the hhea ascent, descent and line gap. The
  Mona and Hubot faces are not yet re-measured for CLS: re-measure on the audited routes
  (docs/performance.md).

## Space, shape, depth, motion

- **Spacing** (4 px grid): `--space-0-5` 2 · `1` 4 · `1-5` 6 · `2` 8 · `2-5` 10 · `3` 12 · `3-5` 14 ·
  `4` 16 · `4-5` 18 · `5` 20 · `6` 24 · `7` 28 · `8` 32 · `9` 36 · `10` 40 · `11` 44 · `12` 48 ·
  `14` 56 · `16` 64 · `20` 80 px. Page gutter `--gutter` 28 px (`--space-7`), the workout's too
  (strength since v2/10d, the run since v2/13d, the class since v2/13f).
- **Radii:** 2 handle and segments · 14 fields and the desktop composer · 16 buttons and toasts ·
  18 the workout's Done · 20 bubbles and legacy cards (`Surface`/`Card`, until their screen rows) ·
  28 sheets and the phone composer · full avatar, dots and the composer's round control.
  The tokens are `--radius-xs`, `-sm`, `-md`, `-lg`, `-xl`, `-action-lg` and `-full`.
- **Elevation:** flat. `--elevation-1/2/3` and `--glow-accent` are transparent zero shadows
  (`0 0 0 0 transparent`), so components can list them in a longer `box-shadow`. Depth comes from the
  surface tones of sheets, fields and bubbles, and the hairline borders; a legacy card has only its
  hairline; the primary CTA has no glow.
- **Motion:** `--duration-instant 90ms · fast 160 · base 240 · slow 380 · slower 560`;
  `--ease-standard`, `--ease-out`, `--ease-in`, and `--ease-spring` (CSS `linear()` spring) for
  thumbs and indicators. `prefers-reduced-motion` sets durations to 0 and disables shimmer.
- **Glass:** none in use. The coach composer was glass until `v2/19c`: it is now a surface-2 pill
  on an opaque canvas band, and `--color-glass` has no user (the token stays). The tab bar is a
  solid canvas since `v2/03a`. The sheet scrim has none: a blur under its fade is redrawn every frame.
  Write only the standard `backdrop-filter`; Lightning CSS adds `-webkit-backdrop-filter` for the
  Safari build targets.
  (Writing both, standard first, makes the minifier keep only the prefixed one, which Chromium
  ignores.) `pnpm budgets` fails if a
  built rule ships a `-webkit-` property without its standard twin, and e2e asserts the nav's
  computed `backdrop-filter` (`none` on the bar). Judge glass on a device, not on e2e screenshots, which can show
  text through the nav (see docs/testing.md).
- **Layers:** `--z-raised 10 · sticky 50 · nav 100 · overlay 200 · sheet 210 · toast 300`.
- **Safe areas:** `--safe-top/right/bottom/left` from `env(safe-area-inset-*)`;
  `viewport-fit=cover`. Installed on iOS, the status bar is `black-translucent` (white text over
  the dark canvas) and switches to `default` (dark text) when the light theme applies: the inline
  theme script sets it before iOS reads it at launch, and changing the theme updates it for the
  next launch. Not yet verified on a device (no iOS/WebKit available while building M1).

## Layout

- App shell: content column `--content-column` (34 rem on a phone, 40 rem from 640 px) with
  safe-area-aware gutters; fixed **bottom navigation** (Today · Train · Progress · Coach), a
  canvas bar with a hairline above it: 12 px, then the 46 px tabs (`--nav-height`, 58 px), then a
  foot of 12 px or the home indicator's room, whichever is more (`--nav-foot`), and the 1 px
  hairline (71 px with no home indicator, 93 px with a 34 px one); Profile opens from the
  avatar on Today (the rail's foot from 1024 px); detail pages have a back link; a left rail from
  1024 px (Responsive layout → Shell); `aria-current="page"` on the active tab; tabs cross-fade with the
  View Transitions API (the `root` snapshot fades while the named nav stays put).
  Never put a `view-transition-name` on an ancestor of a glass surface: it becomes a backdrop
  root and the blur silently stops working.
- Every app screen fits a 393 × 659 iPhone viewport without sideways scrolling, and nothing
  important sits under fixed chrome at rest (Coach suggestions end above the composer; both
  landing CTAs are above the fold). `e2e/shell.e2e.ts` asserts all three.
- Failure states keep the shell: offline and error screens render inside it
  (`src/routes/ErrorView.svelte`, words in `src/routes/error-copy.ts`): one sentence at the foot
  of the column, at most one action, and on Today the avatar; while offline a screen that still
  works shows one quiet line, 'Offline. Your sets are saved on this device.'
- Large titles (`PageHeader`): eyebrow + 32 px display title, iOS-style.
- Toasts appear at the foot: one line 10 px above the tab bar (and the resume line), at the
  column's foot from 1024 px; sheets rise from the bottom, and open as centred dialogs or
  right-hand panels from 1024 px (Responsive layout → Dialogs & toasts).

## Responsive layout

iPhone-first, and laid out for a desktop window too, never as a stretched phone layout (PRD §7,
§16). `scripts/layout-rules.test.ts` enforces the rules marked **(guard)** on every stylesheet and
on the browser code, naming the file, the line and the fix; `e2e/desktop.ts` holds the helpers
that specs verify the rest with.

### Widths & tokens

- Three widths: **phone** below 640 px (the default every rule starts from), **tablet** 640–1023
  px, **desktop** from 1024 px.
- Media queries use only `(width >= 40rem)`, `(width >= 64rem)`, `(width < 40rem)`,
  `(width < 64rem)` and `(40rem <= width < 64rem)` **(guard)**; `min-width`, `max-width`, other
  values, height and orientation queries fail. They are written out, because custom properties
  cannot be used inside `@media`, and in rem, so a larger default text size moves to the narrower
  layout (WCAG reflow). Lightning CSS rewrites the range syntax to `min-width` for the build
  targets.
- Components adapt to their container with `@container`, not to the window.
- Layout changes only in CSS **(guard)**: SSR paints the final layout, nothing shifts when the page
  hydrates, and no route gains JavaScript for it. `matchMedia` and Svelte's `MediaQuery` ask only
  `prefers-reduced-motion`, `prefers-color-scheme` or `display-mode`; nothing reads `innerWidth`,
  `innerHeight`, `outerWidth`, `outerHeight`, `visualViewport` or `screen.width`/`height`, or
  listens for `resize` (`<svelte:window bind:innerWidth>` and `onresize` included). Allowed:
  `@container`, `@supports`, `prefers-*`, `display-mode`, `forced-colors`, `print` and the CSS
  `resize` property.
- Tokens (`tokens.css`):
  - `--content-max` 34 rem: the phone column.
  - `--content-readable` 40 rem: the readable column from 640 px; 38.5 rem from 1024 px (560 px
    of text inside the 28 px gutters). The workout pages take no width of their own since
    v2/13f (`workout/Shell.svelte`).
  - `--content-wide` 72 rem: a wide screen's content.
  - `--content-list` 20 rem: the list beside its editor on a split screen.
  - `--content-profile` 68 rem, from 1024 px: Profile's split (`data-measure="profile"`), its list
    400 px wide (narrower windows narrow it, to 320 px at least), 56 px, then the open screen
    576 px wide behind a hairline, inside the gutters.
  - `--rail-width` 5.5 rem: the navigation rail from 1024 px.
  - `--column-offset-max`: from 1024 px, the most `<main>` sits right of the rail, 200 px less the
    gutter, so a screen's text starts at most 200 px from the rail.
  - `--column-start`, `--column-width`: in the shell from 1024 px, where `<main>` lies (its left
    edge and its width), for fixed chrome, which has no shell box to measure.
  - `--main-max`: a wide or split screen's column (`layout.css`), on `#main` and on the root; the
    shell places `<main>` and fixed chrome by it, `--content-column` without it.
  - `--content-column`: the shell's column, which screen chrome is centred over: `--content-max`,
    and `--content-readable` from 640 px.
  - `--nav-foot`: the bottom bar's foot, `max(--space-3, --safe-bottom)`: 12 px, or the home
    indicator's room where that is more.
  - `--nav-inset-bottom`: what fixed chrome clears at the bottom: in the shell, the whole bottom
    bar (`--nav-height` + `--nav-foot` + its 1 px hairline), and the home indicator alone from
    1024 px; `0px` outside the shell (set under `:root:has(.app-nav)`).
  - `--nav-inset-left`: what it clears at the left: `0px`, and in the shell the rail and the left
    safe area from 1024 px.
  - `--resume-inset`: the resume line's room while it shows (44 px and the 12 px below it), `0px`
    otherwise; in the shell `--nav-inset-bottom` includes it, so the content and all bottom chrome
    clear the line.

### Content width

A screen declares its width with `data-layout` on its root element:

- **readable**, the default: forms, text, conversations (Coach). The column
  is `--content-readable` from 640 px; the phone column stays `--content-max`.
- **wide**: dashboards and grids, up to `--content-wide`.
- **split**: a list and its editor, `--content-list` beside a readable detail. Profile's screens
  add `data-measure="profile"`: `--content-profile` in all, a 400 px list (320 px at least in a
  narrower window), then a 576 px detail behind a hairline with 56 px inside it.
- Never a single text column wider than `--content-readable`.
- From 1024 px `<main>` is centred right of the rail, at most 200 px from it to the text: a
  readable screen at 1440 px is 560 px of text starting 200 px from the rail, and a wide one is
  centred until the window is wider still.

### Shell

`AppNav` is one `<nav>` at every width, restyled by CSS, so its links, their order and
`aria-current` cannot differ between widths (Profile's avatar link shows only from 1024 px).
`e2e/shell.desktop.e2e.ts` verifies the shell at 1440 × 900 and the widths around it.

- **Below 1024 px** a canvas tab bar, with no blur: the four tabs (Today, Train, Progress, Coach),
  24 px icons and 12 px labels, current in text colour and 600 with no pill, and a hairline above
  it. Profile is not a tab: Today's avatar opens it. On a tablet (640–1023 px) only the column
  widens, from 34 to 40 rem.
- **From 1024 px** a rail on the canvas with a hairline at its right, `--rail-width` (88 px) plus
  the left safe area, and no blur: the four tabs 28 px apart from 40 px down, each as on the tab
  bar (64 × 46, icon above label), with the text lifted for fine pointers, and the avatar at the
  foot, 32 px up. No brand mark. The readable column is 560 px, starting 200 px right of the rail
  (centred in the room when the window is narrower); the rest of the window is empty. Nothing is
  fixed to the bottom edge. A rail rather than a labelled
  sidebar: the labels are short, and it leaves the most width at 1024 px (a sidebar would be CSS
  only).
- **The avatar** (`layout.css`, `.avatar-link`) is Profile's way in: a 32 px `--color-surface-2`
  circle with the `profile` glyph, not an initial (the shell has no layout load for one), and a
  44 px hit area. Current on Profile, it takes a 1.5 px text ring. On Today it sits at the end of
  the date line, and is hidden from 1024 px, where the rail's foot has it.
- **Back links** (`layout.css`, `.back-link`): a detail page's way back is the parent's name after
  a 16 px chevron, 15 px secondary, 44 px tall, with 12 px above it. Each page keeps its own
  desktop behaviour: `SectionScreen` and Profile hide theirs from 1024 px, where the rail is the
  way back.
- **Order.** The nav comes before `<main>`, after the skip link, so on a desktop window Tab goes
  skip link → rail → content, as the eye reads it, and the skip link skips past the rail into
  the content. On an iPhone nothing moves, but VoiceOver reads the tab bar before the content.
- **Content.** `<main>` is `--content-column` wide, centred beside the rail but at most
  `--column-offset-max` from it; a screen that declares `data-layout="wide"` or `"split"` widens
  it to `--content-wide` from 1024 px (`layout.css`, `--main-max`). Screen chrome follows the
  column through the insets, `--content-column` and, from 1024 px, `--column-start`, so no screen
  file needs an edit; outside the shell the insets are `0px`, so a toast on `/design` is centred
  in the window.
- **CSS only**, so no route gains initial JS for the layout. The shell's own stylesheet (`AppShell`
  with `AppNav`) is inlined into every app page while it stays under SvelteKit's
  `inlineStyleThreshold` (4,096 characters, `vite.config.ts`). `scripts/check-budgets.ts` fails
  if it is ever linked instead, so page-agnostic shell rules go in `src/lib/ui/styles/layout.css`.

### Fixed and sticky chrome

Two kinds, and neither is offset by `--nav-height` **(guard)**: only `tokens.css` and the nav
itself read it.

- **Screen chrome** belongs to a whole readable screen (Coach's composer; a section's Save bar
  below 1024 px) or to the app (toasts). It is `position: fixed` at
  `bottom: var(--nav-inset-bottom)`, centred with
  `left: calc(50% + var(--nav-inset-left) / 2)` and `translateX(-50%)`, and at most
  `var(--content-column)` wide. From 1024 px in the shell it starts with the column instead:
  `left: calc(var(--column-start) + var(--column-width) / 2)`, as `<main>` is no longer centred
  once the column is capped. Only readable screens have it at the bottom.
- **Toasts** sit above all of it: `bottom` is `--nav-inset-bottom` plus `--toast-lift` plus
  10 px. A screen with chrome at its foot sets `--toast-lift` on `:root` through `:has()` (the
  composer: 78 px, its 56 px pill, the band's 8 px above it and the 14 px under it). The workout
  keeps its toasts at the top until v2/10.
- **Column chrome** belongs to one column of a wide or split screen (Build's "Start week 1", a
  session's actions; a section's Save is in the column's flow instead). From 1024 px it is `position: sticky` at
  `bottom: var(--nav-inset-bottom)`, the last child of its column, with no left offset and no
  transform, so it takes the column's width and never covers another column. No ancestor up to the
  column sets `overflow`. Below 1024 px the column is the whole content, so it may stay screen
  chrome.
- **The resume line** (`(app)/ResumeBar.svelte`) is one plain row on the canvas, 44 px plus 12
  below, above the tab bar (at the foot of the column beside the rail from 1024 px): changes
  waiting to sync on every screen, a workout in progress until a screen claims it
  (`resume-state.svelte.ts`: Today draws it as its day while a plan shows, v2/06b2; setup and
  Build my program keep the line's). It is screen chrome, fixed on the tab bar's hairline and as
  wide as the column. Its height is `--resume-inset`, so
  the shell's bottom padding and every other bottom chrome rise with it and it covers nothing.
- **The held screen** (`(app)/HeldScreen.svelte`) covers the column, not the window: fixed
  under the nav from `--safe-top` and `--nav-inset-left`, the content column's width inside, so the
  screen being left keeps its layout and scroll underneath.
- Specs check chrome against the element it belongs to, never against `<main>` for a column:
  `expectCentredOver(page, chrome, area)` for screen chrome and
  `expectInColumn(page, chrome, column, others)` for column chrome. A screen that later turns
  from readable to split then keeps its specs green.

### Density

Density comes from columns, not from smaller targets or type: targets stay at least 44 px and the
type scale is the same at every width, because a 1024–1366 px window can be a touch iPad.

### Pointer & hover

- Hover styles live only inside `@media (hover: hover) and (pointer: fine)` **(guard)**: a bare
  `:hover`, `(hover: hover)` alone, `(pointer: coarse)`, `any-hover` and `any-pointer` fail. The
  iPhone has no hover, and a touch laptop or an iPad never gets a hover state that sticks.
- Hover is never the only cue: what it shows is also there on focus or press.
- Every interactive primitive has one: the primary lightens, quiet buttons lift to
  `--color-surface-3`, text buttons and links brighten their text, icon buttons tint, list rows tint to
  `--color-surface-2`, a legacy `Surface` or `Card` tints to `--color-surface-2` (see Components), session cards still strengthen their border, an unselected tab tints to `--color-surface-2`, a pill not yet picked lifts to
  `--color-surface-3`, a choice-list row tints to `--color-surface-2`, a switch that is off
  strengthens its track's border, and a picked day or switch keeps its inverse fill, which
  steps toward the canvas on hover (never amber). Native controls drawn by a
  face (`ChoiceGroup`, `DayPicker`, `Toggle`) cover it, so the whole face shows the pointer cursor
  and takes the click.
- A mouse never drags a sheet: only a finger or a pen swipes it down. Touch targets keep 44 px
  at every width (hit areas reach past a control's 1 px border).

### Keyboard & focus

- The skip link comes first and moves focus to `<main>`.
- Focus order matches reading order and visual order.
- Every interactive element shows a visible `:focus-visible` ring, at least 2 px. Fields draw
  theirs as a 3 px shadow over a transparent 2 px outline, with no border colour change: forced colours (Windows contrast
  themes) drop shadows and draw the outline instead.
- The focus ring stays amber (`--color-accent-ring`). It is the one amber use that is not the
  next thing to do: Paper draws no focus state, so the ring is the design's own choice.
- Escape closes the top dialog only; arrow keys move inside composite controls.
- No keyboard traps, and no shortcuts that take over typing keys.

### Dialogs & toasts

- Below 1024 px a `BottomSheet` rises from the bottom with its handle, and a swipe down closes
  it. The handle is 36 × 4 px with 28 px under it; the title is Hubot 26/32 with 16 px before the
  content; the bottom is the home indicator’s inset plus 10 px, at least 16 px in the footer and
  24 px under a body with no footer, so an iPhone with an inset gets 44 px. The close × is a quiet
  ghost.
- From 1024 px the same `<dialog>` opens centred in the window: `min(100% − 2 gutters, 30rem)`
  (480 px) wide, at most `min(85dvh, 48rem)` tall with its content scrolling inside under the
  title, on `--color-surface-1` with a `--color-border` edge and 28 px corners, over the
  `--color-overlay` backdrop. It has 24 px above the header, 40 px at the sides, 16 px between the
  header and the content, and 24 px under the body, whether the dialog's edge or a footer comes
  next; a footer adds 12 px above its buttons and keeps 40 px under them. It fades in as it rises
  8 px, and has no handle. The focus trap and Escape are the platform's; the backdrop and focus return work as on a phone.
- With `desktop="panel"` it opens instead as a right-hand panel: 31 rem (496 px) wide, the
  window's full height, on the canvas with a hairline at its left, 48 px down and 56 px in, its
  title Hubot 32/38, sliding 24 px in from the right as it fades. The backdrop is clear, so the
  screen stays in view beside it, but it is still a modal dialog: a click beside it closes it.
  `desktop="panel"` is for a sheet used beside the screen (Change, More, the coach's open
  proposal); the dialog for a decision or a pick-one.
- Stacked dialogs (Security's step-up over Remove passkey) stay usable: the top one is on top,
  holds focus, and is the only one Escape closes; focus then returns into the one below. When the
  button that opened a dialog cannot take focus back (it was disabled while it worked), focus
  returns to the dialog underneath.
- A toast is one line 10 px over the tab bar (and the resume line), above any chrome a screen
  keeps at its foot (`--toast-lift`). Below 1024 px it is 52 px tall with 16 px corners and as
  wide as the column, a plain line's words centred; from 1024 px in the shell it is 48 px with
  14 px corners, at the column's text edge 40 px over the window's foot, and as wide as its words.
  One at a time: a new toast takes the place of the one on screen. The × only on a toast that
  stays (`duration: 0`); a tap on its words reaches the screen under it. It rises 16 px into
  place (falls from the top in the workout). Below 1024 px, while a `BottomSheet` is open, it stays
  at the top too and falls from there: the sheet is a top-layer dialog, so the toast sits under its
  scrim, not above it.

### Screens

One line per screen as its desktop layout lands (the auth screens, the main screens, then each
later-pass screen).

- **Auth screens**: sign-in (`/`) and the recovery screens (`/recover`, `/recover/passkey`) are
  Instrument v2's `AuthScreen` (v2/04a, v2/04b). One column with no
  brand, watermark, card or footer; from 1024 px `<main>` is a 480 px column centred in the
  window, text left, the question 72 / 76 with a 420 px lede, and the actions a 260 px group (the
  button filling it, the link centred under it). Tablets keep the phone's column, pinned to the
  thumb zone, at `--content-readable`. The device words swap in CSS at 1024 px (`DeviceWords`:
  "this phone", Face ID; "this computer", Touch ID). CSS only: no route gains initial JS.
  The recovery screens' back link is a 22 px line at 48 px in and 40 px down, its 44 px hit area
  reaching past it, and the column has nothing added under it, so it is centred in the window as
  sign-in's is (v2/25c). Auth and onboarding titles break where Paper's lines end
  (`text-wrap: wrap`), not balanced. The welcome's "Change" ends flush with the name field's edge,
  its line 22 px tall.
  Setup (`/setup`, v2/04c) is the same frame: "Make it yours" with one name field and one button,
  the ten recovery codes in the top layout (the question 40 px under the top, the codes, an empty
  room, then the one button and two quiet links), and the designed 404 for every refused link
  ("This coach has an owner", `setup/+error.svelte`). From 1024 px all of it is the one 480 px
  column, with the lede at 440 px. Leaving with the codes unsaved asks in a `BottomSheet` of two
  `ListRow`s, loaded on intent. No brand, watermark, card or footer.
- **Session** (`/train/session/[key]`): split from 1024 px (v2/08c), readable below it and when
  the load has no week (an older version, a failed read). At a desk the page's measure is 65.5 rem
  (`--main-max`, set by the page): its week at the left in a 440 px column, Train's head without
  the note line or More, then `WeekLines` with the session's line picked (600, text colour; today's
  line drops to 400) and each line a link to its session, busy while it loads; then, 56 px on,
  the session in a 496 px column behind a hairline, 56 px in. There the back link is hidden (the
  rail is the way back), the session's when (15/22) and Change share the top line, the title is a
  statement (32/38) 40 px under it, the rows' sets and load are 72 and 80 px, and Start is 260 px
  wide under the rows. Tab runs the week's arrows and lines, then Change, the rows, the link row
  and Start; when a skip takes Change away the title takes the focus. Below 1024 px the week is
  not drawn and the page is one column. Back ('Week') and Change share the top line; then
  the title (40 / 44), one line (its day, time of day, status, what it is and its length), one
  60 px row per exercise, run part or class metric, and the one action at the column's foot:
  Start in amber on the session's day, Resume in amber, otherwise a quiet Start it today. An
  exercise's row is its name, then its sets (64 px) and load (76 px) right-aligned; a tap opens
  Change on that exercise, read-only once the session can no longer change. A run part's pace and
  zone sit under its value. Change (v2/08a2) is the one menu of the session's edits, shown only
  while the session can change: `ChangeSheet`, a bottom sheet on a phone and the right-hand panel
  from 1024 px; each edit's sheet opens over it as a centred dialog. Every other state says so in
  one sentence (v2/08a4): an older version and a skipped session above the rows, a done or passed
  session and a baseline week's strength session under them. Then one link row (15 px, its chevron
  at the end): 'See the current version', 'See the workout' (a done session, which has no action
  at the foot), or 'What a baseline week is for', a native disclosure whose chevron turns while
  open. A skipped session's title is tertiary, its rows are 'It was' and what it was, and its row
  'See it in Changes' is 60 px in the rows' words. A done session's rows are quiet, each with a
  tick. A failed load is one statement at the column's foot with 'Try again' as the strong text
  link, the tab titled with it; once Try again loads the session, its title takes the focus.
  Move and Skip are plain sheets with one button (v2/08b1): Move's days as a choice list with
  what is on each beside the day and 'Move to Sunday', its reason a step of its own; Skip one
  sentence, one field and a quiet 'Skip it'. Adjust is one stepper and rows, and Swap a plain
  choice (v2/08b2): Adjust steps one field, 'Planned 8 km' under it, the others a tap away as
  rows, and Save says what it saves ('Run 6 km instead'); Swap is titled 'Swap bench press for',
  its alternatives a choice list, then 'Never give me bench press again'. Both take the reason in
  the host's 'Why' step and say a stale version in its 'Your plan changed'.
- **Changes** (History, `/train/history/[[version]]`): split. From 1024 px the changes, with
  'Show older changes' and its Retry at their foot, sit in the list's column, and the change
  picked (`aria-current`), which stays in the URL, opens beside them behind a hairline, 56 px in,
  its title a statement and 'Changed today' with an × in place of the back link; with none
  picked that column is empty (Paper). A change's load carries the list's first page, and pages
  loaded in place are kept while changes are picked. Below 1024 px a change stands alone, as on a
  phone.
- **Baseline callout**: `BaselineCallout` (the steps beside the why), on Today's Build preview
  only, adapts from 35 rem with a container query, above the phone column, so the iPhone is
  unchanged. The session's page says the same in its own disclosure (v2/08a4).
- **Progress** (`/progress`): split, at Profile's measure (v2/14g). From 1024 px, with history,
  the list (the period line, the title, a subline that says what has slipped, the views and Look
  back, and on the home How under them) is the left column, and the home's lead (its subject,
  the sentence, the chart 180 px tall and its last four weeks) or the picked view is the column
  beside it, 56 px in behind a hairline, its row in the list `aria-current`. That column is as tall
  as the list, its parts packed at its top with 8.2's spacing (`align-content: start`), however
  tall the list is with How open. The layout reads the list, so picking a view swaps the column
  alone, and the page's title names the view ("Strength · Progress"). One DOM at every width: below 1024 px a view's
  list, the subline and the recent weeks are not drawn and the title is for a screen reader. The
  home in a state (nothing yet with its sentence 272 px down, the first week, an empty period),
  a failed home and a view without its list are the readable column. The period's sheet is the
  centred 480 px dialog from 1024 px (v2/14d).
- **Reviews** (`/progress/reviews/[[key]]`): split at Profile's measure (`data-layout="split"`,
  `data-measure="profile"`; v2/17b). From 1024 px the list column (the back link to Progress, the
  title, a subline naming the review to read, one list of rows, a note) is 400 px, then 56 px, then
  the review's column behind a hairline (the pane, empty with no key). A weekly review stands in it
  from its title at 48 px: its statement (480 wide), the coach's words, the facts at 520 and the
  foot's link at the start (v2/17c); a block review stands in it the same way (v2/17f, v2/17g: its
  statement, the coach's words, Sessions and the lift with the most sessions, the row to what
  changes while the next block is to decide, or the next block as rows once decided, the block in
  detail, and the foot: Start, 260 wide, 40 under the last row, with Not now centred under it, else
  the link). A part of a review (`?part=`, v2/17d, v2/17f, v2/17g)
  stands in the same pane, its back link at 48 px, with the list beside it. Its
  children are the list and the pane and nothing else. The list is the cycle reviews
  then the weeks, newest first: a written review a row ending in its sessions ('5 of 6'), the one
  to read in semibold with 'Ready', the open one `aria-current`; a review not written (a failed
  write, an older week) a row that writes it when tapped. There is no Create button: reviews write
  themselves. No review yet, and a list that did not load, are one statement at the foot of one
  readable column. Below 1024 px the list and a review are separate screens, opening a review
  focuses its title (the review's top line carries its own way back). A review's sections are
  pages of the week or block in detail (`?part=`, v2/17d, v2/17f); no chart is drawn on any.
- **Exercise detail** (`/progress/exercises/[id]`): wide. From a 44 rem column (a container
  query) the e1RM tile sits beside its context, the e1RM chart beside the rep-max table, and the
  PRs beside the top sets and RPE; the recent sessions fill rows of cards. From 1024 px the period
  picker keeps 24 rem.
- **Coach** (`/coach`): readable, as a conversation should be (Instrument v2, v2/19a). The top line
  is the name (`Coach`, or the conversation's) with History at the right; the greeting and its three
  questions sit at the foot of the column over the composer, one column at every width, and a
  statement replaces them while the coach cannot answer. The composer is screen chrome, centred
  over the column (v2/19c): a 56 px pill on an opaque canvas band, 14 px over the tab bar and 20 px
  in from each side on a phone; from 1024 px the column's 560 px of text, 40 px over the window's
  foot, with 14 px corners. From 1024 px a proposal in the conversation is one 60 px row (its title,
  'Proposal' or where it stands, a chevron) that opens it in the right-hand panel (v2/19g); below,
  the card. Both are in the page, switched in CSS.
- **History** (`/coach/history`, v2/20f): one list under `‹ Coach` (the conversation History was
  opened from, `?from=`) and New chat, titled History: Waiting for you (the proposals waiting, each
  day proposed), Conversations (each its day: Today, Sunday, 2 Nov; 'No conversations yet' with
  none), Past proposals (the newest five, then Show older: Accepted, Not now, Out of date) and
  About your coach (What it knows about you, Usage with today's spend, Archived conversations).
  A group with nothing is left out, labels are `h2` over their first row, and only the About rows
  have a chevron. A waiting proposal is semibold. A row being opened is busy ('Opening…', one quiet
  line for screen readers, no skeleton). Show older is a 60 px quiet row that is its own retry,
  with one red line when it fails. A conversation just archived from its page is one line first
  under Conversations, '{name}, archived' with Undo (page state, no toast). A load that fails is
  one statement as the page's heading, 'Your conversations didn’t load', and Try again. From 1024
  px it is Profile's measure: the list at the left beside an empty pane, which a proposal's page
  (`/coach/proposals/<id>`, v2/20g) takes: the same list (its title an `h2`, the picked row
  `aria-current`) beside the proposal, whose title is the page's one `h1`. The list, the hairline
  and the proposal's content sit where Profile's own page puts them (the tests read `/profile`;
  Paper's 288, 744 and 800 are the readable column's, see `v2/20b` in `known-issues.md`); the top
  line is 48 down and the titles 110. Below 1024 px a proposal is a page of its own and the list is not
  shown.
- **Archived** (`/coach/history/archived`, v2/20e): readable, a page and not a sheet. A back link
  to History, the title (40/44) and a lead ('Kept to read. Open one to bring it back.'), then one
  60 px row a conversation, newest archived first: its name and the day it was archived at the
  end (Today, Sunday, 12 Oct), no chevron and no action on the row. Show older (20 at a time, a
  60 px quiet row that is its own retry, one red line when it fails) hands focus to the first new
  row on the last page. With none, the lead reads 'Nothing archived yet'. A load that fails is
  one statement as the page's heading, 'Your archived conversations didn’t load', and Try again.
  An archived conversation opens read-only: its top line is `‹ Archived` (the name is the page's
  one heading, visually hidden; no History link), and in the composer's place a foot: 'Archived on
  12 Oct. Bring it back to carry on.' over one quiet 60 px button, Bring it back, which returns it
  to History, opens its composer and focuses the field; a failure adds one red line and the button
  reads Try again, keeping focus.
- **What the coach knows** (`/profile/coach`, v2/20b): Profile's split from 1024 px (its list
  beside it, 'What the coach knows' the open row, the back link hidden), one column below. A
  back link (History from History's row, else Profile), the title (40/44, 32/38 at a desk), a
  lead, then one list of 60 px rows, each a record in its own words (17/26 on a phone, 17/22
  at a desk, wrapping anywhere). A row with a place to go is a button with a chevron on a phone
  and, at a desk, where it came from (15/18 tertiary) at its end; it opens one sheet (a 480 px
  dialog from 1024 px) titled with the thing, described by where it came from and what else is
  known, with one row to its source and, for what the coach picked up (a pain report, a decision, a
  proposal turned down), Forget this (v2/20c): the row becomes one line, '{words}, forgotten', with
  Undo (15/22, 44 px), which brings it back. A fact is a plain row. Knowing nothing yet is one statement
  at the column's foot with Goals and Equipment as rows; a load that fails is the shared
  statement, 'What the coach knows didn’t load', and Try again.
- **Usage** (`/coach/usage`, v2/20a): readable. A back link to History, the title, one 56/60
  figure (what the daily cap counts today) over 'today, of a $5.00 daily limit', then four 60 px
  rows (All time, Answers, Usual wait, and Every answer and the details, which has a chevron), a
  13/18 caption saying the figures are estimates, and the unpriced caption when a model has no
  price. With no runs yet the rows give way to one line. **Every answer**
  (`/coach/usage/answers`): a 64 px row a run (60 px without its caption: its time, its model and
  why it stopped under it in 13/18, a lookup's just 'No model call', how it went in a 90 px
  column, its cost in an 84 px one, the time breaking inside its column at 320 px), Show older,
  All time's rows, and 'Every number', a row that opens the rest (its chevron turns, not under
  reduced motion). Show older, on its last page, hands focus to the first new row. A load that
  fails is one statement as the page's heading, 'Your usage didn’t load', and Try again.
- **Security** (`/profile/security`): one list. Passkeys: a row each with when it last signed in,
  opening its sheet (what it is, Rename it, Remove it; the only passkey's says why it has no
  Remove), and an 'Add a passkey' link under them, which asks for the new passkey's name at once
  ('Name this passkey'; closing keeps the server's). Recovery and devices: a row each for Recovery
  codes (how many left, or 'Only 3 left' and 'None left' in the warning colour), Signed-in devices
  (how many, or 'Recovery sign-in' in the warning colour while one is live) and Recent activity.
  Then Sign out, one red row at the foot of a phone's window. From 1024 px Profile's columns, with
  Security open, the values in tertiary and Sign out in flow 32 px under the rows.
- **Recovery codes** (`/profile/security/codes`): the count as the answer, a 112 px numeral with
  'codes left' beside it, and a sentence under it (a red line at three or fewer, saying what to
  do); 'Make new codes' is a row that asks for a passkey first. The new set replaces the count in
  place, once: a title, one line of copy, the codes two lines each (three groups a line, one
  column at every width), 'Copy them' and 'Download them as a file' rows, and one button, 'I’ve
  saved them'. From 1024 px Profile's columns, with Security open.
- **Devices** (`/profile/security/devices`): a 40/44 title and one lede, this device first ('This
  device' in 600, 'Active now', not a link), then each other device as a row with when it was last
  active or 'Recovery sign-in', opening a sheet that says how and when it signed in, with one red
  row, Sign it out; one red row signs out every other device. Its forms post to Security's
  actions. From 1024 px Profile's columns, with Security open.
- **Recent activity** (`/profile/security/activity`): a 40/44 title, then one static row per event,
  where and when as its value, a warning's title in red (no dots). From 1024 px Profile's columns,
  with Security open.
- **You’re back in** (`/profile/security?recovered=1`, once, after a recovery): the whole screen in
  the list's place, with no back link: 'You’re back in' (32/38) and one sentence at the foot of a
  phone's window, then one amber button, 'Review passkeys and devices', which opens the list in
  its place in history, so a reload does not show it again. From 1024 px Profile's columns, with
  Security open, in flow: the button 260 px wide, 40 px under the sentence.
- **Design gallery** (`/design`, outside the shell): from 1024 px up to `--content-wide`, its
  groups in pairs (Color beside Type, Components beside Legacy: cards, Charts beside Workout), each
  about a phone column wide so no specimen stretches; the header and the icon grid span both, with
  larger cells.
- **Error and offline states** (`ErrorView`): inside the shell, at the foot of the readable column
  (48 px over the tab bar; 72 px over the window's foot from 1024 px), the sentence in Hubot 32/38
  (40/44 from 1024 px, in 520 px), 'Nothing here' at 56/60; an error adds one red line above it
  and the reference under its button. 'Needs a connection' and 'the server isn’t answering' offer
  nothing: they open by themselves. Offline at the start URL, Today keeps its title and avatar,
  the quiet line, and the sessions saved on this device or 'Today isn’t saved on this device'
  with 'Log something else'. Outside the shell the same block is centred in the window at
  `--content-readable`.
- **Profile** (`/profile`): one list in groups (You, Training, App, Security), each row with its
  answer: App holds Appearance, What the coach knows (v2/20b), and About this app with its answer, 'All working' or a warning
  ('Data unavailable', 'Check backups'), given on Profile and About only. 'Finish setting up'
  tops the list until onboarding is done, its title 600 with no hairline, 16 px under the owner's
  name on a phone, saying 'Stopped at {step}'. From 1024 px the list up to 400 px wide (44 px
  rows, no chevrons, answers in tertiary, a warning still in its colour) and the open screen
  beside it behind a hairline, `--content-profile` (68 rem) in all, centred right of the rail; on
  Profile itself the open side is About this app, and the owner's name sits above the title.
- **Appearance** (`/profile/appearance`): the theme as a choice list (Dark, Light, Match my
  phone), then this device's weights and distances. A choice applies at once, so no Save. From
  1024 px Profile's columns, with Appearance open.
- **Past goals** (`/profile/goals/past`): the goals achieved or dropped, one row each saying
  'Done' or 'Dropped', each opening its action sheet (Bring it back, Change the details, Delete
  it); Goals' last row leads here. From 1024 px Profile's columns, with Goals open.
- **Profile sections** (`/profile/[section]`): split. A section is its title (40/44; 32/38 from
  1024 px), an optional lede, then its fields and rows; pick-one answers open sheets (`PickRow`),
  short entries open sheets of fields (`SheetRow`), and a section may open sub-screens of its own
  (an injury, a tick list), which take the header's place, with a back link to the section. While
  the editor loads the screen is its title; one that fails says '{Section} didn't load' with Try
  again. From 1024 px `ProfileList` (Profile's whole list, the open one `aria-current`) beside
  the editor, in Profile's columns; Back is hidden. From 1024 px the form is 440 px wide with Save
  260 px wide 40 px under it, not pinned. Below 1024 px: list → editor → Back, and the fixed Save
  bar once the editor has loaded.
- **Onboarding** (`/onboarding/[[step]]`, v2/05a): outside the shell, one question per screen
  (`src/routes/onboarding/questions.ts`; `src/routes/onboarding/[[step]]/Step.svelte`). The header
  holds Back (the global `.back-link`, the chevron) and Finish later, which the review does not
  draw. Thin segments run above the question, one per step that applies and none for the review:
  28 by 3 px at most on a phone, done in `--color-text-tertiary`, the current one in `--color-text`,
  the rest `--color-surface-3`. The title is `--type-title` (Hubot), its lede `--type-body` in
  secondary, and the body is the question's own presentation or, until its sub-row, its Profile
  editor (`src/routes/onboarding/[[step]]/bodies.ts`: Profile's draft and schema either way). The
  first question, Name, sits at the foot of a phone, its room above it: a `TextField`, its label
  hidden, 28 px under the title, then the units in one tertiary `--type-secondary` line ("I’ll use
  kilograms and kilometres") with a `ghost sm` Change at its end, which opens the `BottomSheet`
  "Which units?": one card `ChoiceGroup` of four pairs, where a tap picks both units and closes it
  (saved with the step). The goals are their own lines (v2/05b; the components' Goals
  (onboarding)), and Continue is disabled until one is open. Experience and strength are Profile's
  editors in their `setup` layout (v2/05c; `ExperienceEditor`, `BaselinesEditor`): the add line is
  the list's last, and strength lists the four main lifts, entered or not. A step may ask several
  questions under its one segment (v2/05d): Continue on one that is not the last saves it as it
  stands and shows the next, its title focused, and Back shows the one before. Running and Muay
  Thai are a question each, for a part in play or saved: a `StepperRow` per number, then 'Add a
  recent race' (muted, no chevron), which opens Profile's Recent races (`RacesList`) as a
  sub-screen. Equipment asks Where (a card list, the hints at the rows' ends), then Kit: the whole
  tick list, opened with the gym type's usual kit ticked while nothing is (with no gym type, or No
  gym, nothing ticked and the lede "Tick what you can use."), then 'What you have at home' (the
  same tick list as a sub-screen) and 'Anything else?' (a sheet). The week asks four questions
  (v2/05e): Which days? (the days as a card tick list, Monday first; Continue reads 'Six days,
  continue' and is disabled with none ticked, the days a week being the days ticked); How long is
  a session? (the centre placement on a phone: room above and below the `NumberStepper` `xl`);
  When in the day? (the times as the same tick list, 'It changes week to week' for no fixed time);
  Anything fixed already? (a line per class with its days and time, each opening `ClassScreen` as
  a sub-screen whose back link reads 'Your week'; 'Add a class or fixed session', muted with no
  chevron; 'Tell me something else about your week', a `SheetRow` muted while empty). A second
  tap of a double tap on Back goes back one question only. Injuries is Profile's editor in its
  `setup` layout (v2/05f; `InjuriesEditor`): a row per injury, each opening Profile's injury screen
  as a sub-screen, then 'Add an injury' ('Add another' under one or more), muted with no chevron.
  The exercises are one list under a 60 px lead column (`steps/FavouritesStep.svelte`): each liked
  a line led by 'More', each to swap out one led by 'Less', each with its ×, then 'Add one you
  like' and 'Add one to swap out', which open Profile's search (`ExerciseSearch`) as a sub-screen
  ('Which do you like?', 'Which would you swap out?', its back link 'Favourites'). Body is
  Profile's `BodyEditor` as it is. The review is a line per answer (v2/05g;
  `steps/ReviewList.svelte`, its words `src/lib/ui/profile/summary.ts`): a `ListRow` link each,
  its word in a 96 px `lead` column (112 px from 1024 px) and a chevron, opening the step (or its
  question, `?q=`) and coming back: Goals, Training, Week and Where, then each other step
  answered, then Not told in secondary. What Start coaching needs and is missing is its line's one
  red line ('Add a goal', 'Pick your days'), the lede counts the things left, and the button says
  the first and goes to it. The actions are an
  error line in danger, the one primary Continue at `lg` with no arrow, and the skip link
  (`ghost sm`, on optional steps, injuries excepted; on exercises "Skip, no strong feelings" and
  on body "Skip, plan without it", the whole step; on strength "Skip, week one will find them", the answer
  "I don't know my numbers", shown only with no lift, its lede then "Week one finds your numbers."; on
  Running and Muay Thai "Skip, your first runs will tell me" and "Skip this one", each skipping its
  question alone, its answers back as stored; on Where "Skip, I’ll assume a full gym", the whole
  step, or after Where's Continue the step back as it loaded, saved). On a phone the actions
  stay sticky at the foot over the canvas fade. A body
  loading is empty and busy, the Name body's height held on a phone so its question does not rise;
  an editor that cannot load says "This step didn’t load" with Try again. A return visit to
  `/onboarding` shows the resume line and Pick up there under the welcome's question. From 64 rem the step is a 480 px column (30 rem) centred across
  the window and anchored at its top under the header (a default, see `docs/decisions.md`), with
  no card and no glow: Back and Finish later at the window's corners (48 px in, 40
  px down, each a 22 px line with a 44 px hit area, v2/25c), the segments 2 px tall, Continue 260 px wide under the form. The column is the window's
  height (the bounded desk frame of the v2/05a amendment, which v2/05g keeps): the body takes the
  room that is left and scrolls inside the column, a control's focus ring stays inside it, and the
  actions sit under it, in the window. The page does not scroll at a desk, unless the window is too
  short for the body's 7.5 rem floor and the rest (`docs/known-issues.md`). A body still loading is
  empty and keeps its height, so the actions do not move when the editor arrives.
  Tablets (40 to 64 rem) take the phone's layout in a `--content-readable` column.
- **Train** (`/train`): readable (Instrument v2, v2/07a1). On a phone and from 1024 px alike,
  one column: the week's place and its arrows, its title and what is done, `WeekLines`, the
  week's one line and More. The line opens `WeekNoteSheet` and More opens `MoreSheet` (v2/07a2),
  each a bottom sheet on a phone and the right-hand panel from 1024 px, the week still in view
  beside it; a tool opens over More, a dialog from 1024 px. A state (no plan,
  not planned yet, a free week, a block done, the error) stands at the foot of a phone above the
  tab bar, and at the column's top from 1024 px. Train stays one column with nothing picked at a
  desk; Paper's 11 · Desktop draws today's session at its right, and the session's page puts its
  week beside it instead (v2/08c, Q5).
- **Today** (`/today`): readable (Instrument v2, v2/06b). The date and the avatar on one line
  (the avatar at the rail's foot from 1024 px), the week as seven dots, and at the column's foot
  the day: its title (56/60; 72/76 from 1024 px), when, one sentence from the coach and one Start
  (260 px wide from 1024 px), then one line (a week's review ready, the next session, or a goal)
  or the quiet link to log something. A tapped day shows its session with Open the session and
  Back to today. Rest, done, skipped, before week 1, between blocks and nothing yet are each a day
  of their own; so is a block to review ('Done', its create form as the button, Review the block)
  and, while a plan shows, a workout in progress (Resume here, Continue here from another device,
  its failure the one red line). Couldn't load is one statement with Try again; loading is
  'Getting today'. The setup and Build cards sit under the date until v2/06c, and
  Build my program still spans the wide content (week 1 in the main column with Start week 1 as
  its column chrome, the block timeline beside it). This week is on Progress and the goals and
  schedule in Profile (v2/06a).
- **Workout pages** (`/workout`, `/workout/run`, `/workout/session`; outside the shell): the
  strength workout is focus mode (The workout screen (v2), v2/10d): the top line spans the page,
  and the set, the resting screen or the exercise's state is alone in one column, from 1024 px
  the 390 px one centred both ways under a top line at the window's corners (v2/10e; Desktop
  layout there). A run, from 1024 px, has the header spanning the page in one row, and below it
  the Shell's two columns centred: its segments (`--content-list`, sticky) beside the main column
  (at most `--content-readable`). A session, the start flow and every state screen keep one
  readable column, centred. Below 1024 px one column, a run's logger in the thumb zone. With no
  workout, `/workout` has no header: 'What did you do' sits at
  the foot of the window with its × at the top, the sync word beside it once a change has waited
  (a discard not yet synced), in the readable column from 1024 px.
- **Workout history** (`/progress/workouts/[[id]]`): split. One line a session (its day word, the
  title and the length), grouped by week ('This week', 'Last week') then month, the workouts
  waiting to send first as a group of rows that are not links; Show older is a text row. From
  1024 px the list beside the picked workout's detail on the same route (`aria-current`); with
  none picked, 'Pick a session and it shows here.' Below 1024 px the list and the detail are
  separate screens, and opening one moves focus to the detail's title. Nothing finished, or a
  failed read, is one readable column: a statement at the foot with one button. A past workout is
  its rows, not cards: the title and when-line (a day and its length), one row per exercise (sets
  and heaviest load; it opens its last times as a centred dialog), a run's row per segment, a
  class's rows, one sentence, What happened (a row each for a record, a swap, pain and the plan)
  and the owner's note; every other number is under 'Every set and number' (a run's and class's
  'Every number'), a closed disclosure at the foot. A phone's top line is 'History' back to the
  list; with the list beside it the when-line leads the row and there is no back link.
  A strength session with a performed set ends its top line with Fix (after hydration): 'Fix this
  session', 'Which set?', then the set editor without Delete (`FixSheet`).

### Verification

- Every UI slice is designed and verified at **393 × 659** (the iPhone projects) and at
  **1440 × 900** (`test.use(DESKTOP)` from `e2e/desktop.ts`, or a `*.desktop.e2e.ts` spec), and
  its PR attaches both screenshots.
- A desktop spec checks that nothing scrolls sideways (`expectNoSideScroll`, at `DESKTOP_WIDTHS`
  and at `BELOW_DESKTOP_WIDTH`, 1023 px, where the layout changes), its chrome against the element
  the chrome belongs to, and that a swap moves nothing with
  `expectNoShift(page, { action, boxes })`, never `layoutShiftDuring` alone: WebKit reports no
  layout-shift entries, so `layoutShiftDuring` throws there and `expectNoShift` checks the named
  boxes, with an annotation.
- A screen in the shell checks `<main>` against the rail, never the window, at the width its
  `data-layout` declares, read from the token rather than written as a number:
  `expectMainCentred(page, await tokenPx(page, '--content-readable'))` (or `--content-wide`). It
  expects `<main>` centred right of the rail, or 200 px less the gutter from it where centring
  would put it further.
- `*.desktop.e2e.ts` specs run in the `desktop-chromium` project (1440 × 900), not in the iPhone
  projects; a serial spec's desktop cases use `test.use(DESKTOP)` and run on Chromium and WebKit.
  There is no desktop WebKit project (the owner's desktop browser is Chrome; docs/testing.md).

## Components (`src/lib/ui/components`)

| Component           | Highlights                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Button`            | `primary · secondary · danger · ghost · link`: the one filled button a screen has (disabled and loading go quiet on surface-2); `secondary` and `danger` are quiet surface-2 buttons; `ghost` is a 15 px text button; `link` an underlined text action. `sm · md · lg` 36/48/60 px (hit area always ≥ 44 px), radius 16, leading/trailing icon, `loading` (keeps width, `aria-busy`, disabled) or `busy` (the same, still enabled, so it keeps the focus), `block`, renders `<a>` with `href`; pressed = scale 0.97 + tone.                                                                                                                                                                                                             |
| `IconButton`        | Round. `ghost · filled · accent`, `sm · md · lg` 36/44/60; filled is surface-3, the stepper's ±; `pressed` shows the inverse fill; required `label` (accessible name); `tooltip` captions it with the label on hover and keyboard focus (fine pointers only).                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `Icon`              | Inline SVG set (`src/lib/ui/icons/icons.ts`, 24 px grid, 1.75 px round strokes); decorative unless `label`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `Surface` / `Card`  | Legacy in v2: padding kept; a hairline outline, no fill, tint or shadow; every radius is 20 px; `level` and `tone` are accepted and draw nothing; `interactive`/`href` take the list-row tint (surface-2) on hover and press, with no scale. `Card` adds eyebrow/title/action header (`aria-labelledby`); its title is 17 px semibold.                                                                                                                                                                                                                                                                                                                                                                                                  |
| `NumberStepper`     | One-handed −/+: round 60 px surface-3 controls (`IconButton` lg) around a 64 px Mona numeral, tabular; the label sits left above it at 15 px. Press-and-hold accelerating repeat, tap-to-type (`inputmode=decimal`), `role=spinbutton` with ArrowUp/Down, PageUp/Down, Home/End; `error` replaces `hint` (`aria-invalid`, `role=alert`). The set edit sheet uses it as it is (v2/11g: 60 px controls, no pin). `size="md"`: 52 px ± and a 56 px numeral (40 px under 19 rem); `"xl"`: ± at the ends, a 112 px numeral, unit under it (v2/05e); `hideLabel` for assistive tech only. A focus that types nothing stores nothing, so a value off its step (shown rounded to it) is kept (`number-stepper.ts`).                             |
| `BottomSheet`       | Native `<dialog>` + `showModal()` (focus trap, inert page), Escape/backdrop close, focus returns to opener, then `onclosed`, a far or fast swipe down dismisses, content mounted while open. The title (Hubot 26/32) and the quiet ghost × at every width; on a phone a 36 × 4 handle with 28 px under it and a bottom of the home inset + 10 px. From 1024 px a 480 px dialog (surface-1, 28 px corners, 40 px in), or with `desktop="panel"` a full-height 496 px right panel over a clear backdrop. Fields: surface-3 (`--field-fill`), placeholder, unit secondary (`--field-quiet`). `hideTitle` (v2/10c) keeps the title as the dialog's name only; the × takes no room. A word too wide for the sheet breaks inside it.          |
| `SegmentedControl`  | Legacy in v2: `radiogroup` with roving tabindex and arrow keys; an inverse thumb on a surface-2 track, no outline; `sm` (36 px track) options extend their hit area to 44 px.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `Tabs`              | Legacy in v2: WAI-ARIA tabs (automatic activation, arrows/Home/End), an animated text-coloured indicator (never amber), renders active panel.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `AppNav`            | Primary navigation (real links, preload on tap): four tabs, 24 px icons and 12 px labels, current in text colour and 600 with no pill, on a canvas bar with a hairline; from 1024 px a left rail on the canvas with a hairline at its right and no brand mark, the tabs 28 px apart and the avatar link to Profile at its foot; one `<nav>`, so the links, their order and `aria-current` match at every width (Responsive layout → Shell).                                                                                                                                                                                                                                                                                             |
| `.avatar-link`      | Global (layout.css). `.avatar-link`: Profile's 32 px surface-2 avatar link with a 44 px hit area, current with a 1.5 px text ring. `.back-link`: a detail page's way back, the parent's name after a 16 px chevron, 15 px secondary, 44 px tall (Responsive layout → Shell).                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `Skeleton`          | Shimmer placeholder (static under reduced motion); pair with `aria-busy` on the region.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `EmptyState`        | One sentence (Hubot 26/32; 17 px 600 when `compact`), a 17/26 line on what to do (15/22 compact), at most one action; lined up with the text above it, `align="center"` when alone. No glyph: `icon` and `tone` are deprecated, accepted and not drawn.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `Toaster` + `toast` | Polite live region; `neutral · positive · danger`; optional action, a strong text link (Undo); auto-dismiss. One surface-2 line at a time, a new one taking the place of the one on screen: 10 px over the tab bar and the resume line, plus `--toast-lift`; 52 px, 16 px corners, as wide as the column; from 1024 px in the shell 48 px, 14 px corners, at the column's text edge 40 px over the window's foot, as wide as its words. Only `danger` has a leading alert icon; a 44 px × only on a toast that stays (`duration: 0`).                                                                                                                                                                                                   |
| `PageHeader`        | Eyebrow + large title + trailing slot; a `badge` sits on the eyebrow line, clear of the title.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `BrandMark`         | The performance-gauge mark (also the PWA icon). Sign-in no longer shows it (v2/04a), and no auth screen does (v2/04c): `/design` and the icons only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `Stat`              | Legacy in v2: the one metric tile, with no fill or outline and its padding kept: label, big value + inline unit, optional rating (word + dot), caption. `level 1` on the canvas (26 px value), `level 2` nested in a card (24 px). No value → a dash announced as "No data yet", never a made-up number.                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `Badge`             | Legacy in v2: a status word on its line, with no pill, tint or outline: `neutral` (default; the only tone for "Soon"), `accent` (the next step, sparingly), `positive · warning · danger`; optional icon. Words carry the meaning.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `Chip`              | Legacy in v2: plain secondary label (e.g. a discipline, no outline or pill) with an optional discipline-colour dot; static, not a control.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `ListRow`           | Instrument v2 list row: title, subtitle, an optional trailing `value` in secondary text, then a chevron or a `trailing` snippet. At least 60 px, no fill, a hairline under each row but a list’s last; `danger` draws the title in the danger colour with no chevron, `strong` draws the title in semibold (the stay row of a sheet); `muted` in secondary (a past item). A link (`href`), a button (`onclick`) or a static row (`disabled`); `static` is a status row (no action, no chevron). `valueTone="warning"` draws the value in `--color-warning`, `"muted"` in tertiary ('Choose'). `lead`: a tertiary word in a `--row-lead` column before the title; `''` keeps the column. `icon` and `tone` aren't drawn.                 |
| `ProfileList`       | `src/lib/ui/profile`. Profile's list: the sections in You and Training, then App (Appearance, What the coach knows, About this app) and Security; each a `ListRow` with its answer (`answers.ts`, streamed from the Profile layout's load, `app:profile-answers`; the theme once mounted); the open one `aria-current`. From 1024 px 44 px rows with no chevron, answers in tertiary, the group headings for assistive tech only.                                                                                                                                                                                                                                                                                                       |
| Appearance screen   | `/profile/appearance`. `ChoiceGroup` cards: the theme (Dark, Light, Match my phone, applied when picked, no Save), then this device's weights and distances (`preferences.svelte.ts`). Words in `src/lib/ui/profile/appearance.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| About this app      | `/profile/about`. `AboutList` (`src/lib/ui/profile`): Backups first (m9/52), then Your data ('Connected', or 'Unavailable' as a warning), Speed on your devices (Speed's worst rating, opening Speed), Version and Design system (`/design`); statuses stream, a Skeleton in a row's value until they answer. Environment is cut. Beside Profile's list from 1024 px, and Profile's open side.                                                                                                                                                                                                                                                                                                                                          |
| Speed screen        | `/profile/about/speed`. Three plain questions from the p75 web vitals of the last 7 days (`speed.ts`): Opening the app ('1.2 s, good'; launches of Today when there are any), Answering a tap ('40 ms, good'), Things staying put ('Good'); 'Not measured yet' for one with no samples; under them, 13/18 tertiary, the launches counted ('From 12 launches.'). TTFB and FCP are recorded, not shown.                                                                                                                                                                                                                                                                                                                                   |
| Goals (Profile)     | `GoalsEditor` with `manage`: a lede, rows saying when each goal is for (`goalWhen`), the arrows and handle at their end (kept by the owner; 92 px rows with several goals). A goal opens its action sheet (`GoalActions`, `goalLine` under its title): 'Change the details' (the full form, no Status or Delete), 'I've done it', 'Pause it for now', 'Drop it', 'Delete it', which asks once; a past goal's is 'Bring it back', 'Change the details', 'Delete it'. 'Add a goal' is a link, 'Past goals' a row. Empty: the question, two ways in (onboarding: Goals (onboarding)).                                                                                                                                                      |
| Goals (onboarding)  | `GoalsEditor` without `manage` (v2/05b): no goal yet, 'An event with a date' and 'Something to improve' (values in tertiary); then the goals as lines led by 'First' or 'Then' (a 60 px `lead`) and 'Add another goal' (muted, an empty lead, no chevron), which asks 'What kind of goal?' first. A line opens `GoalActions` `setup`: 'Make it the first goal' (not on the first; a reorder, announced), 'Change the details', 'Delete this goal' (asks once). The form is `GoalSetupSheet`, its kind the way in's: the name, then lines with a 96 px lead (When, Training, Type, Target, Rules, or Training, Improve, Measured by, By when), each a sheet over it.                                                                     |
| Schedule (Profile)  | `ScheduleEditor`: two number fields with suggestions (days a week; session length in minutes), 'When do you usually train?' as a field opening Days and times (a tick list of days, then times as a pick-several row), and 'Classes already in your week' opening Classes, a row per class, each a sub-screen of rows, `ClassScreen` (kind, days, time, how long, how hard, Remove this class; onboarding's week opens it too, v2/05e); saved with Schedule.                                                                                                                                                                                                                                                                            |
| Injuries (Profile)  | `InjuriesEditor`: one row each (where, side; how much it limits you at its end), 'Add an injury' as a link, resolved ones under 'Better now' dimmed, with no answer. Each opens its own sub-screen: Where, Side and How much it limits you as `PickRow`s, what to leave out as one comma-separated field, notes, then 'It's better now' (or 'It's bothering me again') and 'Remove this injury'. Saved with the section's Save. Empty: 'Nothing to work around.' `setup` (onboarding, v2/05f): the link is the list's last line, 'Add an injury', or 'Add another' under one or more (muted, no chevron), and none is just that line.                                                                                                   |
| `EquipmentEditor`   | Profile → Equipment: three rows. Where you train most is a `PickRow` (the catalogue's hints at the answers' ends); 'What's there' and 'What you have at home' each open a tick-list sub-screen (`ChoiceGroup` cards, several), the rows saying '9 things', '1 thing' or 'Nothing' (`kitValue`); no home kit is 'Nothing', with no switch. Then 'Anything else?'. Saved with the section's Save. Onboarding asks it as a step of its own (v2/05d): Where, a card list with the hints at the rows' ends, then Kit, the whole tick list (the gym type's usual kit ticked while nothing is), the home kit as a sub-screen and 'Anything else?' as a sheet.                                                                                  |
| `BaselinesEditor`   | Profile → Strength: a `SheetRow` per lift with its value ('102.5 kg × 5', 'About 150 kg', '140 kg'; 'Choose' until it has one), opening the lift's sheet: the set (weight, reps, RPE, the estimate as a sentence) or the 1RM, when, how you know (all four sources) and 'Remove this lift'. 'Add a lift' is a link to a pick-one sheet that adds the lift and opens its sheet. 'I don't know my numbers' turns the section into one statement. `setup` (onboarding, v2/05c): the four `MAIN_LIFTS` as rows ('Add' until entered; a tap adds one, one it added left blank goes again, a saved one stays), other lifts, then 'Add another lift' (muted, no chevron); no 'I don't know' row: the step's skip link.                         |
| `ExperienceEditor`  | Profile → Experience: a `SheetRow` per discipline with its level ('Choose' until it has one), opening a sheet that holds the level (its hint at the row's end), years and sessions a week as fields, and Remove. 'Add something else you train' is a link to a pick-one sheet ('What else do you train?') that adds the discipline and opens its sheet. `setup` (onboarding, v2/05c): the link is the list's last line, 'Add something else' (muted, no chevron).                                                                                                                                                                                                                                                                       |
| Running, Muay Thai  | `SpecificsEditor`, Profile → Running and Muay Thai: the groups Running, Heart rate and Muay Thai, each figure a row with its answer in words ('24 km in 3 runs', '5:45 a km', '188 bpm') opening a short sheet of fields; 'Add running' or 'Add Muay Thai' as a link for a part not shown. Recent races (`RacesList`) is a sub-screen of race rows, even with one race, each race a sheet (Your time, When, its distance, 'Remove this race'), then 'Add a race', which opens the new race's sheet. Saved with the section's Save. Onboarding asks it as a step of its own (v2/05d): Running and Muay Thai a question each, a `StepperRow` per number, then Recent races.                                                               |
| Exercises (Profile) | `ExercisesEditor`: two plain lists, 'You like' and 'You’d rather swap out', each exercise a row with a remove ×, then 'Add one…' as a link, which opens a sub-screen asking the question (32/38) over `ExerciseSearch`: a search of the exercise library (`/api/exercises`, the device's 16 suggestions when it can't load), eight results at most, those already in a list marked Added, and 'Add “…” as you wrote it' for the owner's own words. Stored as words, 30 a list. Saved with the section's Save. Onboarding asks them as its own lines (v2/05f, `FavouritesStep`): 'More' and 'Less' leads, each with its ×, the add lines last, the search a sub-screen.                                                                  |
| `Section`           | Legacy in v2: titled group on a screen ("This week", "Tools"): one heading style and spacing everywhere, `aria-labelledby` wired.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `training/*`        | `PlateCalculator` (code-split sheet body, Paper 'Plates per side': the 52 px stepper, the plates as one line with its caption and a note when short, then Bar and Units as `PickRow`s and Bar and plates as a row opening its sheet; its kg/lb choice is local and never changes the app-wide preference; from a set row it opens at that set's weight and unit), `PlateInventory` (the 'Bar and plates' sheet: Bar weight a `SheetRow`, each plate a `PickRow`: None, its pairs or Any).                                                                                                                                                                                                                                               |
| `WeekStrip`         | `src/lib/ui/program`, like the next two. Seven days Monday first in a radiogroup (roving tabindex, arrows, Home/End), each ≥ 44 px at 393 px; a dot per session (a ring if skipped), counted in its name; the server's today ringed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `SessionCard`       | A session: discipline dot, title, 'Strength · 60 min · Hard · Evening'; Skipped, Moved from Mon, Done and Baseline as worded badges; with `href` one link named by its title; `pending` sets `aria-busy` and sweeps a progress line.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `PrescriptionLines` | describe.ts's words as a list: '3 × 5 @ RPE 7', the load only when describe could compute one, its basis, rest and tempo, the baseline instruction; run steps with each segment's pace and effort. It never computes a number.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `WeekLines`         | `src/lib/ui/program`. A week as 60 px lines (week-lines.ts's words): the day, the title, then a tick, 'Skipped' or the length; past lines quiet, today's 'Today' in 600; a day off one 'Rest' line; a day's second session leaves its day blank. With `href` each session's line links to its page, busy while it loads; with `current` (a session's lineage, on its page at a desk) that line is `aria-current` and in 600 and the text colour, and today's drops to 400. Read-only weeks and off-plan workouts link nowhere.                                                                                                                                                                                                          |
| `BlockTimeline`     | The plan on a rail (timeline.ts's words): each block's name, phase, dates and length, then its weeks; 'This week', an 'Event' under its week, outline weeks 'Not planned yet' and never links; with `weekHref`, planned weeks are links.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| The plan            | `/train/plan` (v2/07b), from More: the program's title, its length and last day, then one 60 px line per phase with its weeks, the done ones ticked and quiet, the current one in 600 with ', now'; no phase is a link. End this plan, a quiet line at the foot, asks first (`EndPlanSheet`). A readable screen.                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Changes             | `/train/history` (v2/07b), History in v2: one 60 px line per change with its day ('Today', '12 Nov'), version 1 'Plan created', and Show older changes; a change as Who and Why rows (Was and Now are not stored); the week as it was before it (`?week`, version n − 1's) as `WeekLines`, named ('Base · Week 1 · before this change'), or 'Not planned before this change' when version n − 1 had no week there. From 1024 px the change opens beside the list behind a hairline, with an ×.                                                                                                                                                                                                                                          |
| `MoreSheet`         | Train's More, 'Plan and tools' (Paper, 4 · Train "More"), code-split and fetched on intent: `ListRow`s for the plan, what has changed, the plates, a rest timer and logging off the plan, then adding a session and Start date when they apply. Each tool opens over it and hands the focus back to its row; a tool that fails to load says so under its row, with Retry. From 1024 px the right-hand panel, each tool a dialog over it.                                                                                                                                                                                                                                                                                                |
| `ChangeSheet`       | Change, the session's one menu (v2/08a2, Paper 4 · Train "Change a day" and "Changing a strength day"), code-split, fetched on intent from the session's Change or an exercise's row: `ListRow`s for Move it to another day, Make it shorter or easier (a run or a class), Change one exercise (a strength session, then a 'Which exercise?' list) and Skip it this week, 'Not sure? Ask the coach what to do.' under them. An exercise's step has its summary, its detail lines, Change the weight, sets or reps and Swap it for another lift. Each edit opens over it. Focus returns to the row that asked. It closes when its session stops changing; a locked one opens its exercises read-only. From 1024 px the right-hand panel. |
| `RestTimerSheet`    | Train's rest timer, code-split: 'Rest for', four rows with their lengths, one tap starting one; once started the class as the title, the 112 px time, Add 30 seconds, Pause, Start over and Done resting; closed, one quiet line on Train ('Resting 2:14') that opens it again.                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `WeekNoteSheet`     | What the week's one line opens, titled by it, code-split: the week's kind, its heads-ups with their why, a review's changes, week 1's brief, a re-plan and why each day holds its session, each headed when there are two or more, then Ask the coach about it. The right-hand panel from 1024 px. With nothing to open the line stays plain.                                                                                                                                                                                                                                                                                                                                                                                           |
| Bridge week         | A late start's unplanned weeks between blocks: Train's 'Free week' statement with the next block's start (no rest days), the week's workouts as lines that link nowhere; History's 'Unplanned week · between blocks' statement in a week as it was; the whole plan's 'Between blocks · 3 weeks' line; Today's 'Free week' day with Log something; a hatched `BlockTimeline` block (`/design`).                                                                                                                                                                                                                                                                                                                                          |
| Run zones           | On the session screen a run part's effort is its heart-rate zone in bpm, 'Zone 2 · 134–148 bpm', from the owner's max or threshold heart rate, resting refining max (Profile → Running & Muay Thai → Heart rate), and 'Zone 2' with none told; then its RPE. It is the second line of the part's row, under its value, after its pace (v2/08a3).                                                                                                                                                                                                                                                                                                                                                                                        |
| `BaselineCallout`   | Week 1's brief on Today's Build preview only ('What week 1 is for'), on a `Surface` (its accent tone no longer tints): why it sets the loads ahead, how to work up to the target RPE, and what to record. The session's page says it in a disclosure under its rows instead (v2/08a4).                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `EditSheetHost`     | Every edit's sheet, over `ChangeSheet` (which imports it), holding its own `BottomSheet` (v2/08b1, v2/08b2): titled by the edit ('Move the run to', 'Swap bench press for', or Adjust's own `title()`, 'How far instead'); 'Getting it ready…' while the edit loads, 'Couldn’t load this editor' with Try again. Its footer's one button is the sheet's (`action()`: 'Move to Sunday', 'Save 75 kg', a quiet 'Skip it'), busy and disabled while posting; under it, 'Add a reason' (Move, Adjust, Swap) opens a 'Why' step with one field, the sheet kept beneath. A 409 is 'Your plan changed' and Load the latest (a failed reload is the error view). Focus goes back to the trigger; once saved, a toast, and the menu closes.      |
| `MoveSheet`         | Inside the host, titled 'Move the run to' (v2/08b1): the days left in the week as a `ChoiceGroup` card list, each weekday with its hint `beside` it ('with Upper body', 'a rest day', then a move's clash and 'Clears this week’s clash'). Picking a day says what the check found in one sentence under the days (each warning a list item, then the reason for the day's heads-up); a refused or offline save is one red line. With none left: 'No day left this week', one sentence and Skip it this week.                                                                                                                                                                                                                           |
| `SwapSheet`         | Inside the host, titled 'Swap bench press for' (v2/08b2): 'Each does the same job. Best fit first.', the alternatives as a `ChoiceGroup` card list, each with why it fits, then 'Never give me bench press again', a `Toggle` explained only once on (saved in Profile → Exercises, swapped in every session from today). Its button reads 'Swap for dumbbell bench press'. While they stream, one line; a failed read, one red line and Try again. Nothing fits: titled 'Nothing fits', one sentence with why, then Update your equipment (Profile); no button.                                                                                                                                                                        |
| `AdjustSheet`       | Inside the host (v2/08b2): one `NumberStepper` (`md`, its label hidden) with 'Planned 8 km' under it, and each other field as a 60 px row with its value, a hairline above each; a tapped row becomes the stepper, its input focused, its steps and half-typed number kept; steps hold the planner's values. Strength opens on Weight (else Sets), titled by the exercise; a run on Distance (else Time, else Repeats) and a class on Length, titled by the question ('How far instead'). Several prescriptions or segments are picked first as cards. Save says what it saves ('Save 75 kg', 'Run 6 km instead', 'Save changes'); a value out of range becomes the stepper with its error, and nothing posts.                          |
| `SkipSheet`         | Titled 'Skip Saturday’s run' (v2/08b1): one sentence on what skipping does, then 'Why, if you want to say', one optional field; the footer's 'Skip it' is quiet (secondary), with no Add a reason. Skipped, the session says so in one sentence above its rows, with 'See it in Changes'; Train's line says Skipped.                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `TextField`         | Labelled single-line input, label above (never placeholder-as-label). Instrument v2: 56 px, 14 px corners, surface-2, no border; 17 px text, so iOS never zooms. `mono` for codes, `type="date"`, "Optional". The hint or error is wired with `aria-describedby`; the error replaces the hint and is one red line under the field, never a red border. Disabled is disabled text (`--color-text-disabled`), not faded. `hideLabel` keeps the label for assistive tech only, where the screen's question says it (the exercise search). `icon`: a leading 18 px glyph, tertiary, 18 px in (the text starts at 48): the search field.                                                                                                     |
| `NumberField`       | A number that may stay blank (`null`, never 0): a 56 px v2 field, the unit in tertiary inside it and in its description; decimal or numeric keypad, `enterkeyhint`, digits and one decimal point only, "Optional" marker. For values people nudge: `NumberStepper`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `TextArea`          | Multi-line notes: label above; 14 px corners, surface-2, 17/26 text (no iOS zoom); grows with its content (`field-sizing`; `rows` and a resize handle where unsupported), `maxlength`, hint or error wired with `aria-describedby`, "Optional" marker, `hideLabel` (label read, not drawn: a sheet's title says what it is).                                                                                                                                                                                                                                                                                                                                                                                                            |
| `ChoiceGroup`       | One (radio) or several (checkbox) from a short list. `pill` (default): a quiet surface-2 pill, a picked one the inverse fill, never amber. `card` is the v2 choice list: 60 px rows, a hairline between them (none under the last), the picked row in 600 with a check; the hint sits under the label, at the row's end with `hintPlacement="end"` for a short one, or `beside` a short label (Move's days: a fixed 100 px label column, which 'Wednesday' fits in 600, the hint in 15/18 secondary after it, 108 px in where Paper has 96, under it in a list under 18.5 rem). Native inputs in a `fieldset` (Tab, arrows, Space), ≥ 44 px, a discipline dot, errors as one red line.                                                  |
| `PickRow`           | A pick-one or pick-several question as a `ListRow` with its answer ('Choose' in tertiary until there is one); tapping opens a `BottomSheet` titled with the question and a `ChoiceGroup` card list; a pick closes it. An error is one red line under the row, which is `aria-invalid`. Inside a sheet its sheet opens over that one (the plate calculator's Bar).                                                                                                                                                                                                                                                                                                                                                                       |
| `SheetRow`          | A row that opens a short sheet of fields bound to the caller's draft, with no Done; the row shows the answer in words or 'Add'. A field's error is one red line under the row too, which is `aria-invalid`, so a refused save focuses it. `muted` draws the title in secondary (onboarding's 'Tell me something else about your week' while empty).                                                                                                                                                                                                                                                                                                                                                                                     |
| `StepperRow`        | A number asked as a row (onboarding, v2/05d): the label and the answer ('24 km', '5:45 a km', 'None'), 'Add' in tertiary until told, no chevron; tapping opens a `BottomSheet` titled with the question ('How far in a week?') holding a `NumberStepper` (lg, its label for assistive tech), 'Use 24 km' and a ghost 'I don't know' that clears it (`canClear={false}` leaves it out: a rest length always has a value, v2/11c). An empty row's stepper starts at a suggestion stored only by Use; a number being typed counts once it reads. An error is one red line under the row, which is `aria-invalid`.                                                                                                                          |
| `DayPicker`         | Monday-first row of seven round toggles: an unpicked day is a surface-2 disc, a picked one the inverse fill (never amber) and ticked. Native checkboxes named with the full day, value always in week order, hit areas reaching into the gaps so each stays ≥ 44 × 44 px inside a padded card at 393 px; an error draws the danger border.                                                                                                                                                                                                                                                                                                                                                                                              |
| `Toggle`            | On/off row: a native checkbox with `role="switch"` covering the whole row (the hit area, ≥ 44 px), the title as its name and the description as `aria-describedby`; Space flips it. On is the inverse fill, never amber; the thumb's side says on or off.                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `SwitchRow`         | An on/off setting as a row (v2/11c, Paper A10 'Rest and sounds'): the label and 'On' (secondary) or 'Off' (tertiary) at its end, no chevron and no box. A `button` with `role="switch"` and `aria-checked`, its name the label (the drawn On or Off is `aria-hidden`); Enter and Space flip it. 60 px with a hairline under each row but its container's last, the surface-2 tint and the amber ring, as `MenuRow`. `Toggle` stays where a description helps.                                                                                                                                                                                                                                                                           |
| `TagInput`          | Short free-text list: Add or Return adds the trimmed text, a repeat in any case is refused, `maxlength` and `max` hold; its field is a v2 field; removable quiet surface-2 pills (44 px remove buttons), one-tap suggestions, every change and refusal announced politely.                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `Notice`            | Inline line: `danger` is one red line (`role="alert"`); `positive`, `warning`, `neutral` plain words (`role="status"`). No box, no glyph (`icon` deprecated).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `ChartFrame`        | `ui/charts`. A chart's `<figure>`: title, context and summary server-rendered; the plot box reserved with a hairline grid; the body from a `CHART_BODIES` loader after hydration; a failed chunk: `Notice` and Retry; no JS: 'Chart needs JavaScript'; an `availability` slot. `plain` (v2/14a): on the canvas with no box or grid, its title and summary visually hidden, `from` and `to` as the ends in words, the table twin only when given (`table` is optional). Progress draws `PlainChart`, this mode on its own.                                                                                                                                                                                                               |
| `ChartTable`        | `ui/charts`. The table twin: `<details>` 'Show as table' (≥ 44 px; `label` names it otherwise), a keyboard-scrollable table with scoped headers, units, every value ('No data' when missing), the week in progress marked 'so far'.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `LineChart`         | `ui/charts/bodies`, `CHART_BODIES.line`. Up to 4 series: 2 px lines with gaps, legend from 2, end labels with leaders (numbers < 18rem); 8 px end dot, hollow ring (estimated), diamond (measured), dashed ring 'so far'; crosshair and tooltip by pointer, touch or ←/→/Home/End. `plain` (v2/14a): one series in ink, its 10 px end dot and nothing else; `guide` (v2/18a) adds a quiet 2 px line under it.                                                                                                                                                                                                                                                                                                                           |
| `BarChart`          | `ui/charts/bodies`, `CHART_BODIES.bar`. Columns ≤ 24 px, rounded data end; stacks in `STACK_ORDER`, 2 px gaps, rect keys, totals that fit; dashed plan outline, target band, outlined 'so far' week; each mark a button, tooltip by hover, tap or arrows; forced colours: hatches. `plain` (v2/14a, 14c): one series, muted columns with the latest complete week in ink, 3 px ends, 44 px from 1024 px, nothing around them but the outline of the week in progress (its word 'so far' is in the tooltip and the table twin, not on the plot).                                                                                                                                                                                         |
| `RangeBars`         | `ui/charts/bodies`, `CHART_BODIES.range`. A horizontal bar a group in one hue, largest first (ties by name); range bracket (open past the axis), plan tick; status as icon and words (Below, Within, Above range); each row a ≥ 44 px button, tooltip by tap, hover or arrows.                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `DivergingBars`     | `ui/charts/bodies`, `CHART_BODIES.diverging`. Actual − target RPE a row, bars from a centred zero: `--chart-diverge-cool` below, `-warm` above, `-mid` within ±0.5; signed value and Easier, On target or Harder in words; rows and tooltips as `RangeBars`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `TrendTile`         | `ui/analytics`. A metric at a glance: label, value + unit, kind `Badge`, delta in words + icon toned by direction × good (normal variation neutral), the so-far line, a server-computed sparkline (one 2 px polyline), verdict; read as one sentence; `Stat`’s no-data contract.                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `VerdictBadge`      | `ui/analytics`. Real improvement, Real decline, Normal variation or Not enough data yet · 2 of 6 weeks, in words + icon, with ‘over the last 12 weeks’ when the window is not the period’s; sentence case, wraps.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `MetricContext`     | `ui/analytics`. One line: the period, its comparison, the trend window when it differs, what counts as good; then a `<details>` (≥ 44 px) with the method and any caveat.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `PeriodPicker`      | `ui/analytics`. Five real links to `?period=` (4w … All, named in full), `aria-current`, each a history entry, `data-sveltekit-reset="false"`, ≥ 44 px at 320 px; another period loading dims the content, `aria-busy` and inert, no skeleton.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

v2 has no cards, chips, segmented controls or stat tiles: they are flattened and each screen row removes them; new work uses list rows, choice lists and sheets.

A `ChoiceGroup` records a choice; it is never an "add" action (arrow keys check every radio they
pass, so a radio that adds a row adds one per keypress). An optional single choice offers an
explicit option such as "Not set" or "Any" that the caller maps to `null`: there are no clearable
radios.

Screens compose these primitives instead of styling their own tiles, pills, rows or section
headings, so the same pattern cannot drift between screens (PRD §16). `/design` shows every
primitive (the Inputs, Data and Feedback groups load when their tab opens), and the Plan tab the
program components on a fixture week, their pending and status states included, and Train's
`WeekLines` on Paper's week. Its Workout section
shows every `src/lib/ui/workout` component in each state (loaded when it opens), with the set
screen in every kind of set (barbell, first set, bodyweight, added, assisted, timed, distance,
warm-up, no weight, an extra set, not saved), a timed set's Start holding it and the hold's clock
alone (v2/10f), the resting screen running, paused and over, and buttons that open the set's
sheets (v2/10d).

Every screen outside the shell uses `src/routes/AuthScreen.svelte`, Instrument v2's frame (v2/04a
to v2/04c): one question per screen, an empty room above it, the title and its lede, then one 60 px
button and at most one quiet link, in the thumb zone; an error is the lede turned into one red line
(`role="alert"`), never a box (Responsive layout → Screens). Sign-in (`/`) is the first of them.
Its words, and the recovery and setup words (v2/04b, v2/04c), live in `src/routes/auth-words.ts`.
The recovery screens (v2/04b) add a back link row above the room and, on a desk, the back link at
the window's top left. Setup (v2/04c) adds the codes' top layout and the 440 px lede; the 404 page
is `src/routes/setup/+error.svelte`. The pending-changes sheet (`SignOutPendingSheet`, on Security
and the recovery screen) is two `ListRow`s: the stay row `strong`, the delete row `danger`, in
Paper's Security words on both ('Sign out and lose 3 changes?', 'Sign out and delete them';
`src/lib/ui/sign-out-words.ts`, v2/23d). The leave sheet for unsaved codes
(`src/routes/setup/LeaveCodesSheet.svelte`) has the same two rows.

Security (`/profile/security`) and its Recovery codes, Devices and Recent activity open in
Profile's frame, as `ListRow`s with no `Surface`. A passkey or a device opens a `BottomSheet` whose
actions are rows (a red row for the one that removes or signs out); a passkey's sheet closes as
Rename or Remove opens, and once that one closes the focus lands on the passkey's row (or on Add a
passkey, when it was removed). A passkey just added opens 'Name this passkey' at once, and the
focus goes back to Add a passkey. The step-up 'Confirm it’s you' opens over the sheet the server
refused, and outcomes are toasts. The codes screen's new set is shown in place, not in a sheet.
After a recovery, 'You’re back in' takes the list's place once (Responsive layout → Screens).

## The workout screen (v2)

The screen used mid-set, sweaty and one-handed (PRD §7–§8). Every rule here holds on the strength
workout (`/workout`), the run (`/workout/run`, focus mode since v2/13d) and the class
(`/workout/session`, since v2/13f), and is audited on `/design` → Workout, one state at a time.
No workout page has a header any more: all three are focus mode.

- **Focus mode** (v2/10d). The workout lives outside the shell: no tab bar, no rail and no header.
  The top line (`TopLine`) has the × at the left, the workout menu's trigger until `v2/11`'s
  Leaving, and the sync word, a dot and the plain clock at the right; the workout's title is the page's
  heading for assistive tech only. Each place is kept while its piece loads, so the line never
  moves.
- **Safe areas.** No shell applies them here, so the workout does: the top line `--safe-top` and
  the side insets; each screen pads its own foot above the home indicator.
- **The set is the screen** (`SetScreen`). What to lift now in 112 px numerals, anchored at the
  foot: the label line ('Back squat · set 2 of 4', the exercise's options), the dashes (Sets so
  far), the XL and M numerals (each opens Changing a number on its field), the hint (last time
  opens the exercise's history), Done and one link, 'Something went differently' (What
  happened?). The room above grows, so the numerals and Done keep their place from set to set
  and from one exercise to the next. Each control's tap area is its own box, at least 44 px, and
  none overlaps another: the label line's box reaches 9 px over and under its line and the dashes'
  begins where it ends, and a numeral's glyphs (taller than their line) take no tap. A set this
  device could not save keeps the screen with its own values, one red line and Try again, which
  alone writes it.
- **One Done.** Done is the screen's one filled button: 72 px, radius 18, the full column. It logs
  the set as shown; every other change goes through a sheet first (N1, N2, M1, M2). A weight or
  reps not given yet (drawn as a dash) are asked for in N1, never logged as 0. Tapped before its
  handlers load, it is kept and busy, and the set logs once as they arrive; the iPhone's haptic is
  in the tap either way.
- **A timed set is held** (`HoldClock`, v2/10f). Its Done reads Start; held, the set's block is
  the hold (the label line, the time counting up from 0:00 over a bar filling to the set's time,
  'of 0:45'), the filled button reads Stop and logs the whole seconds held, and the link stays.
  At the time, a pulse and the tone as the settings allow and a polite 'Time'; the count goes on,
  and from an hour (h:mm:ss) the time is the numeral L's 64 px, smaller in a narrower block, in
  the XL's line. Start moves the focus to Stop in its place; a Stop within half a second of Start
  is a double tap's second tap and is ignored. The tab keeps the hold, so a reload resumes it.
- **Resting** (`RestScreen`, v2/10b) is the whole screen: the time, the effort after the set, the
  Next row and Start next set, in Done's band at the foot. The effort is asked after the set,
  never before it.
- **Between exercises.** Done on an exercise's last set moves the workout on by itself after its
  rest, and a polite status says where it went, the new screen's set ('Next: Romanian deadlift, 8
  reps at RPE 7'); inside a superset a set of A1 announces A2. After an extra set, which never
  moves on by itself, Start next set goes to the exercise its rest names. An exercise reached
  again with no set at hand keeps the set screen's shape (v2/10g): its name line (its options
  while it has not ended), its dashes, 'All 4 sets done', or 'Skipped' or 'Stopped' over '2 of 4
  sets done.', then Start next (Finish when nothing is left) and Add a set.
- **The last set and the finish** (`FinishScreen`, v2/10g). After the workout's last planned set
  the screen says 'That was the last set' over its count, with Finish in Done's place and 'Add an
  exercise'. Finish opens Done in the same column: 'Done' at the display size, the title and the
  minutes (a button to the Duration sheet, 'Use 55 min'), a sentence (the planned working sets
  Finish leaves open, as the Sets fact counts them, or a new best's), three facts as rows (Sets,
  the new best or Heaviest, Average effort), Finish and 'Add a note'. The top line's × becomes
  '‹ Workout', which goes back, as Escape does. Finished keeps the heading, the facts and the
  filled button's place and says where the workout is: synced, with 'See it in history'; saved on
  this device and why it waits; or one red line ('…couldn’t save the finish.', or '…a change.'
  for another change refused) and Try again. Until this device's write answers the line says
  nothing. The line keeps the room of its tallest words, so nothing moves as the sync confirms,
  and the heading takes the focus on each, and again once Try again lands.
- **Before you start** (`BeforeStart`, v2/10h). A planned strength session's link
  (`/workout?start=`) opens the whole session, read once, before anything is written: Back ('‹
  Today', or back where the owner came from in the app) and Change (the session's page) on the top
  line, the title at 40 px, one line under it ('Five exercises · about 60 min'), one 60 px row per
  exercise (its name, a superset's pair reading 'A1 Pull-up', its sets, '4 × 5' or '3 × 8–12' or
  '3 × 0:45', and its prescribed load, 'find it' in tertiary on a baseline set, empty otherwise),
  and Start, the 60 px filled button at the window's foot, busy while it writes. It reads the kit
  saved on this device, so it opens with no signal. The Shell's top line is hidden while it shows
  (rules in the start flow's own stylesheet, precached once). The heading takes the focus as it
  replaces the skeleton, and Back and Change are inert while Start writes. At a desk it is the
  readable column with no rail, the columns kept at the phone's 64 and 76 px (Paper draws 72 and
  80), and Start 260 px wide under the rows. A planned run (v2/13g, Paper R1 and F1) is the same
  screen with its lines in place of the rows: a repeat group of work and recovery is one 84 px
  line (`6 × 400 m`, then `3:45 to 4:00 per km, 1:30 recovery` in secondary), each other segment
  one (`Warm-up`, `10 min, Zone 2`), a hairline under each but the last, and the line under the
  title says `About 38 min` or `14 km · about 82 min`, the distance alone (`8 km`) when a part has
  no time to take, or nothing. A class, an ad-hoc start
  and a link to the workout already in progress go straight on, and a conflict answers first.
- **The menus.** The × menu (v2/11b): Come back to it later (Today, where the resume bar waits),
  Finish here and Discard it, three rows. Finish here asks first when planned sets are open, and
  Discard it says what it does. The clock's sheet (`ClockSheet`): All exercises
  (`ExercisesScreen`, a screen), Add an exercise (`ExercisePicker`, a screen too; Add my own is the
  form `CustomExerciseSheet` as a screen), the clock's Pause, Resume and Reset, the rest's Pause,
  Resume and Start again while one is held, and Rest and sounds. The label line's sheet is the
  exercise's (`ExerciseActionsSheet`, v2/11f): titled by the exercise, five plain rows, Swap it for
  today, Plates for 100 kg, Add a note or Change the note, Ask the coach about it and Don’t give me this again.
- **Never colour alone.** Set states are words ('Now', 'Done', '2 missed', 'Not saved on this
  device'), the sync status is words, red only when the owner is needed, a picked effort is the inverse fill with its
  numeral, and a changed slot says so in a quiet line ('Swapped for this session, instead of Leg
  press').
- **Targets.** At least 44 × 44 px at every width (the numbers sheet's ± are 60 px, Done 72 px
  tall); sheets are dialogs that take focus, close on Escape and return it (the numbers sheet from
  the value it opens in too, unless something is being typed there); the effort is one
  radio group. Screen changes are instant, with no slide; on the set screen the only motion is
  Done's press and a hold's bar, which steps once a second with reduced motion, where Done does
  not move.

### Desktop layout

- **Focus mode at a desk** (v2/10e, Paper 11 "Workout"). From 1024 px the set, the resting
  screen, the exercise's state, the last set, Done and Finished (v2/10g) sit alone in one 390 px
  column (`--workout-focus`, set on `main.workout[data-focus]`, never in the global stylesheets),
  with no side list and no docked timer. The column is centred across the window and down the
  room under the top line, 40 px above its foot; each block in it pads 28 px at the sides, so the
  set reads as the phone's. Taller than the room (a short window, large text), it starts under the
  top line and the page scrolls; it never starts above it. Centred, a screen sits by its own
  height, so Done is 27 px lower on an exercise's first set than on its next (known-issues). The
  top line has no bar: the × sits 48 px in and 40 px down, the clock 48 px from the right edge.
  The set this device kept is painted in the same column before the app starts. The
  numbers and the set's other sheets are 480 px dialogs centred in the window; All exercises
  (v2/11d) is the 390 px column read from the top, its heading 40 under the top line. The rules are
  the Shell's and `TopLine`'s since v2/13d, shared by the strength and run pages (a class's page,
  in header mode, is not in `data-focus`, which every rule is qualified by).
- **The run (v2/13d).** The same 390 px column at every width, one segment to a screen: the
  segment (label and dashes, the XL and the M numerals, a hint, Done 72 px, one link), the resting
  screen for a recovery with a time, Segments and Add a segment, What actually happened as a 480 px
  dialog, then Done and Finished. Geometry on the phone (393 × 659): Done 505–577, the XL
  255–359; at a desk (1440 × 900) the segment's Done is at 559.5–631.5 and the recovery's Start
  at 616.5–676.5, the column centred down the room under the top line.
- **The class** (v2/13f, Paper F7 and F8). Live: the workout's title (17/26, secondary), the clock
  in 112 px numerals (`Stopwatch` xl: no button, pill or icon, named 'Class time, 42:10'), one hint
  (15/22, tertiary), then Finish (72 px, amber, radius 18) and 'Something hurts'; no clock in the
  top line, the × menu holds Swap and Ask. Finish, or the menu's Finish workout, is How was it?:
  its heading (32/38, Hubot), a 60 px duration stepper, the effort question, rows, Save (60 px)
  and 'Add a note', with `‹ Workout` in the top line. Save ends the class. Both are the 390 px
  column, centred at a desk (Finish at y 522 to 594 at 1440 × 900).
- **History.** The list beside the picked workout's detail, 'Pick a session and it shows here.' when none is picked.
- **The resume line.** On the rail layout it docks at the bottom of the content column, inset by
  the rail, and the content's bottom padding grows with it (`--resume-inset`), so it covers nothing.
- Every control has a hover state for fine pointers and a `:focus-visible` ring; the steppers
  answer the arrow keys. No shortcut overrides a browser one (Alt+Arrow is Back).

### Workout components

| Component                        | Highlights                                                                                                                                                                                                                                                                                                  |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SetRow`                         | `src/lib/ui/workout`, like the next six. One set, a row of Sets so far (v2/10d): number, target or what was done, its state in words (a to-do row's is hidden, v2/11g); a logged one is a button to its editor. Every row keeps the chevron's lane.                                                         |
| `RpeChips`                       | RPE 6–10 in halves and 'No RPE', two rows of native radios: one Tab stop, arrows move the choice, a tick beside the ring. A run's and a class's `Summary` and Fix only since v2/11g (the set editor's RPE is a `PickRow`).                                                                                  |
| `EffortRow`                      | The effort after a set (v2/10a): 6 to 10 in five 52 px radios named by their numerals, in a fieldset; Easy and All out under them; picked is the inverse fill. `scale="ten"` (v2/13a): 1 to 10 in two rows, an `error` line, `clearable` with an underlined 'Leave it out'.                                 |
| `HoldClock`                      | A timed set held (v2/10f): the label line, the time held counting up from 0:00 in 112 px numerals (a timer named Held), a 3 px bar filling to the target as one CSS animation, 'of 0:45'; 'Time' said politely as it is reached. The set screen's block while held.                                         |
| `Stopwatch`                      | The workout's running time (a `timer`, not announced each second); the time is the Pause button; paused, it dims and opens Resume and Reset. `plain` (v2/10d): the top line's clock; `onopen` (v2/11a) opens the clock's sheet. `xl` (v2/13f): the class's 112 px clock, 'Class time, 42:10'.               |
| `SyncPill`                       | Saved, Saving, Offline, N waiting, Can’t connect, N waiting, Retrying in n s, N need attention, Sign in to sync, Add a passkey to sync. `variant="word"` (the strength top line, v2/12a): one quiet word, no icon; `pill`: icon and words. A fixed box, a 44 px button to the sync sheet.                   |
| `ExerciseHistorySheet`           | A lift's last times (v2/11h, S10): 'Best estimated max 123.5 kg' under the title; a 60 px line a session (day, heaviest load or Bodyweight, reps '5, 5, 5, 5'), Show older, the heaviest weight per rep count, See trends, Ask the coach. A state is one line. A 480 px dialog from 1024 px.                |
| `SetScreen`                      | `src/routes/workout`, like the rest. The set as the whole screen (v2/10d): the label line (its options), the dashes (Sets so far), the XL and M numerals (each opens N1), the hint (last time opens the history), Done and one link. A set not saved keeps its values, a red line and Try again.            |
| `TopLine`                        | Focus mode's top line (v2/10d): the × (the menu's trigger), or a back link in its place: '‹ Workout' on Done (v2/10g) or How was it?, or `back`'s words (v2/13b, v2/11d). Then the sync word, a dot and the plain clock (none with a back, nor on a class); at a desk 40 px down, 48 px in.                 |
| `RestScreen`                     | The resting screen (v2/10b, `src/routes/workout`): the time left in 112 px numerals over a 3 px bar, exact after a reload; Paused and Rest over; the effort's five radios; the Next row; Start next set (Start set n once over). Tapping the time adds 30 s. The clock sheet holds Pause, Resume and Reset. |
| `StepperSheet`                   | Changing a number (v2/10c): N1, the set's load and amount as 60 px steppers in a dialog named by the set with no title drawn, and Use 102.5 × 5 (a hold's Log 0:40); N2, How many did you get?, the reps alone and Log 100 × 3.                                                                             |
| `WhatHappenedSheet`              | What happened? (v2/10c): I got fewer reps (N2 over it), Skip this set, Skip this exercise and Something hurts (the pain sheet over it), each only where it applies; 60 px rows, a chevron on a row that opens a sheet.                                                                                      |
| `SetsSheet`                      | Sets so far (v2/10c), titled by the exercise: its `SetRow`s, a logged one opening its editor over the sheet; Add a set once every planned set is done or skipped.                                                                                                                                           |
| `ExercisesScreen`                | All exercises (v2/11d), the clock sheet's row: a screen in the set's place. The title, '3 of 16 sets · 12:40', a `MenuRow` per exercise with its A1 label and what it says at its end ('Set 2 of 4' current, in 600, Done, '3 × 10'), a quiet + Add an exercise. Test id `workout-side`, root `data-aside`. |
| `MenuRow`                        | The sheets' 60 px row (v2/10c): `ListRow`'s look, a chevron on a row that opens a sheet (`opens`) or moves on (`next`), `trailing`, `current`; v2/11b: `href`, `danger`, `disabled`; v2/11d: `quiet`, `plus`; v2/11e: `line` (a caption under the words, 72 px). v2/13c: `dim`, `column`.                   |
| `ExerciseActionsSheet`           | The exercise sheet (v2/11f, C5 to C8), titled by the exercise: Swap it for today (alternatives as `MenuRow`s with a line), Plates for 100 kg, Add a note or Change the note (v2/11k), Ask the coach about it, Don’t give me this again (then 'No more x?').                                                 |
| `PainSheet`                      | Something hurts (v2/11h, S7), one choice: 'Stopping is always fine', a sentence naming where Stop goes, Stop {exercise} and a footnote that links Profile → Injuries and names a professional, never a diagnosis. In a run or a class, End the workout here alone; Fix keeps the details.                   |
| `SessionActionsSheet`            | What happened? (v2/13b): a run's or a class's plain rows: I ran it differently (when the run view gives it), Skip this interval (or the warm-up, …), Skip to the cool-down, Swap, Something hurts (the pain sheet, ending the session), Ask the coach.                                                      |
| `ExercisePicker`                 | Add an exercise (v2/11e, D2 and D3): a screen in the set's place, its × in the top line. The cached library searched by name and alias, a `MenuRow` per result with its equipment `line`; 'Nothing called x.'; offline with none cached, why and Try again; Add my own.                                     |
| `CustomExerciseSheet`            | Your own exercise (v2/11e, D4): a screen in the set's place (`as='screen'`), a sheet for Fix. The name, then `PickRow`s (Measured in, Load, Movement), a `StepperRow` for a timed bout, and 'Muscles and gear' (`SheetRow`); a name clash shows under its row.                                              |
| `PlateSheet`                     | The plate calculator from the exercise sheet's Plates row (v2/11f), 'Plates per side' with the exercise under it, at the set at hand's weight and unit; focus returns to that row.                                                                                                                          |
| `SetEditSheet`                   | A logged set (v2/11g): `Set n`, 60 px load and amount, rows for Missed reps, RPE and Warm-up, Save, Delete this set. Delete is a step; a skip opens on Undo. Fix (v2/12d): `Fix set n`, `Not sent. …`, Save and send. History's Fix: `deletable`, `saving`, `saveError`.                                    |
| `WorkoutMenu`                    | The top line's × (v2/11b): 'Leave lower body & pull?' with Come back to it later (a link), Finish here (Finish here? when sets are open, then Done; a class's goes to How was it?) and Discard it (says what it does, red Discard it, Keep going). A class adds Swap and Ask.                               |
| `ClockSheet`                     | The clock's sheet (v2/11a), from the top line's clock: the title, '12:40 on the clock · everything saved', All exercises, Add an exercise, Pause or Resume and Reset the clock, the rest's Pause and Start again held (a run: 'the recovery', no Reset, no list rows; v2/13b, v2/13d), Rest and sounds.     |
| `ReplannedSheet`                 | The plan changed (v2/11i, A5), asked once before the first set: a sentence, Use the new plan (the one filled button) and Keep this one (a link); Escape and the scrim keep it. A 480 px dialog from 1024 px. In `WorkoutMenu`'s module.                                                                     |
| `FinishSheet`                    | Fix's refused finish (v2/10g): open planned sets asked about first; then the `Summary` with the duration, session RPE and notes; Done finishes. No page opens it since v2/13f.                                                                                                                              |
| `FinishScreen`                   | Done and Finished in the column (v2/10g, v2/13b), by kind. Done: the title and minutes, a sentence, three facts, Finish, Add a note; a run's facts are Distance, Time, Interval pace, and it asks How hard was the run? Finished: where it is saved, Back to Today; a class: its Effort, metrics.           |
| `SyncIssuesSheet`                | One sheet (v2/12c): what failed and why in a sentence, then Fix it, Try again and Discard it as plain rows, one change at a time; Discard asks in place; Kept on this device lists what waits; Sign in to sync and Add a passkey to sync are a sentence and one button.                                     |
| `RunFixSheet`                    | `src/routes/workout/fix`, like the next two. A refused segment or run log: the reason on one red line, then its values as `SegmentFields` asks for them (and its RPE and notes); Save and send re-queues it under the same id.                                                                              |
| `OtherFixSheet`                  | A refused session log: the reason on one red line, then `SessionFields` with the server's errors at their fields; a metric its plan lacks can be removed; Save and send re-queues it under the same id.                                                                                                     |
| `SubstituteFixSheet`             | A refused swap: the slot's alternatives again, ranked for the swap's reason, under why; choosing one re-queues the swap under the same id.                                                                                                                                                                  |
| `StartFlow`                      | Getting your session ready (a skeleton, aria-busy), then Before you start for a planned strength session or run (`BeforeStart`), or the workout at once. Another workout going, can't start and signed out are a statement page each (v2/11i): a title, a sentence, one button, at most one link.           |
| `BeforeStart`                    | Before you start (v2/10h, runs v2/13g): Back and Change, the title and its line, one static `ListRow` per exercise or one 84 px line per run part, and Start, busy while it writes. Its own top line and foot, so it hides the Shell's; the readable column at a desk, Start 260 px wide.                   |
| `EmptyWorkout`, `SignedOutState` | No workout here: 'What did you do', then Strength, A run, or Muay Thai or something else (a `pushState` step); its × goes back, or to Today; no header. After a 401, `SignedOutState` (v2/11i): 'Signed out on this device', the changes waiting in words and Sign in, as `StartFlow`'s statement.          |
| `RunView`                        | `src/routes/workout/run` (v2/13d). The run, one segment to a screen: `SegmentScreen`, `RecoveryScreen` (a timed recovery), `SegmentsScreen`, `RunEntrySheet`, `AddSegmentSheet`, What happened?; Done and Finished are `FinishScreen`'s.                                                                    |
| `SegmentFields`                  | The Fix editor's segment fields (distance, time and heart rate, the pace worked out as they change); the run page no longer uses them.                                                                                                                                                                      |
| `OtherView`                      | `src/routes/workout/session`. The class in two steps (v2/13f): live (Paper F7), its title, the clock (`Stopwatch` xl), a hint, Finish and Something hurts; then How was it? (F8): a 60 px duration stepper, the effort question, What kind and metrics as rows, Save (ends the class), Add a note.          |
| `SessionFields`                  | The Fix editor's fields (`OtherFixSheet`): type, duration, RPE chips, each metric's control (`MetricField`) and notes; unchanged until v2/13.                                                                                                                                                               |
| `WorkoutList`                    | `src/routes/(app)/progress/workouts`. History's groups: the workouts waiting to send (not links), then each week or month under its label, one `PastRows` each; Show older is the page's.                                                                                                                   |
| `PastRows`                       | `src/routes/(app)/progress/workouts`. Route-local. A 60 px row with a hairline: its day, name and up to two values; a link, a button or a div. A list's figure is read out only; `aria-current` sets the name in 600.                                                                                       |
| `WorkoutDetail`                  | `src/routes/(app)/progress/workouts`. A past workout as rows (`PastRows`): title, when-line, exercises, segments or a class's facts, a sentence, What happened, the note, and Every set and number, a closed `details` with every figure; an exercise row opens its history sheet; its note, a line.        |
| `FixSheet`                       | `src/routes/(app)/progress/workouts`. Fix this session (v2/16e): Change a set I logged wrong, Which set? (the performed sets by exercise), then `SetEditSheet`; a lazy chunk, a 480 px dialog from 1024 px.                                                                                                 |
| `ResumeBar`                      | `src/routes/(app)`. One plain line on the tab bar: Resume {title} with the time, the sync pill and a chevron, N changes waiting to sync, or Continue here on Today; it raises `--resume-inset`, so it covers nothing.                                                                                       |
| `HeldScreen`                     | `src/routes/(app)`. While another screen loads: its last copy dimmed to 40 %, else the tab's title and four short bars (aria-busy, 'Loading Train'); inert, fixed over the column under the nav.                                                                                                            |

## The coach (M5)

A conversation in the readable column (Responsive layout → Screens), with the composer as screen
chrome; a proposal's page is Profile's measure from 1024 px, History's list beside it. Every state has its own words, and
words carry it, never colour alone. All of them are on `/design` → Coach and in the screenshot set
(`e2e/coach-screens.ts`: 52 states, each at 393 × 659 and 1440 × 900).

| Component                         | Highlights                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AnswerBlocks`                    | `src/lib/ui/coach`, as are the next twelve rows. An answer as plain text (v2/19b): paragraphs and lists on the canvas, no box or icon. Each block that is not a note opens with its kind word (Fact, Calculated, Recommendation, Safety); 'Not checked against your data' on a line of its own; lists as hairline rows; 'Where this comes from' opens the sources sheet; 'Show all' over 12 blocks. |
| `SourcesSheet`                    | `src/lib/ui/coach`, code-split: loaded on the first press of 'Where this comes from' (v2/19b). One answer's sources as rows, each once (a link follows its page and closes the sheet; an exercise opens its history over it), and each checked metric's method, in a BottomSheet titled 'Where this comes from'.                                                                                    |
| `RichText`                        | A block's words as elements from the server's tree, never `{@html}`; a link only for an app path. For an answer, `lead` is the kind word (the first paragraph's start) and `rows` draws the lists as rows.                                                                                                                                                                                          |
| `StepLine`                        | One quiet 15/22 tertiary line while the coach works (v2/19c): 'Thinking…', then the newest step in words, gone once the words arrive. It changes in place with no dots or spinner and is not live; a hidden status says 'Thinking…' once. A failed step stays after as a line of its own. Replaces `ActivityChip` and `ThinkingIndicator`.                                                          |
| `LiveAnnouncer`                   | A polite log: each completed block once, then 'Answer complete'; never tokens.                                                                                                                                                                                                                                                                                                                      |
| `Composer`                        | 'Message your coach' (v2/19c): a surface-2 pill (56 px, 28 px round, 14 from 1024 px) on an opaque band, no glass; 4,000 characters, eight lines; one 40 px round control, Send (amber with words) or Stop. Enter sends on a fine pointer, Return adds a line on a phone. Its placeholder says why it cannot send (off, getting ready, 'Back tomorrow', a countdown) or 'Offline'; archived: none.  |
| `CoachNotice`                     | Each state in its shape (v2/19d): a failure is its name on one red line, what to do next under it and a 'Try again' row (an alert, said inside an open sheet too); a reply is the coach's words with its rows (Today's workout, The week); a quiet line has its link (busy; a stopped answer's 'Ask again'). The page's statements and the list's empty state keep their own.                       |
| `MockBadge`                       | 'Practice coach' on every answer the mock wrote; from v2/19a the top line says it (`TopLine`); from v2/19b each answer it wrote says 'A scripted answer for testing, not from the real coach' (`MOCK_ANSWER`).                                                                                                                                                                                      |
| `ProposalCard`                    | In the conversation (`thread`, v2/19f): its rows as one table, 'Why, and what stays the same', one Accept, amber only for the newest open proposal, and Not now; 'That didn’t save' with Try again; offline says why. Decided: one sentence, which takes focus. From 1024 px one row that opens it in `ProposalPanel` (v2/19g), 'Didn’t save' when a decision failed. `page`: its own page.         |
| `ProposalPanel`                   | The open proposal beside the conversation from 1024 px (v2/19g), with the card's code: BottomSheet's 496 px right-hand panel, titled by the proposal, around `ProposalCard`'s `panel` body ('Nothing changes until you accept.', its rows, Why, Accept and Not now in 260 px). Not now opens over it, Escape closes the top one; focus goes back to the row, or starts on Try again.                |
| `DiffRows`                        | One table (v2/19e): Now and After over their columns (13/18 tertiary), a row a change (15/18, tabular figures) with its label as the row's header; 'Not planned' and 'Removed'; a hairline under each. On a proposal's page it starts at the top, ends with no hairline and puts each row's weekday under its label when the rows span days. The deload card's too.                                 |
| `RejectSheet`                     | Not now (v2/19f), lazy: one optional field, 'What should change?'; Keep my plan rejects with it as the reason; Ask for a new version sends it to the coach (from a proposal's page, in its conversation).                                                                                                                                                                                           |
| `Thread`                          | `src/routes/(app)/coach/[[thread]]`, like the rest. The conversation in the order it was asked, with live turns (the step line, then each block arriving as plain text), how an answer ended said once, under it (v2/19d), only the newest question's offering Ask again or Try again, and cards after the answer that made them, finished or cut short.                                            |
| `RecordedCard`                    | The weigh-in the coach logged, as one line (v2/19b): 'Logged 82.4 kg for today · Undo'. 'Undoing…', 'Undone', 'Nothing to undo', and a failure on one red line with 'Try again' as a strong text link.                                                                                                                                                                                              |
| `HistoryList`, `ManageSheet`      | `HistoryList` (v2/20f): History's one list, a Show older that is its own retry, a conversation just archived as one line with Undo. ManageSheet (v2/20d, lazy, from the name): Manage, titled by the name, with Rename, Archive ('Kept, read only', busy 'Archiving…') and Start a new chat; Rename is its own sheet, one field and one filled Save. Archive lands on History's line.               |
| `ArchivedFoot`, the Archived page | An archived conversation's foot (v2/20e), in the composer's place: when it was archived over one quiet 60 px button, Bring it back (busy while sent; a failure is one red line, the button reads Try again and keeps focus). The Archived page's rows are plain.                                                                                                                                    |
| `KnowsSheet`                      | `src/lib/ui/coach`. One thing the coach knows (v2/20b), in the default sheet, fetched on the first touch or press of a row of `/profile/coach`: the thing as its title, where it came from and what else is known as its description, a link row to its source and, for what the coach picked up, Forget this (v2/20c) with a line saying what it does. Usage is a page since v2/20a.               |
| `Suggestions`, `ContextChip`      | The greeting and three questions (Paper's), one column; hidden while a prefilled question waits and while the coach cannot answer. `ContextChip`: its one line.                                                                                                                                                                                                                                     |
| `TopLine`                         | The name, the screen's one heading ('Coach' or the conversation's), the practice coach's words beside it, History at the right (`?from=` the conversation). On a stored, open conversation the name is a button in the heading with a quiet chevron that opens Manage (v2/20d); plain text on `/coach`, while another opens, on a failed load and (v2/20e) archived: `‹ Archived`.                  |
| `Detail`                          | `proposals/[[id]]`. A proposal's page, History's `HistoryList` beside it from 1024 px (Profile's measure). A phone: one back link, its title (32/38), where it stands, `ProposalCard`'s `page` body (v2/19e). 'Opening {title}' while its code loads; 'This proposal didn’t load' if it fails.                                                                                                      |

Designed states, by name: Thinking (the step line, `StepLine`), loading (a History row's
'Opening…', and a proposal's pane's 'Opening {title}'; a conversation's 'Opening …' line, and a card's 'Opening the
proposal “…”'), how an
answer ended (`CoachNotice`: a red line, a reply or a quiet line, said once), chunk-failed
('Couldn’t load this part of the coach': a toast, raised once any sheet over it has closed, or a
red line with Try again, and a second failure while online reloads the page), action-failed ('That
didn’t go through': in place on the row or sheet, with Retry; a decision on a proposal, 'That
didn’t save' on one red line with Try again), Archived (`ArchivedFoot`: 'Archived on 12 Oct. Bring
it back to carry on.' where the composer would be) and not-launched ('Answers grounded in your own training data are on their way', the
composer disabled with 'Coach is getting ready').

**The screenshot review.** `coach-journey.serial.e2e.ts` captures the set, and
`scripts/coach-screens-index.ts` turns a CI run's screens into the owner's contact sheet. The
launch (#449) merged on 2026-11-12 and the coach is live in production, so the owner's review is
no longer its merge gate; it is still open as a review after launch (#405). Outcome: not yet
recorded; its follow-ups go here once it is. Known from the M5 measurements: the coach route was
0.3 KB over the initial-JS gate on `9ac3521`, before #473 trimmed it under the gate, and the inbox
has no Lighthouse audit recorded yet; its seeding failure was fixed in 61d467b9 (with #395)
(docs/performance.md, "M5 (coach)").

## Progress and reviews (M6)

Every number comes from the server in context: its period, its comparison, its verdict with the
weeks it read, and whether it is estimated or measured. A screen never shows a ghost chart: before
the data exists it says what appears and when. Charts follow Data visualisation above; the chart
kit and the analytics components are on `/design` → Charts.

**Screenshots** (CI artifacts, `test-results/screens/<project>/<name>.png`, each at 393 × 659 and
1440 × 900): `progress-{overview,strength,running,muay-thai,load,consistency,recovery,exercise}-{phone,desktop}` and
`progress-period-sheet-phone` (`e2e/progress*.serial.e2e.ts`), `reviews-*`, `review-parts-*`,
`review-next-week-*`, `review-write-up*`, `review-entry-*`, `review-proposal-*`, `cycle-review-*`
(`cycle-review-detail-*`, `cycle-review-exercises-*`, `cycle-review-next-*`),
`next-cycle-*`, `train-review-notice-*` and `bridge-week-*` (their `e2e/*.serial.e2e.ts` specs), and
the kit's `design-charts-*` and `design-tiles-*` (`e2e/design-charts*.e2e.ts`: 320 px, 393 px,
1440 px, both themes, hover, tap, scrub, forced colours, loading and failed). The screen gallery
(`e2e/gallery.gallery.ts`) shoots Progress's screens in its `history` group and the reviews in its
`reviews` group, in both themes.

| Component                      | Highlights                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ChartFrame`                   | `src/lib/ui/charts`, like the next six rows. Every chart's frame, server-rendered: title, context caption, one-sentence summary and the table twin, the plot box reserved at full height. The body fades in after hydration; a failed body is a Notice with Retry; without JavaScript the plot says so; `availability` ('Available after 6 weeks') takes the plot's place.                                                                                                                                                                                                                                                                                                                                                       |
| `ChartTable`                   | The table twin behind 'Show as table': scoped headers with units, 'No data' for a gap, the week in progress marked 'so far'. It never computes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `LineChart`                    | Up to four series, legend from two, direct end labels with leaders (numbers under 18 rem); estimates as hollow rings, measurements as square diamonds; scrubbing snaps a crosshair to the nearest week (`touch-action: pan-y`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `BarChart`                     | A column a week, stacked by discipline in `STACK_ORDER` with a rect-key legend and each stack's total on its cap where it fits; a dashed planned outline; the week in progress outlined, not filled.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `RangeBars`                    | Muscle-group volume against its target range: a bar a group in one hue, largest first, the range as a bracket (open past the axis), a tick for the plan, and 'Below range', 'Within range' or 'Above range' in words with an icon.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `DivergingBars`                | Actual minus target RPE a row an exercise, from a zero in the middle: easier in `--chart-diverge-cool`, harder in `--chart-diverge-warm`, within ±0.5 in the hueless mid, each side said in words ('Easier', 'On target', 'Harder').                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `RowList`                      | The rows the two horizontal bodies draw: a legend in words, each row a 44 px button named by its words, a value axis, and a tooltip beside the row.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `TrendTile`                    | `src/lib/ui/analytics`, like the next four rows. One metric at a glance: value and unit, Estimated or Measured, the change against the named previous period (icon and word, neutral on normal variation), 'This week so far', a static server-computed sparkline and the verdict with its window; one sentence to a screen reader; `data-value` holds the canonical number.                                                                                                                                                                                                                                                                                                                                                     |
| `VerdictBadge`                 | 'Real improvement', 'Real decline', 'Normal variation' or 'Not enough data yet · 2 of 6 weeks', plus 'over the last 12 weeks' when it reads other weeks; words first, tone only reinforces, free to wrap at 320 px.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `MetricContext`                | One line of context (period, comparison, trend window, what counts as good), then a disclosure with how the figure is worked out and its caveat, in the catalogue's words.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `PeriodPicker`                 | Five real links to `?period=` (4w, 12w, 26w, 52w, All), each ≥ 44 px at 320 px and a history entry; while another period loads the figures hold their frame dimmed, inert and `aria-busy`, never a skeleton.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `ReviewReady` (route-local)    | `src/routes/(app)/progress/ReviewReady.svelte` (v2/17h): a finished block's review as Progress's whole screen once, in place of the home (the tab bar stays): the statement 'Base is finished. Your review is ready' (`--type-statement`, 480 wide), the lead (`--type-body`, secondary) with the block's weeks and sessions, the amber 'Read the review' (`Button` lg, 260 wide at a desk) and 'Later' (a `Button` link in a form: aria-busy while it posts, one red line `Couldn’t save that. Try again.` when it fails, disabled offline). Hidden once `pc-review-seen` holds the block's lineage (opening it, or Later). Shots: `review-entry-progress-ready-{phone,desktop}`, gallery `review-ready`.                       |
| Progress views                 | `src/routes/(app)/progress`: the home (`/progress`) is one sentence, one chart of one series with its ends in words (`PlainChart` frame), the views (`FigureRows`, `ProgressList`), Look back and a link to 'How it’s worked out' (a page of its own, see below), drawn by `ProgressScreen` from `screens/home.ts` (v2/14c). Each screen's top line, `PeriodLine`, is the period, opening `PeriodSheet` ('Look back over', five links, loaded on intent); while another period loads the screen holds, dimmed and inert (v2/14d). Each one of the views below the home is a screen in that shape (v2/14e, v2/14f), with Look closer rows (page links, from v2/15c). A failed load is 'Your progress didn’t load' with Try again. |
| `FigureRows`                   | `src/routes/(app)/progress/FigureRows.svelte`: a name, a value and a change in three columns, a link when a row has an href. Options (v2/15a, each a custom property or class, so nothing else moves): `valueWidth` (`--value-w`: `narrow` 3.5 rem, the default 6 rem, `wide` 6.875 rem; the `wide` prop is its alias), `changeWidth` (`--change-w`: the default 4 rem, 4.5 from 1024 px, `date` 5.5 rem, `word` 6 rem) and `compact` (rows 56 px). A row can be `strong` (name and value in 600, the third column in secondary) and its value a `valueTone`: `quiet` (row size, secondary) or `note` (secondary size, wrapping, at the end).                                                                                    |
| `PeriodLine`                   | `src/routes/(app)/progress/PeriodLine.svelte`: the top line of every Progress screen. `back` is any link and its words (the home: none; a view: Progress; How it’s worked out: its view), `period` is the period shown or null for a page of all-time numbers (the way back alone), and `keep` is what the noscript period links keep before `period=` ('view=strength&' on a view, '' on a page whose path says it).                                                                                                                                                                                                                                                                                                            |
| How it’s worked out            | `src/routes/(app)/progress/HowPage.svelte`, drawn by `[view]/[detail]` at `/progress/{view}/how` (v2/15a): the title 'How the numbers are worked out' (statement type), the method as terms (600) over their words, 'The figures' as static `FigureRows` under a secondary label, the lines in secondary and one `ListRow` 'See the numbers' (60 px, a hairline over it) to its numbers page (v2/15b). One readable column at every width, the top line 48 px down from 1024 px; a back link to the view, the period, and the failed state as Progress's own. Each view's link to it is one 15/22 tertiary line, 44 px tall.                                                                                                     |
| A chart as numbers             | `src/routes/(app)/progress/NumbersPage.svelte`, drawn by `[view]/[detail]` at `/progress/{view}/numbers` (v2/15b; Paper 'As numbers'): the title 'Week by week' or 'Month by month' (title type, 40/44) over the chart in words (body, secondary), one compact `FigureRows` (56 px, two columns) with a row for each slot of the lead chart newest first, this week first and in 600 (a week with nothing in it is its words in secondary, 'No run this week'), then 'Every chart’s numbers' (a secondary label) over each table twin, closed, in its kept test id. A screen with no chart has the twins alone, and with none either one line. The back link goes to How.                                                        |
| Look closer pages              | `src/routes/(app)/progress/CloserPage.svelte`, drawn by `[view]/[detail]` at `/progress/{view}/{detail}` (v2/15c; Paper 'Muscle groups'): the page's name as a visually hidden h1, its sentence as an h2 in statement type, a secondary label over its `FigureRows` (Muscle groups: 56 px values, 96 px third column, groups off target in 600), its lines, link rows and table twins closed in their kept test ids. All lifts' page is titled 'Lifts' (title type), no sentence. A closer the period lacks says the view's state words and rows, or 'Nothing to show here for …', with a row back. A note under rows is tertiary; a written note is body text, its day under it.                                                |
| All lifts (search)             | `src/routes/(app)/progress/LiftsPage.svelte`, drawn by `[view]/[detail]` at `/progress/strength/lifts` (v2/15e; Paper 'All lifts'): the title 'Lifts' (title type), one `TextField` search (`type=search`, label hidden, a magnifier `icon`, 56 px) 28 px under it, a polite status ('7 lifts'), then `FigureRows` 16 px under the field: every lift of the period, alphabetical, a link each, its best and change or its sessions. A search that finds none says 'No lift called “squt” in the last 12 weeks' with a row to the list over everything; a view in a state says its words, with no search.                                                                                                                         |
| Body weight (v2/18c)           | `src/routes/(app)/progress`, the view `?view=weight`: one sentence over the weight (`weight-words.ts`), one plain line with the goal’s line under it (`LineChart` `guide`, v2/18a), the two newest weigh-ins as `FigureRows` button rows (a day and a weight, each opening its sheet, v2/18e), then `ListRow`s under a hairline of their own, `Earlier entries` › to Weigh-ins and `Set a goal` · `A weight and a date` › or `What next` · `Hold here or a new goal` › (v2/18f), then How, a disclosure whose body is code-split. Goal (v2/18f), with a goal set, ends the top line on a phone and the column’s name line at a desk: one button.                                                                                 |
| Body weight’s frame (v2/18c)   | The view's frame, which the row above leaves out: no How page (`/progress/weight/how` is a 404), and How is left out when empty. A weight is one decimal. No period button on a phone (`PeriodLine` `periodAt="desk"`; offline its words stay). `ProgressScreen`’s `body` stands in for a view’s rows (the weigh-ins and the `ListRow`s), and its `foot` is Log (v2/18d). It fills the phone’s window.                                                                                                                                                                                                                                                                                                                           |
| Log a weight (v2/18d)          | `src/routes/(app)/progress/WeightSheet.svelte`, fetched on intent (`LazySheet`; a failed fetch is a `Notice` above Log with Try again): one `BottomSheet` of three steps, a 480 px dialog from 1024 px. **Log**: the day line (a button, 44 px hit area), a `NumberStepper` (`Body weight`, 0.1), a hint (`Starts from yesterday’s 80.0 kg`; `Today already has 80.2 kg. Saving replaces it.`), one red line on a failed save, one filled button (`Save 80.2 kg`, `Replace with 80.0 kg`). **Which day?**: four days in a card `ChoiceGroup`, `has 80.0 kg` on a day that has one, then `An earlier day` ›. **An earlier day**: a date field and `Use Monday 26 October`. Words: `weight-sheet-words.ts`.                        |
| Change a weigh-in (v2/18e)     | `WeightSheet.svelte`, the same dialog for one weigh-in (`mode` edit), named for its step. **Change this weigh-in** (title hidden): the entry’s day as words (`Yesterday, Tuesday 17 November`; not a button, an entry keeps its day), the stepper at its weight, one filled button (`Change to 80.1 kg`) and `Delete this entry`, a ghost button 20 px under it. **Delete this weigh-in?** (`It can’t be undone.`): `Delete for good` (danger) and `Keep it`, which goes back with the focus on Delete this entry. A weigh-in already gone says `That weigh-in is already gone.`; a delete puts the focus on the first row left.                                                                                                 |
| Weigh-ins (v2/18e)             | `src/routes/(app)/progress/weight`, a sub-page at `/progress/weight`: the way back (`Body weight`, over the period), the title `Weigh-ins` (title type), then each calendar month (a secondary label, `November`) over its weigh-ins as `WeightRows` (`Monday 16` and `80.0 kg`, a 60 px button each that opens the change sheet, a hairline under each but the last), newest first. Three months, then `Show older` (a quiet secondary row, no chevron, the last row of the last month) adds three, keeps the place and puts the focus on the first row it brought. Nothing yet and a failed read are statements (`No weigh-ins yet`; `Your weigh-ins didn’t load`, Try again). One readable column at a desk.                  |
| The goal (v2/18f)              | `WeightSheet.svelte` at the goal (`mode` goal). **Your goal** (title hidden): a `NumberStepper` (`Goal weight`, label shown, 12 above its row), `By` · `Sunday 28 March` ›, a 60 px `ListRow` under a hairline, the rate line (`That is about 0.2 kg a week from here.`; `That holds you where you are.`), `Save goal` and `Clear the goal` (ghost) with a goal set. **By when?**: a date field after today and `Use …`. **Switch to a cut?** after a saved goal that moves the weight: what it means and how you eat now, `Switch to a cut`, a ghost way to keep eating as now.                                                                                                                                                 |
| Exercise detail                | `progress/exercises/[id]`: the e1RM verdict in the header, then the best estimated 1RM with the profile's maxes as their own marks, the e1RM chart beside the 1–10 rep-max table, PRs, top sets, RPE against target and recent sessions linking to their workouts.                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `ReviewList`                   | `src/routes/(app)/progress/reviews/[[key]]`, like the rest. The reviews as one list of `ListRow`s, newest first; the review to read is semibold with 'Ready'; a review not written is a row-shaped submit button ('Not written yet', 'Not reviewed') with four states: 'Writing…', 'Try again', 'Not ready' (`role="status"`) and 'Offline'; `role="list"`, no preload, and a written row keeps the focus at a desk.                                                                                                                                                                                                                                                                                                             |
| `WeeklyReview`                 | `reviews/[[key]]` (v2/17c): a week read in a minute. The top line (the way back, the week’s title a phone focuses), the statement in 32/38 (`weeklyStatement`: "A full week, and two records"), the coach’s words, an out-of-date line, the facts as `ListRow static` rows (Sessions, which says its percentage to a screen reader, and Records) and the foot, which holds one thing: a decision, Refresh, Try again, or the link to talk it over (a row when the foot holds something else). Then 'Next week' and what came of it, a row to the week in detail (v2/17d: every section is a page, `Parts`), and next week’s decision (v2/17e, `NextWeek`). A review written before M6 says its summary alone.                    |
| `CycleReview`                  | `reviews/[[key]]` (v2/17f): a block read in a minute, as `WeeklyReview` is. Its statement (`blockStatement`: “Base is done. Build is ready to start”), the coach’s words, an out-of-date line (no Refresh), the facts as rows (Sessions, the lift with the most sessions, ‘What changes in Build’ while the next block is to decide, or ‘Next block’ with its link once decided) and the block in detail (`Parts`). The foot holds one thing: Start with Not now under it (`NextBlock`, loaded after hydration; the server’s form stands in until it arrives), else Try again, else the link to talk it over.                                                                                                                    |
| `ReviewBody`, the card's slots | The decision a review leaves under its facts: `ReviewBody` the weekly review’s next week’s decision (`NextWeek`), in a chunk of its own the server sends as markup and the page hydrates in place; the block’s next block, still to decide, is a row of the facts and a foot `CycleReview` fills with `NextBlock` after hydration (the server’s form until then).                                                                                                                                                                                                                                                                                                                                                                |
| `Parts`                        | `reviews/[[key]]` (v2/17d to v2/17g): every page of a review, opened by `?part=`, loaded only for one. The week or block in detail (a `ListRow` link for each section with its value), Sessions, Trends, Goals, Exercises (the swaps first; a swap is a link that keeps it anyway, the pick in the URL) and a section’s page (its statement, items with their figures, each chart’s table under “See the numbers”: no chart is drawn). A back link and an h2 the page focuses. What changes next block is `WhatChanges`, its own chunk.                                                                                                                                                                                          |
| `WhatChanges`                  | `reviews/[[key]]?part=next` (v2/17g, D5), one of `Parts`’ pages in a chunk of its own (`importParts`): the block’s name, how long it is and when it starts, a late start’s cost, each significant change a row that opens its why (the chevron turning), the head’s targets as rows, the easier week (a row that opens its sheet, ‘Week 4’, ‘Week 1’ or ‘Skipped’; three rows under it without JavaScript, each 60 px high and named for what it does), the starting loads and week 1 under two disclosures. The shell it shares with `Parts` (the part, its way back, its head) is the page’s CSS, once.                                                                                                                        |
| `NextWeek`, `NextWeekSheets`   | Next week’s changes (v2/17e): 'For next week' and a row each, its value its choice, from the part of the set that changes ('85 kg to 87.5 kg', 'Left as it is'); a row opens its sheet (why, three choices; picking closes it, saving nothing); a passed one is a static row; the foot is the amber 'Change next week' over the link 'Keep next week as planned' (Keep alone with every change left out), whose sheet has a lead, an optional reason and an amber button. A deload: headline, signals, `DiffRows` as a page, 'Accept the deload', 'Keep the plan'. What was decided is a row of the facts.                                                                                                                       |
| `NextBlock`, `NextBlockSheets` | Starting the next block (v2/17g): the foot of a block review, one amber ‘Start Build on Monday’ posting the rules’ start with the owner’s picks (`keep`, `deload`, from the URL as hidden inputs), ‘Not now’ under it, and above the amber a tertiary line saying what it will post (‘Keeping Bench press · Easier week: Skipped’). With two starts on offer it opens ‘When should Build start?’, whose row starts that block; the easier week’s sheet is three links to What changes. Busy until the review reloads; a stale preview is a tertiary line and Try again, a failure a red one; offline disables it.                                                                                                                |
| `Reading`, `ReadingLive`       | The coach’s words under the statement, with no box and no heading (a hidden "What your coach says"), in room held for six lines until written: plain paragraphs then the run’s `AnswerBlocks`, one sentence while they are written ("I’m going through all six sessions. It takes about a minute, and you can leave."), or one paragraph of why there are none ("The numbers are here"). Try again is the review’s foot, or the end of the paragraph when the foot holds something else.                                                                                                                                                                                                                                         |
| Bridge weeks                   | A late start's unplanned weeks: Train's 'Free week' statement (with the day the next block starts, and the week's workouts as lines), History's notice, Today's 'Free week', and `BlockTimeline`'s hatched block with its weeks 'Unplanned'.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Train's review notice          | On a week a review changed, in the week's note behind the one line under the week: who decided it, each change with its why, and links to History and the review (`services/programs/week-changes.ts`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

## Accessibility checklist (applies to every new component)

- Touch targets ≥ 44 × 44 px; visible `:focus-visible` ring (`--color-accent-ring`).
- Text contrast ≥ 4.5:1 in **both** themes. `e2e/a11y-suite.ts` runs axe-core (WCAG 2.1 A/AA)
  on every screen, the plate-calculator sheet and each `/design` group in dark and light; CI
  runs it with the rest of the e2e suite (Lighthouse only audits the default dark theme).
- Use native elements first (`<dialog>`, `<button>`, links); ARIA patterns for composites.
- Selected is a check or the inverse fill plus weight, never amber.
- Never convey state by colour alone: badges are words, `Stat` ratings are a word plus a dot
  (e.g. RUM p75 tiles: "Good" / "Needs work" / "Poor").
- Respect `prefers-reduced-motion`.
- Verified at 393 × 659 and 1440 × 900 (Responsive layout → Verification).

## Iconography & brand

- Mark: a 270° gauge track with a lime arc stopping short of full ("progress, not perfection").
- App icons are rendered from `static/icons/*.svg` by `pnpm icons` (Playwright Chromium):
  `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` (content inside the 80% safe zone),
  `apple-touch-icon.png` (180 px); `favicon.svg` for browsers.
- Product icons (`<Icon name>`): 24 × 24 grid, 1.75 px round strokes, path data in
  `src/lib/ui/icons/icons.ts`. `<Icon>` draws them with `<use>` from one generated sprite, so they
  cost no JavaScript: after adding or changing one, run `pnpm icons:sprite` and commit
  `sprite.svg` and `names.ts` (a unit test fails while they are stale; `pnpm budgets` fails if path
  data reaches a client chunk). `search` is a magnifier, drawn by `TextField`'s `icon` at 18 px with a 2.33 stroke on the 24 grid,
  which is Paper's 1.75 px at that size (as `ChartTable`, `RangeBars` and `Composer` compensate the
  stroke of their small icons): keep 2.33 at 18 px and do not set it back to 1.75.

## Advanced coaching (M7)

The engine's words reach the screens as the server wrote them: a finding, a placement, a week's
kind and a re-plan's source are plain sentences, and a component never computes one. Calm, not
alarming: a clash is a heads-up in the secondary text colour or the warning glyph, never the danger
tone, and a lighter week is deliberate, so it never takes a tone at all. Each disclosure is a native
`<details>` with a 44 px summary, the focus ring and a brighter colour on hover, so it opens without
JavaScript. Train's M7 markup and CSS live in its week note (`WeekNoteSheet`, a lazy sheet that
needs JavaScript), not in `SessionCard`, so Today and History load none of it; `/design` → Plan
shows a copy of each. Plan also shows Change's menu (`ChangeSheet`, v2/08a2) on Thursday's strength session: a button opens it over the panel, as a `specimen` whose edit rows open nothing, since `/design` has no edit actions to post to. The Move sheet's body sits under its title twice (v2/08b1): the days left as a `beside` choice list, and 'No day left this week' with Skip it this week. Under them, a `beside` list of every weekday with Wednesday picked, the widest label in 600, its hint in line with the others' (v2/08b2). Adjust's body sits under its title on a long run (v2/08b2): Distance as the stepper, 'Planned 8 km', then Fastest pace, Slowest pace and Effort as rows; a tapped row becomes the stepper and the title its question. Its button is the host's, so nothing there posts.

| Piece                       | Highlights                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Week finding (Train)        | In the week's note, the sheet the one line under the week opens (v2/07a2): each finding once (not once per session it names), label and headline first, then 'Why: …' in tertiary text. A CSS glyph (a ring, filled in `--color-warning` for `caution`) and the words carry the meaning: 'Heads-up' (an avoid finding nothing explains, or the owner's own move), 'Your move' (advice) or 'Trade-off, explained' (kept for a stated reason). The line itself counts them: '1 heads-up this week', 'No clashes ahead this week' or 'No clashes this week'; none on past, outline and bridge weeks. |
| 'Why Lower A on Monday?'    | In the week's note, after the findings: per session a decision names, a `<details>`, closed by default, with no glyph, so it never reads as a finding. Its body is a plain list, one line a decision, the owner's moves first, then newest first, at most six: 'Session moved (You, version 2): …'. A session no decision names has none, and when the decisions cannot be read the week renders without them.                                                                                                                                                                                    |
| Move sheet                  | Each day it offers is judged with the week's M7 context. A day's row names the clash a move there would bring after what is on it ('with Upper body · Two hard days in a row'), and the day the scheduler would pick adds 'Clears this week’s clash' (v2/08b1). Picking a day lists the rules it would break in one sentence under the days, with that clash's reason, before saving. One finding a day; a warning never blocks the move, and its decision keeps it. Without the context, the days show M3's warnings alone.                                                                      |
| Week kind (Train and Today) | A deload, taper, event, recovery, cutback or maintenance week still ahead is named in Train's week note, behind the one line under the week (the line says 'Deload week' when nothing comes before it), and on Today as the coach's sentence ('Deload week. {why}.'), with ' · 10K race in 24 days' when an event is within 8 weeks. Never a tone.                                                                                                                                                                                                                                                |
| `ReplanNotice` (Profile)    | `src/lib/ui/profile`. One calm line under Profile → Goals and Past goals, in a polite live region that takes no room until an answer arrives: a re-plan is ready (a link to it), the plan already fits, the next block will follow, build a program from Today, or it could not be prepared, with 'Try again'. `Notice`'s neutral tint, no icon; the words live in `replan-notice.ts`. Train's week note links 'See the plan your coach suggests' while one waits.                                                                                                                                |
| Re-plan proposal card       | `ProposalCard` says where a re-plan came from as its first row: 'From your goal change', 'From your training load', 'From your weekly review · Week of 2 Nov' or 'From your coach', each linking to its source. A deload reads 'Week of 16 Nov becomes a deload week'. A stale re-plan keeps its reason; its page offers 'Ask for a new one' (Propose again) as a row; busy is `aria-busy`, a refusal is the engine's sentence on a neutral line, a failure is 'Couldn’t prepare it' with Try again, and offline the button is disabled with the reason.                                          |
| Deload (weekly review)      | `NextWeek`. Its headline is worked out when the page is read: 'This week becomes a deload week from today', 'Next week becomes a deload week' or 'Week of 16 Nov becomes a deload week'. At most five signals, then the proposal's rows through `DiffRows` as a page. 'Accept the deload' and 'Keep the plan'. A stale or late one is a 'Next week' row and the coach's row 'Ask for a new one', with the proposal card's busy, refusal, failure and offline states.                                                                                                                              |
| Heart-rate fields (Profile) | `SpecificsEditor`, in Profile → Running and Muay Thai: three rows in a 'Heart rate' group (Max, Resting, Threshold) between Running and Muay Thai, each opening one optional `NumberField` in bpm on the numeric keypad; a row reads '188 bpm'. Range and order errors show at their fields and under their rows. Onboarding's Running asks each as a `StepperRow` (v2/05d). A run session then reads 'Zone 2 · 134–148 bpm', or 'Zone 2' with none told, as server text.                                                                                                                         |

## Final QA and release (M9)

m9/52 backup-status: Profile → About this app opens with a Backups row (`ListRow static`): the server's words (`src/lib/domain/backup/status.ts`), 'Not set up', '6 h ago · 2.5 MB', 'Can’t check now' in secondary text, or a calm warning in `--color-warning` with its words, 'None since Tue 3 Nov', 'Last one failed', 'None yet'. Never the danger tone, a Notice or a toast. While the status streams, a 7 rem Skeleton holds the value's place in the same 60 px row ('Checking…' for screen readers), so nothing below moves. v2/21a put it first among the status rows under About this app, and v2/22f kept it first on that screen.
