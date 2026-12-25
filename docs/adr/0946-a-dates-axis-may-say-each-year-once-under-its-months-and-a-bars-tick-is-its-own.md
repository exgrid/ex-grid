# A dates axis may say each year once under its months, and a bar's tick is its own

*Item 27 of the list the user asked for on 2026-12-24 ("in principle, support what the competitors can do"): an axis of names in levels. The names a Consumer groups are
[ADR-0755](0755-a-position-may-stand-in-groups-whose-names-are-said-once-under-them.md); this is the axis of dates, which knows its groups itself. Decided inside that request, for the user to change.*

## Context

A Dates axis writes each tick whole, `2026-01`, so that no tick is read without its year. Twelve of them do not fit under a chart 700 pixels wide, so it writes four, and a reader of monthly
figures counts bars. Excel, Highcharts, amCharts, Syncfusion and Bloomberg's own charts write the months and say the year once under them. The parts are there already: a line as long as the
positions it gathers and a name under it (ADR-0755), and a day under its times ([ADR-0816](0816-a-dates-axis-holds-the-time-of-day-and-names-each-day-once-under-its-times.md)).

Drawn that way for the first time, a chart of bars showed a defect that had been there without it. Its ticks stood where the calendar has them, at the first of a month. The books of a month close
on its last day, so the bar of 30 September stood over a tick that said `2025-10`, a day to its right: every bar was read a month late.

## Decisions

### `grouped` on a Dates axis

`axis: { values: 'dates', grouped: true }` (`ChartAxis.Grouped`, and `"grouped": true` in a Chart Spec). **Each tick says its own part of its date, and what stands under it says the rest once**: `Jan` over
`2026`, `19` over `Oct 2026`. Times stand over their day without being asked, as they did. A tick of years has nothing under it.

- **It is asked for.** An axis that writes its dates whole is right anywhere it is cut or copied, and every chart drawn so far is one. It is the definition's and not the element's, so that an AI that writes a
  Chart Spec can have it.
- **The finest step whose labels fit is taken, as before, and only where what stands under them is named.** Each year or month between two others has room for its name, and one at least is named; where that does not
  hold the next coarser step is taken, down to years with nothing under them. So no `Jan` is ever without its year. One cut short by the range's end may have no room for its own name: it keeps its line, its name is
  left out and never cut ([ADR-0816](0816-a-dates-axis-holds-the-time-of-day-and-names-each-day-once-under-its-times.md)), and the one beside it is named.
- **A range that ends exactly where a year begins ends with the year before it**, whose line would else be followed by one with no length.
- **An axis ticked at every point** says each point's day over its month, or its month where the points lie a month or more apart. Where the months have no room each point says its whole date.
- **What the Consumer says of the ticks goes first.** An `AxisStyle` that names how dates are written writes every tick so, and tenors stand in no year. A `formatCode` writes a date wherever it is said alone, in
  the tooltip, the summary and the files, and not the ticks: `mmm yyyy` over a line that says `2026` would say the year twice.
- **The names of months are English**, as everywhere the chart writes a date with a name.

**It is refused** where there is nothing to group or nowhere to write it: on an axis of labels, whose groups are named by the labels' own; on one of numbers; where the positions run down the side; and on a
chart drawn round.

### On a chart of bars, a tick is of a bar

This holds for every Dates axis in proportion to time that carries bars or candles, grouped or not.

- **A tick stands at the first bar of its step and says that bar's own date.** The bar of 30 September is under `2025-09`, or `Sep`. A step with no bar keeps its tick at the calendar's place, so an axis that goes
  on past the last bar, under a forecast's line, still has its dates; but none stands under a bar it does not belong to, or halfway between two.
- **Bars a month or more apart are said by their month, and bars a year apart by their year**, whichever of its days each stands at. The first bar's month has its tick too, though the range begins on its last day. The
  tooltip says the day.
- **A year's line goes round the whole of each bar that stands in it.** A bar of 1 January is drawn half before that day, and the line begins where the bar does.

A line is read by where it stands against the ticks, so a chart of lines keeps the calendar's.

An axis that spaces its dates evenly has done this since [ADR-0301](0301-candles-stand-on-calendar-time-unless-the-consumer-packs-the-sessions.md): there a tick stands at the first session of its step.

### One date alone is written in full

A chart of a single day had no tick at all, since a range with no length has no step that fits. It writes that date whole, under the point or the bar, and has nothing under it. This holds whether it is
grouped or not.

### The Navigator's strip writes the coarser part

A strip has one line for its dates ([ADR-0934](0934-a-navigator-under-the-plots-shows-the-whole-and-the-window-on-it.md)). Where the ticks stand in two groups or more it writes the groups, each under its line: the years of a chart of months, and the days of a chart
of times, whose bare clock times said nothing there. Where there is one, it writes the ticks, and the plots above name what they stand in.

## Considered

- **On by default.** Every chart that has dates would change, and a picture cut from one, or a label read by itself, would lose its year.
- **The year beside the first month of each**, `Jan 2026, Feb, Mar`, as many charts write it. A range that begins in March has no year until the next January.
- **Three levels, days over months over years.** The month already says its year in four characters more, and takes no line of the chart's height for it.
- **`groups` with the word `calendar`**, one key for names and dates. It would be a list in one case and a word in the other, and the two are refused for different reasons.
- **Moving the bars to the first of their month.** The position is the Consumer's data, and the tooltip and the table say it.
- **Ticks between the bars at the calendar's places, with the labels moved**, as Excel's axis does with its tick marks between categories. The grid's lines would then run beside the bars, and it is the label under a bar that is read.

## Consequences

- `dotnet/src/ExChart.Engine/AxisSpans.cs` and `packages/chart/src/axis-spans.ts` say what days, months and years a range stands in, how far each one's line goes, and whether they can be named; the ticks and the
  lines read the same answer.
- The shared cases are `tests/cases/chart/grouped-dates.json` and `spec-grouped-dates.json`. The ends of the lines are worked out there from the dates alone.
