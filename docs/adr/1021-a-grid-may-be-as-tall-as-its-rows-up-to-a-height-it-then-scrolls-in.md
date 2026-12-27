# A grid may be as tall as its rows, up to a height it then scrolls in

*Asked for by the user on 2026-12-27, from [#972](https://github.com/exgrid/ex-grid/issues/972). Adds a third answer to
[ADR-0028](./0028-geometry-is-resolved-once-density-is-only-a-preset.md)'s two, a declared height and Stretch.*

## Context

A result of four rows in a grid of the default 600 pixels is a header, four rows and nothing under them, which is most of the grid. A page that shows results of every size, such
as a chat that answers with tables or a report of several short lists, wants the grid to end where its rows do and what follows to stand there.

A Consumer could not make it so. The height has to be known before the grid is drawn, and it is made of things the grid resolves: the header's height at its
Density, its tiers, the bands above it, the rows' own heights, and whether a horizontal scrollbar takes a strip. An application that adds them up itself is wrong as
soon as one moves, and the last row then stands half under the edge.

## What is decided

**`viewportHeight: 'rows'` makes the Viewport as tall as its rows, up to 600 pixels. `{ rowsUpTo: 400 }` says another most.** In Blazor they are
`ViewportSize.Rows` and `ViewportSize.RowsUpTo(400)`.

**The height is worked out and never measured.** It is the bands above the header, the header, the rows at their own heights with the panels open in them
(ADR-0870, ADR-0871), and the strip the browser last said a horizontal scrollbar takes (ADR-0013). Every one of these is known before the paint, so the height is written in
the paint that shows the rows, and no layout is read (P4). When a horizontal scrollbar comes, one frame shows the last row under it, as ADR-0013 accepts of a declared
height.

The questions the issue left open:

- **Many rows.** There is always a most. Past it the grid is a Viewport of that height that scrolls, as if it had been declared, so the rows in the DOM do not grow
  with the data, and a million rows cost what they cost today. The most is 600 pixels because that is the height a grid has when none is said: `'rows'` never makes a
  grid taller than it was.
- **Rows not known yet, or none.** No rows have the room of three, header and bands beside. The message that says there are none stands in it, with the button that clears the
  filter that left none (ADR-0859), and so does the loading mark. A source that fetches says how many rows there are with its first Window, and the height follows it then.
- **The status line and the pager** stand under the Viewport and are not part of its height. That is so for a declared height already (ADR-0015, ADR-0130), and the grid as a
  whole takes the room of the Viewport and of what stands under it.
- **Pages.** Under a pager the height is that of the page shown. A short last page is no lower than the page before it, so the pager stays under the pointer that
  turns it. That page's height is worked out too, from the heights the source names, so it is the same however the last page was come to.
- **A menu or a panel open in the grid** stands in the Viewport's room. While one is open the Viewport does not get lower, or a filter applied from the menu would
  take the room from under it. It follows the rows again once the menu has closed.

**A Viewport that shows every row has no vertical scrollbar.** It is written `overflow-y: hidden`. Otherwise the frame in which a horizontal scrollbar comes would show a
vertical one too: its strip leaves the rows 12 pixels short until the height follows, and a scrollbar that moves nothing would stand over the last column for that frame (seen in
Chrome, frame by frame, with `overflow-y: auto` put back).

**It is for the grid's height alone.** A width follows no rows and refuses it by name. ExPivot and ExSheet take no such height, which their TypeScript options leave
out and .NET refuses by name: a report's height is shared with its panels (ADR-0784), and a Sheet has rows past the last one used. Nobody has asked for either, and each would be a decision of its own.

## Considered and not taken

- **`'auto'`, the browser's own height of the content.** The rows stand in a spacer as tall as the whole result, so the browser's answer is the height of a million rows, and
  the grid would have to be told which of them to draw by a layout it caused. It is the loop ADR-0028 found under Stretch.
- **No most.** A result of 5,000 rows would put 5,000 rows in the DOM, or need the page's own scrolling to say which are in view, which is another grid's design.
- **A separate `maxHeight` beside `viewportHeight`.** Two options could say `480` and `600` of one height. One value that carries its most cannot contradict itself, which is the
  reason `ViewportSize` is a type and not a flag (ADR-0028).
- **A `minHeight`.** Nothing needs one: the room of three rows is there for the message alone, and a Consumer who wants a fixed box declares it.
- **Sharing a wide box's leftover width among the columns**, which the issue names beside this one, stays refused (ADR-0045).

## What a reader may notice

A column's menu opens inside the grid's own box and scrolls where the box is low (ADR-0010). In a grid of one or two rows that is little room. A page whose readers filter such short
results gives the grid a declared height, or its filter outside the grid.
