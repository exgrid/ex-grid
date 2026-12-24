# A Formula reads Excel's array constants, reference operators and `@`, and a file's older Formula is given its `@`

*Decided on 2026-12-24, in the project thread that builds items 1 to 5 of the gap analysis, "ExSheet opens a practical
Excel file", which the user asked to have built. What was chosen inside that is this ADR's, and is open to them.*

## Context

Five things Excel's Formula syntax has were a Refused Formula in ExSheet, and so refused the whole `.xlsx` that held
one: array constants (`{1,2;3,4}`), a range computed on a side (`A1:INDEX(A:A,5)`), a union (`(A1:A3,C1:C3)`), an
intersection (`B2:D2 C1:C9`) and `@`.

Behind `@` stood a worse defect. ExSheet's Formulas spill, as Excel 365's do (ADR-0125). A Formula saved by Excel 2019
or before, by most other programs, and by Excel 365 where it does not spill, is one that takes **one** Value of a range:
`=A1:A3*2` on row 2 is `A2*2`. The file says which kind a Formula is, by marking the spilling ones as dynamic arrays.
ExSheet read past the mark, and such a Formula opened as one that spills: another figure in its cell, or `#SPILL!`, with
nothing said.

## Decision

### 1. Array constants

`{1,2;3,4}`: `,` between columns and `;` between rows in every culture, as ADR-0047 writes a Formula. It holds numbers,
signed or not, text, `TRUE`, `FALSE` and Error Values, every row as many. Anything else in one is a Refused Formula. It
is an array wherever a computed one is, and spills by itself.

### 2. The intersection operator, a space

The cells two References share; `#NULL!` where they share none, or stand on different Sheets. `-B2 C2`, typed or pasted,
is the Formula `=-B2 C2`, which is what Excel makes of it (TYPED-054; ADR-0047's third run refused it by name).

### 3. The range operator, `:`, on computed sides

The smallest rectangle that holds both sides, where a side is a cell, a name, or a function that gives a Reference
(`INDEX`, `OFFSET`, `INDIRECT`, `IF`, `CHOOSE`, `XLOOKUP`). A side on another Sheet is a Refused Formula, and a 3D
Reference on a side is `#VALUE!`, as Excel answered. **A Formula with one is recalculated at every change**, as
`OFFSET`'s is (ADR-0124), since what lies between its sides is not in its text.

### 4. Unions, `(A1:A3,C1:C3)`

Read, in parentheses, by the functions that read numbers of many ranges (`SUM` and its kin), each range in turn, a cell
in two of them twice, and handed on by `IF` and `CHOOSE`. **Any other function given one is a Refused Formula**: what
each of them answers in Excel was not observed. A Defined Name may stand for one, and is written to a file without the
parentheses, as Excel writes it.

### 5. `@`

`@` takes one Value: of a range, the cell on the Formula's own row (of one column) or its own column (of one row), and
`#VALUE!` where there is none; of a computed array, the first. A Defined Name may not stand for a Formula that has one:
it would name another cell in each reader, as ADR-0832 refuses a relative Reference.

This replaces ADR-0125's "`@` is refused on entry". What that protected stands: no Formula **silently** takes one Value
of a range. The `@` says so.

### 6. A Formula of a file that is not marked as a dynamic array is given its `@`

- **`@` is written where such a Formula takes one Value and could have been given several**, which is where Excel 365
  shows it: `=A1:A3*2` opens as `=@A1:A3*2`, `SUM(A1:A3*2)` as `SUM(@A1:A3*2)`. `SUM(A1:A3)`, `SUMPRODUCT(A1:A3*B1:B3)`
  and `INDEX(B1:B3,MATCH(…))` open as they are.
- **Which argument takes one Value is each function's own**, and is held by a case for every declared function
  (`tests/cases/sheet/implicit-intersection.json`): a function added without its row fails a test. `SUMPRODUCT`,
  `INDEX`'s first argument, `AGGREGATE`'s later ones and the lookups' arrays compute arrays without being asked, as in
  Excel.
- **The functions ADR-0840 admits from Microsoft's pages take theirs from the same pages**: a range or an array where the page
  gives one, the Analysis ToolPak's as those it already had, one Value elsewhere. `LOOKUP`'s later arguments are arrays, so
  that `LOOKUP(2,1/(A1:A9=B1),C1:C9)` opens as it stands. Those that can answer an array have `@` before them (`=@LINEST(…)`), and so
  has a call of what is none of Excel's functions, an application's own (ADR-0843) or a `LAMBDA`'s name (ADR-0845), as Excel
  shows a macro's.
- **Where ExSheet cannot tell that a call gives one Value, it writes the `@`.** `@` of one Value is that Value, so one
  too many changes no figure.
- **An array formula entered with Ctrl+Shift+Enter opens where ExSheet's spilling Formula gives the same**: over one
  cell, as it stands where it gives one Value (`{=SUM(A1:A3*B1:B3)}`) and with `@` around it where it gives an array,
  whose first Value the cell shows; over several cells, where its text shows that it fills exactly them. **Any other
  refuses the file**, as every one did: it would spill over other cells, or leave some blank. *(The same day: it
  opens marked, [ADR-0835](./0835-a-cell-of-a-file-that-cannot-be-read-is-marked-and-shows-what-the-file-saved.md).)*
- `_xlfn.SINGLE(x)`, which is how a file stores `@x`, is read as `@x` and written back.
- **On saving, a Formula with `@` is stored as Excel stores it**: plainly, without the `@` and without the dynamic
  array's mark, where that is read back as the same Formula, so that Excel 2019 and LibreOffice, which do not know
  `SINGLE`, read it too. Every other Formula is written as a dynamic array, as before, and an array formula comes back
  as an ordinary one.
- *(Rejected: a mark on the cell that its Formula does not spill, with the text left as the file holds it. The Formula
  Bar would then show `=A1:A3*2` for two Formulas that answer differently, and a copy of the text would change its
  answer.)*
- *(Rejected: refusing every Formula that needs an `@`. Files from before 2019 are the practical ones.)*

### 7. While a Formula is typed

An array constant is one argument to the signature hint, whatever commas it holds. The References on both sides of a
computed range are outlined (ADR-0057).

## Consequences

- **A file that opened before may open with an `@` it did not show.** Its figure is now the one Excel showed.
- A Formula with an array constant where a function takes one Value (`SUM(SUMIF(A:A,{"a","b"},B:B))`) is read, and is
  `#VALUE!` until functions are lifted over arrays (ADR-0125, "Not yet"), which is the next step of this work. *(Done the
  same day: [ADR-0836](./0836-a-function-given-an-array-where-it-wants-one-value-is-applied-to-each.md), which also saves an
  array's first Value, `=@(…)`, as an array formula of one cell.)*
- Sheet Documents hold the new syntax as Formula text. An ExSheet from before this refuses such a document by the
  Formula it cannot read; no version is added.
- **None of this was run on Excel.** It follows Microsoft's documentation of the operators, of array formulas and of
  `@`, and the recorded runs that touch it (TYPED-054, the 3D runs). Where the two say nothing, the ADR refuses. The
  least certain is where a function takes one Value: read from the classes Excel's file format gives its functions'
  arguments and from known workbooks.
