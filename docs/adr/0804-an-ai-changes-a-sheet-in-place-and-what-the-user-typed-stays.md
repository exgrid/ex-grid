# An AI changes a sheet in place, and what the user typed stays

*Decided 2026-12-24, inside the work the user asked for that day: that an AI makes and changes sheets as well as charts.
[ADR-0800](0800-an-ai-makes-a-sheet-as-a-view-of-a-board.md) let an AI make a sheet and left changing one as "the next decision". This is it. It rewrites what ADR-0800
decided under "What the user changes".*

## Context

A person looks at the sheet an AI made, types a budget over it, and asks for more: a column for the variance in per cent,
another growth rate, the totals in bold. The AI sends the Board again whole, as ADR-0720's note has it, with its sheet written
otherwise. ADR-0800 refused that call, since the sheet as one part could not be laid over another: the AI had to copy every
cell the user had typed into its own sheet and drop the user's changes by name. Each turn of a conversation after the first
typed cell cost a refused call, and whatever the AI forgot to copy was lost. On the screen the new sheet replaced the old one
with its undo stack, so what the AI had done could not be undone.

## Decisions

### Cell by cell, what the AI changed is laid over what the user has

- **Three Workbook Documents decide it**: the one the Board wrote (W), the one the user left (U) and the one the new Board
  writes (N). A cell N writes as W did is left as the user has it. A cell N writes otherwise is N's, where the user had not
  changed it. No new tool and no list of edits: the AI sends its sheet with the change in it, and what it changed is worked out,
  not asked.
- **What a cell holds is data, and where both changed it the call is refused**, naming each such cell, what the user set it to
  and what the call sets it to. The AI writes the user's value there, or names the cell in `reset`
  (`"plan!C3"`, `"plan!C3:C8"`, or `"plan!Costs!C3"` where the view writes several Sheets), which gives the cell to the call: what it does when
  the user has asked for just that. Naming the view drops everything the user changed in it, as before.
- **What a cell looks like is not data**: a format, a width, a frozen pane that N sets otherwise than W is the AI's newer word,
  part by part (number format, alignment, font, fill, borders), and the rest stays as the user has it, as ADR-0722 has it
  for a grid.
- **A value the user typed stays only while it still stands by the same labels.** An AI that puts a row into its own sheet
  writes every row under it one lower, and a figure typed beside `FX` would come to stand beside `EQ`, plausible and wrong
  (spine rule 1). Where the first filled cell or the nearest text to the left of a typed cell, or above it, is not in N what it was in W,
  the call is refused and says between which labels the value moved.
- **A sheet whose cells the user has moved is not merged.** After the user inserts or deletes rows or columns, sorts, or
  renames a Sheet, an address no longer names the same cell in W and U. The call is refused as ADR-0800 refused every one, listing
  what is where, unless N writes the sheet as W did. Two documents cannot say that cells moved, so the Board Diff's part says it:
  `"moved": true`. ExSheet knows it from the operations on its undo stack, and an operation undone counts no more.
- **A Sheet the user added stays**, after the Board's. One the AI leaves out goes, and is refused where the user had changed a cell of it; one
  the user deleted stays deleted, and is refused where the AI changes it.
- **Laid over by a host with no AI to ask**, a Diff keeps each cell that fits and drops the ones that do not by name, as every
  part of a Diff is (ADR-0340, Q7): the Board's value is shown and the Board says so.
- **After the call the Diff is the user's changes to the new sheet**: N, and what the merge came to. An AI's own change is
  never listed as the user's.

### On the screen it is one step the user undoes

- **A view of the same id that is a sheet in both Boards keeps its Sheet**, with its undo stack, and what the new Board changes is
  done on it as one operation. One Ctrl+Z takes back all an AI did in a call, as Excel's does a paste, and what the user typed before stays under it.
  A cell undone so is the user's word against the Board's, and stays so in the next call.
- **The Sheet is made anew, as before, where no one step comes to what is wanted**: where the user moved cells and the view was
  reset, where a sheet no longer reads an input, and while an edit is open, whose typing goes with it as it did.
- **`SheetHandle` gains `revise`**, which makes the Workbook record what a Workbook Document does as one operation, and **`cellsMoved`**, both
  for a Board, as `fitColumns` is, and neither on ExSheet's own ref. Frozen Panes and a Linked Table declared are no steps of an undo stack (ADR-0730,
  ADR-0049): they stay when the rest is undone.

### What stands on the cells besides: rules, notes and comments

*Added 2026-12-25, as a Sheet's Conditional Formats, Data Validations and notes
([ADR-0770](0770-a-sheets-conditional-formats-are-document-data-judged-by-the-engine-and-painted-over-its-cell-formats.md),
[ADR-0773](0773-a-sheets-data-validations-are-document-data-the-engine-judges-an-entry-with-it-in-and-the-sheet-asks-as-excel-does.md),
[ADR-0776](0776-a-cell-carries-a-note-or-a-comment-thread-and-the-file-keeps-both-as-excel-does.md)) met this.* A Board writes no
validations and no notes, so what a Sheet has of them is the user's, and stays. Of its Conditional Formats a Board writes those of its `highlight`
([ADR-0896](0896-a-boards-grid-and-sheet-highlight-by-value-in-named-looks.md)); the rest are the user's.

- **A note or a comment is held to its cell's labels as a typed value is**, and to the text of the cell where that is what it stands on: "check
  with Kim" written beside `FX` must not come to stand beside `EQ`. Otherwise the call is refused, naming the cell and both labels and never
  the words; it says that a call writes no notes, so that the AI leaves the cell where it stood or asks. A cell in `reset` drops its note too, and a
  host with no AI to ask drops the note by name. A Sheet left out of the call is refused where it has one.
- **Rules stay over the ranges they were set on**, as a cell's look does, the user's before the Board's where the Board writes its own anew.
- **`revise` gives each Sheet the rules and notes the document records**, in the same step of undo: `reset` of the view takes them off the Sheet
  on the screen, and Ctrl+Z brings them back.
- **A cell marked as changed (ADR-0890) keeps its mark and its message beside an Input Message or a note**, the message saying each; data
  circled as invalid shows as that.

## Consequences

- ADR-0800's "Drawing the Board again makes the sheet's undo stack anew" holds no more for a sheet that stays; and a Board
  drawn again over new data keeps it too.
- The answer of an accepted call still lists what the user changed, so the AI learns of the user's figures at every call.
- A host that keeps Board Diffs reads those written before as before: a part without `moved` is one whose cells did not move.
  One written before this in which the user had inserted a row says nothing of it, and could be merged by address. No version that wrote
  such a part was released.
- Two formats that each change one part of a font, the user's bold and the AI's colour, are not combined: the font is one part.
