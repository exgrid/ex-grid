# A task runs from one moment to another in a row of its own name, and says where it has no end yet

*2026-12-25, item 40 of the list Akira asked for on 2026-12-24 ("support in principle everything the competitors' charts do"): "Gantt charts and timelines".
Decided inside that request, for the user to change.*

## Context

A plan of work, what a machine was doing hour by hour, who held a position from when to when. Highcharts sells a Gantt chart as a product of its own ([tasks](https://www.highcharts.com/docs/gantt/gantt-task-config)) and has an
[x-range](https://highcharts.com/docs/chart-and-series-types/x-range-series) series; amCharts has [a Gantt chart](https://amcharts.com/gantt/) too; ECharts draws one with a custom series.

What such charts commonly get quietly wrong:

- **the last day is left out**: a task from the 5th to the 9th is drawn to midnight on the morning of the 9th, one day short, because an end is taken for a moment where the data says a day;
- **a task that has no end yet is drawn as one that has**, up to today or up to the edge, or it is not drawn at all;
- **a task without a share done looks like one that is not begun**;
- **two tasks at one time in one row cover one another**;
- **a dependency that does not hold is drawn like one that does**: the next task begins before the one it waits for has ended, which is the one thing a reader looks for.

## Decisions

### A Series Kind, `task`

A series of the kind **Task** is handed in as its `tasks`: each `name`, the row it stands in; `from` and `to` in the axis' own positions; and where they apply `milestone`, `done`, `label`, `group` and `row`, its Row Key. The colour is the series', so what is planned and what came of it
are two series, and so are the states a machine is in, each one series that has tasks in many rows. A click and a selection name a task by its place among its series' tasks and by its Row Key.

The axis runs across and is one of **dates**, by the day or by the clock, or of numbers. The rows stand in the order their names are first given, and hiding a series takes no row away.

### An end is a day where the axis counts days

On an axis of dates without a clock a task takes **the whole of its first day and of its last**: from the 5th to the 9th is five days, drawn five days wide, and one from the 5th to the 5th is one day. That is where a bar and a heat map's column stand on that axis too. On an axis by the
clock, and on one of numbers, it runs from the one position to the other. On an axis of dates the tooltip, the files and the answer to a model say the length with the ends, so that nobody counts them.

### No end yet is said, never made up

`to: null` is a task that goes on. It is drawn to the edge of what is shown, **with a pointed end** and none of the straight ones a task has that ended, and the tooltip and the Notes say that it has no end yet. Where it goes on past the last end known, the axis is a little longer than the data, 4% of it and whole days, so that the point stands clear of it. The Consumer who wants it to stop at today hands today in as its end.

**A milestone** is said (`milestone: true`), and is a moment: a diamond in the middle of its day. It is not guessed from two ends that are one, which on an axis of days is a task of one day.

### How far it is done

`done` is a share from 0 to 1. The part done is drawn full and the rest pale, and the Notes say that this is what the full part is. Where no task of a series says it, all are drawn full. **Where some do and some do not, one that does not has a broken outline**, and the Notes count them. A milestone is reached or not, `done` 1 or
0, and one that is not is as pale as a task not begun. A share of a task that has no end cannot be drawn; the tooltip says it.

### Tasks at one time stand under each other

Within a row, tasks that share a stretch of time stand on lines of their own, in the order of the series and then of their beginnings; those that follow one another share one. Every line of the chart is equally high, so a row of two is twice as high as a row of one. Where there is no room for two
pixels a line, no row is drawn and the Notes say so, as a heat map's do ([ADR-0906](0906-a-heat-map-reads-each-series-as-a-row-of-colours-and-says-where-a-cell-has-no-value.md)); names that would touch are left out and counted.

`group` puts rows under a heading: its name, and a bracket from the first beginning to the last end of what is under it, those of a hidden series left out. A bracket over a task without an end has none either. One level of groups.

A `label` is written in the bar where it fits whole, and beside it, after it or before it, where nothing else stands on its line and none of its own links runs: a line run up to `5 Oct` reads as `-5 Oct`. What has no room is counted in the Notes, and the tooltip reads it.

### What waits for what

`tasks: { links: [{ from, to }] }` on the Chart Definition says that `to` begins when `from` has ended, each named by its Row Key, or by its name where it has none. `among` names the series whose tasks they are, where more than one has the same keys. It is drawn as a line from the end of the one to the beginning of the other, with an arrow.

**A link that does not hold is drawn in the tone of a breach, and named in the Notes and in the tooltips of both**: `to` begins before `from` has ended. On an axis of days it holds where the one begins on the day the other ends, since nothing says at what hour. A link from a task that has no
end yet **is not known to hold**: it is dotted, and the Notes name what waits for it. It does not hold where the other begins before the first has begun.

A link moves nothing: the chart plans no work ([ADR-0250](0250-exchart-is-a-chart-of-the-familys-data-in-three-packages-drawn-as-its-own-svg.md)). The dates are the Consumer's.

### The axis is that of any chart

The range, the periods, the zoom by wheel, fingers, keys and buttons ([ADR-0933](0933-a-chart-is-zoomed-about-the-pointer-and-moved-along-its-axis.md)), `sync` of the range ([ADR-0932](0932-charts-that-share-a-chart-sync-are-read-and-narrowed-together.md))
and the Event Marks above the plot ([ADR-0815](0815-a-chart-names-what-happened-in-a-strip-of-its-own-and-counts-the-names-it-had-no-room-for.md)) are those of a chart of prices: "Today" is an Event Mark. A drag narrows to what it went over, on an axis of days the days it began and ended on whole; it begins anywhere in the plot, on a task or
beside one, since no position stands under the pointer as it does on a line, and up and down it means nothing. With `sync`, one is not read where the others are: they are read at a position, and it at a task. A task cut by the range is drawn to the edge, straight and without its end's rounding.

### The pointer, the keys and the click

The pointer reads **the task it is on**, and a heading's bracket: the row's name, from when to when, how long, how far done, what it waits for and until when, a line for each. The links of the task read are drawn stronger. Left and right go through the tasks of a line of time, up and down to the nearest in time on the line above or
below; Home and End to the first and the last, Page Up and Page Down by a tenth. A click chooses the task and says its series, its place among that series' tasks and its Row Key; one on a bracket chooses all under it.

### The Chart Spec and `draw_board`

```json
{ "axis": { "values": "dates" },
  "eventMarks": [{ "at": "2026-10-26", "name": "Today" }],
  "series": [{ "id": "plan", "name": "Plan", "kind": "task", "data": "work", "task": "step", "from": "start", "to": "end",
    "done": { "column": "percent", "of": 100 }, "milestone": "is_milestone", "group": "phase", "label": "owner", "key": "id", "after": "waits_for" }] }
```

A row of the table is a task, and what makes it one is said of the series: `task` is the column of names, and `from` and `to` those of its two ends, in place of `x` and `y`. The axis is said to be of dates or of numbers. A blank `to` is a task without an end yet, and a row without a beginning is refused, since
it stands nowhere. `done` is a column of shares, or an object that says what the column counts to: a column of percentages read as shares is refused by its first value above 1, and the refusal says how to write it. `milestone` is a column of yes and no, or `true` where every row is a moment, and then there is no `to`.

What waits for what is `after`, a column of the same rows that holds the key of the task each waits for, or several parted by commas or semicolons, as project tools export them; or `"links": { "data", "from", "to" }`, a table of its own. A task is known by the column in `key`, or by its name where the series
names none, and a link to a key no row has, or two have, is refused by its row. **One series of a chart says it**: what was planned and what stands are two series with the same names and often the same keys, and the links are of the one that has them. The definition says so by `among`, the ids of the series whose
tasks the links are of; without it, they are among all of the chart's.

The answer to the model says how many tasks there are in how many rows, from the first day to the last, how many have no end yet, how many are done, the longest with its length, and each link that does not hold, so that it need not work out a date. Where a range is shown, as with the period a user of a Board has
chosen, it says how many of how many stand in it, and speaks of those. `draw_board` says as well how many of the names have room.

*(Rewritten on the day it was built. The first text had `x` for the beginning and `tasks: { after }` at the top of the spec. A model reads `from` and `to` as a pair, and a chart of two series could not say whose column `after` was.)*

## What it refuses

By name, where the chart is defined: a task without a name; an end before its beginning; a milestone with an end of its own; a share done outside 0 to 1, or of a milestone one between them; a position that is no date on an axis of dates; an axis of names, one that leaves out the days without a session, one that
runs down, is logarithmic, is divided into bins, opens, has a Navigator or a Crosshair, an axis break; a Reference Line, an Event Mark about a series; another kind beside it, a second panel, the right axis; what belongs to values, as a Stack, an Interval, a target, Point Labels, a Forecast Part. Of a link:
a key no task has or two have, one from a task to itself, one said twice.

The viewer's categories and logarithmic scales leave the axis proportional, and the Notes say why: a task is as long as it takes.

## Rejected

- **A type of chart of its own, or a package.** It is drawn from rows of the same tables, on the same axis, with the same range and the same marks above it.
- **A `span` with its ends across** ([ADR-0908](0908-a-span-lies-between-two-values-and-is-two-marks-where-its-ends-have-names.md)). A Span lies between two values at one position; this lies between two positions, and has no value.
- **`to` left out for a milestone.** An end left out by a slip would then be a diamond.
- **A task drawn to today where it has no end.** The chart does not know what day the data is of.

## Later

Rows that fold under a heading and more than one level of them, which wants a table beside the chart; scrolling through more rows than fit; weekends and holidays shaded, which wants a Reference Line on the axis of dates; links other than from an end to a beginning; a task moved or stretched by a drag, which would make the chart an editor; the Navigator; names on the axis, such
as quarters.
