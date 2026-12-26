# The browser measures each font once per document, so a grid takes any size and family

*Decided with the user on 2026-12-15, in the qube project thread on its UI review, for issue #636. A
measured size range was proposed first and the user rejected it as half a solution ("実測で確かめた範囲しか
サポートしないのは中途半端じゃない？"). Of the two ways that are flexible, the user chose a measurement the
browser makes once per font over a margin on the offline tables, on the condition that grids of different
sizes stand on one page, each judging `####` by its own widths ("それが達成できるならいいね"). Status:
**decided**.*

This amends [ADR-0021](./0021-javascript-is-allowlisted-not-minimised.md) ("What deliberately stays out":
text measurement for overflow), [ADR-0016](./0016-column-width-and-overflow.md) (where the widths come
from), [ADR-0027](./0027-appearance-travels-in-css-geometry-travels-in-csharp.md) (whoever sets the font
owes the widths) and [ADR-0028](./0028-geometry-is-resolved-once-density-is-only-a-preset.md) (the font
size is a preset's). The rule CLAUDE.md states as "the grid never measures" holds for the paint path
unchanged; section 3 is the one place it is widened, and why.

## Context

The overflow estimate (ADR-0016) charges each glyph a width, and `####` is shown where a number's estimate
does not fit its column. The widths come from tables measured offline (`tests/GlyphWidths`), one per
design-system Wrapper, for the faces its default stack resolves to on macOS, Windows and Linux at 14px,
widest per glyph, and scaled linearly to the size a preset paints at. So:

- **The size is the preset's.** `compact`, `standard` and `comfortable` paint at 14px and `excel` at 12px.
  `GridMetricsOptions` takes a row height, a header height and the Cell Metrics, but no font size. A
  Consumer whose page sets its text at 13px (qube's UI review, its decision D1) sees every grid a step
  larger than the page around it.
- **The family is the Wrapper's.** A family the tables do not cover needs its own offline measurement on
  three platforms, or a hand-built `CellTextMetrics`.
- **Shrinking the text with CSS is the defect ADR-0027 exists to prevent.** The estimate would still be
  14px's, and a figure would be clipped where it should be refused: rule 1 of the spine broken.

A measured size range was the first proposal: accept `fontSizePx` only where `tests/GlyphWidths` had shown
linear scaling to hold. It was rejected. A grid that refuses 17px or a family nobody measured offline is
not flexible, and keeping the range true means measuring again on three platforms for every face.

Measured on the container's Chromium (2026-12-15, two virtual CPUs), Mantine's default stack:

| | Cost |
|---|---|
| Canvas `measureText`, 572 glyphs, one weight | 37 ms at 11px (the first call sets the font up), 8.5 ms at 13px |
| One hidden block per glyph, 572 glyphs, one weight | 10.7 ms at 11px, 2.6 ms at 13px |
| Section 2's measurement: 569 glyphs, alone and ten in a row, at 400, 600 and 700 | 33 to 36 ms, 52 ms for the first font of the page |

Four findings decide the shape:

- **Canvas cannot measure what a cell paints.** A canvas has no `font-variant-numeric`, so it measures
  proportional digits: `1` at 4.47px against the cell's tabular 7.14px. A table from canvas would charge
  digits too little, which is the unsafe direction.
- **Glyphs side by side are shaped together.** Measured as adjacent inline spans, `<`, `=` and `>` came back
  as 17.4px, 0 and 0 (a ligature across the spans), and `f` narrower than alone. Each glyph in its own block
  box measured as canvas did for every glyph but the digits.
- **A glyph alone is not always as wide as it paints in a row.** Of 2,900 readings (four sizes, two weights),
  160 were wider in a run of a hundred than alone, by up to 2.26px (`ī` at 18px: 4.36px alone, 6.62px a glyph
  in the run); `A` is 9.67px alone and 9.86px in a run at 14px, because it kerns apart from itself. The
  offline tables take the wider of the glyph alone and a hundredth of a hundred in a row for this reason
  (`tests/GlyphWidths/measure.mjs`). A run of ten finds the same within 0.15px at a third of the cost.
- **The weights cost the most.** Four weights cost a third more than three, and a family's width does not
  fall as its weight rises, so 500 lies between 400 and 600.

## Decision

### 1. A grid takes a font: any size, any family

`GridOptions` takes `font` (Blazor: `Font`), a value with two parts, each optional:

- `sizePx`: the cell text's size in CSS pixels;
- `family`: a CSS `font-family` list.

Precedence is ADR-0028's, per part: the grid's `font` beats the Wrapper's (`GridPresentationDefaults`
gains the family its stylesheet sets, `fontFamily`), which beats the preset and the stylesheet's own
`system-ui, sans-serif`. A grid given a `font` writes the resolved size and family as Geometry Tokens on its
root (`--ex-font-size`, as it always did, and `--ex-font-family`), so what is painted and what is measured are
one value by construction.

A size that is not a finite positive number, a family that is blank, and any other part are refused: a
`RangeError` or `TypeError` that names the part and this ADR.

A React Wrapper already had a prop named `font`, its family with widths recorded offline (ADR-0027). It
takes either value: one with `widths` is the Wrapper's, as before, and measures nothing; any other is the
grid's `font`, in the Wrapper's family unless it names one. A Blazor Wrapper's Paper wraps the Consumer's own
`ExGrid`, whose `Font` it does not shadow.

A grid given no `font` is as it was: its widths are its Wrapper's table or the core's, scaled to the preset's
size, and it measures nothing. The weights are the stylesheet's, as before: regular cells at 400 to 600
(`--ex-font-weight`, the header's and a group row's 600) and bold at 700.

### 2. The widths of a font are measured by the browser, once per font and document

A **Font Key** is the size and the family, as resolved. The first grid that resolves to a Font Key with no
**Measured Font** for it in its document measures one:

- **What is measured** is the glyphs the offline tables measure: the Latin, Greek and Cyrillic letters and
  currency signs a table may charge on their own, and every glyph `CellTextMetrics` names in a class. Each is
  measured at 400 and 600 for the regular weights and at 700 for bold. ~~Full-width glyphs stay charged the em
  (ADR-0016).~~ *(2026-12-24: kana, CJK punctuation and pictographs are measured too; the last note below.)*
- **How** is one hidden container, out of view and outside the layout of any grid, holding two boxes
  per glyph and weight, the glyph alone and ten of it in a row, styled with the cell's own font properties
  (`font-variant-numeric: tabular-nums` included) and laid out at their own width, read in one pass. Each
  reading has its own box, so nothing is shaped across glyphs. The container is removed in the same task.
  It takes nothing from the page (`all: initial`), so the grid's root writes the same back for its cells:
  letter and word spacing, stretch, font features and variations at their normal, kerning on and no text
  transform. A page that spaces its letters does not space a grid given a font, which would paint wider
  than it charges.
- **What it gives** is, for each glyph, the wider of the glyph alone and a tenth of the run, the widest of the
  regular weights, rounded up to the next 1/64px, the sub-pixel step a layout box is measured in. From these
  come a `GlyphWidthTable` measured at exactly that size (the scale is 1) and the class widths: the widest of
  each class, and the other class as the widest glyph measured outside the classes. Where a family breaks an
  order `CellTextMetrics` holds (a separator wider than a digit, a sign narrower than one), the class it
  would undercharge takes the wider width, the direction that shows `####` early, never late.
- **Where it lives** is a ledger per document, keyed by Font Key, holding immutable values. Ten grids of one
  font in a document measure once. Grids of different sizes each have their own Measured Font, so they stand
  side by side, each judging `####` by its own widths. A popped-out window is another document and measures
  for itself: it may resolve the family to another face.

### 3. Why this is not the measurement ADR-0021 refuses

ADR-0021 keeps text measurement for overflow out for two reasons: a measurement round trip, and a decision
that must hold before the cell is painted. Neither applies here, and the reasons the rule exists, P1 to P9
of ADR-0027, are kept:

- **It measures a font, not a cell.** What is read is a fixed set of glyphs, never a cell's text, a column
  or a row. Nothing per cell is bound or read, and the DOM still does not grow with the row count.
- **It happens as the grid takes its options, before the paint that needs it, never on the paint path.**
  Measuring is synchronous in the Script Core, before the grid resolves its Grid Metrics. Scroll, render,
  edit and resize never measure. A test asserts it (section 6).
- **It happens once per Font Key and document, and again only when the browser reports a change** (section
  4). No polling, and no read per render.

So the rule reads: **the grid never measures on the paint path, and never a cell. It measures a font once,
when it is first needed in a document, and again only when the browser reports that a face of it loaded.**
Measuring an anchor for a popover, or a cell's rendered text, stays out.

### 4. A font that is still loading

A web font may not have loaded when it is first needed. The browser then lays text out in a fallback face,
and the measurement is the fallback's.

- **Until the family's faces report loaded,** the measurement is the fallback's, and the grid uses it. This
  is what it paints at that moment, so the estimate is true of what is on screen. Measuring asks the browser
  for the face, as painting would.
- **When the document's `FontFaceSet` reports `loadingdone`** with a face of a family the grid's Font Key
  names, the grid asks the ledger for that Font Key again. The ledger measures it again once for that report,
  however many grids ask, and hands the same Measured Font where nothing moved. The grid resolves its Grid
  Metrics anew through the one path ADR-0028 keeps, and `####` follows the new widths in the same render.
- **`loadingerror`** with a face of such a family is told to the Consumer through `onFontProblem`, with the
  Font Key and the family that failed. The grid stays on what the browser paints, the measured fallback,
  which is true of the screen, so nothing is quietly wrong.
- **A reading taken while a face was still to load is not trusted for good.** The ledger notes whether the
  document's `FontFaceSet` held every face of the Font Key, at each weight, when it read (`check`). A grid that
  asks for a Font Key read before its faces arrived has the ledger ask again and read once more if they now
  have, so a grid made after the face loaded, when no grid of that key stood to hear it, still measures the
  face it paints. Issue #636 proposed widening the fallback's widths to the declared face's; there is nothing
  to widen to before the face is measured, so the fallback is what is painted and what is measured.
- **Each grid listens for itself**, on its document's `FontFaceSet`, only while it has a `font`, and answers
  only reports about its own Font Key (ADR-0018, ADR-0350 section 6's note of 2026-11-01).

*(2026-12-25, with Safari joining the target, ADR-0017.)* **Safari fires neither event.** It has the
`onloadingdone` property and no `FontFaceSetLoadEvent` ([WebKit bug 304091](https://webkit.org/b/304091)), so a
grid drawn before its web font arrived kept the fallback's widths, and an amount too wide for its cell in the face
painted was cut where `####` was owed. Where the window has no such event, a hidden line set in the Font Key,
regular and bold, is laid out once per document and Font Key, and a `ResizeObserver` tells its width when it
changes, which is what a face arriving does to it. The line itself is never measured: the font's one reading takes the
same line beside its glyphs, and the observer's first report is held to that, so a face that arrives between the two is
told as well. The report goes through the same path, one cause for every grid of the key. Two things it does not give: a face that failed to load
is not told, so `onFontProblem` does not say so in Safari, where the grid stays on the fallback it paints; and a
face of exactly the fallback's width is not told, which moves no width. Rejected: `document.fonts.ready`, which
the browser replaces at every load, so whoever waits on one is told once, and polling.

### 5. Consistency still refuses

ADR-0028 has presets so that the numbers are consistent with each other. With a size free, a grid given a
`font` refuses, by name, a size whose line does not fit: the size times 1.2, the line-height a cell paints
with, taller than the row or the header. A Consumer that asks for 20px text in a 20px row is told so, never
shown clipped text. A grid given no `font` keeps the preset's size, and is refused nothing new.
`GridMetrics.resolve`, which a Consumer may call itself, refuses a size other than the preset's with neither
`cellMetrics` nor a Measured Font: the recorded widths hold at the size they were taken at, and scaling them
is the option this ADR rejects.

### 6. What is checked

- **Layer 1** builds a Measured Font from readings it writes itself (no browser) and holds the rules of
  section 2: the classes, the rounding, the ordering, the table, one measurement per Font Key and document,
  and once per report.
- **Layer 2** mounts grids in the DOM emulation with a reading told by hand, and holds sections 1, 4 and 5:
  the tokens written, two sizes on one page, one measurement for ten grids, none on scroll or render, a
  report that measures again, a failed face told, and the refusals.
- **Layer 3** holds what only a browser shows (`tests/browser/fonts.spec.mjs`, on `/fonts`): a grid given
  11, 13 and 18px paints its cells at that size, every amount it shows whole has a painted width within the
  room its cell keeps, and the amounts it hashes are the longest ones, the larger size hashing more; and a 12px
  and a 16px grid on one page each judge `####` by their own font, the 16px one inside a container that spaces
  its letters; no amount is hashed before it would fill nine tenths of its room; and a web face that arrives after the
  first paint (Roboto served by the host, set 40% larger) is measured again and `####` follows it.
  The offline tables stay as the widths of a grid given no `font`, and as the reference where there is no
  document (the Blazor Server prerender, a test). Issue #636's check of the tables against the browser's
  measurement is `tests/GlyphWidths`' already, and is not repeated here.

## Consequences

- qube can set its grids at 13px with a 26px row, and a page can hold a 12px grid beside a 16px one.
- A Consumer can use any family, Inter for example, with no offline measurement and no table.
- The first grid of a new Font Key in a document costs one layout of about 3,400 small boxes: 33 to 52 ms on
  the container's Chromium. Later grids of that key cost nothing.
- Kerning between two different glyphs is charged by neither this nor the offline tables. Figures, where
  `####` is decided, are laid out with tabular digits and layer 3 holds their painted widths to the room; text
  is clipped, never hashed, so a pair kerned wider is at worst a pixel clipped.
- `CLAUDE.md`'s rule 2 is restated to section 3's wording.
- ExSheet and ExPivot do not take a `font` yet: each draws its grid through options of its own, and passing
  one through is a change of their own, with its own Example: #637, done on 2026-12-18 (the second note below).
  The text-geometry helpers a Consumer sizes columns with took a font the same day (#638, the note below).
- The estimate is over by the class model's margin (ADR-0016): each digit-class glyph is charged the class's
  widest member, so in a face whose currency signs are wider than its digits a figure shows `####` a few
  percent before it would overflow (CI's Linux face at 11px: 87.95px of text hashed in a 95px room). Charging
  each measured glyph its own width would close it, and is a change to ADR-0016's classes, not made here.
- One frame may remain: a face the browser paints in the frame before its `loadingdone` task runs is judged by
  the fallback's widths for that frame. The grid redraws in the task that hears it.
- The Docs Site's density page gains a section on fonts, with an Example of two sizes side by side, and a
  Change Note is written.

## Rejected

- **A measured size range (the first proposal).** Not flexible, and it needs offline measurement on three
  platforms for every face.
- **The offline tables scaled, with a margin for rounding.** Any size, but only the measured families, and
  `####` shown earlier than needed at every size by the margin.
- **Canvas `measureText`.** It measures proportional digits (section "Context"), the unsafe direction for
  the class that matters most.
- **Measuring each glyph in the grid's own root.** It would make the measurement a grid's, ten times for ten
  grids, and put hidden nodes in an element whose children ADR-0610 assigns.
- **Measuring after the first paint, off the main path.** The first paint would judge `####` by widths that
  are not the font's, which is the quietly wrong figure the spine refuses.
- **Observing font loading with `document.fonts.ready` once.** It resolves once per load and says nothing of
  a later family, where `loadingdone` names the faces that changed.

## Note of 2026-12-18: the helpers a Consumer sizes columns with take the grid's font

Issue #638, a follow-up of this ADR's Consequences. `gridTextGeometry`, `gridCellMetrics` and
`gridHeaderRequiredPx` take the grid's `font` in their `GridTextOptions`, with the `document` the grid is drawn
in, and `cellTextMeasure(density, options)` takes the same two beside `presentationDefaults`. The font resolves as section 1 resolves it (the
preset's size, the Wrapper's family, the stylesheet's), through one function the grid calls too, and its widths
are the document's Measured Font, from the ledger of section 2: the helpers and the grids of one document read a
Font Key once between them, whichever asks first, so a width sized beside a grid is the one that grid charges.
Explicit Cell Metrics still beat the font, and then nothing is read.

- **A font with no `document` is refused by name**, rather than charged the preset's widths, for section 5's
  reason: the recorded widths hold at the preset's size alone. A document is never taken from the global scope,
  because a grid in a popped-out window measures in that window's document (section 2).
- **The helpers measure where the grid would, and no more often.** They are not on a paint path: a Consumer calls
  them as it declares its columns. Section 3's rule holds, a font once per Font Key and document and never a
  cell; a helper that finds the font in the ledger reads nothing.
- **A face that loads later** is the ledger's affair, as section 4 says: asked again once the face has loaded, the
  helpers follow it. They hear nothing themselves; a Consumer that sized columns before the face arrived sizes
  them again when it hears `loadingdone`, or leaves the grid to show `####` where a figure no longer fits, which
  the grid still decides by its own reading.
- **Under a Wrapper the family is the Consumer's to hand over.** The helpers resolve the family from the
  `presentationDefaults` they are given, as the grid does from the ones its Wrapper gives it; handed a font with
  neither a family nor the Wrapper's defaults, they measure the stylesheet's family, which a Wrapper's grid does not
  paint in. They cannot tell, since nothing names the Wrapper to them. The Docs Site says to hand them the Wrapper's
  defaults (`mantinePresentationDefaults`, `muiPresentationDefaults`) or name the family, and its Examples do.
- **Blazor** has no counterpart: `GridMetrics.Resolve` runs in .NET, where there is no document to measure in,
  and keeps refusing a size other than the preset's without Cell Metrics.

## Note of 2026-12-18: ExSheet and ExPivot take a font

Issue #637. `SheetOptions` and `PivotViewOptions` take `font` and `onFontProblem`, and the Razor components
`Font` and `OnFontProblem`, handed to every grid each draws: the Sheet's, the report's and Show Details'.

- **What each sizes beside its grid is sized in the font.** A Sheet measures its columns in the grid's
  characters (Excel's 8.43), and a pivot estimates its label columns in the grid's text geometry. Both now ask the
  helpers of the note above with the font and their element's document, so the widths are the Measured Font the
  grids judge `####` by, read once between them.
- **A face that loads later sizes them again.** Each listens, as its grids do, on its document's `FontFaceSet`
  while it has a font, through `onGridFontLoaded`, a helper `@ex-grid/core` gives any Consumer that sized
  something with the helpers. It has the ledger read the font again for that report, once however many grids and
  helpers hear it (`measuredAfter`, section 4), and then calls back; the Sheet measures its columns again and the
  pivot asks its report again where the widths moved. A face that fails is the grids' to tell, through
  `onFontProblem`. The listener is the instance's own and goes when the font does or the instance is destroyed
  (ADR-0018).
- **A size whose line does not fit the row is refused before anything changes**, as section 5 refuses it: the
  Sheet and the pivot check it as they take their options, since their grids would refuse it only once drawn,
  a pivot's maybe long after.
- **A Sheet's per-cell Cell Formats are unchanged.** The font is the whole Sheet's, as the Density's size was; a
  size or a family per cell is not carried.

## Note of 2026-12-24: a grid whose columns wrap has its font measured

A line breaks by each letter's own width, which the widths recorded for a Density do not hold: they charge a letter as one class. So a grid with a
column that wraps ([ADR-0872](./0872-text-wraps-in-its-column-and-its-row-is-as-tall-as-the-lines-counted-from-the-fonts-widths.md)) and no `font` has the font it paints in measured by this
ADR's rules, once per Font Key and document, and hears its faces load. **The widths serve its lines alone**: `####` and Auto widths go by the recorded ones until the Consumer gives a `font`. Cell Metrics given are used for both, and nothing is measured.

## Note of 2026-12-24: kana, CJK punctuation and pictographs are measured, and a full-width glyph may be charged its own width

"Full-width glyphs stay charged the em" was wrong in both directions. WenQuanYi Zen Hei, a common Linux fallback,
draws its kana 1.023 em wide, so a wrapped line of Japanese was painted wider than it was charged, and cut (ADR-0872).
A Number whose format holds kana was charged short the same way. Yu Gothic UI, Meiryo UI and MS PGothic draw most kana
well under the em, and a line charged the em would break long before its cell is full. An emoji is drawn about 1.25 em
wide.

- **Measured one by one**: the kana, the CJK punctuation and the typographic punctuation (dashes, quotation marks, the
  ellipsis). Each has its entry in the glyph table.
- **Measured by a few of them**, because a face draws the group on one advance: the ideographs, Hangul and fullwidth
  forms, which give the full-width class (never under the em); the halfwidth katakana; and the pictographs, all
  charged what the widest of eight emoji is.
- **A glyph table is asked before the full-width class**, in both cores: that class names blocks, not glyphs. The
  tables recorded offline hold no full-width glyph, so nothing judged by them changes.
- **The other class is never under the em.** A glyph nobody measured is as a rule one the face lacks, and its fallback
  is as a rule on the em square. Which fallback paints a sign (`※`, an arrow, a circled number) depends on the text
  beside it, so signs are left to this class instead of being measured alone.
- **`text-autospace: no-autospace`** joins what the root of a grid given a font writes back, and what the reading is
  taken under: a page that spaces ideographs from Latin letters does not space the grid's cells.
- **What it costs.** 813 glyphs instead of 560. Each is now read in an inline box on a line of its own, ended by a
  forced break, instead of a block: the same widths to the last digit on every reading compared (6,192 of them), in
  about half the time. On a 4-core cloud container, the layout and its reading take 47 to 98 ms where the earlier
  glyphs in blocks took 41 to 75, and the first font of a page, which loads the fallbacks for Japanese and for emoji,
  146 to 173 ms instead of 87 to 132.

## Note of 2026-12-24: a grid may paint in more than one Font Key

[ADR-0875](./0875-a-cell-may-have-a-font-of-its-own-measured-as-the-grids-is-and-its-row-grows-to-hold-it.md) lets a cell name a font of its own (`CellAppearance.font`). Each is a Font Key, resolved as the grid's own is with the parts it does not name taken from the grid's, and measured by this ADR's rules: once per document, before the first paint or fit that needs it, in the ledger every grid shares.
A cell's font is read **for the weight it is painted at alone**, where a grid's own is read at all three. Section 5's refusal of a font that does not fit its row stays the grid's own font's: a cell's that does not fit is cut in its row, because a user lowers a row past its text at will.
