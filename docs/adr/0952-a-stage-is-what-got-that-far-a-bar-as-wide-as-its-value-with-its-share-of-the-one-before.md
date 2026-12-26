# A Stage is what got that far, a bar as wide as its value with its share of the one before

*2026-12-25, item 33 of the list Akira asked for on 2026-12-24 ("support in principle everything the competitors' charts do"), its first half. Decided inside that request, for the user to change.*

## Context

"How many got through, and where are they lost": quotes asked for, quoted, traded, settled; candidates; orders. AG Charts, MUI X Pro, Highcharts, ECharts, amCharts, Syncfusion, DevExpress and Excel draw it as a **funnel**, and most of them turned over as a **pyramid**.

What they commonly get quietly wrong:

- the width runs down in a straight side or to a point, so it is no value anywhere but at one edge of each stage, and the last stage looks as if nothing were left;
- the value is the height, or the area, and which of the three nothing says;
- a colour a stage, though the place already says which stage it is, and two funnels then have no colour to be told apart by;
- the shares are left to be worked out, and nothing says whether a printed one is of the stage before or of the first;
- a stage larger than the one before it, or one without a value, looks like any other.

An Amount cannot say it either. **The values of stages do not add up**: the quote that was traded is counted at every stage up to there. So they are in no stack, have no total, and are no parts of a whole.

## Decisions

### A Stage is how much of something got as far as its position

A new Series Kind, **Stage**. The chart's axis is one of names, `ChartAxis.Categories`, **in the order the steps are taken**, and a series' ordinary points hold a value each. So the table, the files, the Row Keys, a selection and a Chart Spec's `x` and `y` are an Amount's.

A series is one run through the stages: a client segment, a desk, a month. **Several stand side by side on one scale**, each in a lane of its own and in its own colour, with a legend entry that hides it. Hiding one gives its room to the others, as for bars.

`stages` on the Chart Definition says how they are drawn, `as` a funnel or a pyramid, and what the values are, its `title`.

### Width is value

**A bar is as wide as its value, along its whole height**, and stands in the middle of its lane. The largest value of all the series drawn fills a lane. Between two bars a pale shape runs from the end of the one to the end of the next; it is what was lost, and has no value of its own.

- **Funnel**: the first stage at the top. **Pyramid**: the first at the foot, and nothing else changes. No side comes to a point.
- **The stages run down the page where the axis does** (`down`, [ADR-0753](0753-a-charts-positions-run-down-its-side-and-its-bars-lie-across.md)), and across it otherwise, a bar then being as high as its value. A Chart Spec's stages run down unless it says `"down": false`.
- **There is no axis of values, no tick and no line across.** A bar in the middle ends at two places, and neither is its value on a scale.

### The value and the share are written

**The value is written in its bar**, or beside it where the bar is too short. **The share of the stage before is written between the two bars**, and a Note says once that it is that. The share of the first stage is in the tooltip, and the summary gives the last one's.

Both are written where the whole of them fits and over nothing else, and left out where not, which the Notes count. A stage's name stands beside its bar, or under it, over as many lines as its words need.

- **A stage larger than the one before it** is drawn as large as it is. Its share is above 100%, and the Notes name it: a stage taken out of order, or one counted another way.
- **A stage without a value** has no bar, and neither shape beside it. The share after it is not known, nor is any share of the first where that is the first. The Notes name it. A series that has no point at a name of the axis lacks that stage in the same way.
- **A value below zero** is no count of what got that far, and is treated as none, with a Note of its own.
- **Zero** is a line one pixel wide with its value beside it, as what is next to nothing is. There is no share of zero.

### The pointer, the keys and the click

- The tooltip over a bar, or over the shape that leads to it, says the stage, the series and its value, its share of the stage before and its share of the first, each with what it is a share of.
- The keys that run along the stages go from one to the next as they stand on the page; the other two go to the same stage of the series beside ([ADR-0930](0930-a-charts-values-are-read-by-arrow-key-and-by-a-tap-as-the-pointer-reads-them.md)).
- A click chooses the one point ([ADR-0935](0935-the-user-selects-points-of-a-chart-by-click-and-by-a-box-and-the-page-holds-them.md)), and one where nothing stands lets the selection go. A drag does nothing, a Board's `sync` ([ADR-0932](0932-charts-that-share-a-chart-sync-are-read-and-narrowed-together.md)) refuses such a chart, and no Sketch is drawn on one, as with Parts and Flows.

### In the files, the table and the summary

*View as table* and the CSV are an Amount's: a stage a row, a series a column. The summary says for each series the first value and the last, the last one's share of the first, and the stage that lets the least of what reached it through.

### The Chart Spec and `draw_board`

```json
{ "axis": { "values": "labels" },
  "stages": "funnel",
  "series": [{ "id": "rfq", "name": "RFQs", "kind": "stage", "data": "pipeline", "x": "stage", "y": "count", "split": "segment" }] }
```

The stages stand in the order their rows first name them. Several rows at one stage of one series are refused, as for an Amount: they are added up before, or told apart by `split`. A series is asked for by its `x`, `y`, `split`, `colourAs`, `key` and `format`, and the axis says no more than its `title` and whether it runs `down`.

## What it refuses

By name, where the chart is defined: another kind of series beside a Stage, a second panel, the right axis, positions that are no names or stand in groups, two values at one stage, a stack, a share, an Interval, a Forecast Part, a target, Point Labels, segments, a marker, a colour or a size read from a column; and whatever stands on an axis, in the list ADR-0949 gives for a chart of Profiles.

## Rejected

- **Sides that run straight to a point**, a funnel with a neck, a cone, and slices whose height or area is the value: none has a width a reader can compare.
- **A pyramid of parts**, slices of one triangle: shares of a whole are a pie's or a treemap's, which show their size.
- **A colour a stage**: the place says the stage, and the colour the series.
- **Stages of several series stacked into one bar**, MUI's form: whether a series lost more than another cannot be read once each starts where the one before it ends.
- **A share of the first stage beside the share of the one before**: two percentages on one shape, and a reader takes the wrong one.
- **Sorting the stages by size**: their order is the steps', and a stage out of size is what the reader should see.

## Later

Stages counted by the chart from rows that each say how far one thing got.
