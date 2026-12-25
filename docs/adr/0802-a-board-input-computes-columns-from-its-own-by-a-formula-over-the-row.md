# A Board Input computes columns from its own by a formula over the row

*Decided 2026-12-24, inside the work the user asked for that day: that an AI makes grids as well as sheets and charts, and
that what of it can go in parallel does. It follows
[ADR-0801](0801-a-boards-grid-gathers-its-rows-into-groups-and-totals-them-by-the-boards-word.md), whose totals
raise the question of what a ratio's total is. The choices below are the author's; the user judges them by the screen
they make.*

*Corrected the same day, once it was built. A ratio multiplied by a column is a third reason for no ratio of sums. A quotient
can be wider than a decimal too, and is refused by its row as a product is. An answer in doubles that is no finite number has
words of its own. A figure's `sum` of a ratio, which this left unsaid, is refused as a pivot's is, and the key figures sum none.
A chart, of which this said nothing either, refused every ratio in the browser and drew it in .NET, which the first page drawn
showed: it writes a computed value to fifteen significant digits on both.
The prototype's timings are replaced by the product's. What was decided stands otherwise.*

It extends [ADR-0341](0341-a-board-input-declares-its-columns-and-a-source-answers-its-shape-first.md) (what a Board Input
declares).

## Context

"Show the variance against budget, and the margin" asks for two columns the data does not have. An AI has three ways to
answer today: work the figures out itself, which puts numbers nobody can check beside real ones and costs tokens by the
row; ask the host for another query, which the host may not offer; or draw a sheet with a Formula
([ADR-0800](0800-an-ai-makes-a-sheet-as-a-view-of-a-board.md)), which is a sheet and not a grid, a pivot or a chart. The core has always
allowed a computed column (`CONTEXT.md`: a Column holds a function), but a function is code.

Two mistakes look right on the screen, and are what this decision is mostly about:

- **Money in doubles.** `[@qty]*[@price]-[@booked]` for 100 at 1.15 against 115 is `-0.000000000000014` in doubles, not 0:
  toned as a loss, and counted as a break.
- **The sum of a ratio.** Margins of 10% and 20% do not total 30%, nor in general average 15%. The desk's margin is
  its P&L over its notional.

## Decisions

### A computed column belongs to the input

```json
{"inputs": {"trades": {
  "columns": [
    {"name": "desk", "type": "text"},
    {"name": "pnl", "type": "decimal"},
    {"name": "budget", "type": "decimal"},
    {"name": "notional", "type": "decimal"}
  ],
  "computed": [
    {"name": "variance", "formula": "=[@pnl]-[@budget]"},
    {"name": "margin", "formula": "=[@pnl]/[@notional]"}
  ]
}},
"views": [{"id": "blotter", "grid": {
  "data": "trades",
  "columns": [
    {"column": "desk", "header": "Desk"},
    {"column": "variance", "header": "Variance", "format": "#,##0.00", "tone": "sign", "aggregation": "sum"},
    {"column": "margin", "header": "Margin", "format": "0.0%", "aggregation": "ratioOfSums"}
  ],
  "groupBy": ["desk"]
}}]}
```

- **`computed` stands beside `columns`, in the input**, and what it names is a column of the input from there on. A grid, a
  pivot, a chart, a sheet and a link name it as any other. A grid sorts, filters, groups and tones by it with nothing more
  written: a grid of the losses against budget and a chart of the same variance read one definition, and cannot differ.
- **`columns` stays what the source holds.** It is what the source's shape is checked against, and the order rows by value are
  written in (ADR-0720). Neither moves.
- **A computed column reads the input's columns and the computed ones before it.** Read in order, no circle can be written.

### The formula is Excel's, over one row

- **`[@pnl]` is this row's `pnl`**, as in a calculated column of an Excel table
  ([structured references](https://support.microsoft.com/en-us/office/using-structured-references-with-excel-tables-f5ed2452-2337-4f71-bed3-c8ae6d2b276e)).
  A name Excel would bracket again is read either way, `[@Sales Amount]` or `[@[Sales Amount]]`, and `[ ] # ' @` in a name are
  escaped by `'`, as Excel has it.
- **`+ - * /`, parentheses, a sign, and plain numbers** (`0.01`; no exponent, no `%`, no thousands separator), in Excel's order of
  precedence. Nothing else: no function, no text, no comparison, no other row.
- **It is small on purpose.** Four operations over a row have one meaning on both platforms, exact arithmetic, and a
  total that can be reasoned about. `IF`, `ABS` and `ROUND` each need a rule for a Blank and for a total; they wait until they are
  asked for, and adding one breaks no Board. What needs Excel's functions is a sheet's.
- **The reader is the data layer's own**, a few operators in `ExGrid.Data` and `@ex-grid/data`, beside `BoardInput`. ExGrid gains no
  reference, and no engine is behind it.

### The arithmetic

- **Decimals and integers are computed as decimals, and the column is a decimal; a double among them makes it a double.** The kind
  follows from the formula and is not written. `+`, `-` and `*` are exact while the answer fits a decimal's 28 places; `/` gives as many places
  as it holds, the last rounded half to even: C#'s `decimal` in .NET, and the family's own transcription of it in the Script Core, which an
  Aggregation's average already divides by ([ADR-0060](0060-the-pivot-engine-answers-as-excels-pivottable-and-is-the-reference.md)).
- **A computed column always gives a `format` in a grid**, as every decimal and double does (ADR-0342): how many places a margin has is a
  choice.
- **A grid shows the exact value or refuses.** ADR-0342 refuses a decimal of more than fifteen digits, since a grid's number holds no more. A
  quotient nearly always has more. For a computed column the refusal is of the case it was made for: a value whose
  text, by the column's format, would differ from the exact value's. It is the Script Core's rule alone: .NET's grid holds a decimal
  as it is, so `ShapedGrid` refuses neither.
- **A chart writes a computed value to fifteen significant digits**, half to even, and never rounded before its point, in .NET and in the Script
  Core alike. A chart writes every digit it is handed (ADR-0251) and a Chart Spec gives it no format, so a declared decimal no number of a
  browser writes is refused there; a ratio's digits do not end, and none could be drawn. Fifteen is what Excel shows of a division,
  and .NET, which holds all 28 places, says the same ones, so that the answer an AI reads is the chart's own. A declared column stays as it was.

### A row with no answer is Blank, and the answer counts them

- **A Blank operand gives a Blank.** A trade with no budget has no variance; its P&L is not its variance. Excel reads the empty cell as 0,
  and shows the whole P&L as a gain against budget.
- **A division by zero gives a Blank**, and so does a quotient, or any answer in doubles, that is no finite number. A Snapshot holds values and
  Blanks, not errors, and every view already draws, sorts, groups and totals a Blank. One place takes none, a chart's position across: a point with
  no `x` is refused by its row, computed or declared, and the ratio goes on `y`, where a Blank is a gap.
- **The answer says how many, and why**, so that it is not said by an empty cell alone. A host's page shows that text or not as it
  chooses; the AI reads it either way.
- **An answer wider than a decimal is refused at binding**, naming the row: a sum, a product, or a quotient by a number near 0. It is 29
  digits: the formula is wrong, not the row. A row with a Blank among what it reads is a Blank first, however wide the rest.

### The total of a computed column

- **An amount is summed.** `variance`'s total is the sum of the rows' variances; `qty*price`'s is the sum of the rows' products, and never the sum of
  `qty` times the sum of `price`, which is what a PivotTable's calculated field would give.
- **A ratio is a column whose formula divides by a column**, itself or through one it reads. Dividing by a number (`[@pnl]/1000`) makes an amount.
- **`sum` of a ratio is refused**, in a grid's `aggregation`, in a pivot's values and in a figure, what it is divided by and what it is compared with
  included. No reader can use the sum of margins, and it looks like one. A figure has a way to say what is meant, its `per`
  ([ADR-0760](0760-a-board-shows-one-figure-large-with-what-it-is-compared-with.md)), and the refusal names it.
  `average`, `max`, `min` and `count` are taken: they are what their name says, and a grid's header says it (ADR-0801).
- **Nor does the answer sum one.** The key figures (ADR-0761) tell a grid's ratio from its least to its greatest, as they tell a percent, whatever format
  it is shown in: basis points have no `%` to tell them by.
- **`"aggregation": "ratioOfSums"` is a ratio's own total**: what is above the division, summed over the group's rows, divided by what is
  below it, summed over the same rows. `([@pnl]-[@budget])/[@budget]` totals as the variance over the budget; `[@price]*[@qty]/[@qty]`
  as the average price weighted by quantity; `[@pnl]/[@notional]*10000` as the basis points of the sums. A row in which either side is Blank is in neither
  sum. A row whose divisor is 0 is in both. Where the divisor sums to 0, the figure is Blank.
- **It is taken where it has one meaning**: a formula of one division by columns, with only numbers outside it. Two divisions, a division inside one, a
  column added to a ratio, or a ratio multiplied by a column, is refused with the reason. The last is `[@pnl]/[@notional]*[@fx]`: the sums divided leave no one
  `fx` to multiply by. Written `[@pnl]*[@fx]/[@notional]`, it has a ratio of sums.
- **It is a grid's.** A pivot computes from Leaf Aggregates of one field each (ADR-0066), and a figure of two is a calculated field, which
  ADR-0059 leaves out. A pivot's refusal says that a grid grouped by the same columns answers it. A user who drops a ratio on Values in
  a pivot's Field List is offered `Sum of margin` as before: it is captioned for what it is, and it is their own.

### Where it is computed

- **When the input is bound, once, over the whole Snapshot**, into columns the views read as they read the source's. Narrowing, sorting and scrolling compute
  nothing again.
- **The host's Snapshot stays the host's.** `BoundBoard.data` and an output's rows are of the Snapshot the host bound, not of
  one it has never seen (`packages/board/src/board-output.ts:43` compares them by identity).
- **An output hands on the source's columns alone.** A workflow looks the rows up in its own data, which has no `variance`. An output on a computed
  column is refused when the Board is read. A link may be on one: it narrows views of the same Board.
- **An input held on a server ([ADR-0343](0343-a-board-over-a-source-held-on-a-server-hands-it-the-query-and-the-narrowing.md)) computes none**, and is refused at binding. Its sort and its filter run on the server, by its own
  columns, and a pivot's leaves are its aggregates; a column that shows and cannot be sorted by is a trap. The source answers the column
  itself, as SQL does in one line, and the input declares it.
- **On Blazor the Board's JSON carries the formulas and both sides compute them**: .NET for the answer, the Script Core for the drawing.
  The Snapshot crosses without them.

### What the answer says

One sentence for each input that computes:

> `trades computes variance as [@pnl]-[@budget] and margin as [@pnl]/[@notional]; variance is Blank in 12 of 4,812 rows, where a value is missing, and margin in 3, where a value is missing or the divisor is 0.`

A row whose answer in doubles is no finite number is one `where the answer is no finite number`. A row is counted once, for the first of the
three it meets. With no row Blank the sentence ends at the formulas. It stands after the rows bound by value (ADR-0720), before the views.

### What is refused

| Path | Sentence |
|---|---|
| `inputs.trades.computed` | `Input 'trades' declares its computed columns as a list.` |
| `inputs.trades.computed[0].name` | `Input 'trades' computes column 'pnl', which it also declares.` / `Input 'trades' computes column 'x' twice.` / `A computed column of input 'trades' has no name.` |
| `inputs.trades.computed[0].type` | `A computed column of input 'trades' has no member 'type'; its kind follows from its formula.` |
| `inputs.trades.computed[1].formula` | `Column 'margin' reads column 'notionl', which input 'trades' does not declare.` |
| same | `Column 'a' reads column 'b', which is computed after it; write 'b' first.` / `Column 'a' reads itself.` |
| same | `Column 'margin' reads column 'desk', which is text; a formula computes over numbers.` |
| same | `Column 'share' reads the whole of column 'pnl'; a computed column reads its own row, [@pnl].` |
| same | `Column 'net' calls ABS; a computed column adds, subtracts, multiplies and divides. A sheet view takes Excel's functions.` |
| same | `Column 'net' cannot be read at character 8: '%'.` / `Column 'net' has a parenthesis that is not closed.` / `Column 'net' is written as a formula, beginning with '='.` |
| same | `Column 'net' reads no column.` / `Column 'net' divides by 0.` (a constant) |
| `views[0].grid.columns[2].aggregation` | `Column 'margin' divides by 'notional', and a sum of ratios is no figure; "ratioOfSums" divides the sums.` |
| same | `Column 'pnl' divides by no column; "ratioOfSums" is for one that does.` |
| same | `Column 'x' has more than one division by a column, so its ratio of sums has no one meaning.` / `Column 'x' adds a column to a ratio, so its ratio of sums has no one meaning.` / `Column 'x' multiplies a ratio by a column, so its ratio of sums has no one meaning.` |
| `views[1].pivot.layout` | `The pivot sums 'margin', which divides by 'notional', and a sum of ratios is no figure; a grid grouped by the same columns shows it with "ratioOfSums".` |
| `views[2].figure.aggregation`, and its `per.aggregation` and `compare.aggregation` | `The figure sums 'margin', which divides by 'notional', and a sum of ratios is no figure; divide the sums instead, with 'per'.` |
| `outputs.picked.on[0]` | `Output 'picked' hands on column 'variance', which the Board computes and the workflow's data does not have.` |
| at binding, `trades` | `Input 'trades' computes column 'variance', which its source already holds; declare it in columns to show the source's.` |
| at binding, `trades` | `Input 'trades', row 812: column 'amount' comes to more than a decimal holds.` |
| at binding, `trades` | `Input 'trades' is held on a server, which computes no column for a Board; have the source answer 'variance', and declare it in columns.` / `… have the source answer 'variance' and 'margin', and declare them in columns.` |

## Rejected

- **A formula on a grid's column** (`{"header": "Margin", "formula": "=[@pnl]/[@notional]"}`), as AG Grid's `calculatedExpression` is. It is shorter by
  one name. The chart beside the grid would write it again, and could write it differently; a pivot has nowhere to write it; a sort by it in
  the same grid would need it named anyhow.
- **ExSheet's engine.** It would bring every function. But its numbers are doubles by decision
  ([ADR-0047](0047-the-formula-engine-is-exsheets-own-and-answers-as-excel-or-not-at-all.md)); it reads `Table[Column]` and not `[@Column]`
  (`packages/sheet-engine/src/formulas/lexer.ts:289`); and an input is the data layer's, below every engine, so the reference would run the wrong way.
  Hardest, no one can say what the total of `=IF([@x]>0,[@y]/[@z],0)` is.
- **Operations as JSON**, `{"subtract": ["pnl", "budget"]}`. Closed and easy to read back, but every operand is an object once two are nested, and
  no tool a model has met writes it so. An Excel formula is what it writes unasked.
- **AG Grid's `[revenue] - [cost]`** ([Calculated Columns](https://www.ag-grid.com/react-data-grid/calculated-columns.md), read 2026-12-24). In Excel, and in a sheet of the same Board, `trades[pnl]` is the
  whole column. One spelling with two meanings in one tool is refused with the right one in the sentence, rather than read.
- **`#DIV/0!` in the cell.** Excel users know it. It needs a value that is an error in a grid, and so in the engine, the Summary, a copy,
  a chart and a pivot's leaves. The answer in words carries what it would say.
- **The average of ratios as their total, or a Blank**, as AG Grid leaves it. The first is wrong and looks right. The second is honest, and
  makes the figure most asked for the one that is missing.

## Consequences

- Every view gains computed columns by reading the input's shape; ExGrid's core, ExPivot and ExChart change nothing for it but a grid's `ratioOfSums`.
- `@ex-grid/data` gains a decimal's product, and its division by any decimal; today it divides by a whole count
  (`packages/data/src/aggregates/decimal-arithmetic.ts:55`). Both are held to .NET's by shared cases, the rounding at 28 places first.
- `CONTEXT.md` gains **Computed Column** (a column a Board Input computes from its own by a formula over the row), and the entry **Formula** stops
  naming the phrase as ExGrid's alone.
- A sheet and an input of one Board write formulas in two dialects of one language: the sheet's reads no `[@Column]`. Teaching ExSheet's
  engine to read it, inside a Linked Table's own rows, is ExSheet's decision.
- **What computing costs, in the product** (2026-12-24, a Linux container shared with other work): one column over 1,000,000 rows takes the Script Core on Node 22
  225 to 251 ms to subtract, 222 to 425 ms to multiply and 560 to 777 ms to divide, and .NET 10 47 to 76, 48 to 56 and 117 to 141 ms. A prototype outside the
  product had said about 120 ms, 130 to 280 ms and about 300 ms for the Script Core, about half of it.
- **What the check of a grid's fifteen digits costs beside it**: 364 to 374 ms for a quotient over the same 1,000,000 rows, where a declared column's takes 104 to 123 ms
  (six runs each). Writing every value twice to compare the texts, as it was first built, took 1.5 to 1.8 s, more than computing the column. So arithmetic
  tells nearly every value first, as the two texts can part only beside a half of the last place shown, and what is left is written twice.
- **`draw_board`'s schema grows by `computed`** from 21,836 to 22,531 characters, written without spaces as a host sends it, and its description from 1,344 to
  1,461: about 200 tokens on every turn that offers the tool.
- **A sheet's Linked Table gains the computed columns after the input's own**, so an input that computes one more column writes its sheet anew. Where the user has
  changed that sheet, the call is refused with what it would lose, as for a declared column more (ADR-0800).
