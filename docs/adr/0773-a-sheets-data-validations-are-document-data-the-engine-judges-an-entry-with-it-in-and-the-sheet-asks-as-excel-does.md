# A Sheet's Data Validations are document data; the engine judges an entry with it in, and the Sheet asks as Excel does

*Decided on 2026-12-24 in the thread that has Akira's choice of conditional formatting, then data validation, then notes
and comments. The frame, every kind Excel has, is the answer Akira gave for conditional formatting ("all six kinds"), read
for data validation and said to Akira in the thread. Everything below it is this ADR's own, and each Question to Excel is
asked as ADR-0208 rules.*

## Context

ADR-0330 drops data validation on opening an `.xlsx` and says so in the Open Report, and a Workbook saved again loses it: an
order sheet whose status column took only *open*, *held* and *closed* takes anything. Excel holds, for a cell, what may be
typed into it, a message shown while the cell is selected, and what to do about an entry that breaks the rule: stop it, warn
and ask, or only inform. A list of allowed values also puts a drop-down beside the selected cell.

ExGrid already asks a Consumer to judge a commit (the Edit Verdict, ADR-0034), waits for a verdict answered later
(ADR-0380), shows a message for the cell the Focus stands on (`cellMessage`), and opens a popover under a cell from a button
in it (ADR-0734). [ADR-0774](./0774-a-cell-button-may-stand-beside-the-focus-alone-and-a-verdict-may-end-the-edit.md) adds
the two things that were missing.

## Decision

### 1. A Data Validation is a rule of the Sheet, in the Sheet Document and in `.xlsx`

A Sheet holds **Data Validations** (`CONTEXT.md`). Each is the ranges it applies to, what it allows, and what it says. **A
cell has at most one**: setting one over a range takes those cells from the validation they had. It is document data:
recorded in the Sheet Document (the version reserved in `docs/agents/numbering.md`), copied with its Sheet, and carried by
`.xlsx` both ways.

What it allows, in Excel's words for them:

| Kind | Allows |
|---|---|
| `any` | any value: for its Input Message alone |
| `whole`, `decimal`, `date`, `time` | a number, a whole one for `whole`, compared with one operand or two |
| `textLength` | what `LEN` answers for the cell, compared the same way |
| `list` | one of the items written in it, or one of the values its source names |
| `custom` | what makes a Formula answer TRUE, or a number other than 0 |

The comparisons are Conditional Formatting's eight (ADR-0770). An operand, a source and a `custom` rule are Formulas in
invariant syntax, their relative References written for the top-left corner of the ranges taken together, as a Conditional
Format's are. A list written out is a list of texts: none empty, none holding a comma, at most 255 characters together,
which is what a file can hold.

Beside it stand Excel's settings, with Excel's defaults: whether a blank is ignored (yes), whether a list shows its
drop-down (yes), an **Input Message** (a title of up to 32 characters, a text of up to 255) and whether it is shown (yes),
and an **Error Alert** (its style, a title of up to 32 characters, a text of up to 224) and whether it is raised (yes).

### 2. An entry is judged as the Sheet would stand with it in

`judgeEntry(sheet, address, typed)` (C#'s `JudgeEntry`) answers the Data Validation an entry would break, or none, and
changes nothing. The entry is put in, everything that reads it is computed, the rule is judged there, and the Workbook is
put back as it was: the same Values, the same draws, the same moment of `NOW`, nothing on the undo stack, nothing reported.
So `=SUM($B$2:$B$10)<=100`, and `=$B$11<=100` where `B11` holds that sum, both see the entry they are asked about. Judging
against the Sheet as it was before would let through the very entry that breaks the total.

- A rule with operands is judged by a Formula the engine writes for it, as a Conditional Format's condition is, so that
  "at most" means one thing in the product. An operand is read as a number (`(B1)+0`): one that is text or an Error Value
  lets no entry in, rather than comparing as text does, above every number.
- **A blank.** With blanks ignored, a blank entry breaks nothing, and neither does any entry where an operand is a Reference
  to a blank cell, which is Microsoft's description of `IgnoreBlank`. Without, a blank is judged as any entry is: it is not a
  number and not in a list.
- **A list.** An item written in the rule is matched as its text would be read if typed, a text with regard to case; a value
  of the source is matched as `=` compares, without. A blank cell of the source is not a value of it. A source is any Formula
  that answers cells or values: a range of any shape, a spill, `OFFSET`, `INDIRECT`.
- **A Formula entered** is judged by its Value.
- A rule that cannot be judged yet, because it or the entry waits for data, breaks nothing: a feed that is down does not
  stop the typing. A rule the engine refuses to compute, or that meets a cycle, is the same.
- A rule's Formula may read another Sheet. It may not read a Linked Table or a Sheet Table by name, as a Conditional Format's may not; a Defined Name may stand for
  one's column (ADR-0833).
- A rule's Formula calls the application's Custom Functions
  ([ADR-0843](0843-an-application-declares-functions-of-its-own-which-a-formula-calls-as-it-calls-excels.md)), as a check digit asks:
  `=DESK.ISIN(B2)`. One that throws or waits for its data lets the entry in, and what it threw is told with the cell judged. While
  an entry is only tried, a volatile one is called again only where the entry reaches it, so its answer does not move in a cell
  the Sheet was told nothing of.

Only typing is judged: a commit in the Cell Editor or the Formula Bar, and Ctrl+Enter, by the validation of the cell the
editor stands on (ADR-0034's fill carve-out). A paste, a fill, Delete, Replace, undo and a Consumer's own `SheetEdit` are not,
as Excel's documentation says of its own. Neither is a Value a recalculation changes. What such a change left behind is what
section 5's marks are for.

### 3. What the Sheet does with an entry that breaks its rule

- **Stop**: the editor holds the text, with the alert's title and text at it (ADR-0034's Reject, which ADR-0034 calls
  Excel's Stop style). Enter asks again, Escape leaves the cell as it was.
- **Warning**: the Sheet asks, in Excel's words, whether to go on: **Yes** enters it, **No** goes back to the text, and
  **Cancel** leaves the cell as it was. No holds the keyboard first.
- **Information**: **OK** enters it, and holds the keyboard first; **Cancel** leaves the cell as it was.

The question stands over the Sheet, in the Sheet's own frame, as an `alertdialog`. The commit is pending behind it (ADR-0380),
so the gesture that made it goes on once it is answered: after Yes, Enter moves down and a press on another cell selects it.
The keyboard is on the question's button before the handler of the committing key returns, so at any typing speed the next
key answers the question and never lands in the Sheet. Its keys are the question's own, though everything else typed or
pressed waits: it is an Input Root of its own (ADR-0240). Escape is Cancel, and each button's first letter presses it.

An alert with no text says Excel's default sentence, with no title says the product's name for the thing, and a validation
whose alert is not raised lets everything in.

### 4. The Input Message and the drop-down

The Input Message is shown as the grid shows a message for a cell (ADR-0034): below the cell, once the Focus has stood on it
for the same short while, until the Focus moves. A pointer resting on a cell that is not the Focus shows none, as Excel shows it
only for the selected cell. It follows the grid's rule for a cell's message in what takes it away, where Excel's stays: an edit
opened, the pointer resting on another cell, the pointer leaving the Sheet. A list opened under the cell hides it until the list closes
(ADR-0774).

A cell whose validation is a list with its drop-down carries a Cell Button (ADR-0734) drawn beside the cell while the Focus
is on it (ADR-0774), as Excel's stands; Alt+↓ opens it. The list holds the items in their order, or the source's values as
the source shows them, the one the cell holds chosen. Choosing one enters it: an item as if typed, a source's value as the
value it is, with the source's Number Format where the cell has none of its own. It is one step, and it is not judged, being
allowed by what it is. On a header cell of an AutoFilter the button is the AutoFilter's. Arrow keys, Home, End and Page Up and
Down move through the list, and a letter goes to the next line that begins with it; however long it is, only the lines in view are
drawn. A value the source has let go of while the list stood open is not entered, and the notice says so; so does it when the
source holds nothing, in place of an empty list.

### 5. Circle Invalid Data marks what breaks its rule now

Excel's command draws red ellipses round the invalid values there are at that moment, up to 255 of them, and takes them away
one by one. Here it is a state of the component, on or off for the Sheet, never recorded: while it is on, a painted cell
whose Value breaks its validation wears the grid's Error state (ADR-0006), with the Error Alert's words as its message
(ADR-0034), judged by the Values as they stand. It follows every edit and recalculation, holds for every cell however many,
and says what is wrong as well as where. A blank cell is marked only where blanks are not ignored.

### 6. A change to the validations is a step; an edit carries them as Excel does

Setting the validation of a range, clearing a range's or the Sheet's, and replacing the whole list are Sheet Edits, one step
each. A Protected Sheet refuses them. Rows and columns inserted and deleted, a Sheet renamed, copied or deleted, a paste
inside ExSheet and a fill treat them exactly as they treat a Conditional Format judged on each cell (ADR-0770 section 4): the
cells written take the validation, or the lack of one, of the cells they come from. Delete, an entry, a paste from another
program and a sort leave them where they are. Validations that allow and say the same are one, over all their cells.

### 7. The Data Validation item and dialog

The Sheet Toolbar gains `dataValidation` (C#'s `DataValidationItem`), placed by a Consumer as `conditionalFormat` is and not in
the default row. Its list is Excel's: Data Validation…, Circle Invalid Data, Clear Validation Circles.

The dialog is Excel's, on three tabs: **Settings** (Allow, Data, the operands or the source, Ignore blank, In-cell dropdown),
**Input Message** and **Error Alert**, with **Apply these changes to all other cells with the same settings**, **Clear All**, OK
and Cancel. It opens on the validation of the Focus's cell; where the Selection holds others, or cells with none, it says
that OK gives them all these settings, where Excel asks before it opens. Operands and sources are typed as into a cell, as
the rule dialog's are (ADR-0770 section 5). It is drawn by the Script Core inside the grid's popover, under every Chrome.

### 8. `.xlsx`

The file layer reads and writes `<dataValidations>`, those of the worksheet's extension list included; a rule that reads
another Sheet is written in the extension list, where Excel writes it. A list written out is the quoted, comma-separated text
Excel writes, and is read with the spaces round each item and an empty item left out. The file's `showDropDown` is the reverse
of its name: true hides the drop-down. In a workbook that counts its dates from 1904, a day an operand names by its number is
moved to the same day on 1900's, as a cell's date is (ADR-0330 section 4).

**No data validation refuses a file**, for ADR-0770 section 6's reason: it changes no Value. One ExSheet has no place for is
left out and said in the Open Report as `dataValidation`, its `detail` naming what: `formula`, a rule whose Formula ExSheet cannot
read, or that reads another workbook, an Excel Table, a defined name that is not carried (ADR-0832; any defined name, until 2026-12-25) or a function ExSheet does not have; `rule`, any other
rule it cannot hold, as a list with an item that holds a comma, which Excel writes in a form of its own; `message`, a title or a text longer than Excel's limit, the rule carried without it; `imeMode`, the
Japanese and Korean editions' input-method setting, the rule carried without it, because no browser lets a page set the input
method. A rule that allows any value and says nothing is what a cell with none has: it is not read, and nothing is said. Of
two rules over one cell, which Excel never writes, the first stands.

Saving refuses, by name and with the rule's corner, a rule whose Formula a file cannot carry, as it does a Conditional
Format's, and one whose message or list holds half of a surrogate pair.

## Questions to Excel (ADR-0208)

- Whether a rule is judged with the cells that read the entry already recalculated.
- Whether a `custom` rule that names a blank cell lets everything in while blanks are ignored: Microsoft's description of
  `IgnoreBlank` names only the two operands.
- Whether an item written in the rule is matched with regard to case, and a source's value without.
- What an operand that is text, or an Error Value, lets in.
- Whether Circle Invalid Data circles a blank cell whose rule does not ignore blanks.
- What number format a value chosen from a source gives a General cell.
- Whether Excel opens a rule whose Formula is longer than the 255 characters its dialog takes, which ExSheet writes as it is.

## Rejected

- **Judging against the Sheet before the entry**, with the entry's Value alone put in the rule: cheap, and wrong for a rule
  that reads a total of the column it guards.
- **Judging every write.** A paste of a thousand cells that stops at the third is neither done nor refused; Excel judges
  none, and the marks of section 5 show what came in.
- **A Reject that a second Enter gets past**, for a Warning: at typing speed the second Enter is an accident.
- **The question in the grid's popover**: the grid refuses one while an edit is open, and the edit is what is asked about.
- **Excel's ellipses, frozen at the moment of the command**: marks that stay on a value put right by a recalculation, or miss
  one put wrong, are quietly wrong.
- **Refusing entries while a rule waits for data**: the Sheet would stop taking input whenever a feed does.

## Consequences

- The Sheet Document moves to its next version; `.xlsx` gains data validation both ways, and ADR-0330 section 4's "Not
  carried" loses it.
- A commit in a cell with a rule that reads other cells is computed twice more, once in and once out, before it is made.
