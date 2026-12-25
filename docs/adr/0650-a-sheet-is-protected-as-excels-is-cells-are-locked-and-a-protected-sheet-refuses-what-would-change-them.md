# A Sheet is protected as Excel's is: cells are Locked, and a Protected Sheet refuses what would change them

*Decided with the user on 2026-12-15, in the project thread "Add cell protection to ExSheet". The user
picked the work from the ranking of what to develop next, and chose its shape on a decision card (the
exchange was in Japanese; it is given here in English) from three: **Excel's model without a password,
with the Consumer deciding whether its user is offered Protect and Unprotect**; Excel's model with a
password; or ranges the Consumer declares, with no document data and nothing for the user. The user chose
the first, which was the one recommended. That choice is sections 1, 2, 8 and 10's frame. What a Protected
Sheet refuses, what a paste carries into one, that switching empties the undo stack, how the Cell Editor
is kept closed and said to be, and what `.xlsx` leaves out are this ADR's own,
inside that frame; the pull request states them as such.*

This amends [ADR-0046](./0046-exsheet-is-a-general-purpose-sheet-drawn-by-exgrid-as-its-consumer.md)'s
table (protecting cells leaves Later), [ADR-0071](./0071-a-sheets-cell-format-is-document-data-painted-on-white-paper.md)
(a Cell Format gains a part, and Format Cells its sixth tab),
[ADR-0048](./0048-a-sheet-document-holds-entries-and-exsheet-holds-the-one-undo-stack.md) (the Sheet
Document's version 10, and what empties the undo stack),
[ADR-0050](./0050-what-exsheet-asks-of-exgrids-core.md) (one more thing asked of the core),
[ADR-0330](./0330-exsheet-opens-and-saves-xlsx-with-a-reader-and-writer-of-its-own.md) (protection is
carried) and [ADR-0331](./0331-exsheet-holds-a-workbook-of-sheets-behind-sheet-tabs.md) (a Sheet Tab's
commands and its mark).

## Context

An application that hands its user a Sheet usually means only some of it to be typed into: the inputs of
a quotation, not its Formulas; the cells of a budget a department owns, not the headings. ExSheet had no
way to say so. ADR-0046 kept "Protecting cells" in Later with the reason "`Editable` is per column; per
cell is a core change". [ADR-0520](./0520-a-columns-editable-may-be-asked-of-the-row-and-a-write-is-judged-on-every-cell-it-covers.md)
made that change in 0.4.0: a column's Editable may ask the row. What was left to decide is what
protection is.

Excel's answer has two halves, and its users know both. Every cell carries **Locked** in its format,
set by default, which does nothing by itself. **Protect Sheet** turns it on: from then on a locked cell
takes no change, and the sheet's formats and structure take none either. Its files carry both halves.
Microsoft's own page says of it that it "isn't intended as a security feature"
([Protect a worksheet](https://support.microsoft.com/en-us/excel/protect-a-worksheet)): the password it
may ask for keeps a colleague from switching it off by accident, and nothing more.

## Decision

### 1. Locked is the sixth part of a Cell Format

A Cell Format holds a Number Format, an alignment, a Font, a Fill, Borders, and now **Locked**: `true` or
`false`, **`true` where no level records it**, as in Excel. It is recorded at the three levels the other
parts are, cell over row over column (ADR-0047), set by a `CellFormatChange` that names it, undone with
the step that set it, carried by a copy and a paste and a fill as the rest of the format is, and given to
an inserted row or column as the format of its neighbour is (ADR-0046).

Locked changes nothing while its Sheet is not protected. It is painted nowhere: a locked cell looks as an
unlocked one does, in Excel and here. A Consumer that wants its inputs to stand out gives them a Fill.

Excel's second flag of the same tab, Hidden, which keeps a Formula out of the Formula Bar, is not in it.

### 2. Protection is a state of the Sheet, recorded in the Sheet Document, and not a step

A Sheet is protected or it is not: `Sheet.isProtected`, switched by `Workbook.protect(sheet)` and
`Workbook.unprotect(sheet)`. The Sheet Document records it (`"protected": true`) with each recorded
Locked (`"locked": false`), at **version 10**; a document of an earlier version opens with every cell
Locked and no Sheet protected, which is what it was. A copy of a Sheet is protected as its original is,
with its Locked cells, as Excel's copy is; a new Sheet is not.

**Switching protection is not an operation a user undoes**, as resizing the Workbook is not (ADR-0460).
It returns no step, and **ExSheet empties its undo stack when it happens**. A step made before the switch
could otherwise put back an Entry in a cell that is now Locked, and an undo of the switch itself would
take off a protection the application put on. Emptying the stack is the answer ADR-0048 already gives
when a document is opened, and ADR-0460 when a smaller size is taken. A Consumer of the engine alone that
keeps steps drops them the same way; the engine does not judge a step it handed out earlier.

It is refused while an edit is open (`EditIsOpen`), as every command that changes the Sheet is.

### 3. A Protected Sheet refuses a write that covers a Locked cell, whole

Typing, a paste, a fill by the Fill Handle or by Ctrl+D and Ctrl+R, a Ctrl+Enter fill, Delete, a Replace
and a Replace All **are refused whole when their target covers even one Locked cell**. Nothing is
written, the refusal is `CellLocked`, and its words name the first such cell in reading order, range by
range, and the Sheet.

It is ADR-0035's and ADR-0520's rule at the Sheet's grain, for their reasons: a paste applied to the
cells that take it writes fewer cells than the user selected and says nowhere which were dropped.

- **The target is what the gesture covers, not what it would change.** Delete over a range holding an
  empty Locked cell is refused, although clearing an empty cell changes nothing. The same Selection then
  gets the same answer whatever its cells hold. The engine takes Delete as an operation of its own for
  this, `SheetEdit.Clear(ranges)`, where before ExSheet named only the cells that held an Entry.
- **The engine is the judge.** Every `SheetEdit` is checked by the Sheet it is done on, so the refusal is
  the same from the keyboard, from the Sheet Toolbar, from `do`, and from a Consumer's code. A Consumer
  that writes into a Locked cell of a Protected Sheet takes the protection off first, as a macro does in
  Excel.
- **A whole column or a whole row is judged without walking it.** A million cells are not asked one by
  one: the levels are read. A row with no Locked record of its own, and no cell that has one, is locked
  where its columns are, so every such row is judged once.

### 4. A Protected Sheet refuses every change to a format, a width, and its rows and columns

A Cell Format set by any command (Format Cells, the Sheet Toolbar, a formatting key), a column's width,
and rows or columns inserted or deleted are refused as `SheetProtected`, whatever cells they name. These
are the boxes Excel's Protect Sheet leaves unticked by default, and the first version has no list of
allowances (see "Not in it"). *(2026-12-24: a row's height too, by [ADR-0873](./0873-a-sheets-rows-have-their-own-height-and-a-cells-text-is-placed-in-it.md): the Row Headings offer no drag and no Row height… there. An automatic row still
grows with the text an unlocked cell takes, since nothing is recorded; and a text typed with a line break is written without turning wrapping on.)*

- **Locked cannot be changed while the Sheet is protected**, since it is part of the format. A Protected
  Sheet's Locked cells are the same cells from the moment it was protected until it is unprotected.
- **An entry keeps the format typing gives it.** `10%` typed into an unlocked cell is a percentage there,
  as on any Sheet: that is what the entry is, not a formatting command.
- **An entry does not widen its column** on a Protected Sheet. Automatic widening records a width
  (ADR-0046), and a width is refused. A number that does not fit shows `####`, which is the grid's honest
  answer (ADR-0016), and General still fits its digits to the width.
- **A paste or a fill into unlocked cells carries the Entries and the Cell Formats it always carries,
  except Locked: each cell it lands on keeps its own.** A paste is the user's own write into cells they
  may write, so it lands as a paste does. But a cell copied from a Locked heading and pasted into an input
  would otherwise close the input behind its user, who could not open it again.

### 5. What a Protected Sheet does not refuse

- **Selecting, copying and finding.** Excel's two default allowances are selecting locked and unlocked
  cells.
- **Recalculation, a spilled array, and a Linked Table's data.** None is a write: a Value is not an Entry
  (ADR-0047), and a table's rows are not a command (ADR-0049).
- **A change on another Sheet that rewrites a Reference here.** Rows inserted on `Sheet2` move what
  `=Sheet2!A5` in a Locked cell of a Protected `Sheet1` names; the Formula follows, as it does in Excel.
- **Renaming, moving, copying and deleting the Sheet.** In Excel these belong to Protect Workbook, a
  separate switch over the workbook's structure, which is not in it. An application that does not want
  its user to delete a Sheet has what it had before: `showSheetTabs: false` draws no Sheet Tabs, and so
  no menu of theirs.

### 6. The Cell Editor does not open on a Locked cell, and the Sheet says why

On a Protected Sheet, a column's Editable asks the row (ADR-0520), and the row answers for its cell. So a
printable key, F2, Backspace and a double click open nothing on a Locked cell; the Keyboard Field is
read-only over it, which keeps an IME off (ADR-0080); the Formula Bar is read-only while the Focus is on
it; and a paste, a fill or a Delete is refused by the grid, which judges every cell the write covers
(ADR-0520 section 3), before the engine is asked. The engine's check stands under all of it.

- **A refusal of the grid's is said in the Sheet's words.** The grid's reasons are `targetCellNotEditable`,
  and `tooLarge` or `targetRowsUnavailable` where the target is past what it will read to judge. On a
  Protected Sheet ExSheet words each as the engine would: the first Locked cell of the Selection and the
  Sheet, read from the levels (section 3), or, where the Selection holds none and the target reached past
  it, that the write covers locked cells.
- **A column takes no width from its edge.** A Protected Sheet's columns are declared without the handler
  a width is reported to, so the header offers no grip, rather than a drag that is refused when it ends.

- **Only a column that holds a Locked cell asks.** A column unlocked whole, at its own level, with no
  Locked row or cell across it, is declared Editable outright, so a write down the whole of an input
  column asks the source for no rows (ADR-0520 section 4) and meets no cap. A Sheet that is not protected
  declares every column Editable, as before.
- **Excel says why, and so does ExSheet.** ADR-0520 has the grid say nothing when a cell does not open:
  it looks as a display-only cell looks. On a Sheet the user sees no reason for it, since Locked is not
  painted. Excel raises an alert at the first key. ExSheet says it in its notice, naming the cell and the
  Sheet. For that the core tells its Consumer (section 7).

### 7. What this asks of the core: the grid tells its Consumer that an edit was asked for where the row answers no

`onEditNotOpened(cell)`, and `OnEditNotOpened` on Blazor's ExGrid. It is raised when a key, typed text or
a double click would have opened the Cell Editor on a cell whose column is Editable and whose row answers
no (ADR-0520). It is raised where the grid decides, in its place in the Input Order, so a key held behind
a Pending Commit is judged, and told, against the cell it finally lands on (the spine's sixth rule). The
grid still opens nothing, paints nothing and says nothing: a plain ExGrid Consumer that does not listen
sees no change, which is what ADR-0050 asks of every item. It becomes ADR-0050's item 15.

Rejected: **a refusal of the grid's own**, worded by the built-in Chrome (ADR-0203). Every stray key on
such a cell of a plain grid would then be announced, which is a change of behaviour ADR-0520 decided
against, for a need only ExSheet has. Rejected: **ExSheet listening for the keys itself.** It would judge
a key against the Focus when it was pressed, and the grid may take the key later against another cell.

### 8. The application always may protect, and its user where the application says so

- **`protectSheet` and `unprotectSheet` on the Sheet's handle** switch protection for the Sheet named, or
  with no name for the only Sheet of the Workbook; with several Sheets a call that names none is refused,
  as every command is (ADR-0331 section 6). `onWorkbookChanged` hears the document.
- **`allowSheetProtection`, off unless `true`**, offers the user Protect Sheet and Unprotect Sheet in a
  Sheet Tab's menu, where Excel has them. It is off by default because of what the feature is for: an
  application hands over a protected document so that its user cannot change those cells, and a menu that
  took the protection off in two presses would make that depend on remembering a switch.
- **There is no password.** Excel's is a 16-bit hash, or a salted one in newer files, and Microsoft says
  it is not security. Here the document is the application's (ADR-0048): what keeps a user from
  unprotecting a Sheet is that the application does not offer it. A password would add a dialog to four
  Chromes to guard something the application already decides.

### 9. What shows it

- **A protected Sheet's tab carries a lock mark**, and its accessible name says "protected". The mark is
  on the tab the Sheet keeps, not its face (ADR-0390), so every Chrome shows it.
- **Format Cells has its sixth tab, Protection**, with one checkbox, Locked, and a line that says Locked
  does nothing until the Sheet is protected. The checkbox shows the Selection's Locked, **mixed where it
  differs across the Selection**, as Excel's box is and as the dialog's Font style, Fill and edges show
  what differs (ADR-0071); OK sets Locked on the whole Selection only where the user set the box. ADR-0071 left the
  tab out; its note of the same day as this ADR puts it in. **A Chrome that draws Format Cells draws the
  sixth tab and its panel**: the Blazor bridge refuses a dialog without them, as it refuses one without
  any other tab.
- **On a Protected Sheet, Format Cells does not open**, and Ctrl+1, the Sheet Toolbar's commands and the
  formatting keys change nothing; the notice says the Sheet is protected.

### 10. `.xlsx` carries both halves

- **Read:** a cell format's `<protection locked="0"/>`, at cell, row and column level as the other parts
  are, and `<sheetProtection sheet="1">`, which protects the Sheet.
- **Written:** the same two.
- **Not carried, and said in the Open Report** (ADR-0330), each once per Sheet: a password or its hash,
  so the Sheet opens protected and saves protected without one; settings that differ from Excel's
  defaults (formatting cells or inserting rows allowed, selecting locked cells not), so the Sheet opens
  under sections 3 to 5 and not under the file's list; ranges users may edit, which open Locked where
  their cells are; and `hidden` on a cell's protection, whose Formula opens shown.
- **Not read, and not said:** Protect Workbook (`<workbookProtection>`). It refuses renaming, moving and
  deleting sheets, which section 5 does not refuse, and it is not in the Open Report's list today. A
  workbook that carried it opens without it and saves without it. This is a gap this ADR leaves, named
  here so that it is not taken for a decision that the report is complete.

### 11. Blazor's ExSheet

Nothing per cell crosses to .NET. Protection is the Script Core's ExSheet's, which Blazor adapts
(ADR-0370): the parameter `AllowSheetProtection`, and `ProtectSheetAsync` and `UnprotectSheetAsync`. The
C# engine holds the same two halves and refuses the same writes, by the same shared cases, so a document
is read, written and judged alike in both.

## Not in it

- **Allowances.** Excel's Protect Sheet dialog ticks what users may still do: format cells, insert rows,
  sort. Here a Protected Sheet allows what section 5 lists and nothing else.
- **A password**, section 8.
- **Protect Workbook**, section 5.
- **Hidden**, section 1.
- **Tab and Enter stepping over Locked cells.** Excel's Tab moves between the unlocked cells of a
  protected sheet. Here they move as on any Sheet; where a cycle stops is the core's (ADR-0012).
- **Ranges users may edit**, Excel's Allow Edit Ranges.

## Rejected

- **Ranges the Consumer declares, held outside the document.** It would be a second, different thing
  called protection beside the one Excel's files carry, and a workbook built in Excel with locked cells
  would open with every cell writable.
- **Applying a write to the cells that take it.** Rejected by ADR-0035 and ADR-0520, and here for the
  same reason.
- **Judging a write by the cells it would change.** Section 3: the answer would depend on what the
  cells hold.
- **A paste that carries Locked into a Protected Sheet.** Section 4.
- **Protection as a step on the undo stack.** Section 2.
- **Painting a Locked cell differently.** Excel does not, and on a Sheet where every cell is Locked by
  default it would paint the whole Sheet.

## What was not asked of Excel

Microsoft's page documents the two halves, the default allowances, and that a password is optional and
not security. The rest of sections 2 to 4 is ExSheet's own rule, decided here and not read from Excel:
that protecting empties the undo stack, that Delete is judged on what it covers, that an entry does not
widen its column, and what a paste carries. No corpus case claims Excel's answer for them. A Windows run
may ask; an answer that differs is then a recorded difference or a change to this ADR.

## Consequences

- `CellFormat` and `CellFormatChange` gain `locked`, `Sheet` gains `isProtected`, `getLocked` and
  `firstLockedIn`, `Workbook` gains `protect` and `unprotect`, `SheetEdit` gains `clear`, and
  `SheetRefusalReason` gains `cellLocked` and `sheetProtected`, in both languages. A `SheetRefusal` for a
  Locked cell carries the cell.
- The Sheet Document is at version 10.
- `@ex-grid/core`'s options gain `onEditNotOpened`, and Blazor's ExGrid `OnEditNotOpened`.
- ExSheet's options gain `allowSheetProtection`, its handle `protectSheet` and `unprotectSheet`, its
  Sheet Tab commands `protect` and `unprotect`, and Format Cells' tabs `protection`.
- The glossary gains **Locked** and **Protected Sheet**. Editable's list of words to avoid still holds
  for Editable: "locked" and "protected" now name these two things and nothing else.
- A `SheetRefusal` that crosses to Blazor's ExSheet carries the cell too, and `AllowSheetProtection`,
  `ProtectSheetAsync` and `UnprotectSheetAsync` are its surface.
- The Definition of Done gains SH-70 to SH-82 and ED-43.
