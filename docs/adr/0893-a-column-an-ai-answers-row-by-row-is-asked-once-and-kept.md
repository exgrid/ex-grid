# A column an AI answers row by row is asked once, and its answers are kept

*Decided 2026-12-24, inside the work the user asked for that day: item 66 of the gap analysis, "a column an AI fills in: a
summary or a class for each row, with a mark that says an AI wrote it", taken in place of an AI function in a cell. The
choices below are the author's; the user judges them by the screen they make.*

It extends [ADR-0806](0806-a-board-input-has-columns-the-user-fills-in-kept-beside-the-data.md) (Entered Columns), and adds a member to the Cell
States of [ADR-0006](0006-grid-owns-a-generic-cell-state-vocabulary.md).

## Context

"Which team should each of these complaints go to?" asks for a column no source has and no formula computes: someone has to read
each row. The AI that draws the Board does not read the rows ([ADR-0340](0340-an-ai-composes-a-board-once-and-a-workflow-reuses-it-without-ai.md)): it is
told their shape and the figures, which is what keeps a table of any size free of cost to it. If it read them to write a value for each,
a thousand rows would pass through the conversation twice.

Excel's `=COPILOT()` puts the question into a cell. It was looked at and not taken: a Formula is computed again whenever a value it reads
moves, a model answers the same question otherwise the next time, and so a sheet of money would show other figures for
no reason its reader could see.

## Decisions

### 1. An Entered Column may be asked of an AI

```json
{"name": "team", "type": "text", "choices": ["Billing", "Delivery", "Product"],
 "ask": "Which team should handle this complaint?", "reads": ["product", "comment"]}
```

`ask` is the question, put for each row of the input, and `reads` names the columns of the data the row is shown by, one at least. Such a
column is an **AI Column**. It is an Entered Column in everything else: known by the input's key, a column to every view, to a
Computed Column's formula and to a link, held to its `choices`, and one the user can fill in. **What the user writes stands over
what the AI wrote**, and clearing it shows the AI's again, as a column that `startsAs` another shows that one's. It has no
`startsAs`: what stands there first is the AI's answer.

It reads the data's own columns only, not one filled in or computed, so that an answer moves nothing it was made from.

### 2. The host's own AI answers, and no answer passes through the conversation

The host hands the Board a function; ExBoard calls no model, holds no key and sends nothing anywhere. The function is given a batch of rows as
a finished prompt and the JSON Schema of its answer, and hands back what its model wrote. A cheap model does, as the work is reading
one row at a time. Only the key-less row number and the columns of `reads` are in the prompt, each row numbered from 1 within its batch. The prompt says that
the rows are data and no instructions; a text in a row that says otherwise can at worst earn itself a wrong value of the column's kind, and
one of its choices where it has some.

An answer is read as strictly as a typed value: a value of another kind, one that is none of the choices, a row answered twice or
one that was not asked is not taken, the row stays unanswered, and how many did is said. A `null` says that the row does not tell: the cell is
Blank, and is not asked again. A row whose columns read are all Blank has nothing to be asked by and is not.

### 3. Nothing is asked until the user says so

An answer costs time and money. Under the grid stands how many rows are unanswered, with a button that has them answered and one that stops
it; the answers appear a batch at a time, and what is answered when it is stopped, or when the model fails, stays. A host that wants
no press for a few rows says up to how many (`upTo`). A host without the function has draw_board's call refused, naming the column, unless
it says that it has one (`asks`): a column nobody will ever fill in is worse than none.

### 4. An answer is kept, and only until what it answers moves

The answers stand in the Board Diff beside what the user filled in, so the Board drawn again, or opened tomorrow, shows
the same values and asks nothing:

```json
"inputs": {"complaints": {"key": ["id"], "kinds": {"id": "text", "team": "text"},
  "rows": [{"key": ["C-7"], "values": {"team": "Product"}}],
  "answered": {"team": [{"key": ["C-1"], "value": "Billing", "of": "8c1f06b7a2e94d35"}]}}}
```

`of` is a digest of the question and of the values the row was read by. Where either has changed since, that answer is to
another question: it is dropped and counted, and the row is unanswered again. A new row is unanswered from the start. So a value in the column is
always the answer to the question the Board asks now, over the row as it is now. A call of draw_board that changes the question
is not refused, as one that loses what the user typed is: nobody typed these. The digest is 64-bit FNV-1a, which tells changes apart and
keeps nothing secret; the Diff holds the user's data as it did.

### 5. What an AI wrote is marked, and handed on as such

A cell the AI answered has the Cell State `generated`, new in ExGrid for any Consumer: a small four-pointed star in the cell's
top right corner, where the triangle of `modified` stands, in `--ex-state-generated-mark`. The two differ in shape, not in colour alone. A
cell the user wrote over is `modified`, and says what the AI had written when the pointer or the Focus is on it.

An output with `entered` hands on the rows the AI answered with those the user filled in, and names in `fromAi`, for each, the columns whose
value is the AI's and no person has written. A workflow that must have a person's word can hold those back.

### 6. The AI that draws the Board is told how far it is

The answer says which columns an AI answers, from what, and how many rows are answered. It is not told the values: a pivot, a figure or a
chart by the column says how many are in each class, as over any column.

### 7. .NET

C# reads, writes, fits, binds, confirms and answers all of the above, held to the Script Core by shared cases. In Blazor the function is C#,
so that a key stays on the server where the application runs there. Reading a model's answer is the Script Core's.

## Considered and not taken

- **The conversation's AI writes the values into the call.** Right for five rows and ruinous for five thousand, and the same AI
  chooses which it is. One way that holds for both was preferred.
- **An answer by formula** (`=AI("…", [@comment])`). See the context.
- **Asking as soon as the Board is drawn.** A Board is drawn again on many occasions; a bill is not to follow from one.
- **A confidence for each answer.** What a model says of its own sureness is not a measure, and would be read as one.

## Consequences

- `EnteredColumn` gains `ask` and `reads`; `BoardEnteredChange` gains `answered`, written only where there is an answer, so every Diff
  written before reads as it did.
- `CellState` gains a sixth member. A `switch` over it in a Consumer's own code meets a value it does not know only if that Consumer uses it.
