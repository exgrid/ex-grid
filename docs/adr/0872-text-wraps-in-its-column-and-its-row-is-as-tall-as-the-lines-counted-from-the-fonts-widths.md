# Text wraps in its column, and its row is as tall as the lines counted from the font's widths

*Asked for by the user on 2026-12-24 with items 10 and 39 of the comparison with other grids and with Excel, and shown to them with the
design of [ADR-0870](./0870-a-row-may-have-a-height-of-its-own-named-by-the-source-for-the-whole-result.md) before the code was written. The
sections below are the design as built.*

This amends [ADR-0016](./0016-column-width-and-overflow.md): text that does not fit its cell was always cut with an ellipsis, and may now wrap.

## Context

A height that comes from the text needs to be known for rows nobody has painted (ADR-0870 section 1), and the grid measures no cell
([ADR-0021](./0021-javascript-is-allowlisted-not-minimised.md), [ADR-0350](./0350-exgrids-core-moves-to-typescript-and-react-and-blazor-both-take-it.md) section 6).
So the lines have to be counted, and not read from a layout. [ADR-0630](./0630-the-browser-measures-each-font-once-per-document-so-a-grid-takes-any-size-and-family.md)
gave the grid the width of every glyph of the font it paints in. What was not known was whether a text broken by those widths is broken where a browser breaks it.

It was tried on 3,000 English and Japanese texts at several widths, against the lines Chromium lays out: 2,924 have as many lines, 76 have one more,
and none has fewer. No line is painted wider than its cell. With the widths recorded for a Density instead of the measured ones, English breaks
early: those charge every letter as one class.

Those texts held no kana drawn wider than the em and no emoji. The first pictures of the Docs Site's Example did: its machine paints Japanese
from WenQuanYi Zen Hei, whose kana are 1.023 em, and a full line of them was 1 px wider than its cell and cut with an ellipsis. So
ADR-0630 now measures kana, CJK punctuation and pictographs too (its note of 2026-12-24). Tried again on 7,500 strings of kana, ideographs,
halfwidth katakana, emoji, signs and English put together at random, in five fonts: no line wider than its cell, and no text with fewer lines than
Chromium's.

## Decision

### 1. `wrap` is the column's, and only text wraps

`wrap: true`, or `wrap: { maxLines }`, on a column (C#: `Wrap = new()`, `Wrap = new(maxLines: 3)`). Refused by name on:

- **a Number or Date column.** `1,250` over two lines reads as two numbers. It is shown whole or as `####` (ADR-0016, spine 1).
- **an Action, Template or Mark Column**, which paints no text of the grid's.
- **an Auto width.** It is taken from the text, which leaves nothing to wrap at.

`maxLines` bounds what a row grows for **on its own**. A row that is taller for another reason, another column's text or its user, shows as many lines as
it holds: the room is there, and hiding text in it would help nobody.

### 2. The core breaks the lines, and paints the lines it broke

A cell's text is painted as the lines the core made of it, each ending where it was counted to end (`white-space: pre`). The browser is not left to wrap
it: a browser that broke one word later than the count, once in forty texts, would leave a row with a blank line, and one that broke
earlier would hide the last. Counted and painted by the same function, a row is always exactly as tall as what it shows.

- **Where a line may break**: where the text says so (`\n`, `\r\n`, `\r`); after a space; after a hyphen inside a word, unless a digit follows (`2026-12-24` stays whole); after an en or em dash;
  at a zero-width space; and on either side of a character of a script written without spaces, short of the marks that never start a line
  (`、。」ーっ` …) or never end one (`「（` …), JIS X 4051's basic set.
- A word wider than the column breaks between two characters. Spaces at a line's end hang past it.
- A combining mark, a joiner and a skin tone stay with what they are drawn into.
- **Not done**: hyphenation by a dictionary; breaking Thai, Lao or Khmer between words, which needs one, so they break only at spaces and where a word is wider than the column; kerning and ligatures, which a wrapped grid's text is painted
  without, as a grid with a Measured Font already is (ADR-0630 section 2).

**A line is one pixel short of the column.** A column's edges stand on Device Pixels, and it may be painted that much narrower than it declares
([ADR-0090](./0090-the-grid-is-told-its-device-pixel-and-puts-column-edges-on-it.md)).

**What stands beside the text takes its room from the lines, cell by cell**: a row's toggle, wider the deeper its row stands ([ADR-0860](./0860-a-row-says-how-deep-it-stands-and-the-grid-sets-it-in.md)),
a Cell Icon ([ADR-0771](./0771-a-consumer-declares-a-bar-and-an-icon-in-a-cells-appearance-and-the-grid-draws-them.md)) and a Cell Button inside its cell. An icon stands on the first line.

### 3. A row holds whole lines

Lines stand 1.4 of the text's size apart, a whole number of pixels. A row of the grid's height holds as many as fit it, one at each Density, and each line past
them makes the row one pitch taller. So the first line stands level with the other cells' text, whichever row it is in, and the cells beside it do not move.

A cell with more lines than its row holds **says so**: its last line ends in an ellipsis. Where the pointer rests on it, its whole text is shown, as any cut text's is ([ADR-0859](./0859-what-is-cut-is-read-whole-under-the-pointer-and-a-grid-with-no-rows-says-so.md)). A row lower than the grid's, by its user's or its source's word, shows one line, as its other cells do.

### 4. The font is measured, whether or not the grid was given one

A grid with a column that wraps has the font it paints in measured, as `font` has (ADR-0630), and breaks lines by those widths. `####` is still judged by the widths it was judged by before, so a
figure does not change because a column beside it wraps. Cell Metrics given by the Consumer are used as given, and then nothing is measured. When a web font arrives, the lines are counted again.

### 5. The source is asked, as it is asked for a Sort

The grid knows the widths; the source knows every row. So the grid tells its source what a row's height is counted by, `setRowFit(fit)` (C#: `IRowFitSource<TRow>.OnRowFitChanged`), and
the source answers in its state's `rowHeights` (ADR-0870). `fit.heightOf(row)` answers one row; `fit.terms` is what it is counted from as plain data, for rows that are somewhere else.
It is told again only when an answer may have changed: a column's width, its text, the font.

- **`GridSource.from` answers it.** Every row is in hand. **A height of the row's own, `rowHeightOf`'s, comes before the one its text asks for**, so a row the user dragged stays as
  dragged, and dropping that height, which is what a double click on its edge asks for (ADR-0871), fits it to its text. A row is counted once, and again when it, a wrapped column or a width changes.
- **`GridSource.fetch` does not.** The grid holds a Window, and a height guessed for the rest would move the scroll bar as they arrive. A server names its rows' heights with a page
  (ADR-0870 section 1). A source of the Consumer's own may hand the `terms` to whatever holds its rows.
- **Over a source that does not answer**, nothing is refused: every row keeps the height it had, and a wrapped cell shows the lines that holds, the last one cut.

Rejected: **the grid counting the rows it holds.** It would know the heights of the rows on screen and not of those above, which is ADR-0013's measured variant, with its jumping scroll bar.

**A source let go is told so**, as the grid is unmounted or given another. It may be shown next by a grid that wraps nothing.

### 6. Rows that ask for more than a grid can scroll

A column dragged narrow over a million long texts may ask for more than ADR-0870's 134,217,712 px. A height a source names past that is refused; one **counted from the text** is not the Consumer's mistake, and refusing would
take the grid away in the middle of a drag. So then every fitted row stops at the most lines there is room for, and the cells say they are cut.

### 7. What else a wrapped cell does

- Its accessible name is its value, on one line.
- Copy, Find, Sort and Filter read the value, as they always did.
- **Size to fit** (ADR-0016) gives the column the width of the longest line the texts themselves break into, among the rows in hand.
- A row whose height did not move is not painted again (ADR-0003).

## What it costs

A million texts of 20 to 110 characters are counted in 1.1 s by the Script Core and 0.9 s in .NET, on a 4-core container on 2026-12-24, once, and again when the column's width changes: on release, since a drag moves
nothing until then. A Sort or a Filter after it reads what was counted. Scrolling costs what it costs over rows of that height (ADR-0870). Below a hundred thousand rows it is not noticeable.

It runs where the source runs, in one go, as the in-memory source's Sort does. A result large enough to mind is a server's, or a source's in a Worker, and both name their heights.

## What crosses to a Blazor page

The rows are .NET's, so .NET counts: the browser sends the `terms`, about 13 KB with a font's glyphs, when they change, and the heights come back as ADR-0870 sends them. C#'s `WrappedText` breaks a text
where the Script Core does, which the shared cases hold (`tests/cases/columns/wrapped-text.json`). The rows are first painted at the grid's height, and take their own one round trip later.

## Consequences

- `CONTEXT.md` gains **Wrapped Column** and **Row Fit**.
- `ex-wrapped`, `--ex-line-pitch` and `--ex-lines-top` are internal ([ADR-0029](./0029-the-presentation-surface-is-a-short-list-of-classes-and-tokens.md)): the pitch is arithmetic, and a stylesheet that set another would hide a line.
- The Definition of Done gains VZ-66 to VZ-70.
- A Wrapped Column's cells are edited on their lines ([ADR-0879](./0879-the-cell-editor-holds-the-lines-of-its-text-and-alt-enter-breaks-one.md)).
- ExSheet's Wrap Text, whose cells wrap one by one, rests on this one and is decided with its row heights.
- *(2026-12-24, [ADR-0875](./0875-a-cell-may-have-a-font-of-its-own-measured-as-the-grids-is-and-its-row-grows-to-hold-it.md): a line is 1.4 times the size of the cell's own font, a text breaks by that font's widths, and `GridRowFit` gains `heightPxForFont`, the height one line of a size needs.)*
