Product: ExChart
Kind: Added
Docs: exchart/tooltip#periods
ADR: 0939

A chart over dates offers buttons for the periods its axis lists in `Periods` (`periods`): the last month, three months, the year to date and so on, counted back from the last day of the data, first in the toolbar in the Built-in Chrome and under MudBlazor, Mantine and MUI. A range may be such a period, `ChartRange.Last(ChartPeriod.Months(3))` (`{ period: '3 months' }`), and `OnRangeChanged` raises it, so a range kept today shows the last three months of tomorrow's data. A `Chrome` of your own draws them as commands, `exchart.period.` before the period.
