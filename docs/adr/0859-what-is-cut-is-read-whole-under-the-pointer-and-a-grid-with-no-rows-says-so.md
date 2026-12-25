# What is cut is read whole under the pointer, and a grid with no rows says so

*Decided on 2026-12-24, in the project thread "Strengthen ExGrid's editors and search", as item 34 of the gap analysis.*

## Context

A text too long for its column is cut with an ellipsis, and a number too wide is `####` (ADR-0016). ADR-0016 named three ways to the real value: the Formula Bar, a tooltip on hover and widening the column. The
tooltip was never built, and without a Formula Bar a user reading a column of comments had to widen it, or press F2 in a cell they may not edit.

A grid whose filter leaves no row paints an empty box. Nothing tells it apart from a grid still loading, or from one that has no data, and the filter that emptied it may be on a column scrolled out of sight.

## Decision

### 1. The whole text of what is cut, where the pointer rests

Where the pointer rests 300 ms on a cell painted cut or as `####`, or on a column header whose label is cut, its whole text is shown below it, in the box a cell's message is shown in (ADR-0034). It is there unless
`hideFullText` (`HideFullText`) is given: a value that cannot be read is worse than a box that comes and goes, and the box covers nothing until the pointer rests.

- **Judged by the widths the grid decides by, never by a measurement.** The grid does not know whether the browser drew an ellipsis, and may not ask (ADR-0021). Its own estimate errs wide (ADR-0016), so a text that
  is cut is never missed, and one that only just fits may be shown again. `####` is the grid's own decision and is exact.
- **The box holds twelve lines, and is given no more than they can show**: the first 4,000 characters and an ellipsis.
  *(2026-12-25: it was given all of the text, which the browser lays out, seen or not. With the pointer on one word of
  100,000 letters the page stood still for seven seconds, minutes on a slow machine, and a circuit was lost meanwhile. The
  daily hunt met it before any version had it.)*
- **It is read as it is painted.** The row, the format or the width may change under a pointer that rests: the text follows, and goes where nothing is cut any more.
- **A pointer at rest where nothing is cut changes nothing**, so it asks for no paint and leaves the grid settled (ADR-0220). *(Corrected on 2026-12-25: every rest asked for a paint, which took the Settled Mark off and back 300 ms
  after the pointer stopped, whatever was being typed then; `settled-mark.spec.mjs` counted it once in CI.)*
- **It goes at once** as the pointer moves onto another cell, on a scroll, a page turn, a press, a drag, an edit or an open menu, and on Escape wherever the keyboard is (WCAG 1.4.13, as ADR-0583 has it for a chart's
  tooltip). The document is heard for that key only while a text stands, and the key does what it does besides.
- **The Consumer's sentence comes first.** Where `cellMessage` has something to say about the cell, that is what stands there. While its answer is awaited nothing is drawn, so one box never turns into another.
- **The pointer only, never the Focus.** Arrowing through a column of long texts would open a box under every cell, over the next one to be read. The keyboard has the Formula Bar, F2 and the width; assistive technology
  is given the whole text as the cell's name already.
- **The Chrome's `cellMessage` slot draws it**, as it draws the other sentences of that box.

A checkbox, a Template Column, a Mark Column and an Action Column paint no text of the grid's and show none. A Header Group's caption is not covered. ExSheet and ExPivot are drawn by this grid and have it too.

### 2. A grid with no rows says so, where asked

`showEmptyMessage` (`ShowEmptyMessage`) has the grid say, in the middle of where the rows would stand and once aloud, that there are no rows, or, with a filter in force, that no row matches it. In the second case a button
clears it: every column's condition, the conditions across columns and the search. What the Consumer put in the Filter as its own part (`opaque`) stays, since the user never set it.

- **It is off unless asked.** A grid handed `rows={[]}` cannot tell "none" from "not here yet", and saying "There are no rows." for the second a request takes is the plausible and wrong figure the spine refuses. The
  Consumer who asks for it is the one who knows.
- **A source that fetches knows**, and nothing is said until it has answered, nor after an answer that failed: whether there are rows is not known then. The state of a Grid Source says so in `lastError`
  (`IGridSource.AnswerFailed`), which a source that asks nobody leaves out.
- **The words are the Chrome's words** (`empty-no-rows`, `empty-no-match`, `empty-clear-filters`), so `commandLabel` changes them, and the Japanese table has them.

## Rejected

- **Measuring whether a text overflows** (`scrollWidth`). It is exact, and it is the per-cell reading ADR-0021 keeps out; a text shown that also fits costs a reader nothing.
- **The browser's `title`.** It cannot be styled, comes at the browser's own pace, repeats the text to a screen reader and does not show a `####` as anything the grid can keep up to date.
- **Showing the empty message by default.** See section 2.
- **A slot for an application's own empty picture.** An application that wants one draws it in the grid's place, from the same source. It can be added without changing any of this.

## Consequences

`FN-23` to `FN-25` and `FL-47` to `FL-49` in `docs/definition-of-done.md`. The pointer is heard on every grid now, where it was heard only with `cellMessage` given: one listener on the root, one timer, and nothing per cell.
