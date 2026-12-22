# An AI hands a Board its data by name, or by value when it wrote the data itself

*Decided with the user, 2026-12-22. It began from the user's aim: an AI that has computed or fetched data shows it in
the family as freely as an AI shows data in a chat's own spreadsheet, by handing a component the data and what to
show, with no code written. The user added that the design is to keep an AI's tokens low when the data is large, and
chose, on a decision card, that the AI may also write the values itself.*

## Context

`draw_board` ([ADR-0340](0340-an-ai-composes-a-board-once-and-a-workflow-reuses-it-without-ai.md)) already lets an AI lay
out grids, pivots and charts as JSON, refused with the path and the reason, and answered in words. Its data comes only
by name: each input is bound to a **Data Handle** a host's capability returned, and the AI never writes a value.
[ADR-0320](0320-an-ai-draws-a-chart-by-writing-a-chart-spec-that-names-data-it-never-holds.md) chose that so a model
copying a million values cannot drop a row or a digit, and so the numbers cost no tokens.

Two things were missing for the user's aim. An AI handed a Data Handle had no way to learn what it holds short of
reading its rows, which is the token cost the handle exists to avoid: to declare an input's columns, pick a pivot's
fields or a chart's axis, it needs the columns, their kinds and their ranges, not the rows. And an AI that has a small
table in hand, one it worked out in the conversation, had no way to show it: every host would write the same capability
that takes values and returns a handle.

## Decisions

### Large data goes by name, and the AI reads its description, not its rows

- **A Data Handle is the binding for any data the AI did not write**: a query's result, a file, a feed. Its rows never
  pass through the model, so a million rows cost what ten do. The tool's description says so first.
- **`describe_data` tells the AI what a handle holds, in a length that grows with the columns and never with the
  rows.** Its input is `{"data": "<handle>"}`; its answer is JSON: the row count, and each column's `name` and `type`
  as a Board declares an input (so the AI copies them into `inputs`), its `blanks`, and by its kind: a number's or a
  date's `min` and `max`, a double's count of values that are no finite number, a boolean's `true` and `false` counts,
  text's `distinct` count and its three most frequent values with their counts, each cut at forty characters. That is
  enough to declare the input, to choose a pivot's rows, columns and values or a chart's axes, and to notice a column
  that is not what the AI expected; it is not enough to read the data, which is the point. A handle the host does not
  know is refused by path, as `draw_board` refuses one.
- **What the user is shown is computed by the components, not by the AI.** A total, a group or a series is a pivot's
  or a chart's to make from the rows the handle names; the AI writes the Board that asks for it. Adding rows to the data
  adds nothing to the AI's side of the exchange.
- **`draw_board`'s answer stays one paragraph whatever the data's size**: the Board said in words, as ADR-0340 has it.

### A small table the AI wrote goes by value

- **An input is bound by name or by value.** In the call's `data`, an input is a Data Handle, a string, or its rows:
  `"data": {"trades": [["Rates", "1250340.50", 412], ["FX", "-320110.25", 980]]}`. The Board itself is unchanged.
- **A row is an array, its values in the order the input declares its columns.** The names and kinds are said once,
  in the Board's `inputs`; a row object would say every name again on every row, about twice the tokens for a narrow
  table. Each value is read by its declared kind, as
  [ADR-0341](0341-a-board-input-declares-its-columns-and-a-source-answers-its-shape-first.md) converts data that
  arrives as JSON: a decimal a JSON number or its digits as a string, read exactly; an integer a whole number or its
  digits; a date `yyyy-MM-dd`, or with a time and no offset; text a string; a boolean `true` or `false`; `null` a Blank.
- **What does not fit is refused by its path, never dropped or read as zero** (spine rule 1): a row that is not an
  array, a row with more or fewer values than the input has columns (`data.trades[3]`), and a value not of its
  column's kind (`data.trades[3][1]`, naming the column). A swap of two columns of one kind cannot be refused, so the
  answer says what was read.
- **An accepted call says what it read of each input bound by value, in a fixed length**: its rows, the sum of each
  decimal, integer and double column, exact for a decimal and an integer, and its Blanks where it has any:
  `trades, by value: 4 rows; pnl sums to 1430730.75; count sums to 2999.` The AI checks the figures against what it
  meant to write, as it checks the rest of the Board said in words; the rows are never echoed.
- **The values are the call's, never the Board's.** The Board stays what is saved and run again without AI; a host
  that wants the values again keeps the call. Nothing in ADR-0340 changes for a Board bound by name.
- **No cap on the rows** (spine rule 5): a host's own limit on a tool call is the host's. The description says when
  each binding fits, so a large table is not written out by an AI that could have named it.

### Both tools

- **They stay short.** A tool's description and schema are sent with every request a host makes, so each sentence
  added to them is weighed against that; an answer is one paragraph or one JSON object, a refusal one sentence.
- **Both sides read and answer alike** ([ADR-0370](0370-the-whole-family-moves-to-typescript-and-blazor-only-adapts-it.md)
  section 3): `boardSpecTool`, `answerBoardSpec`, `describeDataTool`, `answerDescribeData` and `describeSnapshot` in
  `@ex-grid/board`; `BoardSpec.Tool`, `BoardSpec.Answer`, `BoardSpec.DescribeTool` and `BoardSpec.Describe` in
  `ExBoard`. Shared cases under `tests/cases/board/` (`call.json`, `describe.json`) hold them to the same words.
- **A host offers `describe_data` beside `draw_board` when it hands out handles.** It looks a handle up to a Snapshot,
  as it does to draw. A host whose data is not held as a Snapshot answers the tool itself in the same shape, or leaves
  the tool out; it never answers with rows.

## What this rewrites

ADR-0320's "A spec holds no numbers" still holds of the Chart Spec and of the Board: neither carries data. Its "A
small example still goes through a capability" no longer holds for a Board: the call may carry the values. Its
reason is kept as the reason a handle is the first binding, and as why the answer reads the sums back. `draw_chart`
takes handles only, as before; giving it the same binding is a later step.

## Consequences

- `draw_board`'s schema changes and `describe_data` is new: Change Notes (ADR-0190). A host that bound every input by
  name and offers no new tool sees no difference.
- What else the user's aim needs is decided in this block, each in turn: changing what a Board shows after it was
  drawn without writing it again, sent as the change alone; a grid view's colour for a value (a negative in red); and
  the sheet, which ADR-0340 left out of a Board.
