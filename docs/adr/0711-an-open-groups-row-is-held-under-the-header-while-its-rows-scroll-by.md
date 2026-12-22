# An open group's row is held under the header while its rows scroll by

*Decided with the user on 2026-12-22, in the project thread "Add row grouping and subtotals to ExGrid": a comparison with
AG Grid's row grouping proposed it as the one thing to add, and the user said to put it in. That it is held is the user's
decision. How, sections 1 to 6, is the design it was built to, shown to the user with its pull request.*

This amends [ADR-0600](./0600-pinned-rows-are-the-leading-and-trailing-rows-of-the-result.md) (what a band under the
header can hold) and [ADR-0012](./0012-anchor-focus-and-keyboard-navigation.md) (what a reveal and a page clear), and
extends [ADR-0710](./0710-the-bundled-source-groups-its-rows-and-the-grid-still-computes-nothing.md).

## Context

A desk of eighty trades is several screens tall. Scrolled into it, nothing on screen says which desk it is: the group row
is far above, and the desk's own column may not be shown at all. AG Grid keeps the group row at the top while its group
scrolls by, and does so unless told not to ([Row Grouping, Opening Groups](https://www.ag-grid.com/javascript-data-grid/grouping-opening-groups/),
read 2026-12-22).

ADR-0600 holds the *first N* rows of the result. A group row stands anywhere in it, and which one to hold changes with
every scroll.

## Decision

### 1. The source says how far each open group reaches; the grid holds the rows

`GridSourceState.groupSpans` names, for the Window's rows, each open group's row and the last row of its group, and the
most group rows that can stand over one row (`levels`). In C# a source that has them is an `IGroupSpansSource<TRow>`.

- The grid learns positions, not a hierarchy: no level of a row, no value, nothing it would compute from (ADR-0024, ADR-0710
  section 6). Spans that cross, or stand out of order or deeper than `levels`, are refused by name.
- A group row the Window does not hold comes with its span, as a Pinned Row comes beside the Window (ADR-0600 section 6).
- **The bundled source says so unless the grouping's `holdGroupRows` is `false`**, so it is on for a grouped source. A Consumer's
  own source, one that fetches from a server among them, hands the spans itself or none.

### 2. The held row is the row, not a picture of it

It is painted once, in a band of its own under the header (and under the leading Pinned Rows), and leaves its room among
the scrolling rows. So its toggle, a press, the Focus, the Selection, a copy, an edit and what a screen reader is told are
the row's own, and no rule is defined a second time.

Rejected: **a copy painted over the rows**, hidden from assistive technology. Two elements would stand for one row, and every
gesture on the copy would need an answer of its own.

The Selection's outline is whole wherever it stands. A row right under a held row, or under a band of leading Pinned Rows, keeps its
covered top side inside the range: the header's Heading Mark, which replaces that side at the header (ADR-0008, D2), lies a
band away from it.

### 3. Which rows are held is arithmetic on the scroll offset, in whole rows

In each place down from the top, the grid holds the row of the group, at that depth, that the row scrolled to that place
stands in, once that group row has itself scrolled past the place. The answer depends on the offset and the spans alone, and nothing is measured
(ADR-0021's rule, ADR-0350 section 6).

The next group's row takes the place when it reaches it. It is not seen to push the other out pixel by pixel, as AG Grid's is: that
movement would be written a scroll event late, and would be seen to shake behind a scroll the browser draws by itself.

### 4. At most half the room

The outermost levels are held, and no more of them than take half the room between the bands of Pinned Rows. Rows deeper than that scroll as
they did. A box too small for two rows holds none.

### 5. A reveal clears them, and a page does not pass over a row

- A row scrolled to from below stands clear of as many group rows as it stands under. One past the Window, whose groups the source
  has not named yet, is cleared of `levels` of them, so where the page stops does not depend on whether the source had answered
  (principle 6).
- A held row is in view, so placing the Focus on it scrolls nothing. The arrow from it goes to the row beside it in the result, and the page follows.
- PageUp and PageDown move by the rows no group row can cover, counting every level whether or not it is held where the key was
  pressed. A page by the whole room would leave rows unread under the ones held.

### 6. A press is the held row's; a drag under way is not

- Pressing its toggle closes the group, and **the page goes to that row**: its rows were what filled the screen, and what would
  come up in their place is another group's.
- **A drag begun on another row reads past the held rows**, to the first row under them. The held row stands where its group starts, perhaps
  hundreds of rows above, and a drag that brushed it on the way to the edge would select them all. A drag begun on the held row itself extends from it.

### 7. Not under a pager

As ADR-0600 section 9 leaves Pinned Rows: whether a group's row belongs to the page after the one it stands on is not asked yet. The rows are
painted as without it, and nothing is refused, since the Consumer did not ask for it by name.

## Consequences

- `CONTEXT.md` gains **Held Group Row**; the Definition of Done gains VZ-33 to VZ-36.
- A drag's `rowAtReadable` and a press's differ over the held rows, which is the only place the two do.
- At most a handful of rows more are painted, one per level (ADR-0004).
