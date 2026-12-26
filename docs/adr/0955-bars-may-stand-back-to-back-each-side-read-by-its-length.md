# Bars may stand back to back, each side read by its length

*2026-12-25, item 33 of the list Akira asked for on 2026-12-24 ("support in principle everything the competitors' charts do"), its second half. Decided inside that request, for the user to change.*

## Context

Calls and puts by strike, bids and asks by price, men and women by age: two quantities at every position, compared with each other and each along its own positions. Side by side ([ADR-0750](0750-an-amount-is-a-bar-from-zero-beside-or-on-top-of-the-others-at-its-position.md)) the shape of
neither is seen. **Back to back**, one to the left of zero and one to the right, both are.

AG Charts, MUI X, ECharts, Highcharts, Excel and most others draw it one way: the Consumer hands in the second quantity **below zero**, and a format code or a function takes the sign off the axis. What it gets quietly wrong:

- the table, the files, a selection's rows and an AI's answer hold −300 contracts, which nobody ever held;
- a total or a mean over the two takes one from the other;
- a value that really is below zero lies on the other side and reads as the other quantity.

## Decisions

### An Amount may be mirrored

`mirrored: true` on an Amount (`Mirrored = true` in C#): **its bars run the other way from zero**, to the left where they lie across and down where they stand up. **Its values are handed in as they are, and written as they are** in the tooltip, the labels, the table, the files, the summary
and an AI's answer. Only the place of its bars is turned.

**A panel that has a mirrored Amount stands back to back.** Then:

- **Both sides have one scale**, so a bar on the left and one on the right are compared by their length. The axis writes how long a bar is, on either side of zero. Each side is as long as its own values need.
- **The first series of one side faces the first of the other**, the second the second. Series of one side stand beside one another or, where they name one, in a Stack, as anywhere. A Stack runs one way.
- **Nothing is worked out between the two sides**: no total and no difference. Where the net is what matters, the values have signs, and are Amounts in one Stack, whose total is drawn.
- **A value below zero is not drawn**, on either side: it would lie among the other's. A Note counts such values, the tooltip and the table have them, and a Stack that holds one has no total, as where a value is missing.

Shares ([ADR-0901](0901-a-stack-may-be-read-in-shares-of-its-whole-and-hiding-a-series-changes-no-share.md)) are of each side's own Stack.

### Bins, dates and positions down the page

It holds wherever Amounts stand: on names, dates, numbers and in bins ([ADR-0903](0903-a-numbers-axis-may-be-divided-into-bins-and-a-histogram-counts-what-each-holds.md)), upright or lying. Two histograms of one table back to back are a `split` and one of its values mirrored.

### A Sketch, a zoom, the Crosshair

They work as on any axis ([ADR-0942](0942-the-user-draws-on-a-chart-in-the-datas-terms-and-the-page-holds-what-was-drawn.md)), and write lengths. A height on the mirrored side is held below zero, since a Sketch has to say which side it is on. A measure from one side to the other says no change.

### The Chart Spec and `draw_board`

```json
{ "id": "oi", "name": "Open interest", "kind": "amount", "data": "chain", "x": "strike", "y": "contracts", "split": "side", "mirrored": ["Put"] }
```

`"mirrored": true` for a series from a column of its own, or beside `split` the values of it whose bars run the other way. A name no row holds mirrors nothing, and a Note and the answer say so with the names there are, as for a forecast's ([ADR-0812](0812-a-series-says-which-of-its-values-are-forecast-and-the-line-changes-there.md)): a chart that is drawn again every day is not refused on the day nobody traded a put. The answer says which series are mirrored.

## What it refuses

By name, where the chart is defined: `mirrored` on another kind than an Amount; in a panel that stands back to back, another kind of series, series on both vertical axes, a target ([ADR-0909](0909-an-amount-may-be-read-against-a-target-of-its-own-at-each-position.md)), a Reference Line or an axis break on its values;
a Stack that runs both ways; and circles or a heat map, which have no sides.

## Rejected

- **Values below zero with their sign hidden**, everyone else's way: for the reasons above.
- **Sides forced to one length**: it leaves half the plot empty where one side is small, and the scale is one already.
- **A gap in the middle with the names in it**: a bar would start at two places, and the names already stand where every chart has them.
- **A net drawn over the two**: it is a third series, and the Consumer's to work out.

## A tornado chart

How far each input moves a result is no two quantities but one, from its low to its high: a **Span** ([ADR-0908](0908-a-span-lies-between-two-values-and-is-two-marks-where-its-ends-have-names.md)) an input, with the base case as a Reference Line, handed in widest first.

## Later

A target and a Reference Line on one of the sides.
