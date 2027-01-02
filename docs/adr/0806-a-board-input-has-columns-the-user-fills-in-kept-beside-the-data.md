# A Board Input has columns the user fills in, kept beside the data

*Decided 2026-12-24, inside the work the user asked for that day: that an AI makes grids as well as sheets and charts. The
sixth item of that work is a grid that takes input. The choices below are the author's; the user judges them by the screen
they make.*

It extends [ADR-0341](0341-a-board-input-declares-its-columns-and-a-source-answers-its-shape-first.md) (what a Board Input
declares) and [ADR-0340](0340-an-ai-composes-a-board-once-and-a-workflow-reuses-it-without-ai.md) (outputs, and the Board Diff), and follows
[ADR-0007](0007-edits-are-an-overlay-owned-by-the-consumer.md).

## Context

"List this week's breaks so that I can approve each one and leave a note" asks for a grid with two columns nobody's data
has, which the user fills in, and for what they wrote to be handed on. "Let me try other budgets for each desk" asks the
same of a column the data does have, and for the pivot beside it to follow. A Board could show the rows and hand on a
selection; what the user had to say about each row had nowhere to go but the chat, where the AI retypes it.

A sheet view ([ADR-0800](0800-an-ai-makes-a-sheet-as-a-view-of-a-board.md)) takes any Entry, and is the answer for a table made up on the spot. It is not
the answer for a decision per record: a cell of it is an address, and the record it stood beside may be another after the
next question.

## Decisions

### 1. The input declares the columns, and what names a row

```json
{"inputs": {"breaks": {
  "columns": [
    {"name": "id", "type": "text"},
    {"name": "desk", "type": "text"},
    {"name": "amount", "type": "decimal"}
  ],
  "key": ["id"],
  "entered": [
    {"name": "decision", "type": "text", "choices": ["Approve", "Reject", "Hold"]},
    {"name": "adjusted", "type": "decimal", "startsAs": "amount"},
    {"name": "note", "type": "text"}
  ],
  "computed": [{"name": "change", "formula": "=[@adjusted]-[@amount]"}]
}}}
```

An **Entered Column** is one of the input's from there on. A grid shows it, a pivot places it, a figure and a chart read
it, a sheet's Formula names it, and a Computed Column's formula reads it: declared once, not on one view, so that every view
over the input says the same. It is filled in on whichever grid shows it, and nowhere else.

- `key` names the columns whose values together name a row, and is required where a column is entered. A value the user
  typed belongs to the record, not to a position: the same question asked tomorrow brings other rows in another order.
  Two rows with one key, and a row with a Blank in it, are refused when the data is bound, naming the rows. Text is
  compared as a link compares it, without regard to case, so that two keys which differ by case alone are refused too,
  rather than told apart in one place and not in another.
- `choices`, for text, are the only values it takes. The editor offers them as they are typed, and another is refused.
  A typed text that only one of them begins with is that one, whichever key ends the entry, and Tab takes the one
  chosen in the list and moves on; a pasted one is not, for nobody was
  shown what it would become.
- `startsAs` names a column of the same kind whose value stands in each row until the user writes another. The data's own
  column stays beside it, unchanged: **no value of the data is ever edited**. That is the Overlay of ADR-0007 with its base
  in sight, and it is why a column of `columns` cannot be made editable: a Board that showed 120 where the source says 100
  would be a Board nobody could check.

An input held on a server (ADR-0343) enters no column, for the reason it computes none: its sort and its pivots run there,
over columns the server does not have.

### 2. What the user types is read by the column's kind

A text is taken as it is. A number is read under the Board's locale, a percent and thousands separators allowed, exactly; one of
more digits than a grid shows is refused. A date is `yyyy-mm-dd`, or as the locale writes a short date. A boolean is TRUE or
FALSE, or yes or no. An empty text clears: the cell is Blank, or, with `startsAs`, shows the data's value again, which is
the only way back a user needs. What cannot be read holds the editor and says why (ADR-0034). An entry after which a
Computed Column has no decimal to answer with is refused the same way, and nothing changes.

Paste, fill and Delete write too, and only to cells that can be filled in (ADR-0035). A block pasted onto one cell spills from it, as
in a spreadsheet, for a column of decisions made elsewhere is what gets pasted. A paste with one value that cannot
be read is refused whole, and says which under the grid.

A cell the user filled in wears the mark of a modified cell. A column that can be filled in says so by a pencil in its header, for a Blank
cell has nothing to show that it is one.

### 3. Every view follows at once, and none moves more than it must

Each entry makes a new Snapshot of the input, and the views over it read that one: grids, figures, charts and sheets
always, a pivot where its layout places a column that changed. A pivot drawn again holds no selection (ADR-0011), and lets
go of what it narrowed; one that shows nothing of what was typed keeps both, so that a user can narrow to a desk and work down
its rows. A grid sorted or filtered by the column typed into takes the row to where it now belongs, as every grid of the family does.

### 4. The entries are part of the Board Diff

They stand in it under the input's name, each row by its key, beside the views' parts:

```json
{"version": 1, "views": {}, "inputs": {"breaks": {
  "key": ["id"], "kinds": {"id": "text", "decision": "text"},
  "rows": [{"key": ["B-7"], "values": {"decision": "Approve"}}]
}}}
```

So they stay when the AI draws the Board again, and when a host keeps the Diff. Laid over a Board whose input has another
key, no such column, or one of another kind or without that choice, the part that no longer fits is dropped by name, as
every part of a Diff is. An entry for a row the data no longer holds is dropped too, and counted.

What the user typed is data and not a way of looking at it, so a **call** that would lose some of it by its own writing — a
column no longer entered, another kind, another key — is refused and told what would go, as one that writes over a sheet's
cells is (ADR-0804). `reset` naming the input lets it go.

### 5. An output hands them on

```json
{"outputs": {"decisions": {"from": "blotter", "entered": true, "confirm": "Send decisions"}}}
```

An output with `entered` hands on every row filled in, in the data's order, whether the grid's filter shows it or not: the
values of the key and of each Entered Column, in the form an output has (`on`, `values`), with `entered` naming which of
`on` the user filled in. It names no `on` of its own. How many rows it holds is said beside its button, since some may not
be in sight. `take` gives a workflow the rows of its own data the keys name, with the Entered Columns after them.

As with every output, nothing is raised until the user confirms (ADR-0340, Q6).

An output of a **selection** cannot hand on an Entered Column, which the workflow's data does not have.

### 6. The AI is told

The answer names the columns the user fills in, and says how many rows they have. With the key figures (ADR-0761) come the
rows filled in, by their keys, the first twenty. A host that promised that no figure of its data reaches the model
(`figures: false`) promised it of these too: the model is then told the count alone.

### 7. .NET binds and answers, and the browser is where it is typed

C# reads, writes, fits, binds, confirms and answers all of the above, held to the Script Core by shared cases. It has no
call that types a value: ExBoard's component is the Script Core's, and a host that wants to fill a column in from code writes
the Diff that says so.

## Considered and not taken

- **`editable` on a grid's column.** It says the least, and leaves open what a typed value belongs to, whether the pivot
  beside the grid sees it, and what became of the data's own value.
- **Writing back.** The grid neither holds nor executes. The host has the output; whether an approval books a trade is its
  affair.
- **New rows.** A record the data does not have has no key the source gave. A sheet takes them.
- **An editor by type** (a list, a calendar, a checkbox) is ADR-0850's, for every grid. An Entered Column says what it takes, and
  will be given that editor when it lands.

## Consequences

- `BoardInput` gains `key` and `entered`; its `shape` holds the declared, the entered and the computed columns, in that order.
- `BoardDiff` gains `inputs`, written only where the user filled something in, so every Diff written before reads as it did.
- An entry costs the input's Entered and Computed Columns computed again, and the grids over it queried again. Measured in Node on 2026-12-24, a grid and a
  pivot by the column typed into: about 4 ms over 1,000 rows, 30 ms over 10,000 and 350 ms over 100,000.
