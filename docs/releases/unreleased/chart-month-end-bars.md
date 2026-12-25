Product: ExChart
Kind: Fixed
Docs: exchart/series#dates-in-groups
ADR: 0946

A bar or a candle dated at the end of a month was labelled with the next one: the bar of 30 September stood over the tick `2025-10`. On a Dates axis a tick now stands at the first bar of its step and says that bar's own month, day or time. Charts of lines keep the calendar's ticks.
