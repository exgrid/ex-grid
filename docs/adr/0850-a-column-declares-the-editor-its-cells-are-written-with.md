# A column declares the editor its cells are written with, and the edit hands over the value it read

*Decided on 2026-12-24, in the project thread "Strengthen ExGrid's editors and search": the user asked for item 27
of the gap analysis (an editor that fits the column: choices, a date, a checkbox, a number). What follows
is how ExGrid gives three of the four; the date's calendar is an ADR of its own.*

## Context

Every cell of ExGrid is edited as text: one input floats over the cell (ADR-0010), its text goes to the column's
`validate` and then to `onEdit`, and the Consumer parses it. That is right for a cell that takes any text. For a column
whose values are one of five words, a number between two bounds, or yes or no, each Consumer writes the same three
things again: the parser in the grid's culture, the reason when it fails, and something to choose from, which it could not
write at all, since nothing but ExSheet's formula list (`editorCompletion`, ADR-0051) stands under the editor.

Other grids answer with a component per kind: a `<select>`, a number spinner, a date picker, each with its own keys.
That would bring back what ADR-0010 removed. Enter, Tab, Escape and the arrows would mean what each component means by
them, F2 and typing would have to be taught to each, and an input method's composition would start in a control
that takes none.

## Decision

### 1. `editor` on the column, and still one text field

A `GridColumn` takes `editor` (`Editor` in ExGrid for Blazor), one of:

- `{ kind: 'choice', choices, allowOther? }`: a text from a list, the same on every row or a function of the row, which
  may answer a promise;
- `{ kind: 'number', min?, max?, step? }`;
- `{ kind: 'checkbox' }`.

The first two change what stands beside the one Cell Editor and how its text is read, never which control holds the
keyboard. F2, typing over, Enter, Tab, Escape, Ctrl+Enter, the Pending Commit and the touch editor's frame stay as they are.
An editor on a column that is not Editable is kept and does nothing; one that cannot be meant (no choices, a choice twice, `min` above
`max`, a step that is not above zero, a checkbox on a column that is not boolean) is refused as the columns are given.

### 2. The text is judged by the editor first, and the intent carries what it read

Text the editor cannot read is held in the Cell Editor with the reason, as a `Reject` of `validate` is, in the
grid's own words (ids in `columnEditorLabelIds`). The column's `validate` is asked after it, and only of text that was read. The Edit
Intent then carries `read`: the choice's text, the number, the boolean, or null for an emptied cell. In C# a number
is a `decimal`, read by .NET from the digits themselves, never through a `double` (ADR-0560). `value` stays the
text, so a Consumer that parses today goes on working.

An emptied cell is a Blank and no editor refuses it: whether a value is required is the Consumer's rule, and
`validate` says it. A text the user did not touch is never refused, so an editor opened on a value from before the rule
and left with Enter does not trap the user in it.

Ctrl+Enter's fill and Replace write one text to cells through the same reading (ADR-0332). A paste, a fill drag and Delete do not:
they are one intent over many cells, refused or taken whole by the Consumer (ADR-0034, ADR-0035), and that is unchanged.

### 3. A choice

The list opens with the editor, in the box `editorCompletion` stands in and through the same slot, so a Wrapper that
draws one draws the other. The text narrows it: choices that begin with the text, then those that hold it, in
their given order, without regard to case. One choice is marked: the cell's own as the editor opens, one equal to the
text, or the first. Enter and Tab write the marked choice and move as ever. A press writes the choice and stays, since a
hand on the mouse is not going to the next row. Escape closes the list, and a second one leaves the edit; Alt+↓ shows the list again, as Excel's does.

With `allowOther` the list only suggests. Nothing is marked until ↑ or ↓ marks it, because an Enter that wrote a
suggestion over what was typed would be quietly wrong. The slot is then handed `selected: -1`.

A list shows 200 choices at once and says how many there are; typing reaches the rest. A list cut without saying so would
read as the whole of it.

Choices a row decides are asked once, as its edit opens. A commit made before they are answered waits for them and is judged by them,
as a Pending Commit's keys wait (ADR-0050): the outcome is the same on a fast connection and a slow
one. Choices that fail to arrive refuse the text and say so.

### 4. A number

The editor opens on the number whole, in the grid's culture and without a format's rounding, so an edit left alone or
corrected in one digit does not write the rounded figure. ↑ and ↓ step it in Edit mode (after F2) when `step` is given, exactly, in decimal
arithmetic, and stop at the bounds. In Enter mode they commit and move as in every cell. There are no spin buttons: they
would take room from the digits.

On a phone the keyboard asked for is the decimal one only where `min` is zero or more, because iOS's has no minus sign.

### 5. A checkbox is painted in the cell, and its press is the write

The box is the Row Mark's (ADR-0043), centred, on a Detail row whose value is a boolean or Blank; a Blank is painted as neither. A
value that is neither is painted as its text, never as an empty box. A press, or Space on its cell, writes the opposite through the ordinary
commit: `validate`, the Pending Commit and a Reject's message are those of any edit. The painted box changes when the
Consumer returns the row, and not before (ADR-0006). F2, typing and a double click open nothing there. A row that takes no write
(ADR-0520) is painted with its box thinned, and a press on that selects the cell.

The press is told from the Viewport's one listener, as an Action's is; no cell has a listener.

An empty box took its edge from the tick's colour, which is the Canvas's in a light page, so an unticked box could not be
seen: a defect the Mark Column had too. Its edge is the text's colour now.

### 6. What crosses to .NET

A fixed list crosses with the columns. A list a row decides crosses as the fact that there is one, and
is asked by row and column as the edit opens. Reading the text stays in the browser, so a refusal costs no round trip; .NET
is sent the digits or the value beside the text.

## Rejected

- **A native `<select>`, `<input type="number">` or a Chrome library's own field.** Each owns the keys the grid gives a
  meaning to, and a `number` input drops text it cannot read without saying what it was.
- **`onEdit` with the value instead of the text.** It breaks every Consumer, and the text is what a message quotes.
- **Marking the best match with `allowOther`.** See section 3.

## Later

A list searched by a server as the user types; one press for every checkbox of a Selection; a visible drop-down arrow in
the cell; Alt+↓ on a cell with no edit open, which stays the column menu's.

## Consequences

`ED-60` to `ED-70` in `docs/definition-of-done.md`. **Column Editor** goes into `CONTEXT.md`.
