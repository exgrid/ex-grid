# A row may have a height of its own, named by the source for the whole result

*Asked for by the user on 2026-12-24, with what rests on it: items 10 to 13 and 38 to 40 of the comparison with other
grids and with Excel. The user doubted that virtualisation allowed it, and asked for a
careful design and its implementation if it did. It was measured first (Context), and shown to the user with this
design before the code was written. How, sections 1 to 8, is the design as built.*

This rewrites the decision of [ADR-0013](./0013-fixed-row-height.md): one row height for every row becomes the case in
which no row has one of its own. It amends [ADR-0053](./0053-the-scroll-height-is-compressed-above-the-browsers-layout-ceiling.md)
(how tall a result may be) and what [ADR-0008](./0008-selection-is-painted-by-an-overlay.md),
[ADR-0010](./0010-chrome-seams-column-menu-editor-loading.md), [ADR-0012](./0012-anchor-focus-and-keyboard-navigation.md),
[ADR-0600](./0600-pinned-rows-are-the-leading-and-trailing-rows-of-the-result.md) and
[ADR-0711](./0711-an-open-groups-row-is-held-under-the-header-while-its-rows-scroll-by.md) computed by multiplying a row's index.

## Context

ADR-0013 compared three ways and kept the first:

- **A. Fixed.** A row's place is one multiplication.
- **B. Declared variable.** Someone says every row's height, and a row's place is a sum. It was called coherent, and
  refused "for now", because no Consumer needed it and the grid holds only a Window (ADR-0001), so each would have had
  to own the sums and push them.
- **C. Measured variable.** A row is as tall as it paints. It was refused outright, and is again: it needs a layout read per
  row on the path to a paint, and the scroll bar would be an estimate.

The need has come: wrapped text, Excel's row heights, a master row's detail, and merged cells all rest on it. What stood
against B was its cost to a Consumer and a fear for its cost in the browser. Both were looked at on a prototype of this core, over
1,000,000 rows, headless Chromium in a 4-core container on 2026-12-24:

| | one height | heights of their own |
|---|---|---|
| Script work per frame while scrolling, with as many rows on screen | 15.6 to 17.9 ms | 15.2 to 17.6 ms |
| Adding the heights up, once | nothing | 15 ms |
| One row's height changed | nothing | 8 ms |

A row's place is found by a search among the sums, about twenty steps at a million rows, a few times a frame. The rest of a
frame is the same rows painted the same way.

## Decision

### 1. The source names the heights, for the whole result, by position

`GridSourceState.rowHeights` is a `RowHeights`: runs of rows at one height, by position in the result as it is sorted and filtered
now. A row not named stands at the grid's `rowHeight`. In C# a source that has them is an `IRowHeightsSource`.

- **Whole, because a place is a sum.** Where row 900,000 stands depends on every row above it, so heights for the Window alone would
  be no answer. The source is the one party that knows every row (ADR-0001).
- **By position, because that is what the grid asks.** The height belongs to a row, and the source moves it with the row under a Sort.
- **Immutable, and the same object while none changed.** The grid adds them up once per object.
- **The bundled source does it for the Consumer.** `GridSource.from`'s `rowHeightOf` answers one row's height, and is asked of every row of the
  result each time the result changes; `rowHeightsChanged()` has it asked again. This removes the obligation ADR-0013 refused B for.
- **A server names them with a page.** `GridPage.rowHeights` holds for the whole filtered result. A page that leaves them out stands by the ones
  held while the order token and the total stand, and otherwise every row is at the grid's height until a page names them.
  A height named past the total is refused as a page that contradicts itself.

Rejected: **a height as a member of the row or a callback the grid calls.** The grid would have to ask for rows it does not hold, and
could not tell a change without asking every row again.

### 2. The grid measures none, still

A height is said, never read from the page (ADR-0021's rule, ADR-0350 section 6). What a wrapped text needs can be
computed from the font's widths (ADR-0630), and is a decision of its own.

### 3. Heights are held in 64ths of a pixel

It is the browser's own layout unit, so the sum and the layout agree, and a sum of a million of them is exact in a double: a row stands
in the same place however the heights above it were added. A height is at least 1 px. **A row that is not shown is left out of the
result**, as a closed group's and ExSheet's hidden rows are (ADR-0710, ADR-0731); a height of 0 is refused by name.

### 4. A result that names none takes the path it took

Where no row in the result has a height of its own, a row's place is `index × rowHeight`, by the same code as before, bit for bit. Under a
pager the page's rows are placed from the first of them.

### 5. Up to 134,217,712 px, compressed

ADR-0053's refusal at 33,554,428 px tells the Consumer to choose a shorter row or a pager. A result with heights of its own cannot be made
to fit by a shorter `rowHeight`, and one row dragged tall must not refuse a million. So such a result may be four times as
tall, and its scroll height is compressed as a zoomed page's already is: one pixel of the scroll bar is at most four of the content, and a
wheel notch still moves less than a Viewport. Past that it is refused by name. Rows of one height keep ADR-0053's guard.

### 6. The row at the top edge stays

When heights above the rows on screen change, the row at the top edge and how far it was scrolled into stay, and the scroll offset is
what moves. A row dragged taller far above, or a server's page that names heights, does not take away what is being read. It is the rule another
`rowHeight` already follows.

### 7. A row taller than the Viewport

- **A reveal shows it from its top**, and leaves it where it is while it fills the Viewport: its cell is in view whichever part shows.
- **PageDown goes on by the rows that fit** after the Focus, and PageUp by those before it, at least one. The two are each other's
  inverse only where the heights are equal, which is Excel's too.

### 8. What stands inside a taller row

- **The first line stays where a row of the usual height has it.** The grid's own text does not move because its row grew. Where else in the
  row it may stand is a decision of its own. A row shorter than usual has its line as tall as it is.
- **A run of `#` is one line**, however tall its row: the run hides the rest of itself, where a row of the usual height hid it (ADR-0016).
- The Row Heading's label is centred, as Excel's is.
- The Cell Editor has its cell's box, with its line where the cell's first line is.
- Row Stripes count rows, not pixels (ADR-0028).
- **Pinned Rows and Held Group Rows keep their heights** in their bands: a band is the sum of its rows. No more group rows are held than take half
  the room, summed from the outermost (ADR-0711 section 4).
- **The header is not a row**: `headerHeight` stands.

## What crosses to a Blazor page

The heights are the whole result's, and a scroll changes none of them. So `ExGrid` sends them to its Script Core once, as three numbers a
run, and each state names the version it was read under. Over a Blazor Server circuit a million rows of differing heights are about 6 MB
once, and nothing per scroll; a result with a few taller rows is a few numbers.

## Consequences

- `CONTEXT.md` gains **Row Height** and **Row Heights**. ADR-0013, 0028 and 0053 carry notes that point here.
- The Definition of Done gains VZ-57 to VZ-62.
- A row whose height alone changed is resized without repainting its cells (ADR-0003).
- [ADR-0046](./0046-exsheet-is-a-general-purpose-sheet-drawn-by-exgrid-as-its-consumer.md)'s and
  [ADR-0330](./0330-exsheet-opens-and-saves-xlsx-with-a-reader-and-writer-of-its-own.md)'s exclusion of row heights rested on ADR-0013. ExSheet's
  rows are taken up in a decision of their own, and until it is made they stand at one height.
- What drags a row's edge, wraps, spills, merges or opens a detail is each its own decision on top of this one, in this block of numbers.
