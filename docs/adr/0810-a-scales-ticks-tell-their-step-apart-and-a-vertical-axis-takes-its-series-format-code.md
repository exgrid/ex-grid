# A scale's ticks tell their step apart, and a vertical axis takes its series' format code

*Decided 2026-12-24, inside the work the user asked for that day: in principle ExChart supports every chart feature
its competitors have, save drawings that only decorate, such as a 3D pie. Measured first, by having `draw_board` draw
what a chat would ask for.*

## Context

Every tick of a vertical axis was written with the format `0.####`, whatever the axis' step. Three things followed:

- **Ticks of different values read alike.** At a step of 0.00005 the axis read 0, 0.0001, 0.0001, 0.0002: the tick at
  0.00005 and the one at 0.0001 were one text, and 0.00015 was written as a value it is not. A logarithmic axis wrote
  every decade under 0.0001 as `0`. The horizontal axis of numbers, the colour bar and the size key wrote their ticks
  the same way. This is the spine's first rule broken where a reader looks for the scale.
- **A series' format code (ADR-0420) never reached the axis it reads on.** A limit's utilisation declared `0.0%` said
  `84.7%` in the tooltip and stood against an axis of 0, 0.5, 1, 1.5. Excel's axis is linked to its source's format, and
  AG Charts, MUI X, Highcharts and ECharts each format an axis.
- **A label longer than nine characters left the chart.** The room beside the plot was fixed at the width of
  `-0,000.00`, so `12,500,000` could not be written there.

A Chart Spec (ADR-0320) could not say a format code at all, so no chart an AI drew could show a percentage.

## Decisions

### 1. A tick is written with the decimals its scale's step needs

A step is 1, 2, 2.5 or 5 times a power of ten, so the decimals that write each of its multiples exactly are known. A
tick is written with at most four decimals, as before, **or with as many as the step needs where that is more**. A
logarithmic axis' tick is written with as many as it needs itself. It holds for both axes, the colour bar and the size
key. On an axis ticked at the points' own positions, where there is no step, the smallest distance between two of
them stands for it.

### 2. A vertical axis is written by the format code its series share

- **The series declared on one side of one panel give its axis their code.** One that declares none has no say. **Where
  two declare different codes, neither writes it**, and the axis reads as plain numbers: no code is guessed to stand
  for the other's.
- **Every series declared counts, hidden or not**, so the axis reads the same when one is hidden from the legend.
- **A code gains decimals where a tick needs them, and never loses any.** `0%` at a step of 0.5% writes `0.0%`, `0.5%`,
  `1.0%`; written as it stands it would say `0%`, `1%`, `1%`. `#,##0,"K"` at a step of 500 writes `0.5K`. This is the
  one place where a code is not written as declared, and it amends ADR-0420's "written by the one code": a tick is a
  mark of the scale and not a value the data holds. The values, in the tooltip, the table and the files, keep the code
  as it was declared. A numbers axis' code across follows the same rule at its steps.
- **A `format` function does not write the ticks**, as ADR-0420 has it for the horizontal axis: it was written for the
  values a column holds, and the chart cannot tell which decimals it would drop.
- **A volume panel's axis stays plain numbers.** Its series' code is its prices', and a currency sign on a count of
  shares is a wrong figure.
- **The summary (ADR-0275) says an axis' range as the axis writes it**, so an AI answered by `draw_chart` or
  `draw_board` reads `0% to 150%`.

### 3. The room beside the plot follows its labels

The room for a vertical axis' labels is never less than before, and grows to its widest label, estimated from its
characters as every label is (rule 2: the grid never measures). The chart is laid out once, and again with the wider
room only where a label did not fit.

### 4. A Chart Spec says a format code

- **A series takes `format`**, a number format code: `{"id": "util", …, "format": "0.0%"}`. **An axis takes
  `format`** too: a date code across dates, a number code across numbers. **A surface takes `xFormat`, `yFormat` and
  `zFormat`.** They are ADR-0420's codes, read by the same reader; the name is a Board's grid column's (ADR-0342).
- **A code that cannot be read, or writes the other kind, is refused at its path**, with the reader's reason.
- It writes the vertical axis, the tooltip, the summary and the table. No number of the data stands in it, so ADR-0320's
  "a spec holds no numbers" is kept.

## Considered and rejected

- **The first series' code writes the axis**, as Excel links an axis to its first series: with `0%` and `0.00"x"` on one
  side, an axis of `0.50x` would stand beside a line whose tooltip says 50%.
- **A coarser step, so that the code as declared tells the ticks apart**, which is how ADR-0420 keeps a date code's ticks
  apart. A step of whole percents leaves an axis from 3.01% to 3.04% with no tick at all. d3 widens the format instead,
  as decided here.
- **A code of the vertical axis' own.** It would let an axis read in thousands beside a tooltip in units. Nothing here
  prevents it; it is left until it is asked for.
- **Grouping digits by default** (`12,500,000` where no code is declared): the culture that groups them is the
  Consumer's to say, and a code says it.

## What this leaves

- **A 3D surface's own ticks keep their writing** (ADR-0254): `0.####`, or three significant digits under 0.0001. Two of
  them can still read alike at a small step where the surface declares no code. It is a defect of the same kind, to be
  fixed with the surface.
- **A candle's volume is written by its series' code in the tooltip and the summary**, as ADR-0420 has it: `$0.00` writes the volume with
  the sign. Only the volume panel's axis is kept from it here.
