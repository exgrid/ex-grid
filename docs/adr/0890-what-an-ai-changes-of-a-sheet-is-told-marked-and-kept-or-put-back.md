# What an AI changes of a sheet is told, marked, and kept or put back by the user

*Decided 2026-12-24, inside the work the user asked for that day: that an AI's changes are marked and gone through one at a time,
and that an application is told what an AI changed so that it can record or approve it. The user had also said where the line runs: a
log, and saving or repeating what an AI did, are the application's. [ADR-0804](0804-an-ai-changes-a-sheet-in-place-and-what-the-user-typed-stays.md) made an AI's change one step of undo and said nowhere which cells it was.*

## Context

An AI sends its sheet whole. Asked for one more row it may also write another budget for FX, by a slip or on purpose, and the
screen shows a plausible number where another plausible number stood. The user can take back everything with one Ctrl+Z or nothing.
The application gets the new Board and would have to compare two Workbook Documents to know what became otherwise.

## Decisions

### The answer of a call lists the cells it changes

- **`BoardSpecAnswer.Revisions`** (`revisions` in TypeScript) holds, for each cell a call changes, its view, its Sheet, its address, what it
  held and what it holds, and whether its look changes: a **Cell Revision**. Both contents are in the JSON a Board writes a cell in, so a formula is told as a formula
  and nothing is rounded by a format.
- **It compares what the user had with what they will have**: the drawn Board under the user's changes, and the new Board under what
  stays of them. A cell the call writes as the user already had it is no revision.
- **It is there before anything is drawn.** An application that wants changes approved holds the bound Board, shows the list and
  draws it or not. The grid family has no approval of its own, no log and no name of who asked.
- **Sheets' cells alone.** What else a Board changes is in the call, which the application holds, and a new sheet is no revision: all of
  it is new. A Sheet added to a view that was there has its cells listed.
- **The AI is told too**, in the answer's text: `Of the sheet plan, this call changes C3 from 300000 to 350000.` It names 40
  cells at most and counts the rest. An AI that dropped a row it did not mean to drop reads it there.
- **An empty cell looks otherwise by its fill and its borders only.** The number format of nothing is not seen, and an AI that writes
  `B2:B100` as `0.00` has not changed 99 cells to anyone looking.

### The user goes through them where they stand

- **`ReviewChanges`** (`reviewChanges`), off unless set, since an application may have its own way. With it, a changed cell takes the
  Cell State `modified`, whose mark the grid already has, with what it held as its message. A strip under the sheet walks the changes and has
  Keep, Put back, Keep all and Put all back.
- **The new values are drawn and counted at once**, and are not a proposal beside the sheet: every formula shows what it comes to with
  the change in it, which is what the user judges. What nobody goes through stands.
- **Put back is an edit of the user's**: one step of undo, raised in the Board Diff, and in the next call the user's word against
  the Board's, as ADR-0804 has any cell the user typed.
- **What is left is worked out from two documents**, the sheet as it was and as it is. So a changed cell the user types over is theirs
  and is settled, Ctrl+Z on the AI's change leaves nothing to go through, and a second call before the first is gone through adds to it:
  each cell goes back to what it was before the first change not gone through.
- **A cell changed only in its look is walked as one**, and Put back puts its look back.
- **Inserting, deleting or sorting cells ends it**: an address no longer names the cell it did, and a value put back by address could
  land beside another label (spine rule 1).
- **A Sheet drawn anew** (ADR-0804 lists when) has nothing to go through; its revisions are still in the answer.

### What it asks of ExSheet

`SheetHandle` gains `markCells` and `showCell`, for a Board as `revise` is, and neither on ExSheet's own ref.

## Rejected

- **Showing a change as a proposal, applied on Keep.** Two values for a cell, and formulas that follow neither or both.
- **A colour of the AI's own.** The grid has one word for a changed cell, and a colour would hide the fills the sheet carries.
- **Reviewing charts, pivots and grids the same way.** Their change is seen by looking, and each is a few members the application has in the call.
