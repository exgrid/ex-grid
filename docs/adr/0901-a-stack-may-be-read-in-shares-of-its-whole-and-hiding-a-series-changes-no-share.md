# A Stack may be read in shares of its whole, and hiding a series changes no share

*The second half of item 8 of the list the user asked for on 2026-12-24 ("in principle, support what the competitors can do"). Decided inside that
request, for the user to change.*

## Context

Which currency the book leans on this quarter against last, whatever its size: every product compared draws it as a Stack stretched to 100% (Excel's
"100% stacked", Highcharts' `stacking: 'percent'`, AG Charts' `normalizedTo`, MUI X's `stackOffset: 'expand'`).
[ADR-0750](0750-an-amount-is-a-bar-from-zero-beside-or-on-top-of-the-others-at-its-position.md) left it out because *"negative values have no meaning"*
in it. They have none, and that is a reason to say so where they stand, not to refuse the chart to everybody else.

What such a chart commonly gets quietly wrong:

- **Hiding a series changes the others.** A click in the legend takes the largest one out, and a desk that was 30% reads 45%. Nothing on the chart says
  that the figure is now of something else.
- **Values of both signs.** Excel and Highcharts divide by the sum of the sizes, so 80 and −20 read 80% and −20% of a total of 60.
- **A missing value** is taken as zero, and every other share is larger than it is.
- **The size is gone.** A quarter of 2 million and one of 200 look the same.

## Decisions

### `share` on a series that names a Stack

`share: true` draws a series as its value's share of what its Stack comes to at the position. It is on an Amount or a Level that names a Stack, and on
every series of that Stack: a Stack with one drawn as a share and another as its value is refused by name. Nothing else about a Stack changes: Amounts
are bars, Levels are areas ([ADR-0900](0900-levels-that-add-up-stand-on-one-another-as-areas-and-no-area-is-drawn-where-one-has-no-value.md)).

### A share is of the whole Stack, the hidden series included

**Hiding a series takes its area or its bar away and leaves every other share what it was.** What is left then ends below 100%, which is what it is: the
shown ones are 70% of the whole. The note under the chart says what the heights are, `Desk: drawn as shares of its total.`, and `…, hidden series
included.` where one is hidden.

### No share where there is no whole

A position has shares only where every series of the Stack has a value there, no two of them on different sides of zero, and they do not come to zero.
Anywhere else **the Stack is not drawn there**, and the Notes count such positions and say why: `Desk: no shares at 2 positions, where a series has no
value.`, `…, where values of both signs stand in it.`, `…, where its total is zero.`

Costs handed in as negative numbers have shares as any others do: −30 of −100 is 30%, and is drawn upward.

### The axis runs from 0% to 100%, and is no other quantity's

- It is always the whole of it, however little is shown, so two charts of shares are read alike. A total written over a bar (`stackLabels`) has room over
  the 100%, where the axis has no tick.
- A series on that axis that is not a share is refused: a total beside the shares stands on the other axis, or in a panel of its own.
- **A Reference Line on it stands at a share, from 0 to 1**, and is written as one: a cap of 0.25 reads `Cap: 25%`. One outside is refused, since 25 on it
  would be 2,500%.

### What is read is the value and the share

- The tooltip gives each series' own value with its share beside it, `$820K` and `45%`, and the Stack's total in the same units; with a series hidden,
  what the shown ones are of the whole. Where there is no share it says why.
- **`pointLabels` writes the share**, which is the height the reader sees; `stackLabels` writes the total's value, which is the size the chart leaves out.
- The summary, and with it what `draw_chart` answers an AI, says each series' highest and lowest share, and the Stack's highest total.
- A share is written with one decimal at most. One that would round to nothing or to the whole is written `<0.1%` and `>99.9%`.
- View as table and the CSV hold the values as they were handed in. A share is the chart's reading of them, and the file is of the data.

### The Chart Spec

`"share": true` beside `"stack"`, with `split` for a Stack of one series a value of a column.

## Rejected

- **A mode of the chart, or of the panel**: a chart may hold a Stack of shares and the total beside it on the other axis, which is what a reader of shares
  asks for next.
- **Shares of what is shown**, as Excel and Highcharts have it: one figure with two meanings, told apart by which legend entries are pale.
- **Shares of the sum of the sizes**, for values of both signs: 80 and −20 are not four fifths and one fifth of anything.
- **A number format for shares**: one decimal reads on a bar and tells two series apart. For a Consumer who needs more, the values are there.

## Later

A bar as wide as its Stack's total (a Marimekko); a series that says having no row means zero, which is [ADR-0905](0905-a-chart-spec-may-say-that-having-no-row-means-zero.md); the pivot chart in shares.
