# A dates axis holds the time of day, and names each day once under its times

*Seventh of the numbered items of the chart list the user asked for on 2026-12-24
([ADR-0810](0810-a-scales-ticks-tell-their-step-apart-and-a-vertical-axis-takes-its-series-format-code.md)). What is decided
here was decided inside that request, for the user to change.*

## Context

A position on a Dates axis is a day number ([ADR-0251](0251-a-chart-is-defined-in-the-datas-terms-and-a-stale-gesture-is-refused.md)).
A number has room for a fraction, and a Consumer who handed one in got a chart that was drawn right and said wrong: the
ticks stopped at the days, so a morning's prices had an empty axis, and the tooltip said `2026-06-11` of each of them. A
Chart Spec refused a column with a time in it, so an AI asked for today's trading, a server's load or the last hour's alarms
could draw nothing. Every competitor has the axis.

## Decisions

### 1. A position is the day, and the time is its fraction

No kind of axis is added. `2026-06-11 09:30` is that day's number and 9.5 / 24, so what is a date today is the same position
tomorrow, a series of days and a series of minutes stand on one axis, and an Amount per period's year is still 365.25 of its units.

**A position is held to the millisecond.** A double at today's day numbers tells ten microseconds apart, so a millisecond
survives every step and a tick of 100 nanoseconds does not. A Chart Spec whose column is finer places each row at its
millisecond and says so in the Notes.

**There is no time zone.** A position is a clock's reading, as a Snapshot's Date is
([ADR-0064](0064-the-snapshot-is-the-familys-immutable-data-held-in-columns.md)): the Consumer chooses whose clock before the
chart sees it. An hour that a clock runs twice in autumn is there once, and the chart cannot know; a Consumer to whom it
matters hands in UTC and says so in the title.

`ChartAxis.PositionOf` (C#, of a `DateOnly` or a `DateTime`) and `datePosition` (TypeScript, of `2026-06-11 09:30` or a
Temporal value) make a position, so nobody writes the fraction by hand.

### 2. The chart's clock is found, not asked

The **Clock** of a Dates axis is how finely its positions are said: by the day, the minute, the second or the millisecond.
It is the coarsest that tells no position of any series short, worked out when the definition is made. A chart of days is
drawn and said as it was. Every position of a chart of minutes is written with its minutes, `2026-06-11 00:00` too, so that
two lines of a list never look like two kinds of thing. The Clock does not move when the viewer narrows the chart or hides a series.

What is not a series' point does not set it. **An Event Mark or a Reference Line with a time, on a chart of days, stands at its
day**, where that day's point is, and is said with its time: an announcement at 14:00 belongs to that day's close, and drawn
in proportion it would stand nearer the next one's.

A chart whose every position is on 0001-01-01, the day on which .NET and Arrow hold a time without a date, is one of times
alone, and no day is written.

### 3. The ticks are the clock's, and the day is said once under them

Below a day the steps are those of a clock face: 1, 2, 3, 6 and 12 hours; 1, 2, 5, 10, 15 and 30 minutes and seconds; 1, 2 and 5
of each power of ten milliseconds. Between the day and the week stands every other day, which was missing: a chart of nine days named two of them. The finest whose labels fit is taken, as for days and months, and none finer than the
Clock. A tick is `09:30`, with the seconds or the milliseconds where the step has them.

`09:30` of which day? Writing the day into each label triples its width, and writing it into the first or into midnight's
alone leaves a reader who narrowed to an afternoon without one. **Each day stands under its times, once, on a line as long as the
part of it that is shown**, drawn as a labels axis' groups are
([ADR-0755](0755-a-position-may-stand-in-groups-whose-names-are-said-once-under-them.md)). A day whose name does not fit under its
part keeps its line and is not cut: `2026-0…` names no day. No step within the day is taken where a whole day would be too narrow for its name.

On an axis that runs down there is no second line to read from; each tick is written in full.

**The last tick's label stays in the chart.** A range that ends on a tick, as an hour's often does and a week's of days always, had half of that
label past the chart's edge, where the screen and the picture files cut it. The plot now gives it room, as it does a vertical axis' labels
([ADR-0810](0810-a-scales-ticks-tell-their-step-apart-and-a-vertical-axis-takes-its-series-format-code.md)); the label is not moved off its tick.

### 4. A tick of packed sessions names what stands there

On a packed axis ([ADR-0301](0301-candles-stand-on-calendar-time-unless-the-consumer-packs-the-sessions.md)) a tick of the
calendar stands at the first session on or after it. For a month's start that reads well. It was wrong for a day: Saturday,
Sunday and Monday came to Monday's candle, the first of the three was written, and **Monday's candle was called Saturday's**.
With times it would be worse, seventeen hours of the night on the first candle of the morning.

So **a step in which nothing traded has no tick, and one in which something did is written as its first session**: 09:30 where the
hour of nine starts at half past, Monday where the week starts on one. The data's own first day is no exception, though 09:00 stands
before it: three days read 09:30, 12:00, 14:00 each. A range narrowed to begin at 13:15 has no tick there, since that hour's first session is not
shown. Every other day is every other day that traded. A month is still written as a month. The title and the Notes say `closed hours packed`, since the nights are left out too.

### 5. A format code may write times, and is not trusted with what it leaves out

`hh:mm` was refused on every Dates axis because it writes no day. It is taken where the chart's positions have times, and
the days stand under it, since the code does not say them. On a chart of days it is refused as before.

**A position said alone is written in full where the code writes two of the chart's positions alike**: the tooltip's head, a
dated line's label, a maximum in the summary. A chart of daily figures whose axis is written `mmm yyyy` said "Jun 2026" over
every day of June, and nothing else on the page said which. Monthly figures are still "Jun 2026", because there it is the whole truth.
ADR-0815 did this for Event Marks alone; it is now every position's.

**Where the code writes no tick in the range that is shown**, `yyyy` over an afternoon, the axis writes its own, and the code is kept for the rest.
An axis with no label at all is not what anybody asked for.

### 6. Everywhere a position is said, typed or read

The tooltip, the summary, the Notes, the table and the files write `2026-06-11 09:30`, which a spreadsheet reads as a time where it does not
read ISO's `T`. Chart Filters' range takes the same, with a space or a `T`, and a day alone, which as the range's end is the whole of that day. A
Chart Spec's position is written the same way, a zone or an offset refused; a `where` compares moments, however either is spelled; and a Chart Source answers
and thins by time. A chart made from a grid's selection keeps the times of its date column.

A `split` still refuses a column of times, and a surface too: neither has an axis for them.

## Considered and rejected

- **A kind of axis of its own**, `times`. A Consumer whose daily column gains a time would have a chart refused, and a chart of a minute's
  prices under a daily average would have two kinds on one axis.
- **`auto` steps finer than the data**, 09:30:30 under a series of minutes: a tick at which nothing can stand.
- **The day in midnight's label**, `Jun 11` among `06:00` and `12:00`, as D3 and ECharts write it. Compact, and gone as soon as the range holds no midnight.
- **The browser's zone.** Two people would read two times off one chart, and a test on another machine a third.
- **Cutting the night out of a proportional axis.** That is what packing says it does; doing it unasked would draw a jump at the
  open as a line's ordinary step.

## What this leaves

- **Packed sessions of a line.** Only a Price Range packs; an intraday line keeps its nights.

*(2026-12-25: with `grouped` the days of a chart stand over their month and its months over their year, as its times stand over their day; and where the axis carries bars, a tick of the
clock too stands at a bar and says that bar's own time ([ADR-0946](0946-a-dates-axis-may-say-each-year-once-under-its-months-and-a-bars-tick-is-its-own.md)). One time alone is written whole, with its day.)*
