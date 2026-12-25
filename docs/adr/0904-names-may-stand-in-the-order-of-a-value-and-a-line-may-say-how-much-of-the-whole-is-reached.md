# Names may stand in the order of a value, and a line may say how much of the whole is reached

*The second half of item 10 of the list the user asked for on 2026-12-24 ("in principle support what the competitors can do"): the Pareto chart. Decided inside
that request, for the user to change.*

## Context

Which few counterparties make up most of the exposure, which causes most of the failed settlements: a Pareto chart answers with the bars from the largest down and
a line over them that says how much of the whole they come to so far. Every product compared draws one, as a chart type of its own.

It is two things, and each is wanted without the other. **The names in the order of a value** is what every ranked bar chart is, "the ten desks that lost most",
and an AI that draws one today can only hope that its query sorted the rows. **The share of the whole reached** is wanted over the months of a year and over the bins
of a histogram, where nothing is sorted.

What Pareto charts commonly get quietly wrong:

- **ten names of forty-two, and a line that ends at 100%**: the share is of the ten, and the chart reads as if they were everything;
- **the rest as a bar called "Other"**, which nobody handed in and which is sorted in among the names, or is the longest bar of all;
- **a negative value**, after which the line goes over 100% and comes back;
- **a missing value taken as nothing**, so that every share is of a whole that is not the whole.

## Decisions

### A helper sorts and adds up, and the chart does neither

As bins ([ADR-0903](0903-a-numbers-axis-may-be-divided-into-bins-and-a-histogram-counts-what-each-holds.md)) and fits
([ADR-0291](0291-a-fitted-line-is-the-consumers-and-says-its-method-and-coefficients.md)): the grid neither holds nor executes, and nor does the chart.
`rankingOf(names, values, rule)` (`Ranking.Of`) answers the names in order, the Amount's points, the line's points and the notes, and what it is drawn with exists:
an axis of names, an Amount, and a Level on the other axis.

```ts
const ranking = rankingOf(rows.map(r => r.cause), rows.map(r => r.breaks), { most: 10 });
new ChartDefinition({
    axis: { values: 'labels', labels: ranking.names },
    series: [
        { id: 'breaks', name: 'Breaks', kind: 'amount', points: ranking.points },
        { id: 'reached', name: 'Cumulative share', kind: 'level', points: ranking.cumulative.points, axis: 'right', formatCode: '0%' },
    ],
    notes: [ranking.note, ranking.cumulative.note],
});
```

- **The largest value first**, or the smallest with `first: 'smallest'`: by the value, not by its size, so the largest losses are the smallest values. Equal values
  keep the order they came in. A name with no value stands last.
- **`most` leaves names out, and says so**: `The 10 largest of 42 names; the other 32 come to 13.4% of the whole.` Their share is in the line's whole, which
  therefore ends below 100%. No bar stands for them.
- **`order` says which row each position was**, for the row a click names and for a second series beside the first.

### The cumulative share

`cumulativeOf(points)` (`Cumulative.Of`) is the same line over any positions, bins and months among them: at each, the share of the whole that it and the ones before
it come to. Points at one position are the parts of a Stack there. The sums are exact ([ADR-0750](0750-an-amount-is-a-bar-from-zero-beside-or-on-top-of-the-others-at-its-position.md)),
so the last is 100% and not a rounding from it.

- **Its note says what 100% is**: `The cumulative share is of 28,400,000 in all.`
- **Where there is no whole there is no line**, for the reasons a Stack has no shares
  ([ADR-0901](0901-a-stack-may-be-read-in-shares-of-its-whole-and-hiding-a-series-changes-no-share.md)): a value is missing, values lie on both sides of zero, or
  they come to zero. The points are there with no value, and the note says which it is. Values all below zero have shares, as they have there.
- **It is a Level on the other axis**, whose 0% and 100% are not the amount's zero and total drawn over again: the bars have the left axis to themselves, as high as
  the largest of them needs, and are read off it, the line off the right one.

### The Chart Spec

Two words, each of use alone, and together a Pareto chart:

- **`"order"` on an axis of labels**: `{}` for the largest first, with `"first": "smallest"`, with `"most": 10`, and with `"by"` naming the series whose value it is where
  the chart has several. A split series orders by what its stack comes to at each name, and one whose split stands side by side has no one value and is refused. Every
  series, event and label goes with its name.
- **`"cumulative": "Cumulative share"` on an amount** draws the line under that name, on the other axis than the amount's, as `sum` names the bar a walk ends in. It
  is of every name's value, those `most` leaves out included. Beside `split` it is of the stack; with nothing to add up to, a split side by side, it is refused, and so is
  a second series on the axis it needs.

Both notes are the chart's, so that the answer tells the model what was left out and what 100% is. A mean or a median a spec asks for is of every value, as the line is.
A walk ([ADR-0751](0751-a-change-is-a-step-of-a-walk-from-one-total-to-the-next.md)) has no other order than its rows', and names in groups
([ADR-0755](0755-a-position-may-stand-in-groups-whose-names-are-said-once-under-them.md)) have none yet: both are refused by name.

## Rejected

- **A Series Kind, or a chart type, "pareto"**: what is drawn is an Amount and a Level, and a sorted chart without the line, or the line without the sorting, would each
  need another.
- **A bar for the rest.** It is a sum over names the reader cannot see, drawn beside names they can, and in a long tail it is the longest bar of the chart.
  The note says its share.
- **The left axis stretched to the total**, so that the line starts at the top of the first bar: with forty names the bars would lie flat at the foot of the chart, and they
  are what is compared.
- **The chart sorting its own axis**: a chart whose names move as a value changes is another chart after every update, and the row a reader was looking at is
  somewhere else. The Consumer who wants that asks again.

## Later

Names ordered within their groups; the rest as a bar where a Consumer asks for one by name; a count of rows a name, as a histogram has of rows a bin.
