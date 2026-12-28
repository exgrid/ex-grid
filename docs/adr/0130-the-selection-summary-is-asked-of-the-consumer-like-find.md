# The Selection Summary is asked of the Consumer, like Find, and answers as Excel's status bar

*(Decided with the user on 2026-10-05. Amends [ADR-0014](./0014-paste-shape-rules-and-selection-count.md),
which said sums and averages were the Consumer's to produce and left it there.)*

Select a few numbers in Excel and the status bar says `Average: 12.5  Count: 4  Sum: 50`. Users
arriving from Excel expect it, and for the first Consumer — position and risk figures — it is the
quickest check there is: select a block, read the total. ADR-0014 decided the grid can show the
selected-cell **count** on its own, because the count is the sum of rectangle areas and needs no
data, and that sums and averages are the Consumer's because only the Consumer has the data. That
is still true. What it left undecided is **how** the Consumer answers, and left undecided, every
Consumer would answer differently — and a total that is quietly computed another way is the failure
this component exists to avoid ([ADR-0005](./0005-copy-refuses-rather-than-truncates.md)).

## The decision

**The grid asks; whoever holds the data answers; the grid shows only an answer to the current
question.** The shape is Find's ([ADR-0055](./0055-find-is-asked-of-the-consumer-like-sort-and-filter.md)).

- **The Selection Summary is Excel's six status-bar figures**: Average, Count, Numerical Count,
  Min, Max and Sum. Excel shows Average, Count and Sum by default, and so does the grid.
- **The request** carries the selected ranges, the Row Sequence Version they were read under, the
  visible columns in the current order (as Find's `Columns`), and **the figures shown** — a
  Consumer computes only what is asked, as ExPivot's sources do (PV-26).
- **Three answerers, as for Find:**
  - a Grid Source, through `IGridSource.CanSummarize` and `SummarizeAsync`, whose default is
    "cannot". **`InMemoryGridSource` is the reference implementation** of what every figure
    means, as `GridSource.From` is for filter, sort and Find (ADR-0023);
  - **`GridSource.Fetch`, through an optional `summarize` delegate** — typically SQL on a server.
    A fetching source must give, question for question, the answer the reference gives over the
    same rows; the demo API server's SQL source is held to that, as PV-22 holds ExPivot's;
  - a push-mode Consumer, through an `OnSummarize` parameter. `OnSummarize` beside a Source that
    summarises is refused by name, since one of the two would have to win quietly. *(2026-11-07, decided
    with the user at the 0.2.0 sign-off: it read "beside a bound Source … as `OnFind` is". The Script Core
    and the Blazor adapter refuse it only beside a Source that summarises, and the code stands. A Source that cannot summarise
    gives no answer for `OnSummarize`'s to contradict, and over `Rows` the grid makes its own source, which
    `OnSummarize` answers in place of, as the core's `onSummarize` does over rows it holds (ADR-0440).)*
- **The answer is dropped unless it answers the current question.** A change of selection clears
  the figures at once and shows a pending mark; the question in flight is cancelled and its late
  answer discarded (ADR-0025's rule). An answer under a stale Row Sequence Version shows nothing.
  **The previous selection's figures are never left standing** beside a new selection: they would
  read as its total. A pending mark shown after a delay was rejected for the same reason Find's
  answer is not timed: the outcome would depend on timing (the sixth principle).
- **The rows changing under a standing selection asks again.** A new Window, a Source's change, an
  edit — anything that tells the grid the values may have moved — clears the figures and asks
  again. **The grid does not throttle**; a Consumer with a fast-moving live feed throttles its own
  answers. The values summed are the ones on screen, the Overlay applied
  ([ADR-0007](./0007-edits-are-an-overlay-owned-by-the-consumer.md)): a total that still showed the
  value before an edit would be a lie the user just watched being told.
- **There is no cap.** Selection is cheap and is not capped (the fifth principle). A Consumer that
  will not sum a million rows **declines with a reason**, and the reason is shown in place of the
  figures. **A partial figure is never shown.** `InMemoryGridSource` never declines.
  *(2026-10-13, decided with the user: ExSheet shows no numeric figure when the Selection holds a cell whose
  Formula it refused (a Refused Formula, ADR-0047), and says why.)* *(2026-10-13: it declines, Count withheld
  too, as every other figure is, since a partial figure is never shown; its reason names the cell and what it
  shows: "No figures: ExSheet refused the Formula in A3 with #VALUE! because it cannot answer it as Excel does,
  so a figure over it would not be Excel's." `SheetCommandIds.SummaryRefused` words it in another language,
  asked of a substituted Chrome first and then of `CommandLabel` (ADR-0203), `{0}` standing for the cell and
  `{1}` for what it shows.)*
- **With nobody to answer, nothing is shown** beyond the count the grid makes itself. Unlike
  Ctrl+F, the user asked for nothing, so a refusal would be noise. `CanSummarize` tells a Consumer
  whether the figures can appear.

## What each figure means

**The figures mean what Excel's do, and what ExPivot's Aggregations of the same names mean.** One
definition, in one place — `ExGrid.Data` — serves both, so a pivot cell's Sum and the status bar's
Sum over the same records cannot disagree.

| Value in a cell | Count | Numerical Count | Sum, Average, Min, Max (the figures that read numbers) |
|---|---|---|---|
| A number (any CLR numeric type) | counted | counted | included |
| Text, including `"123"` | counted | — | — |
| A Boolean | counted | — | — |
| A date | counted | — | — |
| Blank (null) | — | — | — |
| An error (ExSheet's and ExPivot's error values) | counted | — | no figure |

- **A date is not a number** — ExPivot's rule (ADR-0060/0064), not Excel's. Excel's dates are
  serial numbers; ExGrid's are `DateTime` and `DateTimeOffset`, and a serial number for one needs
  an epoch and a time zone the grid would have to invent. A plausible number made from an invented
  basis is the quiet wrong answer. *(This reverses an answer given earlier in the same grilling,
  which had dates summed as Excel sums them; the conflict with ExPivot surfaced when the shared
  definition was placed.)* A date's Min and Max may be added later, by an ADR, if they are wanted.
- **Integer and Decimal values are summed exactly**, as PV-4 sums them. Double values are summed
  as ExPivot sums them.
- **An error among the values leaves Count and Numerical Count**, and no other figure: Excel's status
  bar, as the seventeenth Windows run read it (below). *(It first read "leaves only Count", what Excel
  was understood to do.)*
- **A cell covered by two ranges counts once.** Hidden columns are not summarised. An Action Column
  is blank. A Template Column contributes its value accessor's answer, never its markup — the rule
  copy follows ([ADR-0005](./0005-copy-refuses-rather-than-truncates.md)).
- **What is visible is summed, whatever it is.** A Total row ([ADR-0024](./0024-row-kind-is-a-declared-role-not-a-hierarchy.md))
  and a pivot's subtotals are summed with the rest when they are selected, as Excel sums them. Row
  Kind carries no aggregate meaning, and a summary that skipped some visible cells would break the
  one promise the status bar makes.
- **The figures are formatted with the Focus's format**: Excel's rule, read in a Windows run (below),
  is the active cell's format for every figure but the counts. On a grid the Focus's format is its
  column's.

## Each product answers for itself

- **ExGrid** asks its answerer as above.
- **ExSheet** answers from its own cells, which it holds: the values of formulas, not their text,
  and every cell of a spilled array. Its formula engine keeps its own arithmetic — IEEE doubles,
  answering as Excel does ([ADR-0047](./0047-the-formula-engine-is-exsheets-own-and-answers-as-excel-or-not-at-all.md))
  — and does not move to the shared definition in this decision.
- **ExPivot** answers from the cells it lays out, subtotals and grand totals included.

## Where it is shown

**The core produces the figures; Chrome draws them** ([ADR-0010](./0010-chrome-seams-column-menu-editor-loading.md),
ADR-0014). A new Chrome seam draws the Selection Summary; the built-in Chrome puts it in the status
line, which is shown whenever two or more cells are selected, and the MudBlazor Wrapper draws its
own. The figures are also exposed to the Consumer, who may put them in an application-wide status
bar and resolves which grid is meant ([ADR-0018](./0018-multiple-instances-must-be-independent.md)).

- **Which figures are shown is the Consumer's state.** The built-in Chrome offers Excel's
  right-click menu over the status line; the grid reports the choice and holds nothing.
- **It is not announced.** The figures are plain text in the status line, read when the reader goes
  to them. A live region that spoke a total at every arrow key would be noise; a Consumer that wants
  it announced builds it from the exposed figures.

## The shared definition, and what it costs

**`ExGrid.Data` holds the definitions of ExPivot's eleven Aggregations**: what each counts and
includes, and how a result is finished from its parts (counts, sums, sums of squares). ExPivot's
columnar accumulator stays in `ExPivot.Engine`, shaped for Snapshot slices, and produces those
parts. The Selection Summary uses six of the eleven.

**ExGrid therefore references `ExGrid.Data`.** This is not ExGrid adopting the Snapshot, which
[ADR-0064](./0064-the-snapshot-is-the-familys-immutable-data-held-in-columns.md) still leaves to an
ADR of its own after measuring: a grid's rows are still the Consumer's objects, and nothing here
changes Row Identity. It does make DA-1 untrue as written, and it puts the aggregation definitions'
criteria inside ExGrid's release (Definition of Done §2).

## Refined while implementing *(2026-10-05)*

- **The strip stands whenever the grid can summarise**, figures or none; the figures appear once
  two or more cells are selected. Shown only while two cells were selected, the status line would
  take its strip from the Viewport at the first Shift+arrow and give it back at the next click — a
  Fill-height grid's rows would jump under the user's hand. A grid that cannot summarise is
  unchanged. The summary box keeps one line's height while it says nothing.
- **What "the rows moved" means to the grid.** The grid compares the rows a new Window holds with
  the rows the old one held at the same positions, by the row type's equality, and the row count;
  a Window that only scrolled moves nothing. An edit, a paste, a fill or a clear the grid hands
  over asks again after the Consumer's handler. A change the grid cannot see — outside the Window,
  a recalculation — is told through `RefreshSummaryAsync()`, which ExSheet calls after every change
  to the Sheet.
- **The figures menu is offered only where `SummaryFiguresChanged` has a delegate**, since the grid
  holds no choice and nobody else would. ExSheet and ExPivot are the grid's Consumers and hold the
  choice themselves, so the menu works on every Sheet and every report.
- **ExSheet's dates are numbers.** A Sheet date is a serial number shown with a date format
  (ADR-0047), so summing it invents nothing; the table's "a date is not a number" is about a
  `DateTime` in a grid row, which has no serial number.
- **A server's parts merge into the same definition.** `AggregateAccumulator.Merge` folds a
  server's `COUNT`, `SUM`, `MIN` and `MAX` in by the arithmetic that merges two pivot leaves; the
  demo API server answers that way in SQL and is held to the reference (SM-8).
- **The figures wear the Focus's format, and the answerer may write it** *(2026-10-06, found
  when the Docs Site's budget recording showed `Sum: 136.159396402943` under cells that read
  `(51)` and `-1.0%`)*. A Sheet's formats are its cells', not its columns', so "the Focus's
  column's format" could not reach them. The request now carries the **Focus**, and an answer may
  carry each figure's **text**: ExSheet writes Average, Min, Max and Sum in the Focus cell's Number
  Format, ExPivot in the Focus cell's Value Field format, and the grid formats the rest itself.
  Excel shows its status bar in the active cell's format, so this is Excel's rule, not a guess;
  the Windows run still reads what Excel does across mixed formats. *(Read 2026-10-12: the active
  cell's format, whatever the others'.)*
- **A Focus column's format that cannot take the figure** — one written as `(int)v` — falls back
  to the figure's own text rather than to nothing. Counts are whole numbers in the invariant
  culture; an unformatted `double` shows ten significant digits, as Excel's status bar does.
  *(Script Core, 2026-10-26: a TypeScript format takes the column's own values, which are numbers,
  so it is handed the figure's `number`; it cannot take the exact decimal the C# core hands a
  decimal column's format. Where a figure was summed exactly and its `number` does not carry it to
  the ten decimal places its own text keeps — a Sum past 2^53, an Average of such sums — the format
  would show it rounded, so the figure's own exact text is shown instead. A format that throws a
  `TypeError` on a `number`, one written for `bigint` values, falls back as `(int)v` does.)*
- **SM-7 and the format rule were implemented without waiting for the Windows run**, as the user
  asked: an error among the values leaves Count, and the Focus's column's format is used. Both
  stand to be corrected by the run. *(The run, 2026-10-12, corrected SM-7 — Numerical Count stands
  beside Count — and confirmed the format rule.)*

## The strip can be switched off *(decided with the user, 2026-10-06)*

The strip that stands whenever the grid can summarise (above) reaches every grid bound to
`GridSource.From` without its Consumer asking — a visible change to grids that were finished
before the Selection Summary existed. **`ShowSelectionSummary` switches it, and it is on by
default**, so a new grid has Excel's status bar as Excel does, and an existing page that wants its
old look back writes one parameter. Off takes the strip and its figures off the grid. A Consumer that
listens to `OnSelectionSummaryChanged` is still told, because a status bar of the application's own
is the other place the figures belong (ADR-0018); with nobody listening either, nothing is asked.
ExSheet and ExPivot carry the same parameter to the grid they draw. *(Corrected the same day: it
first read "off means off entirely… `OnSelectionSummaryChanged` stays at None", which left a page
that shows the figures in its own footer — the Docs Site's blotter — with no way to have them.)*

Rejected: **opt-in** (off by default), which would hide the feature from every grid that could
have it for free; and **a strip only while two cells are selected**, rejected above for moving the
Viewport.

## The walk of a new Window *(decided with the user, 2026-10-07)*

*(The grilling of live data continued, Q5, on ticket 01's measurement:
[`2026-10-06-macos-live-update-costs-cc`](https://github.com/exgrid/ex-grid/blob/v0.7.0/verification/2026-10-06-macos-live-update-costs-cc/README.md).)*

- **The grid walked every new Window**, from its top to the first changed position, to learn whether the
  rows moved. It did so whether or not a figure stood, and whether or not a source vouched for the
  Window. Under live data at 10⁶ rows that was up to 11 ms on CoreCLR and about 130 ms in the browser.
- **The walk now runs only while figures stand or are being asked for.** With no figure, nothing can be
  wrong, and the stamp moves so that the next question asks afresh.
- **It compares the selected positions only.** The figures are taken over the Selection, so a row that
  moved outside it changes no figure, and the cost follows the Selection's rows in the Window rather than
  the Window.

## Read in a Windows run *(2026-10-12)*

The seventeenth Windows run read Excel's status bar under the gestures this decision left to it
(`verification/2026-10-11-windows-17/`, Part B's b5 to b8), all six figures ticked.

- **An error among the values leaves Count and Numerical Count.** Over `1`, `2`, `=1/0`, `x` and a blank, Excel
  shows `Count: 4    Numerical Count: 2` and no other figure (b5); with the error cleared, all six (b6). An error
  is counted and is never a number, and every figure that reads numbers is shown nowhere. The family followed:
  `Aggregation.CountNumbers` answers beside `Count` where an error is among the values, in ExSheet, in ExPivot
  (its own cells and a server's parts alike) and through `GridSummaryCells`. *(It read "leaves only Count", as
  Excel was understood to do; the run showed Numerical Count beside it.)*
- **A Boolean is counted and not numerically, and ExSheet's dates are numbers**, as the table and the refinement
  above say: over `1`, `TRUE`, the date 46306 and `x`, Excel shows `Count: 4`, `Numerical Count: 2`, `Max.: 46306`
  and `Sum: 46307` (b7). One cell shows no figure.
- **Every figure but the two counts wears the active cell's format, whatever the other cells' formats.** Over
  `1,000.00` and `2000%`, Excel shows `Sum: 1,020.00` from the first and `Sum: 102000%` from the second (b8). This
  is the rule ExSheet and ExPivot already followed, to the cell; a grid's formats are its columns', so the Focus's
  column's format is the same rule on a grid, and it stays.

## The Script Cores take the one definition too *(2026-12-14)*

The move of the family to TypeScript (ADR-0350, ADR-0370) gave the Selection Summary and ExPivot's engine each a
transcription of the Aggregations of its own, `@ex-grid/core`'s summary accumulator and `@ex-grid/pivot-engine`'s
parts, where this decision puts one definition in the data package: a Known limitation from 0.2.0 to 0.4.0 (DA-18).
`@ex-grid/data` now holds it, as `ExGrid.Data` does: the parts, how a value is folded into each, how two merge, how
one is finished, how an Aggregation is read from them, and an `AggregateAccumulator` over them, with the decimal
arithmetic they compute in. Both Script Cores answer through it, and no figure moved: the shared cases of
`tests/cases/data/aggregation.json`, written by `ExGrid.Data`, hold the two definitions to each other and both
products to them. Nothing is decided anew; the implementation now says what this decision said.

## Considered options

- **The grid sums what is in the Window, and shows nothing past it** — rejected. The figures would
  appear and disappear as the user scrolled, and the outcome would depend on where the Window
  happened to be.
- **Leave it wholly to the Consumer** (ADR-0014 as it stood) — rejected. Every Consumer would
  define a total its own way, and nothing would hold a remote source to the reference.
- **Keep the previous figures until the new answer arrives** — rejected: they read as the new
  selection's.
- **A separate implementation in ExGrid, held to ExPivot's by a shared table of tests** — rejected
  in favour of one definition in one place.
- **The definitions in ExGrid, with `ExPivot.Engine` referencing ExGrid** — rejected: the engine
  runs on a server with no UI, and a Blazor component package is the wrong thing for it to depend
  on.
- **Moving ExSheet's SUM, AVERAGE and the rest onto the shared definition** — not now. ExSheet's
  arithmetic is the double Excel uses, by contract; ExPivot's and the grid's is exact. Whether
  ExSheet shares the classification of values is ExSheet's decision to take.
- **Excel's dates as serial numbers** — rejected, above.
- **Clicking a figure to copy it**, as current Excel does — deferred. The clipboard is an
  allowlisted use (ADR-0021), so nothing stands in the way of adding it later.

## Consequences

- New public types and members, named when implemented: a request and result for the summary, a
  decline reason, the figures enumeration, `IGridSource.CanSummarize` and `SummarizeAsync` with
  defaults, `GridSource.Fetch`'s `summarize`, `OnSummarize`, the shown-figures parameter and its
  change callback, and the Chrome seam.
- **ADR-0014's "sums and averages are the Consumer's job" now reads: the Consumer computes them,
  and the grid asks for them by this ADR.**
- **ADR-0060's Aggregation definitions move to `ExGrid.Data`**; their meaning is unchanged.
- **ADR-0019's "ExGrid has no dependencies" gains its one exception**, `ExGrid.Data`, which has none
  of its own.
- **The glossary gains Selection Summary.**
- The Definition of Done gains §31 (SM), and DA-1 is amended.
