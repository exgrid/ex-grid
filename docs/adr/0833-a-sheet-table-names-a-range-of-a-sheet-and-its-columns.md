# A Sheet Table names a range of a Sheet and its columns, and Formulas read it by those names

*Decided on 2026-12-24, in the project thread that builds items 1 to 5 of the gap analysis, "ExSheet opens a practical
Excel file", which the user asked to have built. What was chosen inside that is this ADR's, and is open to them.*

## Context

Excel's Table is how a practical workbook keeps rows that grow: `=Sales[@Revenue]-Sales[@Cost]` in each row, and
`=SUM(Sales[Revenue])` beside it. ADR-0330 section 6 (X1) refused every file whose Formulas read one "until ExSheet reads
Excel Tables, by an ADR of their own". This is that ADR. ExSheet already had structured references, for a **Linked Table**
(ADR-0049), whose rows are the Consumer's and never on a Sheet.

## Decision

### 1. What a Sheet Table is

- **A Sheet Table is a named rectangle of a Sheet**: a header row or none, one or more rows of data, a totals row or none, and
  a name for each column, which is what the header cell holds. The cells stay the Sheet's own; a table only names them.
- **Its name follows a Defined Name's rules** (ADR-0832), without `?`, and is the Workbook's: no Defined Name, Linked Table or
  other table shares it.
- **Tables do not overlap, and hold no spilled array.** One is refused where it would, and an array that would spill into one
  is `#SPILL!`, as in Excel.
- **Column names are unique texts.** A blank header becomes `Column1`, a repeated one is numbered from 2, and a number, a date
  or a Formula in a header becomes its text, in the cell too, as Excel does.
- **It is not a Linked Table, and is not turned into one.** The two are read by the same syntax and differ in whose the rows
  are. A Linked Table keeps `Table[Column]` alone; any other form over one is a Refused Formula.

### 2. How a Formula reads one

- **Every form Excel documents**: `Sales[Cost]`, `Sales[[Cost]:[Net]]`, `Sales[#All]`, `[#Data]`, `[#Headers]`, `[#Totals]`,
  `Sales[@Cost]`, `Sales[@]`, `Sales[@[Cost]:[Net]]`, and combinations such as `Sales[[#Headers],[#Data],[Cost]]`. The bare name
  reads the data. `Sales[[#This Row],Cost]`, which other programs write, is read too.
- **Inside a table the name may be left out** (`[@Cost]`), and is written in as the Formula is entered. Outside every table such
  a Formula is refused as it is entered.
- **It is written back the shortest way that reads the same**, `Sales[@Cost]` for `Sales[[#This Row],[Cost]]`.
- **`[@…]` outside the rows of data is `#VALUE!`; a column, a header row or a totals row the table does not have is `#REF!`.** From
  another Sheet, `[@…]` is a Refused Formula, since what Excel answers there was not observed.
- **A Defined Name may stand for a table's column**, and follows it. It may not stand for `[@…]`, which names another cell in each
  reader, as ADR-0832 refuses a relative Reference.
- `INDIRECT` reads the text of a table's column, and not `[@…]`.
- **The Formula of a Conditional Format or a Data Validation reads a table through a Defined Name that stands for its column**
  (`Cities` for `=Offices[City]`), or through `INDIRECT`, and reads the rows the table gains. Its own text names no table, as
  Excel refuses one there (ADR-0770, ADR-0773): a structured reference is refused, and a table's bare name is `#NAME?`.
- **A name that is called is no table**: `Sales(1)` calls a Defined Name `Sales` or nothing.
- `[Cost]` stands for the column of the table the Formula stands in, save as the parameter of a `LAMBDA` a call may leave out
  (`LAMBDA(x,[y],…)`, ADR-0845), which more arguments follow.

### 3. How a table is made and changed

`SheetEdit.defineTable(name, range, …)`, `renameTable` and `deleteTable`, which is Excel's Convert to Range: the cells stay and
readers name them directly. Each is one undo step, journalled, and refused by name. **There is no Insert Table command in the
Sheet yet**: a table comes from a file or a Consumer's code.

### 4. How a table follows what is typed

- **Typing over a header renames the column**, in every Formula and name that reads it.
- **A constant typed in the row right below joins the table**, where it has no totals row, and so does a header typed right
  beside it. **A new row gets a column's Formula where every other row holds that Formula.** A row of Formulas alone does not
  join, nor does anything on a Protected Sheet.
- What follows is part of the step that caused it: one undo takes both back.
- *(Rejected: a second step of its own for the growth, as Excel's AutoCorrect has. Undoing the entry would then leave the table
  one row longer over a blank row, and the totals read it.)*

### 5. How it follows the Sheet

- Rows inserted inside a table are its own, with its columns' Formulas; a column inserted is named. A column deleted takes its
  name, and its readers become `#REF!`.
- **Deleting only the header row, or every row of data, is refused** (`tableKeepsRows`) and said. Deleting every row of the table
  deletes it.
- An AutoFilter over exactly the table grows with it. A copy of a Sheet has tables of its own, `Sales2`, which its Formulas read.
- Sheet Document version 19 records a Sheet's `tables`.

### 6. In an `.xlsx`

- **Each Excel Table opens as a Sheet Table and is saved as an Excel Table.** One that cannot be a Sheet Table is left out, its
  cells carried, and listed in the Open Report with why. **A Formula that reads one left out refuses the file**, with that reason.
  *(The same day: it opens marked, [ADR-0835](./0835-a-cell-of-a-file-that-cannot-be-read-is-marked-and-shows-what-the-file-saved.md).)*
- **The table's style is kept and not drawn**: header colours and banded rows are the file's theme's, and the Open Report says so
  (`tableStyles`). The name of the style is saved again.
- **A Sheet has one AutoFilter** (ADR-0733): the worksheet's own, else the first table's that filters, else the first table's with
  buttons. The others are listed. An AutoFilter over part of a table refuses the save.
- **A worksheet ExSheet wrote for a Linked Table opens as a Sheet Table**, with the Formulas that read it. It is still not a Linked
  Table: X1 stands.
- **What is written**: `[@…]` as `[[#This Row],[…]]`; a totals row's own `SUBTOTAL` as the function Excel stores, any other Formula as
  a custom one; and a column's calculated Formula only where every row holds the same one, since a wrong one would fill new rows
  with it. A column name with a character that needs it stands in double brackets, Microsoft's documented form. *It was checked
  with openpyxl and LibreOffice, and not in Excel.*

### 7. While a Formula is typed

- **Completion** offers the tables among the names, a table's columns inside its brackets, and after `[@` those of the table the
  cell stands in.
- **The cells a structured reference reads are outlined** (ADR-0057) where they are on the Sheet shown. The outline dragged
  elsewhere writes the plain Reference it is dragged to, since the table's columns name no other cells.
- **The Name Box** goes to a table's data by its name, and shows the name while exactly that is selected.
- Pointing at a table's cells writes the plain Reference, `B2:B9`. Excel writes the structured one; not built yet.

## Consequences

- A Formula that names what neither the workbook nor any table defines opens as `#NAME?`, where a file that held any Excel Table
  was refused for it.
- Linked Tables pointed at across several columns (ADR-0058) stay as they are: one column at a time.
