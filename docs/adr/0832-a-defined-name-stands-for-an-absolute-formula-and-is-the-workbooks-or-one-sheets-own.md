# A Defined Name stands for an absolute Formula, and is the Workbook's or one Sheet's own

*Decided on 2026-12-24, in the project thread that builds items 1 to 5 of the gap analysis, "ExSheet opens a practical
Excel file", which the user asked to have built. What was chosen inside that is this ADR's, and is open to them.*

## Context

ADR-0047's grammar read a name that nothing binds as `#NAME?`, and ADR-0330 section 4 refused a whole file for one Formula
that reads a defined name, since the Value shown would not be Excel's. Names are how a budget or a pricing workbook says
`=E7*(1+TaxRate)`, so such workbooks did not open at all.

## Decision

### 1. What a name is

- **A Defined Name stands for a Formula**: a Reference, a constant (`=0.08`) or any other, names in it included.
- **It is the Workbook's, or one Sheet's own.** A Formula reads its own Sheet's before the Workbook's. `Rates!Fee` reads
  Rates's own, else the Workbook's. What a Workbook's name stands for reads the Workbook's names alone.
- **Excel's rules for a name**: a letter of any script, `_` or `\`, then letters, ASCII digits, `_`, `.`, `\` and `?`, at
  most 255 characters, nothing that reads as a Reference in A1 or R1C1 notation, not `TRUE` or `FALSE`, and nothing that
  begins with `_xlnm.`, which are Excel's own. Two names of one scope differ in more than case.
- **Every Reference in it is absolute and names its Sheet.** Defined on Rates, `=$B$1` is held as `=Rates!$B$1`. **A
  relative Reference is refused by name**: in Excel it names another cell in each cell that reads the name, and moves with
  whichever cell was the Focus as it was defined, which nobody sees. *(Rejected: reading it as absolute, which is quietly
  another Value; and carrying Excel's meaning, which needs the anchor cell a file does not hold.)*
- **A name that would stand for itself, however far round, is refused**, in the definition that closes the round.
- **A name and a Linked Table never have the same name.** Whichever comes second is refused.

### 2. How a Formula reads one

- **The name's Formula is read in its place, once per Formula that reads it**, as a `LET` binds a name (ADR-0181). A
  change to a cell it reads recalculates its readers, and defining, changing or deleting a name recalculates the Formulas
  that read it. Nothing a name stands for is computed until a Formula reads it.
- *One difference from Excel follows*: `=Draw-Draw`, where `Draw` is `=RAND()`, is 0 here, as a `LET`'s is, and Excel may
  draw twice.
- **An undefined name stays `#NAME?`**, and turns to its Value as the name is defined.
- **A name typed is rewritten in the case it is defined in**, as a function's is (ADR-0047).
- **A name that stands for a `LAMBDA` is called as a function** (`=WithTax(B2)`; ADR-0845), and handed to `MAP` and its kin
  by its name. A `LET`'s name of the same spelling is read before it, and a function ExSheet declares before both. **Called,
  a Defined Name is read before a Custom Function of the same name** (ADR-0843), because the workbook's author sees and
  edits the name, and the application declares its functions unseen. A call through a Sheet (`Rates!WithTax(B2)`) is not
  read yet, and a `LAMBDA` that calls its own name is refused, as any name that stands for itself is.
- **The Formula of a Conditional Format or a Data Validation reads names as a cell's does** (ADR-0770, ADR-0773): a list
  from a named range, a limit by name, a rule that calls a named `LAMBDA`. Such a rule is judged again when the name
  changes. *(ADR-0773 lets a rule whose limit is a blank cell pass everything. A name for one blank cell is read so too.
  Microsoft's pages also speak of a named source range that holds a blank; what Excel does there was not confirmed, and a
  list from a named range is judged as one from the range itself.)*
- **The intersection of two named ranges (`Revenue March`) is not read yet**; ADR-0834 is where it is decided.

### 3. How a name is changed, and how it follows the Sheet

- **`SheetEdit.defineName(name, refersTo, ofSheet)` and `deleteName(name, ofSheet)`** are edits as any other: one undo step,
  refused by name (`nameCannotBeDefined`, `nameNotDefined`), and journalled.
- **What a name stands for is rewritten as a Formula's References are**: rows or columns inserted or deleted, a Sheet
  renamed, moved or deleted. A place deleted leaves `=#REF!`.
- **Copying a Sheet copies its own names, and gives the copy names of its own for the Workbook's that stand for its
  cells**, as Excel does, so the copy reads its own cells. Deleting a Sheet deletes its own names.

### 4. In the Sheet

- **The Name Box takes a name** (ADR-0051), as Excel's does. A defined one goes to its cells, on another Sheet too; one
  that stands for no cells is said. **A new one is defined for the Selection**, the Workbook's, and one of several ranges is
  refused and said, since ExSheet reads no union yet. *(2026-12-24: it does, [ADR-0834](./0834-a-formula-reads-excels-array-constants-reference-operators-and-at-and-a-files-older-formula-is-given-its-at.md).)*
- **While exactly a name's cells are selected, the Name Box shows the name.** ExGrid hands `nameBoxLabel` the Selection's
  range beside the Focus for it.
- **Completion lists the names a Formula on the Sheet reads unqualified**, with the functions and the Linked Tables.
- **There is no Name Manager dialog, and no list under the Name Box, yet.** Changing what a name stands for and deleting
  one are a Consumer's commands until then.

### 5. A hidden name

Excel's files hold names marked hidden, which its Name Manager does not list. Formulas read them, so they are carried, stay
hidden through a file and a document, and are offered nowhere. Defining one again shows it.

### 6. What records them

- **Sheet Document version 19 and the Workbook Document hold `names`**: each its `name`, its `sheet` where it is one
  Sheet's own, what it `refersTo`, and `hidden` where it is. A Sheet Document holds the Workbook's names and its Sheet's
  own.
- **An `.xlsx` carries them both ways** (ADR-0330 sections 4 and 6). A name the engine does not hold is left out and listed
  in the Open Report with why: it stands for another workbook, an Excel Table, a relative Reference, itself, a name left
  out, or text the engine cannot read. **A Formula that reads or calls one left out refuses the file**, naming the reason, and a rule
  that does is left out and said, as ADR-0770 section 6 says of any it cannot read.
  *(The same day: such a Formula's cell opens marked, [ADR-0835](./0835-a-cell-of-a-file-that-cannot-be-read-is-marked-and-shows-what-the-file-saved.md).)*
  A name whose Formula a file cannot hold refuses the save, as a cell's does. A `LAMBDA` a name holds is carried, and the
  Formulas that call it.

## Consequences

`Entry.unboundNames` no longer means `#NAME?`: a Workbook may define them. A Formula that read `#NAME?` for a name nothing
defined changes as somebody defines it, which is Excel's answer too. An earlier ExSheet refuses a version 19 document by
name.
