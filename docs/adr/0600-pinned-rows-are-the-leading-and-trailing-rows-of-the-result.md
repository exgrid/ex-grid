# Pinned Rows are the leading and trailing rows of the result

*Decided with the user on 2026-12-14, in the project thread "Add pinned rows to ExGrid": proposed with
options before any code was written, and the user chose option A with both edges (section 1). Status:
**decided**. Sections 2, 3, 6 and 7 were revised the same day as the implementation measured them; each
revision says what the proposal said.*

This amends [ADR-0004](./0004-cap-the-cells-touched-per-frame.md) (what stands outside
virtualisation), [ADR-0012](./0012-anchor-focus-and-keyboard-navigation.md) and
[ADR-0204](./0204-the-page-follows-what-a-move-reveals-and-a-scripted-focus-asks-whether-the-keyboard-is-still-here.md)
(what a reveal clears), [ADR-0045](./0045-exgrid-is-a-desktop-grid.md) (suspended pinning),
[ADR-0207](./0207-the-view-state-travels-as-json-through-an-entry-point-of-exgrids-own-each-operand-with-its-type.md)
(what the View State would carry; revised below, it carries nothing new yet), and [ADR-0046](./0046-exsheet-is-a-general-purpose-sheet-drawn-by-exgrid-as-its-consumer.md)'s
table (ExSheet's frozen rows leave Later).

## Context

ExGrid holds columns against the Viewport's left edge (Pinned Columns, ADR-0004) and nothing against its
top or bottom edge but the header. Three things wait on that:

- **A totals row that stays in view.** The most asked-for neighbours of this feature in other grids are a
  summary row, a sticky group total and a total footer (the research of 2026-12-10, from MUI X's and AG
  Grid's trackers). ExGrid can already paint a Total row (Row Kind, [ADR-0024](./0024-row-kind-is-a-declared-role-not-a-hierarchy.md)),
  but it scrolls away with the rest.
- **ExSheet's frozen rows.** ADR-0046 keeps them in Later with the reason "ExGrid has no pinned rows; a
  core change".
- **`.xlsx` frozen panes.** ExSheet's reader says a sheet "has frozen panes, which are not carried"
  ([ADR-0330](./0330-exsheet-opens-and-saves-xlsx-with-a-reader-and-writer-of-its-own.md)). It can carry
  the columns half today and the rows half once rows can be held.

What other grids do, read 2026-12-14:

- **AG Grid has two kinds.** Rows of the grid pinned in place (`isRowPinned`, or by the user from the
  context menu), which sort, filter and select with the grid; and rows handed beside the data
  (`pinnedTopRowData`, `pinnedBottomRowData`), which the user cannot change and which are never sorted,
  filtered or selected ([AG Grid: Row Pinning](https://www.ag-grid.com/react-data-grid/row-pinning/)).
- **MUI X has the second kind only** (`pinnedRows: { top, bottom }`, Pro). Its page lists selection
  among the features pinned rows do not support
  ([MUI X: Row pinning](https://mui.com/x/react-data-grid/row-pinning/)).

Fixed row height ([ADR-0013](./0013-fixed-row-height.md)) is untouched by any option here: every pinned
row is a row of the one height.

## Decision

### 1. What a Pinned Row is *(the user's choice: option A, both edges)*

**Option A, chosen: a position in the result.** The leading N rows and the trailing M rows of the
result are held against the Viewport's top edge (under the header) and its bottom edge, while the rows
between them scroll. Which rows those are is the Consumer's order, as it is for Pinned Columns: "the
leading N" with the order the Consumer owns expresses it, and the grid holds no flag on a row.

- They stay rows of the result, in index space ([ADR-0011](./0011-selection-is-rectangles-in-index-space-and-is-dropped-on-reorder.md)).
  The Selection, copy, paste, fill, Delete, Find, the Cell Editor, Row Marks, Row Kind and Row Stripes
  treat them as the rows they already are. **No rule is defined a second time.** A total row the user
  selects copies into Excel with the rows above it, as it does today.
- It serves all three needs with one change: a total row the Consumer keeps last is held at the bottom;
  ExSheet's frozen rows and an `.xlsx` sheet's frozen pane are its leading rows, as in Excel.
- It is the shape Pinned Columns already have, so ADR-0004's and ADR-0011's reasons carry over: position
  and pinned-ness are one fact, so no gesture can change one without the other.

**Option B: rows the Consumer hands beside the result**, as `pinnedTopRowData` and MUI's `pinnedRows`.
They are outside index space, so they are never sorted, filtered, counted or selected. It fits a totals
row, but not ExSheet: a frozen row in a Sheet is an ordinary row, typed in and copied like any other. A
row with no index cannot be in a Selection, so the total could not be copied, and every rule of the
Selection would need a second answer for "a row that is not a row". It would also leave ExSheet's frozen
rows waiting for another core change.

**Option C: both**, A now and B later if a Consumer asks for rows outside the result. Nothing in A
prevents B later.

**Also asked: top and bottom, or top only.** The user chose both edges in one change, as recommended. The bottom
edge is where a total footer stands, which is most of the demand; the top edge is ExSheet's and `.xlsx`'s.
Top only would ship ExSheet's need first and leave the totals row for later.

### 2. Declared as two counts, which the View State does not carry yet

`pinnedRowCount` (leading) and `pinnedTrailingRowCount` (trailing) are grid options beside
`pinnedColumnCount`, whole numbers of at least 0, and C# parameters `PinnedRowCount` and
`PinnedTrailingRowCount` on Blazor's ExGrid. A count that is not a whole number of at least 0 is refused
by name.

- **Neither count is View State.** *(Revised 2026-12-14. The proposal made the leading count View State, as
  the pinned columns are.)* The View State saves what a user changed, and no gesture changes either count:
  the Consumer sets both, so a saved count would only restore what the Consumer already says. The leading
  count joins ADR-0207's JSON with the first gesture that pins a row, ExSheet's Freeze Panes (section 8).
  **The trailing count stays out** even then: it says where the Consumer keeps its totals, which is the
  shape of its result, not a view a user saves.
- No user command pins a row in this ADR. Excel's Freeze Panes, which sets the rows and the columns at
  the Focus in one act, is ExSheet's to add when its frozen rows are built (section 8).
- **Where the result holds fewer rows than both counts together**, the leading rows take what there is
  first, and a row is never held at both edges.

### 3. They stand outside virtualisation and are always painted

A band under the header holds the leading rows, and a band at the bottom of the Viewport the trailing
rows, each held by `position: sticky` inside the one scroll container, as the header is (ADR-0004's
"The header moved inside the scroll container"). Their cells under the Pinned Columns are sticky on both
axes, as the header's corner is.

*How, as built (2026-12-14):*

- **The bands are the scroll content's own children, beside the rows' layer, never inside it.** Measured in
  Chromium before building: a sticky box inside the rows' layer, which is moved by a transform (ADR-0053),
  is held against the scroll container as if the transform were not there, and stood where the
  untransformed layer would be (450 px down, where 30 was asked). The top band follows the header in the
  flow; the bottom band follows a filler as tall as the rows between, so its place in the flow is the end
  of the rows and its sticky `bottom: 0` holds it at the Viewport's bottom edge until the end is reached
  (a margin in place of the filler was measured too, and the band did not rise: a sticky box stays inside
  its margin box's containing block). Neither adds to the content's height, which the spacer states.
- **Each band holds its own Selection layers** (shade, pinned, scrolling, and the Row Headings' Heading
  Marks), the same rectangles cut to the band's rows; a range across a band's edge is painted in both, its
  edge open where it crosses. *(2026-12-28: a range that ends at the band's edge has that side of its
  outline inside, on either side of the edge, and is outlined by the layers over its own rows alone;
  [ADR-0008](./0008-selection-is-painted-by-an-overlay.md)'s note of that day.)* The Cell Editor and the Keyboard Field stand in the band of the row they are
  over.
- **A band takes no press.** It is `pointer-events: none`, so a press falls to the rows' layer beneath, which
  reads the cell by arithmetic as it always has (ADR-0004), with the band's pixels answered as the band's
  rows. An Action, a Row Mark's box and a Reference Outline's grip in a band take their own presses, as
  among the scrolling rows. *(2026-12-24: the Cell Editor does too. It did not, so a press in it to place the
  caret fell to the row beneath, and committed the edit.)* The bands clip what they hold (`overflow: clip`, which, unlike `hidden`, makes
  no scroll container of them), and each draws a rule on the edge it meets the scrolling rows at.
- **The rows' layer still holds the whole slice** under the bands, so it covers the readable area as before;
  the slice's rows that are pinned are left out of it, and their room kept by its padding.

- **They cost directly**, as Pinned Columns do: each pinned row is painted at every scroll position. The
  counts are not capped (a cap belongs on what cannot be executed, the spine's fifth rule), but the
  Docs Site says what they cost.
- **The scroll height does not change.** The leading rows occupy the content's first N row heights and
  cover the Viewport's first N, so the two cancel, as the header's do. The trailing rows stand where they
  would stand when the Viewport reaches the end. The arithmetic of ADR-0013 and ADR-0053 is untouched;
  what changes is which rows the scrolling slice needs (those under a band are left out of it, as columns
  under the Pinned Columns are) and what a reveal clears.

### 4. A reveal clears both bands

A row scrolled to its own offset lands under the leading band; one scrolled to the Viewport's bottom
lands under the trailing band. The reveal subtracts both bands' heights in one place, as
`ScrollLeftToReveal` subtracts the pinned width (ADR-0004). A pinned row never needs revealing
vertically (ADR-0012's rule for a Pinned Column), so Ctrl+Home on a grid with pinned rows scrolls to the
top as it does without them, and Ctrl+End to the end: a key that goes to the result's first or last row
(Ctrl+Home, Ctrl+End, and Ctrl+Up or Ctrl+Down to the end) takes the scrolling rows to their start or end
with it, though the row it reaches is already shown. PageUp and PageDown move by the whole rows the room
between the bands holds. ADR-0204's scroll padding and scroll margin take
the bands as they take the header and the Pinned Columns.

### 5. Suspended while they would leave nothing to scroll

As Pinned Columns are (ADR-0045): **while the room between the two bands is less than one row**, every
row scrolls together, as if nothing were pinned, and pinning comes back when the box grows. The counts
asked for are untouched. A Focus moved into a scrolling row can then never stand under a band where the
reader cannot see it.

### 6. The source hands them wherever the Viewport stands

The grid holds no row beyond what the source hands it ([ADR-0160](./0160-the-grid-holds-no-consumer-row-beyond-the-window-it-was-given.md)),
and the Window is one run of rows. So the source is told the counts, and its state hands the pinned rows
at their positions beside the Window, as `beyond` hands rows at positions today
([ADR-0440](./0440-over-the-script-core-what-a-grid-paints-comes-with-each-row-and-what-the-consumer-answers-later-is-asked-in-its-turn.md) section 5):

- `GridSource.setPinnedRows?(leading, trailing)` and `GridSourceState.pinned?: readonly BeyondRow<Row>[]`.
  A row the Window holds as well is the same row.
- **A grid given a count above 0 over a source that has no `setPinnedRows` refuses by name**, rather than
  paint an empty band that looks like rows still loading (the spine's first rule).
- The bundled sources answer it: `GridSource.from` from the rows it holds, `GridSource.fetch` by asking
  the head and the tail of the result beside the Window, discarded with the rest when the question
  changes ([ADR-0025](./0025-what-the-bundled-fetching-source-promises.md)).
- *As built:* `GridSource.fetch` reads the Pinned Rows its Window does not hold once each, in an epoch a
  restart, an answer that moved the order or the total, or one that carried a change of data ends. A
  Pinned Row read in an earlier epoch is neither kept nor taken, and an answer whose total is not the
  Window's is not taken: its rows would stand at positions the Window does not agree with. Until they land
  the band paints Placeholders.
- *On Blazor:* the C# sources say so by implementing `IPinnedRowsSource<TRow>` (`OnPinnedRowsChanged`,
  `PinnedRows`), which `InMemoryGridSource` and `FetchingGridSource` do; the component sends each Pinned
  Row past the rows it sends, from the Window where it holds it and otherwise from `PinnedRows`, as it
  sends `beyond`. A Consumer's own C# source that is not one is refused by name, as in the browser.

### 7. A total row's place is the Consumer's order, and `GridSource.from` can keep one last

The grid sorts nothing, so a total row stays last because the source puts it last. A Consumer's own
source does that already. The bundled in-memory source sorts and filters every row it holds, so it takes
`trailingRows` (`GridSource.from(rows, { trailingRows })`, and in C# an overload of `GridSource.From`): a
function of the Consumer's that is handed the result's rows, sorted and filtered, and answers the rows
that stand after them. *(Revised 2026-12-14: the proposal named `leadingRows` too. It is left out: the
leading rows of an in-memory result are its first rows under the Sort in force, and a row that must lead
whatever the Sort is a second kind of row, option B, which no one has asked for.)* They are never sorted or filtered,
they count in `totalCount`, and the function is asked again whenever the result changes, so a total
follows the Filter and an edit and is never a figure of rows the user no longer sees. The grid still sums
nothing: the Consumer's function does.

They are not the source's rows: `replaceRow` and a Replace All do not reach them (Replace All plans over
the result alone), the value list does not offer their values, and a Row Mark is not kept for them. A
Consumer makes a totals row read-only with a column's `editable` asked of the row
([ADR-0520](./0520-a-columns-editable-may-be-asked-of-the-row-and-a-write-is-judged-on-every-cell-it-covers.md)). Each trailing row is a row of its own, neither
one of the result's nor, under a Row Key, under one of its keys, or it is refused by name. Without a Row
Key a trailing row asked for again is the row at its place changed; under one, the Row Sequence Version
moves when the trailing rows' keys move, and with either when their count moves.

The Selection Summary sums what is selected, a Total row among it, as ADR-0130 already says; selecting a
whole column with its total therefore counts the total too, as it does today wherever a Total row is in
the result.

### 8. ExSheet's frozen rows and `.xlsx` frozen panes follow in their own pull request

ExSheet takes the leading count as the Sheet's frozen rows, and its reader and writer carry a frozen
`<pane>` (`ySplit` and `xSplit` with `state="frozen"`) as the leading rows and the pinned columns.
ADR-0046's "Frozen rows" row moves to the first version when that lands, and ExSheet's Freeze Panes
command is decided there. This ADR changes ExGrid's core only.

*(2026-12-22: decided in [ADR-0730](./0730-a-sheets-frozen-panes-are-document-data-shown-as-its-pinned-rows-and-columns.md).
A Sheet's Frozen Panes are state of the Sheet, recorded in its document and its `.xlsx`, and ExSheet hands
them to the grid as the leading count and the Pinned Columns. Freeze Panes sets the Sheet's state, not the
grid's view, so it is not the gesture section 2 waited for: the leading count stays out of View State. The
reader and writer carry a frozen `<pane>` as this section said.)*

### 9. Not with a pager, yet

Under a pager ([ADR-0015](./0015-paging-is-another-driver-for-range-requests.md)) the scrollbar spans one
page, and whether a pinned row belongs to the result or to the page is a question of its own. A grid
given a pager and a pinned row count is refused by name until a Consumer asks.

### 10. A group row is held by where the page stands *(added 2026-12-22)*

[ADR-0711](./0711-an-open-groups-row-is-held-under-the-header-while-its-rows-scroll-by.md) holds the row of an open group under
the leading band while its rows scroll by. It is not a Pinned Row: which rows are held follows the scroll offset, and no count names them.

## Rejected

- **A flag on a row** (AG Grid's `isRowPinned`). A row pinned from the middle of the result stands out of
  index order, so a rectangle of the Selection would cover rows that are not next to each other on
  screen, which ADR-0011 rules out; and pinned-ness would stop being one fact with position, as ADR-0011's
  "A drag never crosses the pinned boundary" explains for columns.
- **Option B alone**, for the reasons in section 1.
- **A band outside the scroll container.** Two containers drift (ADR-0004's reason for moving the header
  inside), and a band that the scroll container does not hold could not take the Pinned Columns' sticky
  cells.

## Consequences

- `CONTEXT.md` gains **Pinned Row** beside Pinned Column (_Avoid_: frozen, sticky, floating, footer,
  summary row).
- The React and Blazor DemoHosts have a `/pinned-rows` page (two thousand trades and a totals line), which
  layer 3 drives on both.
- The Definition of Done gains criteria for: the bands' places at every scroll position, the slice
  leaving out rows under a band, a reveal clearing both bands, a range across a band's edge painted in
  both layers (ADR-0206), suspension on a short box, the refusal over a source without
  `setPinnedRows`, and `trailingRows` following the Filter.
- The Script Core, the React and Blazor adapters, the C# parameters, the Docs Site's ExGrid page (prose
  and an Example with a total row), and a Change Note move with it.
