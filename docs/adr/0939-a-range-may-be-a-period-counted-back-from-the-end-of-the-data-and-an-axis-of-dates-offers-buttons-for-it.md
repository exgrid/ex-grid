# A range may be a period counted back from the end of the data, and an axis of dates offers buttons for it

*2026-12-24, the first half of item 17 of the list Akira asked for that day ("support in principle everything the competitors' charts do"): the period buttons over a chart, as Highcharts Stock, AG Charts and TradingView have them. The strip that shows the whole is the second half, and a decision of its own: [ADR-0934](0934-a-navigator-under-the-plots-shows-the-whole-and-the-window-on-it.md).*

"The last three months" could be shown: two dates typed under Chart Filters, a drag, or a range the page worked out. What was kept of it was two dates. A page that stored them and opened the next day showed three months that ended the day before, with nothing on it to say so.

## Decision

### A period is a range of its own

**`ChartRange.period`** (`Period`) says a **Chart Period**: a stretch counted back from the end of the data, such as `3 months`, or `year to date`. It is written as that text everywhere: an option, a stored Board Diff, a Chart Spec. In .NET it is `ChartPeriod.Months(3)`, whose text is the same.

- **The chart works out where it begins, each time its data change.** A stored range is still the last three months tomorrow, and a chart that is appended to moves on with its data.
- **`from` says beside it what it came to**, so that a page that asks its server by `from` and `to` needs to know nothing of periods. `to` is left out: a period ends where the data do. Handed back, `from` is read again from the period.
- **It leaves out what stands exactly one period before the last position.** Three months of monthly bars are three bars, and one month of days ends on 24 December and begins on 25 November. `year to date` begins on 1 January of the last position's year.
- **A month is a month of the calendar**, as `DateOnly.AddMonths` counts it, so one month back from 31 March is the end of February. Minutes, hours, days and weeks are lengths of time, not counts of rows: `5 days` over a weekend holds three trading days.
- The texts are strict: a number, and `minute`, `hour`, `day`, `week`, `month`, `quarter` or `year`, in the plural for any number but 1. `1M` is a minute to some and a month to others, and is refused, saying how it is written.
- **On an axis of names or numbers a period says nothing**, and the chart shows the whole.
- Zoomed, moved, dragged or typed from there, a range is two ends again.

### The buttons

**`axis.periods`** of a definition lists the buttons, in the order they stand: periods, and `all`. Without it there are none. It is refused on any axis but one of dates, and where a period is listed twice.

- They stand first in the toolbar, as one group named *Period*, written short (`1M`, `3M`, `YTD`, `1Y`, `All`), and each has the dates it would show as its title. Under a Chrome they are commands like the others, `exchart.period.` before the period, so one written before them draws them unchanged.
- **The one that is on is the range that says its period**, and `all` where nothing is narrowed. There is no state beside the range ([ADR-0272](0272-a-chart-holds-no-view-state-it-raises-what-the-user-changed.md)). A range dragged to the same two dates does not turn it on: it would not move with the data.
- **A period that leaves nothing out cannot be pressed**, and says why: `5Y` over two years of data would show two years under a button that says five.

### Read together

**The charts of a Chart Sync ([ADR-0932](0932-charts-that-share-a-chart-sync-are-read-and-narrowed-together.md)) take the period and not the two ends, and count it from the latest end among them.** A chart whose data stopped in June shows nothing for the last three months of the year, and says so, beside those that go on: its own last three months would be other months, side by side with the others as though they were the same.
Each raises the period for its own page, so what is stored for one is what is stored for all. When one gets new data, joins or leaves, the others count again, and nothing is raised: the user changed nothing.

### Read through a Chart Source

A source answers two ends ([ADR-0344](0344-a-chart-source-answers-thinned-points-and-a-board-charts-a-server-input-through-it.md)). A period with its `from` is asked for from there on. One without, which is how a page or an AI writes it, is asked for whole first, which says where the data end, and then again from where the period begins, at full detail.

### In a Chart Spec: `axis.periods` and `axis.shows`

```json
{ "axis": { "values": "dates", "periods": ["1 month", "3 months", "year to date", "all"], "shows": "3 months" }, "series": [ … ] }
```

`shows` is the period the chart opens at, and `all` says the whole, as leaving it out does. It is what a reader is shown first, not what the data are, so it is no part of the Chart Definition: the reading says it (`shows`, `Shows`), a Board opens its chart at it, and so does Blazor's `ExChart` given a `Spec`. A page that reads the spec itself hands it on as the range.

**What the AI is told** is of the whole: its maximum is the data's, not the month's. After it stand the period the chart opens at with the two dates it comes to, the buttons, and which of them the data are too short for, so that a model that offered five years over two of them can say so or send the Board again.

**A Board Diff says what the user made of it**: nothing while the chart stands where the Board opens it, and an empty range, `{}`, once the user returned to the whole. A period in it stands alone, `{"period": "1 month"}`: written with a `from` or a `to` it is refused, since the two may say different things and it is read again anyway. Where the Board sent again places no dates on that chart, the period is let go and named, as a range is ([ADR-0722](0722-an-ai-redraws-a-board-whole-and-keeps-what-the-user-changed-unless-it-changed-it-too.md)).

**The charts a Board reads together open at one period.** Two that say different ones, or one that says a period beside one that says none, are refused at `sync`: their ranges are one from the first gesture on, and until then two windows of time would stand side by side as though they were the same.

## Considered

- **Two dates and a button that works them out**, as every product compared does. That is the stored range that is right for a day.
- **ISO 8601's durations** (`P3M`): exact, and already a standard, but `P1M` and `PT1M` differ by one letter where a reader of a Board has to tell a month from a minute.
- **Counting positions** (`the last 20`): a bar chart of names has no end to count from, and on dates a day missing from the data would move the start. A page that means rows hands the range.
- **A calendar's own periods** (this month, last quarter): they are ranges of two dates that need the clock of the page, which the grid and the chart never read. `year to date` is counted from the data's last day, not from today's.
- **The period in the definition of what is drawn**, so that a new chart opened at it by itself: an absent range means the whole, and a page that hands back `null` after *All* could not be told from one that never said.

*Note of 2026-12-25, [ADR-0962](./0962-a-task-runs-from-one-moment-to-another-in-a-row-of-its-own-name-and-says-where-it-has-no-end.md):* a period of a chart of tasks is counted back from the last day a task ends, or begins where none has an end.

*Note of 2026-12-27, with [ADR-1024](./1024-a-chart-loads-what-draws-a-kind-when-one-is-first-drawn.md):* where a period begins is one rule, whether the chart was opened at it, rendered again, or had its button pressed. It is **the first position in the period where the data say which that is**, by reaching back past the period or by being all there is; a task under way and a sampled series begin with the period itself. Where they do not say, being shorter than the period or thinned by a source, the period begins as early as it may, and stays there until the data are others: beginning at the first point they hold would ask a source for less than the period. Before this a chart opened over daily data began on an empty Saturday, and on the Monday once its page had rendered again. What an AI is told a chart opens at stays the period's own two dates, counted by the calendar.
