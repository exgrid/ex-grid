# A Chart Spec may say that having no row means zero

*Follows [ADR-0900](0900-levels-that-add-up-stand-on-one-another-as-areas-and-no-area-is-drawn-where-one-has-no-value.md) and
[ADR-0901](0901-a-stack-may-be-read-in-shares-of-its-whole-and-hiding-a-series-changes-no-share.md), which left it for later. Decided inside the request that asked for
the charts competitors have, for the user to change.*

## Context

A Stack that lacks a value has no total and no shares ([ADR-0750](0750-an-amount-is-a-bar-from-zero-beside-or-on-top-of-the-others-at-its-position.md)), and one of
Levels is not drawn there at all. That is right for a value nobody knows.

A query that groups trades by counterparty and product answers with **no row** where there was no trade. Such a table is what an AI is handed most often: a
long one, read with `split` ([ADR-0811](0811-a-chart-spec-splits-a-long-table-into-a-series-a-value-and-names-a-series-look.md)). Its Stacks lack parts, so they have no
totals, no order ([ADR-0904](0904-names-may-stand-in-the-order-of-a-value-and-a-line-may-say-how-much-of-the-whole-is-reached.md)) and no shares, and nothing is missing from
it. A Consumer hands in the zeros. An AI cannot: a spec holds no values of the data
([ADR-0320](0320-an-ai-draws-a-chart-by-writing-a-chart-spec-that-names-data-it-never-holds.md)).

Whether no row is a zero or an unknown is not in the table. A desk that did not trade and a desk whose feed failed look alike. Every product compared decides
without asking: some add zeros, some leave the part out of the sum, and none of them says so.

## Decisions

- **A series of a spec may say `"noRow": "zero"`**, and `zero` is the one thing it may say. Left out, a part with no row is missing, as before.
- **It is said of a part**: of a series with `split`, or one in a `stack`. The positions it is given a 0 at are those at which another part of its Stack, or of its
  split, has a row. Without either there is nothing to say where a row could have been, and it is refused.
- **Of an amount or a level**, of which there may be none: a balance no longer held, a flow that did not happen. A rate, a price or a change with no row is not known, and it is
  refused.
- **A row whose value is empty stays missing.** Somebody wrote that row and wrote no value in it. Its Stack has no total.
- **The chart says it**: `Exposure: 3 of 12 values have no row in "trades" and are read as 0, as the Chart Spec says.` The reader of the chart sees that zeros were put in,
  and how many, and the AI reads the same line in its answer.
- **Left out, the answer says what is lost by it** where names are ranked: `The 8 largest of 14 names by Exposure; 2 lack a part and have no total.` One of those two may be
  the third largest, so "have no value" was not enough.
- **A 0 put among rows of a forecast is one of it** ([ADR-0812](0812-a-series-says-which-of-its-values-are-forecast-and-the-line-changes-there.md)), so that it does not cut the forecast in two.
- **Not beside `interval`**: no bounds stand around it. **Not on an axis of bins**, where a bin with no row is 0 as it is
  ([ADR-0903](0903-a-numbers-axis-may-be-divided-into-bins-and-a-histogram-counts-what-each-holds.md)). **Not through a Chart Source**
  ([ADR-0344](0344-a-chart-source-answers-thinned-points-and-a-board-charts-a-server-input-through-it.md)), which leaves out rows that are there.

## Rejected

- **Zero unless told otherwise.** A failed feed would be drawn as a desk that did nothing, and a total made that nobody handed in.
- **`"fill": 0`, with any number**: a value of the data, written by the AI. No other number is what no row means.
- **The value before it, carried on**: a balance reported when it changes reads so, and it is another claim. It would be another word here, when it is asked for.
- **A field of the Chart Definition**: a Consumer has the rows and hands in what they mean.
