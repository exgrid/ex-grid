# A Cell Button may stand beside the Focus alone, and an Edit Verdict may end the edit

*Decided on 2026-12-24, as the two seams ExSheet's data validation needs of ExGrid
([ADR-0773](./0773-a-sheets-data-validations-are-document-data-the-engine-judges-an-entry-with-it-in-and-the-sheet-asks-as-excel-does.md)).
Both are ExGrid's own, for any Consumer.*

## Context

A cell that takes one of a list of values has a drop-down in Excel, drawn to the right of the cell and only while it is the
active one. ExGrid's Cell Button (ADR-0734) opens a popover under a cell, by a press or by Alt+↓, but it stands in every cell that
declares one, and takes its room from the text: a column of five hundred states would carry five hundred buttons, and a
number that fitted its column would become `####`.

An Edit Verdict (ADR-0034) may accept, flag or reject, now or later (ADR-0380). A Consumer that asks the user about an entry, as
Excel's Warning does with Yes, No and Cancel, has a verdict for Yes and for No, and none for Cancel: a Reject holds the
editor, and nothing the Consumer can call ends the edit.

## Decision

### 1. `atFocus`: a Cell Button drawn while its cell is the Focus

`GridCellButton` gains `atFocus`. With it, the button is painted only while the Focus is on its cell, **beside the cell**: just past
its right edge, over the next cell's left end, as Excel's is. It takes no room from the text, so nothing in the cell moves or
turns to `####` as the Focus arrives. Everything else is ADR-0734's: the press, its refusals, the popover under the cell, the
tokens.

**Alt+↓ asks the declaration, never the screen**: `cellButton` answers for the cell whether or not the button is painted, so
a script that moves the Focus and presses Alt+↓ at once opens the list, whatever has been painted (spine rule 6).

It is drawn in the selection layers, as the fill handle is, and **no row is painted again as the Focus comes and goes**. Past the
right edge of the Viewport, and at the last column, it is held inside, over its own cell's right end, where Excel's is out of
sight: a reader without the keyboard has no other way to the list. While an edit is open it is not drawn: the editor covers the
cell, and a press would have to end the edit first.

A cell with one says `aria-haspopup="dialog"`, whether or not it is the Focus. The button itself is hidden from assistive
technology, because it stands in no cell; what it does is Alt+↓'s.

### 2. `discard`: a verdict that ends the edit

`EditVerdict` gains `{ kind: 'discard' }` (C#'s `EditVerdict.Discard`): the edit ends as Escape ends it. No intent is raised, the
cell shows what it showed, and the gesture that committed keeps no meaning of its own, as under a Reject: the Focus stays on the
cell. It carries no message, and the grid says nothing: the user has just said it to the Consumer. `onEditDiscarded` is not
raised either, since that reports typing thrown away by something that was not the user's own doing (ADR-0011).

A Consumer asks by answering `validate` with a promise, standing its question outside the grid or on an Input Root of its own
inside the product (ADR-0240), and answering `accept`, `reject` or `discard` as the user says. The commit is pending meanwhile,
and what is typed at the grid waits. A fill (Ctrl+Enter) judged so ends the same way, filling nothing, and a Replace (ADR-0332) writes nothing and
keeps its match.

A ruleset's rules (ADR-0034) may answer it as any verdict; of a value a row holds already it says nothing, there being no edit to
end. A Blazor Consumer's `Validate` runs in .NET and may answer it too.

### 3. A cell's message gives way to a popover

A cell's message (ADR-0034) stands under its cell, which is where a Cell Button's popover opens, so the first of them drew over
the first lines of the list. The message is taken out of the paint while a popover other than the find panel stands, and is back when it
closes, the Focus not having moved. The find panel stands while the user goes from cell to cell, and a message says something of each.

## Rejected

- **A button in every cell that has a list**, as some web spreadsheets draw it: it is not Excel's, and it costs every number in
  the column the room.
- **A handle method that ends the edit** in place of the verdict: it would act while the answer is still out, or after the grid had
  already held the editor and said a message no one needed.
- **A question drawn by the grid**, with the Consumer's words: the buttons, the default and what each means are the Consumer's, and a
  dialog of the Consumer's own can hold more than three.

## Consequences

- `GridCellButton` gains `atFocus`; the stylesheet gains the place of the button beside the cell.
- `EditVerdict` gains a kind in both languages. A Consumer's code that switches over a verdict it made itself is unaffected; the
  grid is the only reader.
- `cellButton` stays the Script Core's option, and ExGrid's Blazor component's is still Later (ADR-0734 section 8).
