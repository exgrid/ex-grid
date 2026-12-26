# A workbook with macros opens without them, and says so

*Decided on 2026-12-26, in the project thread that builds items 6, 7 and 3 of the data formats the user chose to have built
("all ten", 2026-12-26). Item 6 is "`.xlsm` opened without its macros, and said so". That ExSheet runs no macro and no VBA
is the user's standing decision (2026-12-24). What is chosen inside that is this ADR's, and is open to them. It replaces
[ADR-0330](./0330-exsheet-opens-and-saves-xlsx-with-a-reader-and-writer-of-its-own.md) section 4's refusal of `.xlsm`.*

## Context

ADR-0330 refused an `.xlsm` by name, and told the user to save it from Excel as an `.xlsx`. The two files differ in one part
and one content type: an `.xlsm` is the same sheets, styles and Formulas, with a VBA project beside them. A user who only
wants to read the figures was sent back to Excel, and Handsontable, SpreadJS and Syncfusion all open such a file.

Nothing in the refusal protected a Value. Every Formula of the file is computed here whether or not a macro stands beside
it, and a macro does nothing until it is run.

## Decision

### 1. The file opens as Excel's own "save as `.xlsx`" would leave it

- **An `.xlsm` and an `.xltm` are read by the reader that reads an `.xlsx`.** `XlsxReader.HasMacros` (`hasMacros`) says that
  the package holds a VBA project.
- **The VBA project is never opened.** That it is there is read from the content types and the parts' names, so a damaged
  or hostile one hinders and reaches nothing.
- **Whether a file holds macros is read from what it holds, not from its extension**: an `.xlsm` with no VBA project holds
  none, and a file that calls itself a plain workbook and carries one does.
- **An add-in (`.xlam`) is still refused**, as `macroEnabled`. It holds functions for other workbooks, its sheets are not
  meant to be seen, and opened here it would be an empty page.
- A Word or PowerPoint file with macros was refused as an `.xlsm`. It is refused as no workbook.

### 2. It is said, in the Open Report

- **`macros`** is a kind of its own among what was not carried, said of the workbook, before what its Sheets left out. A
  user who saves over the file loses the macros, and that is what they need to be told first.
- **A Formula that calls a function written in VBA shows `#NAME?`** and is listed among the unsupported functions, as any
  function ExSheet lacks is (ADR-0330 section 4). A function of the application's under the same name
  ([ADR-0843](./0843-an-application-declares-functions-of-its-own-which-a-formula-calls-as-it-calls-excels.md)) answers it.
- *(Rejected: such a cell as an Unread Cell showing the Value Excel saved,
  [ADR-0835](./0835-a-cell-of-a-file-that-cannot-be-read-is-marked-and-shows-what-the-file-saved.md). A file does not say which unknown names
  are VBA's, so it would change the answer for every function ExSheet lacks, and that is not this item's to change.)*

### 3. Saving writes an `.xlsx`

- **No macro is written, and the file's type is a plain workbook's.** Keeping the project unread and writing it back was
  rejected: its code names sheets, cells and controls that ExSheet may have changed or not carried, so what came back would
  look whole and fail when run. The first principle prefers saying it is gone.
- The application names the file, and the Docs Site says that the name ends in `.xlsx`.

## Consequences

- A page that relied on the refusal to keep `.xlsm` files out now receives them. It reads `HasMacros` or the Open Report,
  and the Change Note says so.
- `XlsxRefusal.MacroEnabled` stays, for an add-in alone.
