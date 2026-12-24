# An Amount may be read against a target of its own at each position

*Item 13 of the list the user asked for on 2026-12-24 ("in principle support what the competitors can do"), its third part: the bullet chart. The range and the dumbbell are
[ADR-0908](0908-a-span-lies-between-two-values-and-is-two-marks-where-its-ends-have-names.md). That a limit may be read from the data or written as a number is the user's choice of the same day. The rest was
decided inside that request, for the user to change.*

## Context

How much of each desk's limit is used, and how near each month came to its budget. A Reference Line ([ADR-0814](0814-a-chart-draws-the-lines-its-values-are-read-against-and-says-each-ones-name-and-value.md)) is one value for the
whole chart, and here every bar has another. The usual ways round it say something that is not so: a line from one desk's limit to the next's claims limits between them, and a second bar beside the first reads as a
second amount. A bullet chart draws the bar and, across it, a short line at what it is read against.

What bullet charts commonly get quietly wrong:

- **nobody is told what the line is**, a limit, a budget or last year;
- **a bar with no target is drawn like the rest**, and reads as one that has kept it;
- **100%** is written for 99.96%, and a limit that is not reached looks reached, or one that is passed looks kept.

## Decisions

### A target belongs to an Amount, a value at each position

`target: { name: 'Limit', values: [{ x, value }] }` on a series of kind `amount`, keyed by position as an Interval's bounds are ([ADR-0303](0303-an-interval-belongs-to-a-series-and-says-what-it-means.md)). In C#, `Target = new("Limit", […])`.

- **The name is required** and says what the values are. The Notes say it, and count the bars that have none: `Exposure: the line across a bar is its Limit; 1 bar has none.`
- **A position may have no value**, missing or left out: no line, and the tooltip says `no Limit`. A value at a position the series has no point at is refused and named: a point there, whose own value may be missing, says that the
  limit is there and the exposure is not known.
- **It is no judgement.** To pass a limit is bad and to pass a budget is good, and the chart does not know which it has: no bar changes its colour, and the words are `above` and `below`.

### How it is drawn

The bar three fifths as wide as its place, and across the whole of the place, wider than the bar, a heavy line in the text's colour with a halo of the background's: told apart from the bar whether it falls inside it or past its end, in
print and without colour. A value of zero or below has its line there. The axis reaches every target, as it reaches a Reference Line, and a label takes its place clear of it:
past the bar's end or inside it, and never moved past the line, where it would be read as the target's.

- **Series stand side by side as ever**, each bar with a line of its own; a bar beside them that has no target is as wide as before.
- **Where a place is narrower than three pixels no target is drawn, and the Notes say so**, as with a Distribution's boxes.
- It lies with its bar on a down axis ([ADR-0753](0753-a-charts-positions-run-down-its-side-and-its-bars-lie-across.md)), the form a bullet chart usually has, and goes with its series when that is hidden.
- **The bands of a bullet chart, poor to good, are Reference Lines' bands**: they are the chart's and not each bar's, and they are drawn under the bars already.

### What it says

- **The tooltip** gives the amount as the value, and beside it how much of the target it is where both are above zero, `84% of Limit 100`, and otherwise the target alone, `Limit -50`. A share just short of the whole is `>99.9%` and one just
  past it `>100%`, never `100%`: that is written where the two are the same.
- **View as table and the CSV** have a column for it, by its name.
- **The summary** says at how many positions the amount is above its target and at how many below, the largest difference each way and where, at how many they are the same, and at how many there is no target or no amount. The differences are exact, as a
  Stack's total is. So an AI that draws one is told which limits are passed, and not only that there are limits.

### The Chart Spec

`"target": { "name": "Limit", … }` on an amount, from one of three places:

- **`"column": "limit"`**: a column of the series' own rows;
- **`"data": "limits", "column": "limit"`**: another table, a row a position, which is where limits usually are. `"x"` names its column of positions where that is called something else than the series'. Rows for positions the series has none
  at are named and said; two values for one position are refused;
- **`"values": [{ "at": "Rates", "value": 5 }]`**: written, where the user said them and no table holds them. As with a Reference Line's, the Notes and the answer say that they were written and not read, each with its digits.

One value for every bar is a Reference Line, and a `target` that says `at` or `value` is refused with that said.

### What is refused

By name: a target on any other kind; on an Amount in a Stack, whose bar ends where the others put it; on an axis divided into bins, whose bars are counts; and in a heat map and a round chart, which have no height to read one against.

## Rejected

- **A kind of its own**: the numbers are Amounts, and are read as Amounts.
- **A Level drawn as marks with no line**: it is a series to everything that reads the chart, stands in the legend and the Stack, and its tooltip does not say how much of it is reached.
- **Colouring the bars past their target.** See above; and the summary says which they are.
- **The percent as the bar**, every target at 100%: a desk at 90% of 1 and one at 90% of 1,000 are then the same picture. A Consumer who wants it hands in the percents, and one Reference Line at 100%.
- **Bands of each bar's own**: five more figures a position, which no table a desk has holds.

## Later

A target for what a Stack comes to, more than one a bar (a limit and a warning level), and the share written beside the bar.
