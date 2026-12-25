# A Pivot Chart is the chart of a Pivot Report, made from the report itself

*Asked for by the user 2026-12-24 (item 1 of the competitor comparison: bars, a waterfall and ExPivot's pivot chart), who
asked the same day that the library stay flexible. Everything here was decided inside that request, for the user to change.*

## Context

Excel, AG Grid, Syncfusion and DevExtreme each draw a chart beside a pivot that follows it: the user drags a field, and the
bars change with the table. [ADR-0250](0250-exchart-is-a-chart-of-the-familys-data-in-three-packages-drawn-as-its-own-svg.md)
left ExPivot's for later, and [ADR-0750](0750-an-amount-is-a-bar-from-zero-beside-or-on-top-of-the-others-at-its-position.md)
drew the bars it was waiting for.

Today a Consumer who wants one asks a Pivot Source for the Leaf Aggregates, adds them up, sorts and filters them as the
report does, and hands ExChart the result. Three things then go quietly wrong:

- **The chart and the table disagree**: a Value Filter, an Item order, a Show Values As or a collapsed Item is in one and not
  in the other.
- **A total is drawn as one more desk**: a report's rows hold subtotals and grand totals beside the Items they add up.
- **An empty cell becomes a missing value or a zero**, and it is neither: no record stands behind it.

## Decision

**A Pivot Chart is an ordinary chart whose definition is made from a Pivot Report**: the same rows, in the same order, under
the same filters and with the same figures the table shows. It is made by a function and drawn by the chart the Consumer
already has.

```ts
const chart = await readPivotChart(reports, layout, { stack: true });    // @ex-grid/pivot-chart
<ExChart definition={chart.definition} … />
```
```csharp
var chart = await PivotChart.ReadAsync(reports, layout, new() { Stack = true });    // ExPivot.Chart
<ExChart Definition="chart.Definition" … />
```

### 1. Two packages, beside the `.xlsx` ones

```
@ex-grid/pivot-chart  → @ex-grid/pivot-engine, @ex-grid/chart
ExPivot.Chart         → ExPivot.Engine, ExChart.Engine
```

As [ADR-0640](0640-a-pivot-report-is-written-to-xlsx-as-the-cells-it-shows.md) set out for a report's file, and for its
reasons: an application with a pivot and no chart carries no chart, one with a chart and no pivot carries no pivot, and the
references point one way. Neither package draws anything, so neither has a Wrapper, a stylesheet or a script of its own.

**There is no Pivot Chart component.** It would have to repeat every parameter of the chart (its Chrome, legend, range,
files, events) and would still fix what a Consumer wants to choose. A definition is a value: the Consumer draws it with
Built-in, MudBlazor, Mantine or MUI Chrome, adds a series or a Note to it, or puts it beside the pivot, over it or on
another page.

### 2. What is read, and that it is one report

The function takes what the `.xlsx` writer takes: a report source, a Pivot Layout and the report's display settings. It asks
for **one Window of the whole report**, so a chart is one Report Version (ADR-0640 section 3), and a refusal of the source is
the chart's, `PivotChartError` with the source's own refusal inside it.

### 3. Rows are the positions, columns and Value Fields the series

- **A row is a position when the report has no row under it**: an Item of the innermost row field, or a collapsed Item. A
  subtotal or a grand total has its Items' rows under it and is left out, whatever the form and wherever the subtotals stand.
  A report with no row field has one row, its grand total, and that is its one position.
- **A column is a series by the same rule**, once for each Value Field.
- **A Value Field is always a series, never a position**, also where Σ Values stands in Rows: a position that held a price in
  one place and a count in the next would put two units on one bar chart's axis.
- **A name is the report's label.** Where several fields stand in Rows, a position is named by all of them, outermost first,
  `Americas / Credit`, as a Details tab is; on the axis the outer names stand once, as the groups of the inner ones
  ([ADR-0755](0755-a-position-may-stand-in-groups-whose-names-are-said-once-under-them.md), 2026-12-24). A series
  is named by its column Items the same way, by its Value Field where there is no column field, and by both,
  `Credit - Sum of P&L`, where the chart draws several Value Fields: a chart says no panel's name, so its legend and its
  tooltip are the only places that can say which figure a bar is.
- **The chart's `title`** is the captions of the Value Fields it draws, `Sum of P&L, Count of Trades`: what the Consumer gives
  ExChart as its `title`, the name its summary and its table begin with (ADR-0275), and a heading above it if they want one.
- **A collapsed Item is one position**, so expanding and collapsing in the table is the chart's drill down and up.

### 4. A figure is drawn as what it is

- **A Value Field is an Amount** ([ADR-0750](0750-an-amount-is-a-bar-from-zero-beside-or-on-top-of-the-others-at-its-position.md)),
  a bar from zero, unless the Consumer says `level`, a line. The two are what a figure of a report can be: it belongs to its
  Items, not to a length of time.
- **Each Value Field has a panel of its own**, because a sum of money and a count of trades have no axis in common and nothing
  in a layout says that two fields do. The Consumer names a panel to put them together, or gives one the right axis.
- **One Item of the columns has one colour in every panel.** Value Fields that share a panel are told apart by the second key,
  the outline's dashes.
- **An empty cell is no bar**, and the tooltip says `no amount here`, which is what the empty cell says. In a line it is a gap.
- **An error value is drawn nowhere and counted in a note**: `2 figures are error values in the report and are not drawn.`
- **Figures are written by the Value Field's number format**, as the Excel format code that shows the same
  ([ADR-0640](0640-a-pivot-report-is-written-to-xlsx-as-the-cells-it-shows.md) section 5), and by General where it has none. A
  chart writes its codes in the invariant spelling whatever the page's locale (ADR-0420), and a Pivot Chart does too: names
  and dates are the report's own text, and separators the chart's. The total of a Stack is the chart's own sum, so where the
  Value Field has no format, or one Excel has no code for, it is written as the chart writes any number.
- **A report filter that hides something is said in a note**, `Filtered by Region, Desk.` The table says it in the band above
  it; a chart may stand anywhere, and a total that does not say what it was filtered by reads as the total of everything.

### 5. Only what adds up is stacked

`stack: true` puts the column Items of each Value Field on top of one another. **The Stack's total is then the report's own
row total**, so it is offered to the figures for which that holds: a Sum, a Count or a Count Numbers, as it is, as a
percentage of the grand total or as a percentage of its row. An Average, a Min or a percentage of its column does not add up
to the row's. It is drawn side by side, and a note says so: `Average of Price is not stacked: its figures do not add up across
the columns.` The layout is the user's to change while the chart stands, so a figure that stops adding up changes the picture
and says why; it does not take the chart away.

In a Stack **an empty cell counts as zero**, which for those three it is: the sum and the count of no records. The Stack
therefore keeps its total, where a value that is missing would take it away (ADR-0750).

### 6. Across: the names, or the values the names stand for

Positions are names by default, in the report's order, so a sort by value is seen. With `across: 'values'` a single row
field of dates or numbers is placed by value, on a proportional axis: a year of daily P&L reads as time, with calendar ticks.
An Item with no such value, `(blank)` among them, has no place there and is counted in a note. Several row fields have no one
value, and neither has a date part's Item (a month of no particular year): the chart keeps the names and a note says why.

`down: true` lays the bars across, with the names beside them (ADR-0753).

### 7. The Consumer says how a Value Field is drawn, by the Value Field

`valueField` is a function asked for each Value Field of the layout: its field, caption, Aggregation and Show Values As. It
answers what differs from the defaults: `kind`, `stack`, `panel`, `axis`, `fromZero`, or `shown: false`. A list by index would
mean another field as soon as the user moved one.

Everything else is done to the definition the function returns, which is plain data.

### 8. A click leads back to the report

A chart's click says a series and a position, and `cellOf` answers the row and the column of the report that bar or point was
read from. From there the engine's own functions do the rest: `pivotReportDetailsQuery` asks for the records behind it, and
`setCollapsed` opens the Item it stands for. The chart does neither by itself: what a click does is the Consumer's.

### 9. Following a report

A chart that stands beside a pivot has to be read again when the layout moves and when the data does, and the answers may come
back out of order. `followPivotChart` (`PivotChartFollower`) does that once, for every Consumer:

- it asks when it is given a layout or options, and when the source says its data changed. A source that can only say that
  *something* changed is asked to read its data again (`refreshData`), until it has answered once;
- **the newest layout wins**: an answer to a question that a newer layout replaced is dropped, whenever it arrives;
- **data that ticks faster than a report is computed does not starve the chart**: a change told while a question is out is
  asked about once that question is answered, however many there were;
- a refusal leaves the last chart standing and is handed to the Consumer, who says it.

What it shows is decided by the order of what it was told, never by which answer was quicker (the spine's sixth rule). In .NET
the chart is told on the synchronization context the follower was made on, which in Blazor is the component's own.

**The chart is given a report source of its own** over the same Pivot Source, `new LocalPivotReportSource(source)` or
`PivotReportSource.From(source)`. A report source holds the versions its reader still needs and marks what changed since the
last one (ADR-0068): two readers of one would drop each other's versions, and the pivot would light up what the chart had read.

## Rejected

- **A chart inside `ExPivot`**, with a toolbar button: every pivot would carry ExChart, and it is the third principle's
  "Chrome renders and calls back" turned round, a layout choice that belongs to the page.
- **The selection bridge of [ADR-0258](0258-the-selection-bridge-follows-the-rows-it-was-made-from.md)** over the pivot's grid:
  it charts what is selected, and a report's rows hold totals beside their parts.
- **A Snapshot of the report** for the Consumer to chart by a Chart Spec: it would lose which rows are totals, the columns'
  Items and the number formats, which are what the function is for. It can be added for other uses.
- **Refusing to stack an Average**: see section 5.
- **Guessing the kind of chart from the layout**, a line when the rows are months: a user who drags Desk under Month would see
  the drawing change its meaning.

## Later

A chart that writes its figures in a locale, which is ExChart's to decide. *(2026-12-25: a Board's chart over a pivot, which stood here, is
[ADR-0895](0895-a-boards-chart-may-be-the-chart-of-one-of-its-pivots.md).)*
