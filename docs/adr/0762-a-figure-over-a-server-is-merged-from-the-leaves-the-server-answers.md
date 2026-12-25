# A figure over a server is merged from the leaves the server answers

*Decided 2026-12-24. [ADR-0760](0760-a-board-shows-one-figure-large-with-what-it-is-compared-with.md) section 10 refused, over a
source held on a server, a range in a figure's `where` and a `trend`. The user asked the same day how that should go on:
"is it right to keep refusing with an error, as now?" It is not. "This quarter against the last" is what a figure is
mostly asked for, and the data large enough to stay on a server is the data people ask it of. The answer given, and not
objected to, was the two steps below: first with what every source answers already, then for a source that can do more.*

## Decisions

### 1. A range is asked as a field, and the leaves in it are merged in the Board

- A Pivot Source answers Leaf Aggregates ([ADR-0066](0066-expivot-asks-a-pivot-source-and-a-server-answers-with-leaf-aggregates.md)): one record count and the exact,
  mergeable parts of each value for every combination of Items. So a figure over Q4 is asked **by its range's column**, as
  a pivot with `day` in its rows is, and the leaves whose day lies in Q4 are merged where the figure is drawn.
- **It is the figure the rows would have given, not near it.** Counts, exact sums and extremes merge exactly, and an
  average or a variance is read from the merged parts, never an average of averages. `PivotAnswer.merged` (`Merged` in C#)
  is what does it, and is public: a host that computes its own figure over an answer needs the same care.
- **A host writes nothing new.** A source that answers a pivot answers this.
- What crosses is a leaf a value, not a row: measured on 300,000 trades over a year of days, 365 leaves and 29 KB of JSON,
  the merged fourth quarter equal to the direct sum over its 75,235 rows to the last digit.
- A Blank and a `#NUM!` lie in no range, as over a Snapshot. A pivot tells its numbers apart as doubles
  ([ADR-0060](0060-the-pivot-engine-answers-as-excels-pivottable-and-is-the-reference.md)), so a decimal column's Item is compared with the double nearest the range's end.
- An answer whose Items are not values of the column is refused by name. A source may group a date by its month under the
  column's name; read as days, its leaves would be other rows' and look right.

### 2. A `trend` is merged the same way

- It is asked by the column it is drawn along, and each leaf goes to the day, month, quarter or year its date lies in.

### 3. A server figure says how many rows it is over

- Leaves count their records, so the rows are known. `No rows` and `No value` are told apart, and the AI is told "over
  75,235 rows" ([ADR-0761](0761-draw-boards-answer-tells-the-ai-the-key-figures-of-what-it-drew.md)), as over a Snapshot. `rowCount` is a number everywhere.

### 4. What cannot be answered this way is said, each in its place

- **A `trend` along text is refused by its path when the Board binds.** Over a Snapshot its positions are in the order the
  data first shows them. A server's leaves come in no such order, and a line drawn in another shows a rise or a fall that
  never was. A date and a number have an order of their own.
- **A column of too many values**: a source refuses more than 200,000 leaves (ADR-0066), which a time to the second
  reaches. The refusal is said in the figure's place in this feature's words, naming the column and the way out, a column
  with fewer values such as the day.
- **A line that fails leaves its figure standing.** Its reason is written where its scale would be. The figure was
  answered and is right; hiding it would tell less than is known.

### 5. The same question is asked once

- A figure over Q4, its comparison with Q3 and its line by month all read the leaves by `day`. Within one ask they are one
  question. It is a third of the server's work, and more than that, they are answered by one version of the data: a
  difference between two versions is a movement nobody traded.

### 6. A source that executes ranges is handed them

- **`BoardSource.pivotWithin(narrowing, ranges)`** (`PivotWithin` in C#) is optional, beside `pivot`: a Pivot Source over
  the rows both let through. A host whose server has a `WHERE` writes it in a line, and then no range is asked as a field, so a
  time to the second is filtered where it is indexed and one leaf comes back.
- **Having the member is the declaration.** ADR-0760 refused ranges because a host handed a condition it does not know
  would leave it out and answer with a number for other rows. A new member cannot be ignored by a host that never wrote it.
  A flag beside a changed `pivot` could be set wrongly, and a range slipped into the narrowing could be missed.
- **Where it is there it is always used.** Falling back to leaves when it fails, or choosing by the column, would make what
  the server runs depend on something the host cannot see.
- **A `BoardRange` says its end as a database compares it**: `from` is included, and the end is either `to`, included, or
  `before`, not. A date written without a time stands for its whole day (ADR-0760 section 2), and is handed on as `before`
  the next midnight. Handed on as the last instant of the day, it would be right only for a column that keeps as many places
  of a second as a Snapshot does: one that keeps more loses the rows after it, and one that rounds it to fewer takes in the
  next midnight's.

## Rejected

- **Ranges in the narrowing every host already executes.** See section 6: an old host would answer for other rows, quietly.
- **Asking the host for the figure itself**, `figure(query)`: every host would have to write ExPivot's Aggregations again, and
  would write them differently (DA-18).
- **Asking the server to group dates by month.** A Pivot Source may offer a date's parts as
  fields (ADR-0060), but a host declares them, by names of its own; the Board would have to guess which field is the month
  of `day`. Days merge to months here at no cost worth the guess.

## Consequences

- ADR-0760's section 10 no longer refuses a range or a trend over a server, but for a trend along text.
- `FigureShown.RowCount` is never missing. It was decided and built the same day, and has not been published.
- **Left for later**: ranges handed to the other questions a Board asks. A grid's and a chart's own queries carry theirs
  already; a link narrows by values.
