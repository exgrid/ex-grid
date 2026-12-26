# A numbers axis may be divided into bins, and a histogram counts what each holds

*Item 10 of the list the user asked for on 2026-12-24 ("in principle support what the competitors can do"). Decided inside that request, for the user to
change. The Pareto chart of the same item is an ADR of its own.*

## Context

How a year of daily P&L is spread, how large the trades of a desk are, how far a model's price stands from the market's: every product compared answers
with a histogram, and a desk that reads a Value at Risk reads it off one. ExChart has bars ([ADR-0750](0750-an-amount-is-a-bar-from-zero-beside-or-on-top-of-the-others-at-its-position.md)),
but one says nothing of the axis under it: every bar is as wide as the gap to its nearest neighbour lets it be, with room beside it. Twenty counts drawn so
are twenty amounts at twenty places, not one spread.

What histograms commonly get quietly wrong:

- **the intervals are the drawing's, and nobody is told them**: Excel picks a width by Scott's rule and the chart says neither the rule nor the width;
- **an edge belongs to one side, and which is not said**, so a P&L of exactly zero is a loss in one tool and a gain in another;
- **0.3 falls under 0.3**: a value on an edge is put below it by a division of doubles;
- **intervals of different widths under heights that are counts**, where the wider one is higher for being wider;
- **values left out**, past the last edge or with no value, and nothing says how many.

## Decisions

### `binWidth` divides a numbers axis into bins

`binWidth: 5000` on the axis (`BinWidth`). A position is then a **bin**: the stretch of the axis half a width to either side of it. A bar covers its bin from
edge to edge, so neighbours touch, a pixel of the page between them. Everything else a bar is stays: Stacks, shares, forecasts, labels, a Reference Line
across, an Event Mark over it, a down axis, a click.

- **Every bin of a chart is equally wide**, because the width is the axis'. Two points nearer one another than a width are refused by name: their bars would lie
  over one another.
- **A position is said as its bin**, `0 – 5,000`: in the tooltip, the summary, the table and the files. Where more bins stand on one pixel than it can show, the
  tooltip says the stretch from the first one's lower edge to the last one's upper.
- **A bin of zero has no bar.** Elsewhere a zero is a line two pixels high on the axis, which says that somebody reported it (ADR-0750). Among counts it would read as
  one or two of them, and "nothing here" is what a histogram's gap says. One that is not zero keeps its two pixels, however small. A missing value has no bar
  either, so a note says which it is: `Days: 2 bins have no value.`
- **An axis of whole heights has no tick between two of them.** A desk's eight trades stand in bins of one and two, and an axis of 0, 0.5, 1, 1.5 and 2 would
  offer half a trade. Where every height over the bins is a whole number the axis steps by 1 at least, and by 2 where it would by 2.5. *(Added 2026-12-24.)*
- **A drag from bin to bin narrows to whole ones**, from the lower edge of the first to the upper edge of the last, because half a bin has no count.
- **A curve over the bars is read where they are**, at the bins' middles, whether the bars are shown or hidden in the legend.
- **Several Amounts of a panel share the bin** side by side, with half a bar's room between two bins.
- An axis of dates or names has no `binWidth`, a logarithmic one is refused, and one the viewer asks for stays proportional and says why: a bin is one width of
  the axis' own units.
- **Only Amounts stand in bins.** A Level may be drawn over them, as a function or with its points in the bins' middles: the curve a Consumer compares with.
  Every other Series Kind is refused by name.

### A histogram is the Consumer's, and the Engine offers the counting

As a fitted line is ([ADR-0291](0291-a-fitted-line-is-the-consumers-and-says-its-method-and-coefficients.md)): no option makes the chart count, and a helper beside
the fits does, and says how. `binsOf(values, rule)` (`Bins.Of`) answers the bins, and `count` what each holds of the same values or of a part of them, so that
two desks are counted in one set of bins:

```ts
const bins = binsOf(rows.map(r => r.pnl));
new ChartDefinition({
    axis: { values: 'numbers', binWidth: bins.width },
    series: [{ id: 'days', name: 'Days', kind: 'amount', points: bins.count(rows.map(r => r.pnl)) }],
    notes: [bins.note],
});
```

- **The width** is the Consumer's (`{ width: 5000 }`), or the round width next above what about so many bins need (`{ count: 20 }`), or, with neither, the narrower
  of what Sturges' rule and Freedman and Diaconis' ask for, as NumPy's `auto` is, rounded up to 1, 2, 2.5 or 5 times a power of ten. Values that are all whole
  numbers have bins of whole widths: narrower ones would stand empty between two values there can be. Without a width there are never more than 200 bins.
- **The edges are multiples of the width**, so zero is an edge and never inside a bin, whatever the data.
- **A bin holds its lower edge and not its upper one.** A value within a billionth of a width from an edge is on it, so 0.3 is in the bin that starts at 0.3.
- **Every bin between the lowest value and the highest is there**, one that holds nothing as a zero.
- **A value a count has no bin for is refused**, never dropped, and so are more than 1,000 bins. A missing one is counted beside, and said.
- **Of no values there are no bins**, of the width asked for or of 1, and the note says that there was nothing to divide. A desk with no trade yet has an empty
  chart and no exception.
- **Its note is one line**: `252 values in 23 bins of 5,000, each from its lower edge up to its upper one (Freedman–Diaconis, rounded up).` With missing ones,
  `3 more have no value.`

### The Chart Spec

`"bins"` on an axis of numbers: `{}` for the width the values ask for, `{ "width": 5000 }` or `{ "count": 20 }`. A series of the kind `amount` then names `x` and no
`y`, and is the count of its rows in each bin; with `split`, a count a value of the column. All of a spec's series are counted in one set of bins. The helper's
note is the chart's, so the answer gives the model the width and the rule it did not choose.

What a count cannot carry is refused by name, with what to write in its place: a `y`, a `label`, a `key` and a `forecast`, each of which belongs to one row and a bin
holds many; a width beside a count; a logarithmic scale or one of categories; and bins with no `amount` to count.

## Rejected

- **A Series Kind of its own**: what is counted is an Amount, a quantity that belongs whole to one position, and the position is the bin. A kind would have to be
  given stacks, labels and shares again. The loans outstanding by loan-to-value, or a notional by size of trade, stand in bins as well and are no counts.
- **Bins of unequal width, as densities**: the height would be a count per unit, which is read as a count. A Consumer who wants a tail in one bin names the
  positions and has an axis of names.
- **Points at the bins' lower edges.** A position is where a chart says a value is, and the tooltip, the click and a curve over the bars all use it; the bin's middle
  is where all three are.
- **A lower and an upper edge on every point**: the width said once a bar, and neighbours whose edges may disagree.
- **Two histograms over one another, seen through**: where they overlap a third colour stands that is in no legend. Side by side, stacked, or in two panels.

## Later

Bins past which the rest is one ("over 100,000"), bins of dates (trades an hour), sums in bins from a spec, a cumulative line, and the Pareto chart.
