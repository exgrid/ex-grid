Product: ExChart
Kind: Fixed
Docs: exchart/candles#calendar-time--or-packed-sessions
ADR: 0816

On a packed axis narrowed to a few weeks, Monday's candle could be labelled with the date of the Saturday before it: a tick at a day nobody traded was moved to the next session and kept its own name. A tick now names the session that stands at it, and a day, a week or an hour in which nothing traded has none.
