# A cell of a file that cannot be read is marked, and shows what the file saved

*Decided on 2026-12-24, in the project thread that builds items 1 to 5 of the gap analysis, "ExSheet opens a practical
Excel file", which the user asked to have built. Item 5 is "mark only the cells that cannot be read, and open the rest".
What was chosen inside that is this ADR's, and is open to them. It replaces ADR-0330 section 4's "refused by name, and
nothing opens" for Formulas and Number Formats.*

## Context

ADR-0330 refused a whole `.xlsx` for one Formula or one Number Format ExSheet could not read. ADR-0830 to ADR-0834 and
ADR-0836 read far more of them, but not all: a Formula that reads another workbook never will be, and one such cell
among a hundred thousand kept a user out of the file.

What the refusal protected stands: a Value ExSheet did not compute must never pass for one it did, and a number shown in
another format must never look as if it were in its own. The first principle allows either a refusal or something
plainly marked. The file itself holds what is needed for the second: beside every Formula, the Value Excel last
computed.

## Decision

### 1. An Unread Cell

A cell whose Formula ExSheet does not compute opens as an **Unread Cell**. It holds the Formula exactly as the file
spells it, prefixes and `[1]` included, why it is not computed, and the Value the file saved, which it shows. The
reasons are: a text the engine cannot read; a defined name that is not carried; another workbook; an Excel Table that is
not carried; an array formula ExSheet's spilling Formula would answer otherwise; a What-If data table.

- **Its Value never follows a change.** A Formula that reads one is computed from the saved Value, and is **marked
  too**, directly or through others, across Sheets. So a total that stands on a stale rate says so.
- **Typed over, it is an ordinary cell**, and every mark it gave is gone; undo brings both back. Its own text committed
  as it was leaves it as it is. Any other text ExSheet cannot read is refused in the editor as ever: a user cannot enter
  an Unread Cell, only a file can.
- `Sheet.unreadMark(address)` answers what a cell is marked for, to a Consumer as to ExSheet.
- *(Rejected: a mark on the Unread Cell alone. The figure a reader takes from a Sheet is usually a total some cells
  away.)*
- *(Rejected: the cells a Formula reads followed as far as they can be, and the Value marked only once one of them
  changes. What it reads is what ExSheet could not read.)*

### 2. Where the file saved none, or an Error Value

A file need not save a Value. Such a cell shows the `#VALUE!` of a Refused Formula, which no Formula catches, and what
reads it is refused. A saved Error Value is that Error Value, and a Formula may catch it, as in Excel.

### 3. Arrays, shared Formulas and data tables

An array formula's saved Values fill its cells as a Spill Range, each marked with the Anchor's reason. A shared
Formula's cells each keep their own saved Value and their own text, moved as Excel moves it. A data table's cells show
what it filled them with.

### 4. Moving one

- **Rows and columns inserted or deleted, and a Sheet or table renamed rewrite the References in its text**, found in
  the text word by word: what stands in quotation marks, another workbook's References, a table's columns, function
  names and longer words are not touched. Its Value stays, as Excel's would.
- **A copy, a paste or a fill of one moves its relative References and has no Value** (section 2): the file saved it for
  the first cell alone. Pasted where it stood, it keeps it.
- **A sort that would move one is refused** (`sortMovesUnread`), naming the cell.

### 5. A Number Format that is not read

The cell keeps the format's code. Its number is shown in General and the cell is marked; text and booleans are not,
since General shows them as they are. It is General to nothing else: typing a date over it does not replace the format.
A built-in format's number the file gives no code for is kept as `Number Format 44`. Each is one line of the Open
Report.

### 6. The document

Sheet Document version 19, not published yet, records `unread` beside a cell's `formula` (its `reason`, how the file
`entered` it, its saved `values`) and `unreadFormat` in place of `format`, at cell, row and column level. This is the
one place a document holds a Value ExSheet did not take from a constant: nothing can compute it again (ADR-0048).

### 7. Opening and saving

- **Opening marks by default**, and the Open Report lists each Unread Cell. A Consumer asks for ADR-0330's refusal with
  `unreadCells: 'refuse'` (C#: `XlsxOpenOptions.UnreadCells`, `XlsxUnreadCells.Refuse`).
- **Still refused**: a file that is not a plain `.xlsx`, one past the read's limits, and a constant that is no Value a
  cell holds, since no saved Value stands beside that.
- **Saving writes an Unread Cell's Formula as the file spelled it**, entered as it was, with its Value, where the new
  file holds what it reads. **Where it does not, the save is refused**, naming the cell: another workbook (ExSheet does
  not carry the link), a name or a table the Workbook does not have, a data table, an array whose cells something now
  blocks. With `unreadFormulas: 'values'` (C#: `XlsxUnreadFormulas.Values`) the Value it shows is written in its place.
  That loses the Formula for good, so it is asked for and never assumed.

### 8. What is shown

ExGrid already has a word for each mark, so nothing new is painted (ADR-0006). An Unread Cell and a cell computed from
one wear the Cell State **Stale**: a Value that does not follow the present one. A Number Format not read wears
**Missing**: the Value is right and what would show it is not there. The cell the Focus or the pointer rests on says
why, as a description and not as an error (ADR-0034), in ExSheet's English or Japanese or the Consumer's words.

- **Stale takes the place of the cell's own Font colour and italic**, as it does everywhere in ExGrid; its Fill and
  Borders stay.
- **A Workbook that has held nothing unread is given neither**, so its grid waits for no message as the Focus moves.
- *(Rejected: Excel's green corner triangle. In Excel it means a likely mistake of the user's, and here the user made
  none.)*

## Consequences

- A file that was refused now opens. A Consumer who relied on the refusal asks for it (section 7).
- A save can now be refused for what a file brought in. The refusal names the cell and the option.
- A file with a link to another workbook cannot be saved with the link. Carrying the link itself (`externalLinks`) would
  let it, and is left to its own decision.
- Not opened in an installed Excel as this is written. The layout of a data table and of a link follows ECMA-376 and
  what LibreOffice reads and writes.
