# Column width and overflow — numbers are not truncated, they become `####`; Auto widths are not persisted

A column carries `Width = Auto | Fixed(px)` together with `MinWidth` / `MaxWidth`. **When a value
does not fit within the maximum, text is cut with an ellipsis and numbers and dates are shown as
`####`** (as Excel does).

## What may be truncated and what may not

```
Text      "Very Long Descript…" → visibly truncated                       … an ellipsis is fine
Number    "1,234,5…"           → looks like a VALID number three digits short … dangerous
```

A user misreads the magnitude. This is the same class of failure as the copy truncation in
[ADR-0005](./0005-copy-refuses-rather-than-truncates.md) and the "colour changed, value stale"
case in [ADR-0007](./0007-edits-are-an-overlay-owned-by-the-consumer.md): **quietly wrong**.

Excel's `####` **shows unreadability in an unreadable form** — it refuses to be half-read. That is
the principle used throughout this design, adopted as-is.

*(Refined while implementing: **Boolean is classified with Text** — a truncated `fal…` is
visibly truncated, not a plausible other value, and letters are proportional, so the
tabular-digit estimate below cannot apply to it anyway. Text and Boolean never become `####`.
The core's decision is total over all column types and answers "show the value" for both, so
no consumer re-derives the classification; the ellipsis stays pure CSS presentation.)*

Rejected:
- **Truncate numbers with an ellipsis too** — consistent presentation, but it looks like a
  different number.
- **Widen the column automatically when a value does not fit** — it prevents misreading, but
  changes a width the user chose. And column widths are View State owned by the Consumer
  ([ADR-0001](./0001-consumer-pushes-the-window-grid-does-not-fetch.md)), so the grid would be
  notifying width changes and **rewriting the user's saved view without their knowledge**.
- **Drop the formatting** (remove thousands separators, use exponent notation) — `1.23E+09` is
  unreadable as a monetary amount, and losing the thousands separator invites a different
  misreading of its own. *(Checked against Excel on 2026-09-25, with the user.)* This is the
  one place Excel and this grid look different, and less different than it seems. Excel does
  this only for the **General** format. It rounds, then switches to exponent notation, and it
  still shows `####` for any number with a fixed format and for every date. This grid has no
  General format. Every column carries its format, so Excel's own rule for a formatted number
  is the rule here.
- **Let text spill into the empty cell to its right**, as Excel does *(rejected with the user,
  2026-09-25)*. Whether a value is readable would then depend on its neighbour being empty, so
  the same column reads differently row by row, and a neighbour scrolled out of the Viewport
  would still change what is painted. Text is cut with an ellipsis: visibly cut, and the same
  in every row.

## Three ways to see the real value behind `####`

- **Show the focused cell's full value at all times.** The same role as Excel's formula bar, and
  the place for it is the selection count display added in
  [ADR-0014](./0014-paste-shape-rules-and-selection-count.md). Excel users already know to look
  there when a cell is unreadable, so nothing has to be learned.
- **A tooltip on hover.** The value is in the Window, so no extra fetch is needed. *(Built on 2026-12-24, for a cut text and a cut
  header as well: [ADR-0859](./0859-what-is-cut-is-read-whole-under-the-pointer-and-a-grid-with-no-rows-says-so.md).)*
- **Widen the column.** By dragging, or through the column menu's "size to fit".

`####` is presentation only, so **selecting the cell and copying yields the correct value** (per
ADR-0005, the raw value goes on the clipboard as `text/html`). **Screen readers are given the
actual value, not `####`.**

## Auto widths are not persisted

| | How the width is decided | Persisted in View State? |
|---|---|---|
| **Fixed** | dragged by the user, or the result of "size to fit" | **yes** (it is the user's intent) |
| **Auto** | computed from content, clamped to `[MinWidth, MaxWidth]` | **no** (only the intent "this column is Auto") |

This is what resolves the objection to "widen automatically" above. **A width decided
automatically is not persisted**, so a saved view is never rewritten behind the user's back; what
is persisted is the intent.
*(2026-10-11, decided with the user, [ADR-0207](./0207-the-view-state-travels-as-json-through-an-entry-point-of-exgrids-own-each-operand-with-its-type.md): in the View State's JSON a width is
`"Auto"` or a number of pixels, written and read by ExGrid's own entry point, and anything else is
refused by name.)*

**`MaxWidth` is what gives `####` meaning.** Without an upper bound the column would simply keep
growing and overflow would never occur.

## Auto only ever grows

In the push form, **Auto can only be computed from the rows that have been fetched**
([ADR-0001](./0001-consumer-pushes-the-window-grid-does-not-fetch.md)). If the width moved up and
down as longer values appeared while scrolling, **the columns would judder**.

```
initially  : computed from the first Window
scrolling  : a longer value appears → widen (up to MaxWidth)
             a screen with only short values → DO NOT narrow
```

Not narrowing means it cannot oscillate, and after a few screens it settles in practice. To
narrow, the user presses "size to fit" explicitly (which fixes the width at the content of that
moment).

*(2026-11-10, [ADR-0500](./0500-a-header-may-be-drawn-compact-with-one-box-for-the-menu-and-the-columns-state.md):
"only ever grows" is said of what the values teach a column. What the header needs is a fact of how
the header is drawn, held apart, and replaced when that changes: a column its header decided gives up
the room its header no longer keeps when the Header Display or `hideColumnMenu` changes, and never
goes below its widest value. Scrolling still narrows nothing.)*

*(Refined while implementing: the width is measured from **what has been painted**, not from the
whole Window. A Window can hold far more rows than the Viewport shows, and measuring all of them
on every push would cost more than virtualisation saves. Because observation is a monotone
maximum, seeing fewer rows can never narrow a column — a wide value simply grows it as it
scrolls into the Viewport, which is this diagram's direction anyway. Measuring is also driven by
the same signals rendering is — a different Window instance, a different slice on screen,
different columns — and never by a render alone: re-reading the rows every time would let a
value **rewritten in place** grow a column and repaint through the width path, which is the
repaint [ADR-0003](./0003-cells-are-plain-markup-by-default-not-components.md) promises will not
happen.)*

*(Refined while implementing: before the first Window an Auto column stands at `MinWidth` —
the diagram's "computed from the first Window" is the first observations growing that floor.
Observation is per value and order-independent, and what is observed is the value's **full
required cell width, padding included** — the same unit as the resolved column width and the
estimate below — never the inner content width, which is 2×padding narrower. The defaults are `MinWidth` 40px and
`MaxWidth` 400px: at typical grid metrics that is three `#` glyphs at minimum and roughly 48
digits at maximum, so an untouched Auto column effectively never hashes — `####` appears when
the user or the Consumer narrows a column, as in Excel. Both are per-column overridable. A
declared `Fixed` width outside `[MinWidth, MaxWidth]` is refused at construction, not
clamped — a declaration that contradicts its own bounds is an error, not an intent.)*
*(Narrowed on 2026-09-25 to the lower bound; see the end of "Resizing by dragging".)*

**"Size to fit" is an approximation.** It can only fit the rows that have been fetched, not all of
them. The column menu entry in
[ADR-0010](./0010-chrome-seams-column-menu-editor-loading.md) is written on that basis. A true fit
would require the Consumer to compute the maximum width server-side and pass it in; that is
overkill for now.

*(Settled with the user on 2026-09-25.)* "Fetched" means **the whole Window**, not only the rows
being painted. Auto measures the painted rows because it runs on every push. Size to fit runs
once, when somebody asks for it, so a pass over the Window costs nothing that matters. Measuring
only the painted rows would fit the column and then show `####` a few rows further down. After an
explicit "fit", that is the wrong surprise.

## Resizing by dragging — decided

*(2026-10-19, responsive/touch Q16, [ADR-0045](./0045-exgrid-is-a-desktop-grid.md): the initial
mobile delivery includes a dedicated touch resize grip with the same guide-and-release meaning.
Size to fit remains the non-drag alternative. Ordinary header swipes scroll. This does not add
numeric width entry or change the width bounds below.)*

The three assumptions above are now a gesture. **A grip in the right-hand edge of the header cell;
a guide line follows the pointer; the width is applied on release.** Not a live resize:
`ColumnStyles` composes the width as an inline `style` per cell, so a live drag would rebuild every
painted row's markup on every `pointermove`. The guide line is one absolutely positioned element
moving over the top — the same mechanism, and the same reason, as the selection Overlay
([ADR-0008](./0008-selection-is-painted-by-an-overlay.md)). It is also what Excel does, which is
the operability this component's name claims.

Excel also shows the width as a number beside the pointer ("Width: 8.43 (64 pixels)"). **This
grid does not** *(decided with the user, 2026-09-25)*. Setting a width by its number is
something people do when laying out a sheet for print, not when reading a grid. The guide line
already shows where the edge will land.

`new width = width at drag start + (clientX − clientX at drag start)` needs no layout read, so
[ADR-0021](./0021-javascript-is-allowlisted-not-minimised.md) is untouched. A drag ends a column's
Auto-ness: the resulting width is Fixed, because it is the user's intent and the table above
already says the user's intent is persisted.

### `MaxWidth` bounds what the grid computes. It does not bound what the user asks for

The question this ADR left open — *may a drag exceed `MaxWidth`?* — was posed as a dilemma, and the
dilemma does not survive being looked at. `MaxWidth` was given two jobs above, and only the first
of them is about the grid acting on its own:

1. **It clamps the Auto computation** — a bound on what the grid does unasked.
2. **It is "what gives `####` meaning"** — without an upper bound a column would keep growing and
   overflow could never occur.

The second job only ever held for **Auto** columns. A Fixed column hashes whenever its value does
not fit, with `MaxWidth` playing no part — this ADR says as much above, where an untouched Auto
column "effectively never hashes". Stopping a drag at `MaxWidth` would therefore be the grid
overruling an explicit request with a number written for a different purpose.

**A drag is bounded below by `MinWidth` and is not bounded above.** `MaxWidth` goes on clamping the
Auto computation and `SizeToFit`, and goes on refusing a *declared* Fixed width outside the bounds
— `ColumnWidthSpec`'s message already says **declared**, and the check is narrowed to match the
word it already uses.

*(Rewritten on 2026-09-25, decided with the user.)* That last clause did not hold up. The grid
reports a drag and changes nothing. The Consumer records it, and the only way to record a width
is a Fixed `ColumnWidthSpec`. So a drag past `MaxWidth` became a declaration outside the bounds,
and the constructor refused it. The same refusal met a saved view when it was restored. The
DemoHost worked round it by raising `MaxWidth` with every drag, which moved the ceiling on Auto
and `SizeToFit` as well. A declared Fixed width and a recorded drag cannot be told apart, and
should not be: both are a width somebody asked for. **So `MaxWidth` bounds only what the grid
computes — Auto and `SizeToFit` — and a Fixed width is refused only below `MinWidth`.** Above
`MaxWidth` it is kept. That is the rule this section states for the gesture, now also stated for
the value the gesture leaves behind. A Consumer's typo such as `Fixed(4000)` is no longer
refused. It shows as a column plainly too wide, not as something quietly wrong.

*(Also decided with the user, the same day: where the refusal happens.)* `ColumnWidthSpec` is
built before the column it goes into, so its refusal could not say which column it was. That
matters for a ladder of generated columns. **The column refuses a Fixed width below its
`MinWidth`, naming itself.** It also refuses a `default(ColumnWidthSpec)`, which has no bounds.
The spec still checks its own bounds (`MinWidth` positive, `MaxWidth` at least `MinWidth`),
since those need no column. A spec on its own may therefore hold a Fixed width below its
`MinWidth` until it is given to a column. The grid only ever uses a spec through a column.

The asymmetry is not an oversight, and the rule behind it is worth stating on its own: **the bound
that stops a gesture is the one the same gesture cannot undo.** A column crushed to 2px has no grip
left to grab; a column dragged too wide is dragged back. `MinWidth` protects against something
irreversible, `MaxWidth` against nothing.

And "a widened column can never hash again" is not a loss. If the user has widened it until every
value fits, nothing hashing is the correct outcome. `####` is a refusal that appears when it is
needed, not a feature to be preserved.

*(The gesture for **reordering** columns is settled in
[ADR-0011](./0011-selection-is-rectangles-in-index-space-and-is-dropped-on-reorder.md).)*

## The estimate charges per character class, and the default was finally measured

This ADR originally charged **every character at one tabular-digit width**, and `CellTextMetrics`
states the contract that makes that safe: the width supplied is "contractually at least as wide as
any glyph the column's formats emit". The default — `DigitWidthPx: 9`, against the `font-size: 14px`
the stylesheet pins — had never been measured against it. Measured in Chrome, `system-ui`,
`font-variant-numeric: tabular-nums`:

| glyph | weight 400 | weight 600 | against 9px |
|---|---|---|---|
| `0`–`9`, `$`, `¥`, `£`, `−`, `+`, `#` | 8.668 | **9.058** | under by 0.06 |
| `€` | 8.668 | **9.331** | under by 0.33 |
| **`%`** | **12.804** | **13.836** | **under by 4.84** |
| `,` `.` `(` `)` `/` `:` | 4.01–5.20 | 4.40–5.63 | the documented margin |

Two findings, and the smaller one is the one that had been predicted.

- **At weight 600 the digits themselves are 9.058px.** The estimate errs the **unsafe** way on
  exactly the rows this project paints bold — `.ex-row-group` and `.ex-row-total`
  ([ADR-0027](./0027-appearance-travels-in-css-geometry-travels-in-csharp.md)) — which are the rows
  a reader is most likely to be taking a number off. Twelve digits come out 0.69px short. Small,
  and pointing the wrong way: the rule stated above is that an early `####` costs a hover while a
  clipped number costs a misread.
- **`%` is 13.836px, so the contract breaks by 54% the moment a percent column exists** — which in
  a position-and-risk grid is immediately. This had not been noticed at all.

**One number cannot fix it, because `CellMetrics` is one parameter for the whole grid.** A grid
holding both a twelve-digit amount column and a percent column would have to choose between
inflating the amounts by half and clipping the percentages.

**So the estimate charges per character class.** `CellTextMetrics` carries three widths — wide,
digit, narrow — and `EstimatePx` takes the text rather than a character count. It stays O(n) over
the text with no layout read, so neither ADR-0021 nor the "estimate, never measure" premise moves;
only the accuracy does. The three defaults are the measured numbers above, not guesses.

**The stylesheet gives `--ex-font-family` a default, so that the defaults are true of each other.**
It pinned `font-size` and left the family to inherit, while its own comment said that inheriting the
host's font "would silently break the >= any-glyph contract" — and a family at 14px settles the
glyph widths exactly as firmly as the size does.
[ADR-0027](./0027-appearance-travels-in-css-geometry-travels-in-csharp.md) already makes
`--ex-font-family` a metrics-bearing token and obliges whoever sets it to hand back new
`CellMetrics`; what was missing is that **with nobody setting it, the host page's
`body { font-family: … }` was taking the decision and owing nothing.** The core now declares
`font-family: var(--ex-font-family, system-ui, sans-serif)`, which is the stack the widths above
were measured against. A Wrapper overrides the token and pays the obligation, exactly as ADR-0027
and [ADR-0030](./0030-what-a-design-system-wrapper-owns-and-what-it-may-not-touch.md) already
describe — nothing in the Wrapper contract changes except that it now hands back three numbers.

### The defaults have to hold on every platform, not on one machine — decided

*(Decided with the user, 2026-09-25.)* The paragraph above calls `system-ui, sans-serif` "the
stack the widths above were measured against". **A stack is not a font.** `system-ui` is a
different family on each operating system, so the table above holds for the machine it was
measured on and says nothing about the others. Measured again on Linux (Chromium 141, headless,
`system-ui` resolving to **DejaVu Sans**, 14px, tabular digits):

| glyph | weight 400 | weight 600 | against the defaults |
|---|---|---|---|
| `0`–`9`, `$`, `¥`, `£`, `€` | 8.908 | **9.742** | digit class under by 0.68 |
| **`−`, `+`, `#`** | **11.731** | **11.731** | **digit class under by 2.67** |
| `%` | 13.303 | **14.028** | wide class under by 0.19 |
| `-` (hyphen-minus) | — | 5.811 | narrow class under by 0.18 |
| `,` `.` `(` `)` `/` `:` | up to 5.463 | up to **6.398** | narrow class under by 0.77 |
| full-width (`評`, `あ`, `１`, …) | 14.000 | 14.000 | charged as a digit: under by 4.94 |

This is the failure the whole ADR exists to prevent. A total row's `123,456,789,012.50` paints
**157.7px** against an estimate of **155.0px**. The core decides it fits, the stylesheet cuts it,
and the reader sees a number ending in an ellipsis. `#` at 11.731px breaks the fill as well:
`floor(content width / digit width)` hashes are wider than the cell, so the `####` itself gets an
ellipsis.

**Each default is the widest value measured for its class on any platform the grid supports**
(Chrome and Edge on Windows, macOS and Linux —
[ADR-0017](./0017-target-chromium-browsers-only.md)). That is this ADR's rule — an early `####`
costs a hover, a clipped number costs a misread — applied across platforms instead of inside one.
It costs a slightly early `####` on the narrower families, which is the direction the rule allows.
Windows and macOS are measured by hand, like the other checks only a person can run, and the
numbers are recorded here. Until they are, the defaults are the widest measured so far.
*(2026-10-12, the seventeenth Windows run, FN-12e: **Windows measured.** Chrome 154 and Edge 155,
headless, on Windows 11 with an English (United Kingdom) display at 150%, measured `system-ui` (Segoe
UI, and Segoe UI Semibold at 500 and 600) and ExGrid.MudBlazor's Roboto with `tests/GlyphWidths`'
tool, over the corpus of 3,091 strings. The two browsers read the same widths. Each class's widest
glyph at 400, 500 and 600 (regular) and at 700 (bold), against the width that charges it; "other" is
the widest glyph no table holds, full-width aside, which is an em on Windows too:)*

| Segoe UI | 14px regular | 14px bold | 12px regular | 12px bold |
|---|---|---|---|---|
| wide | 11.766 (`%`) / 14.04 | 12.141 (`%`) / 14.36 | 10.094 (`%`) / 12.04 | 10.406 (`%`) / 12.44 |
| digit | 8.625 (`₫`) / 9.75 | 9.078 (`₫`) / 9.75 | 7.391 (`₫`) / 8.36 | 7.781 (`₫`) / 8.36 |
| narrow | 5.797 (`/`) / 6.41 | 6.219 (`/`) / 6.41 | 4.969 (`/`) / 5.49 | 5.328 (`/`) / 5.49 |
| other | 11.328 (`₼`) / 15.46 | 11.656 (`₼`) / 15.46 | 9.703 (`₼`) / 13.26 | 10.000 (`₼`) / 13.26 |

| Roboto | 14px regular | 14px bold | 12px regular | 12px bold |
|---|---|---|---|---|
| wide | 10.344 (`%`) / 10.40 | 10.359 (`%`) / 10.40 | 8.859 (`%`) / 8.91 | 8.875 (`%`) / 8.91 |
| digit | 8.281 (`£`) / 8.30 | 8.328 (`£`) / 8.34 | 7.109 (`£`) / 7.11 | 7.141 (`£`) / 7.15 |
| narrow | 5.781 (`/`) / 5.80 | 5.203 (`/`) / 5.25 | 4.953 (`/`) / 4.97 | 4.453 (`/`) / 4.50 |
| other | 11.547 (`₾`, Arial) / 12.44 | 11.547 (`₾`, Arial) / 12.28 | 9.891 (`₾`, Arial) / 10.66 | 9.891 (`₾`, Arial) / 10.53 |

*(Every class holds on Windows. Roboto's widths at 12px are its 14px ones scaled, as the core scales them.
Seven letters did not: Segoe UI paints `ƒ` at every weight (7.547px against 6.10 at 14px, 400; 8.063 at
700), `ť` at 700 (7.188 against 6.71), and the Hebrew `ג` `ט` `י` `ס` `פ` at some weights wider than the
table charged them, by 0.001 to 0.76px. A Number or Date holding one was charged under what it paints. The
records are now in `tests/GlyphWidths` (`<face>.windows.<browser>.json`), and the table takes each glyph at
the widest of every record, so the seven are charged what Segoe UI paints: `ƒ` 7.79 and bold 8.07 at 14px,
6.68 and 6.92 at 12px. On Windows, Thai is painted in Tahoma, the ideographs in Microsoft YaHei (Chrome) or
Noto Sans JP (Edge) and Hangul in Malgun Gothic, in both faces; they are the other class's or the
full-width class's, as on macOS.)*
*(2026-10-12, FN-12e: **Windows under a Japanese display measured.** The same tool, browsers and desk at
150%, with Windows' display language Japanese and its regional format left English (United Kingdom).
`system-ui` is the message font Windows sets for its display language: Yu Gothic UI under Japanese, and
Yu Gothic UI Semibold at 500 and 600, for 467 of the 523 glyphs measured. The Hebrew letters and `֏`,
which it lacks, stay in Segoe UI; Thai, `؋` and `₭ ₲ ₴ ₵ ₼ ₽ ₾ ₿` go to Tahoma. The two browsers read
the same widths. Each class's widest glyph, as above:)*

| Yu Gothic UI | 14px regular | 14px bold | 12px regular | 12px bold |
|---|---|---|---|---|
| wide | 14.000 (`−`) / 14.04 | 14.000 (`−`) / 14.36 | 12.000 (`−`) / 12.04 | 12.000 (`−`) / 12.44 |
| digit | 9.703 (`₺`) / 9.75 | 9.703 (`₺`) / 9.75 | 8.328 (`₺`) / 8.36 | 8.328 (`₺`) / 8.36 |
| narrow | 5.797 (`/`) / 6.41 | 5.797 (`/`) / 6.41 | 4.969 (`/`) / 5.49 | 4.969 (`/`) / 5.49 |
| other | 14.328 (`؋`, Tahoma) / 15.46 | 14.328 (`؋`, Tahoma) / 15.46 | 12.281 (`؋`, Tahoma) / 13.26 | 12.281 (`؋`, Tahoma) / 13.26 |

*Every class holds under a Japanese display, by little: the wide class by 0.04px at both sizes, since Yu
Gothic UI draws `−` an em wide, and the digit class by 0.047px at 14px and 0.032px at 12px (`₺`). Eight
letters and signs the table holds did not: Yu Gothic UI paints the Cyrillic `Ѐ` `ѐ` `ѝ` an em wide or more
(`ѝ` 15.438px at 14px, against 9.82 charged), `₦` `₱` `₡` `฿` wider than the table charged them (`₦`
11.609 against 9.76), and `ď` at 500 and 600 by 0.006px. The records are in `tests/GlyphWidths` as
`system-ui.windows-ja.<browser>.json`, and the table takes them: `ѝ` is charged 15.45 at 14px and 13.24 at
12px. ExGrid.MudBlazor's Roboto was measured in the same run, and its records are not read: every glyph
they name Roboto as the painter of reads Arial's advance (446 of 451, exactly), so the widths were read
before Roboto applied and the painters after. `measure.mjs` now reads each glyph again after its painter
and refuses a record whose widths changed in between. Roboto is a web font the page serves, so its own
widths should not change with the display language, and the glyphs it lacks read the same widths as
under English. No other display language is measured.)* *(2026-10-12, decided with the user: Windows
under a display language other than English and Japanese is a Known limitation of `0.1.0`, listed in
[ADR-0202](./0202-what-0-1-0-holds-of-exsheet-and-expivot-and-where-it-says-what-it-does-not-do.md).)*

**`−`, `+` and `#` move to the wide class** *(decided with the user, 2026-09-25)*. At 11.731px
they break the digit class by more than a quarter, and the wide class already covers them. On a
family where they are digit-sized, the cost is about 5px of early `####` per sign, and a number
carries at most one sign. A separate sign class would be more exact but would add a fourth number
for every Wrapper to hand back. **The `####` fill counts `#` at its own width**, so the hashes fit
the cell they stand in.

**A header is charged one full-width em of slack** *(decided with the user, 2026-09-25)*. A header
is proportional letters, and no per-class charge can bound them: `W` is 15.44px, `m` 14.59px and
`i` about 4px in the same family. Charged at the digit width, ordinary mixed-case labels come out
over (`Commission`, `Market Value`, `Counterparty`), but short and capitalised ones come out under
(`Amount` by 3.2px, `MARKET VALUE` by 6.9px). One em covers every shortfall measured. It makes
every header-sized column that much wider, which is harmless for a label. A longer all-capitals
label can still come out short. It is then cut with a visible ellipsis, like any Text, and never
quietly wrong. Measuring the label in JavaScript was rejected: it is the text measurement
[ADR-0021](./0021-javascript-is-allowlisted-not-minimised.md) keeps out.

## Size to fit on a double-click, and what a fit has to count — decided

*(Decided with the user, 2026-09-25, after comparing the gestures with Excel's.)*

**A double-click on a column's grip is Size to fit**, the same command as the column menu's. It
is bounded by `[MinWidth, MaxWidth]`, like the menu entry. The user asked for a fit, but the
width is one the grid computed, and `MaxWidth` bounds what the grid computes (see "Resizing by
dragging" above). The consequence is accepted knowingly. A column dragged out to 600px (above the
default `MaxWidth` of 400) comes back to 400 on a double-click, and a value needing 500 shows
`####` again. The bound exists for text: a description column double-clicked to 2000px is the
case it prevents. A number needing more than about 48 digits does not occur in practice. Excel's
AutoFit has no bound; this is a deliberate difference.

**A press and release on the grip without movement reports nothing.** The threshold is the 4px
the reorder gesture already uses
([ADR-0011](./0011-selection-is-rectangles-in-index-space-and-is-dropped-on-reorder.md)). Before
this, a click reported the column's current width, which turns an Auto column Fixed and puts it
in the saved view — rewriting the view behind the user's back, as rejected at the top of this
ADR. A double-click would do it on every first click.

**Several whole columns move together**, as in Excel. When the grabbed column is covered by a
whole-column range (every row, [ADR-0012](./0012-anchor-focus-and-keyboard-navigation.md)'s
Ctrl+Space), a drag gives every column covered by a whole-column range the new width, and a
double-click fits each of them to its own content. The grid reports one `ColumnWidthChange` per
column, so the Consumer's side does not change. A range that does not span every row selects
cells, not columns, and does not take part.

**What a fit counts in the header.** The header's required width is its label, **plus the menu
button's band**, **plus the sort indicator's room when the column can be sorted**, whether it is
sorted now or not. Auto counted the band and Size to fit did not; neither counted the indicator.
The indicator is always counted because a column that grew when it was sorted would move every
column to its right on a header click, and one that did not would chop its label.
*(Refined while implementing, 2026-09-26: review found the indicator's glyph living as a
stylesheet literal, `content: " ▲"`, beside a C# charge for it — the pairing
[ADR-0027](./0027-appearance-travels-in-css-geometry-travels-in-csharp.md) dissolved. So the mark
stands in a box C# sizes, `--ex-sort-mark-width`, as the menu button's ▾ does: an em for the
glyph and a 6px gap, 20px at 14px. The header estimate charges that box, and the stylesheet sizes
the mark with the same number.)*
*(2026-11-10, [ADR-0500](./0500-a-header-may-be-drawn-compact-with-one-box-for-the-menu-and-the-columns-state.md):
this is what a header is charged in the Standard Header Display, which is the default. In the Compact
one the ▾ and the marks of the column's Sort and Filter share one Header Box inside the cell's padding,
and a header is charged its label, the em of slack below, and only what that box is wider than the
padding, 14px at the default metrics where the band and the sort mark's box are 42px. The reason for
counting it always is the same: nothing a column comes to hold moves a column. An Auto width holds what
its header needs apart from what its values taught it, so a change of the display, or of
`hideColumnMenu`, replaces the header's part and keeps the values': a column its header decided follows
the header, a column its values decided does not move, and a Fixed one is left alone.)*
*(2026-11-11, [ADR-0502](./0502-a-filtered-columns-header-takes-a-box-for-its-funnel-where-it-has-none.md):
"nothing a column comes to hold moves a column" holds of every header that has a box for what it holds.
A header with no box, a standard one without the ▾ or a compact one with neither the ▾ nor a Sort, takes
one for the funnel while its column is filtered and is charged for it only then, so there an Auto column
its header decides widens when its Filter is set and narrows when it is cleared. The alternative was the
box charged to every such column at every moment, or no mark.)*

**Full-width characters are a fourth class, charged at 1em** — the font size. These are the
characters whose East Asian Width is Wide or Fullwidth. CJK fonts are drawn on the em square, so
this is the one width that does not depend on the family: 14.000px at 14px in every weight
measured. Charged as a digit, they were 35% short, which chopped every Japanese header and left
every Japanese text value's Auto width short.
*(Refined while implementing, 2026-09-26.)* The grid knows the em, because it emits the font
size, so it charges full-width characters at least the font size whatever metrics it was
given — a theme's explicit `CellMetrics` included. Metrics built on their own, outside a grid,
cannot know the em: the uniform form keeps its one width for everything, which is its contract,
and the three-class form charges full-width at twice the digit. A tabular digit is at least half
an em in the text faces measured (0.636em for DejaVu Sans at weight 400), so twice it covers the
em without being told it. That fallback is reasoned, not measured across faces, and nothing the
grid paints depends on it.

## Columns appearing and disappearing, and saved views

Data-derived columns come and go at runtime. Representing them is not a problem — **Column is a
runtime object** (`CONTEXT.md`). Only the interaction with saved views needs settling.

- **A column absent from the saved view** (newly appeared) → **default width, visible, placed at
  the end.** Do not hide it — hiding makes new information silently disappear.
- **A column present in the saved view but no longer existing** → **ignore it.** Not an error.

## Consequences

- **`####` changes only how the cell is painted.** Selection, copy, editing and screen readers all
  deal with the real value.
- **The focused-cell value display may live in Chrome.** Producing the value is the core's;
  painting it is Chrome's (the rule in
  [ADR-0010](./0010-chrome-seams-column-menu-editor-loading.md)). *(It arrived as the Formula
  Bar, [ADR-0051](./0051-formula-entry-completion-point-mode-and-the-formula-bar.md): a band
  inside the root that a Consumer switches on, and the Cell Editor's second surface.)*
- **`MinWidth` is also the lower bound for dragging.** A column cannot be crushed until it
  disappears. To hide one, use the column menu's "hide this column", which records the intent
  clearly and goes into the saved view.
- **Deciding `####` requires knowing the text width.** In a non-monospaced face, whether it fits
  is not known until it is painted. Numeric columns assume
  `font-variant-numeric: tabular-nums` and estimate from the digit count (as
  `spikes/render-bench` already does) — which is also why this needs no measurement round-trip
  through JavaScript ([ADR-0021](./0021-javascript-is-allowlisted-not-minimised.md)).
  *(Refined while implementing: the estimate is `character count × digit width + horizontal
  padding`, every character counted at one tabular-digit width. Separators (`.` `,` `-` `/`)
  are narrower in practice, so the estimate errs toward showing `####` one glyph early — the
  safe direction: an early `####` costs a hover, a clipped number costs a misread. The digit
  width the theme supplies is contractually **at least as wide as any glyph the column's
  formats emit** — a currency symbol wider than a digit would otherwise flip the error into
  the dangerous direction. A value estimating exactly at the resolved width fits and is
  shown; hashing is strictly past the bound. The `####` fill is `floor(content width / digit
  width)` hashes, minimum one.)*
- **A column that paints no value is outside both mechanisms.** Action and Template columns
  never hash — `####` is about a value that does not fit, and there is no value being
  painted ([ADR-0020](./0020-action-and-template-columns.md)) — and the rows never grow
  them either: observing their empty cell text would fold in the empty string and hold the
  column at `MinWidth`. *(Decided while implementing.)* A **Template Column's Auto width is
  its header alone**: what the Consumer paints in there is the Consumer's to size. An
  **Action Column's is measured from what it declares** — the cell's own padding once, then
  each button's label at the digit width plus that button's own box (its padding, border
  and the gap to the next), summed because the buttons stand side by side. Both terms are
  needed: the cell consumes its padding before any button is reached, and a button is wider
  than its text; leaving either out resolves a short label like "Open" to a column narrower
  than the single button it holds, which `overflow: hidden` then clips. That estimate and
  the header's are two separate observations, so the column settles at the **larger** of the
  two rather than their sum — a header and the buttons under it never occupy the same row.
  The button's box is a constant paired with `ex-grid.css`, exactly as the cell padding is
  paired with `DefaultCellMetrics`: the two must move together, or the column stops fitting
  the buttons it was measured for. A theme painting icons instead has no text to estimate
  and declares a Fixed width.
- **The digit width covers every painted variant, not only every format** *(refined while
  designing the presentation contract)*. "At least as wide as any glyph the column's formats
  emit" was too narrow: `.ex-row-group` and `.ex-row-total` paint at 600 weight (ADR-0024), and
  a bold tabular digit is wider than a regular one in most families, so a number that estimated
  as fitting can clip on exactly the rows most read. The default digit width must cover the
  boldest weight the grid itself paints, and a Theme that raises a family or weight owes new
  metrics — the metrics-bearing obligation in
  [ADR-0027](./0027-appearance-travels-in-css-geometry-travels-in-csharp.md). *(That
  measurement has since been made — see "The estimate charges per character class" below: 9px
  did **not** cover weight 600 (9.058px), and `%` at 13.836px broke the single-width contract
  outright, which is what moved the estimate to per-class widths rather than a retuned
  constant.)*
  *(2026-10-01, ticket 82: "the boldest weight" is wrong for a variable face.)*
  - Roboto, which `ExGrid.MudBlazor` paints, is variable. Its `/`, `#`, `+` and `−` get narrower as
    the weight rises: `/` measured 5.781px at 400 and 5.328 at 600.
  - So each class's width is **the widest of its glyphs at every weight painted**, not at the
    boldest one.
  - Roboto's digit class also missed `£`, which measured 8.281px at 600 against 8.0. The class now
    declares 8.3, and its narrow class 5.8 (bold 5.25).
- **No glyph a Number Format can emit is charged below its width** *(2026-10-01, from ticket 82's
  measurement; principle 1).*
  - Ticket 82 measured 3,015 strings that ExSheet's built-in formats produce across 24 cultures.
    After its fix, 63 were still estimated as fitting when they did not.
  - Every one of them held a glyph wider than its class: the currency signs `₼ ₽ ¤ ₱ ₩ ₦ ₪`, or a
    letter such as `M` in `AM`/`PM` or in a month's name. `₪` measured 12.22px against a wide class
    of 10.4. Under the core's defaults, `₩` is 15.45px in DejaVu.
  - A date or a number is then cut instead of shown as `####`, and reads as another value. That is
    what principle 1 forbids.
  - So the estimate gains a class for those glyphs, or charges them at a width that covers them.
    Ticket 83 measures and builds it. It errs towards `####`, never towards a cut number.
  - *(2026-10-01, ticket 83, built.)* **Letters and currency signs are charged their own measured
    widths.** Each face's `GlyphWidthTable` holds every letter and currency sign it draws, regular and
    bold, measured at every weight painted.
    - The core's table has 438 glyphs: those DejaVu draws, each at the widest of DejaVu, macOS's
      system-ui and Windows' (Segoe UI under an English display and Yu Gothic UI under a Japanese
      one, in Chrome and Edge; from 2026-10-12), measured at 14px and at 12px. Roboto's has 415, each
      at the widest of macOS and Windows under an English display.
    - **Glyphs no table holds** fall to a fifth class, **other**, charged at the widest such glyph
      (15.46px in the core, 12.44 in Roboto). That covers glyphs a face lacks, unforeseen glyphs,
      and a Consumer's font that supplies no table.
    - **Only Number and Date values use the table and the other class** (`For(ColumnType)`). Text,
      headers and labels spill or clip as before, and are charged as before.
    - **The corpus.** All 3,015 strings, in three faces, at four weights and two sizes, paint within
      their estimate. The corpus and the tool are in `tests/GlyphWidths`.
    - **Why a table rather than the other class alone.** Charging every letter at the widest glyph
      also never cut, but it brought `####` 17px early for a date such as `Sep 30, 2026`. The table
      lies closer to the painted width than the estimate before ticket 83 did: a median of 4.36px
      over, against 5.41. That is the user's criterion, as close to Excel as possible.
    - **The core's widths gained a margin** (digit 9.742 → 9.75), since a lone `0` painted 0.008px
      past the old average. The Excel preset is measured at 12px, not scaled, because SF is
      optically sized.
    - **Public shape:** `GlyphWidthTable`; `CellTextMetrics.GlyphWidths`, `WithGlyphWidths`,
      `OtherWidthPx` / `BoldOtherWidthPx` and `For(ColumnType)`; `GridPresentationDefaults`'
      optional glyph widths; `MudExGridPresentation.RobotoGlyphWidths`.
- **Alignment is a closed enum, not a stylesheet hook** *(added with the tiered-header design)*.
  `CellAlign { Auto, Left, Center, Right }` on the column (`Align`, and `HeaderAlign` for its
  header cell): `Auto` derives from the type — Number/Date right, Text/Boolean left, exactly
  today's `ex-cell-numeric` behaviour — and an explicit value beats the derivation, which is
  safe: `####`, the ellipsis rule and copy are all alignment-blind. Painted as interned
  `ex-align-*` classes (allocation-free, the `CellClasses` mechanism); a Header Group's label
  defaults to Center ([ADR-0032](./0032-tiered-headers-are-declared-rectangles-not-a-column-tree.md)).
  There is no vertical alignment anywhere: a single-line fixed row centres by construction, and
  a multi-tier header cell centres in its rectangle by arithmetic.
  *(2026-12-26, decided with the user: deriving from the type is `Align`'s `Auto` alone. **A header's `Auto` is left,
  whatever its column's type**, which is how both platforms have always painted it. A header is text, and Excel leaves one
  left over figures. This paragraph read as if the type decided for the header too, and `headerAlign` in TypeScript said
  "as its cells", so an application that used the grid took the left header over a number column for a defect. In
  TypeScript a header with no `headerAlign` takes the `align` its column was given, never the one its type gives the
  cells; in Blazor `HeaderAlign` is said apart from `Align`.)*

## The `####` fill is cut by the browser at the last whole `#` *(2026-10-02, decided with the user)*

Part C of the eleventh Windows run (case 3c) showed six `#` where Excel showed nine, in a cell that was
wider than Excel's. The rule above, "the `####` fill counts `#` at its own width", was not what the
code did: `#` is in the wide class for whether a number fits, and the fill was counted at that class's
width, 14.04px, the widest `%` measured on any platform. In the face a cell is painted in, `#` is
narrower, so the run left the cell part empty. The user's criterion for the fill is that it fills the
cell, as Excel's does, and not that it matches Excel's count, because the face and the cell size
differ.

- **The run is longer than the cell, and the browser cuts it at the last whole `#` that fits.** The core
  emits a run counted at half a digit's width, which no supported face draws `#` under. The run may
  break between any two `#`, and a cell is one line tall, so what does not fit falls to a second line
  that the cell hides. So the line shown is exactly as many `#` as fit, in the face and the weight the
  cell is painted in, and never a cut `#` and never an ellipsis.
  *(2026-12-25: the break is asked for with `line-break: anywhere`. It was `word-break: break-all`, for
  which WebKit breaks no run of `#`: in Safari the run stayed on one line and ended in an
  ellipsis. Measured in WebKit 26.4 and 27.2.)*
- **No measurement.** The browser lays out the run as it lays out any text. Nothing reads its width,
  and no script is involved (ADR-0021's "text measurement for overflow" stays out).
- **Whether a number fits is decided exactly as before.** Only the fill's length changes. A number
  that does not fit is still `####`, its accessible name is still the value (A11Y-7), and the clipboard
  still takes the value (CP-5).
- **Only a `####` run may break.** A number that is shown keeps `white-space: nowrap`, so an estimate
  that came out under the painted width would still show its ellipsis rather than wrap a digit out of
  sight.

## Text may wrap *(2026-12-24, [ADR-0872](./0872-text-wraps-in-its-column-and-its-row-is-as-tall-as-the-lines-counted-from-the-fonts-widths.md))*

A Text or Boolean column may declare `wrap`: its text stands on as many lines as it takes, and its rows are as tall as they are, over a source
that names their heights. It declares a width, since an Auto one leaves nothing to wrap at. **Numbers and dates are as they were**: shown whole or as `####`, never over two lines.
Without `wrap`, text that does not fit is cut with an ellipsis, as before, and "there is no vertical alignment anywhere" holds: a wrapped cell's first line stands where the text beside it does.

## In a Sheet a text runs over the empty cells beside it *(2026-12-24, [ADR-0874](./0874-text-runs-over-the-empty-cells-beside-it-in-a-sheet-and-is-centred-across-a-selection.md))*

Where a Consumer says which cells of a row hold something (`nearestHeldCell`, as ExSheet does), text on one line that does not fit runs on over the empty cells beside it, and is cut with the same ellipsis where a cell that holds something stops it. **Numbers and dates never do**: one that
does not fit is `####`, judged by its own cell's width, or by all the cells it is centred across. A grid that does not say so is as before.

## A cell in a font of its own is judged by that font's widths *(2026-12-24, [ADR-0875](./0875-a-cell-may-have-a-font-of-its-own-measured-as-the-grids-is-and-its-row-grows-to-hold-it.md))*

Where a cell's appearance names a `font`, its `####`, its lines, how far its text runs on and its share of an Auto width or of Size to fit are decided by that font's widths, measured as ADR-0630 measures a grid's. **A bold cell is now counted as bold** in an Auto width and in Size to fit, in any grid: both
took the regular weight before, which is narrower, so a column sized to bold figures could be too narrow for them.

## What stands beside a text is added to it, and never makes the cell wider *(2026-12-25)*

A cell may keep room beside its text: a toggle's (ADR-0710), a Cell Button's (ADR-0734), a Cell Icon's (ADR-0771) and an indent's (ADR-0873). An Auto width adds that room to the text's estimate. Whether a number fits was asked the other way round, the estimate
against the column less the room, and a cell carried the room as padding whatever its column's width was. Three things were wrong, all found on 2026-12-25 in a browser:

- **The widest number of an Auto column could be `####`.** Where a font's widths are fractions of a pixel, as MudBlazor's Roboto's are, a sum less one of its terms can come out a hair under the other: about one number in twelve, tried over seven digit widths, beside a room of 20 px.
- **A number whose room is wider than its column stopped the grid.** An indent of 12 on a number in a Sheet's column of 113 px left less than nothing, which this rule refuses as no width at all, and the grid painted nothing more: the figures on screen stayed as they were
  while the Sheet went on.
- **A cell grew to hold its padding, and pushed the rest of its row aside.** A text indented by 24 in a Sheet's column of 220 px put every figure right of it 247 px off, under other columns' headers.

So the estimate and the room beside it are one sum, against the width the column declares, for an Auto width and for whether a number fits alike. And a cell is as wide as its column whatever stands beside its text: an indent gives way first
([ADR-0873](./0873-a-sheets-rows-have-their-own-height-and-a-cells-text-is-placed-in-it.md), section 1), then the padding is cut to the width.
