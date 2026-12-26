# Every series declares its Series Kind, and its drawing follows from it

*Decided with the user, 2026-10-19. The user: required (2026-10-19); steps with open and filled ends (U5,
2026-10-13). Found by building: research note §4.*

A line between two points claims the quantity passed through every value between them. That is true
of a level and false of an amount per period. CVA by bucket drawn as a line jumped wherever the
bucket width did, and read as a profile the calculation never saw.

**Every series declares a Series Kind**, and a series without one is refused, not drawn with a
default:

| Series Kind | Means | Drawn as | Axis from zero |
|---|---|---|---|
| **Level** | a quantity at an instant (EPE, a zero rate, a spread) | points, joined by a line or not | yes, unless the series declares otherwise |
| **Rate over an interval** | constant on (tᵢ₋₁, tᵢ] or [tᵢ, tᵢ₊₁) (a hazard rate, an instantaneous forward under log-linear discount factors) | a step: filled end where it takes the value, open where it does not, no riser | declared per series |
| **Amount per period** | a total over its interval (CVA by bucket) | a step over its interval, its height the amount per year, never a line | always |
| **Price Range** *(added 2026-10-20, [ADR-0300](0300-a-price-range-is-one-bar-a-row-refused-where-its-values-disagree.md))* | one period's open, high, low and close (a daily bar) | a candle, or a High-Low-Close bar | no |

*2026-12-24:* a sixth kind, the **Amount** — a quantity that belongs whole to one position, drawn as a bar from zero —
was added by [ADR-0750](./0750-an-amount-is-a-bar-from-zero-beside-or-on-top-of-the-others-at-its-position.md). It is
what "an amount at an instant … waits for bars" below waited for; an amount per period is still drawn per year.
A seventh, the **Change** — what a position adds to the ones before it, drawn as a bar from where the last one ended —
was added by [ADR-0751](./0751-a-change-is-a-step-of-a-walk-from-one-total-to-the-next.md) on the same day. And a Level that
names a Stack, which says that it adds up with the others there, is drawn as an area on them and always from zero
([ADR-0900](./0900-levels-that-add-up-stand-on-one-another-as-areas-and-no-area-is-drawn-where-one-has-no-value.md)).
An eighth, the **Distribution** — many values at one position, drawn as a box with its median and its whiskers — was added by
[ADR-0907](./0907-a-distribution-is-a-box-a-position-that-says-what-its-whiskers-reach.md).

A ninth, the **Span** — two values at one position and what lies between them, a range or, where its ends have names, a pair — was added by
[ADR-0908](./0908-a-span-lies-between-two-values-and-is-two-marks-where-its-ends-have-names.md).

*2026-12-25:* a Level may say that it holds each value until the next point, or since the one before. It is then drawn as stairs, and has a value between its points
([ADR-0944](./0944-a-level-may-hold-its-value-between-its-points-and-an-order-books-depth-is-two-that-do.md)). Beyond its last point it still has none.

*2026-10-19:* a fourth kind, **Observation** — one thing measured on two quantities, drawn as an
unjoined marker on two value axes — was added for scatter (ADR-0290).

- **A line joins only neighbours in the data.** A series over two stretches of rows is not drawn
  across the rows between them.
- **A missing value is a gap, never a zero.** The tooltip says "(no value)"; a date where the series
  has no point says "—".
- **Nothing is drawn beyond the data.** No spline, no extrapolation. ExChart holds no interpolation
  logic; a curve between quotes is the Consumer's, and is said as such (ADR-0257).
  *(2026-12-25: a Distribution's outline is an estimate, made by a helper the Consumer calls. It names its method in the Notes and ends at the lowest and the highest value
  ([ADR-0947](0947-a-distribution-may-show-how-its-values-lie-as-an-outline-or-one-by-one.md)).)*

## An amount per period is drawn per year

*Grilled 2026-10-19 (Q6).* A step's height is the amount divided by its interval's length in years,
and the axis says so ("CVA / year"); the tooltip gives both, "4–5Y bucket: 300 (1,200 a year)". Drawn
undivided, buckets that widen from months to quarters to years make a constant risk jump twelvefold
where only the width changed — what the proof of concept showed. No undivided option is offered: with
equal widths it draws the same shape, and with unequal widths it misleads. An amount at an instant (a
cash flow on its date) is not an amount per period; it waits for bars.

## A level's axis starts at zero unless the series says it does not

*Grilled 2026-10-19 (Q8).* An exposure read from anywhere but zero turns a small change into a large
one, so a Level axis includes zero by default. A series read away from zero — a zero rate between 3.0%
and 3.6%, a volatility between 9% and 12% — declares so, and an axis that does not reach zero shows a
break mark at its foot. Excel's automatic rule (no zero when the minimum is at least 5/6 of the
maximum) was rejected: it guesses.

## What was decided here and never said on the chart, 2026-12-24

- **An amount a year was said nowhere.** The section above has the axis say it ("CVA / year") and the tooltip give both figures. ExChart
  draws no title on a vertical axis, and the tooltip gave the amount alone, so a bucket of 300 stood at 1,200 with nothing to say why. The
  tooltip now says both (`300`, and beside it `1,200 a year, 0 – 0.25`), written through the series' format or, where it has
  none, to a thousandth of the axis. The Notes say it for the axis: `CVA: the height is the amount a year.`
- **A value between two gaps was not on the chart.** A line joins neighbours, so a value with none had only its marker, and a Level's marker is
  drawn where its marker key asks for one. A series with a figure every other month was an empty plot, and so was a line narrowed to
  one of its points. A value no line reaches now has its marker whatever the keys say. Past the plot's pixels a column keeps
  the lowest and the highest of them, as it does a line's (ADR-0254), and the tooltip says how many it holds.

*Note of 2026-12-25, [ADR-0962](./0962-a-task-runs-from-one-moment-to-another-in-a-row-of-its-own-name-and-says-where-it-has-no-end.md):* **Task** is a Series Kind: something with a beginning, an end and a row, and no value. It is drawn as a bar along the axis and never joined to the next.
