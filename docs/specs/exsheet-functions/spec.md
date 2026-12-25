# ExSheet's function catalogue

Status: done — `IRR`, `XIRR`, `RATE` and `NPV`, Blocked until 2026-12-24 since no algorithm reproduces Excel's last
digits, answer the exact value by the user's decision of that date (ADR-0844,
[ticket 13](issues/13-financial-iteration.md)) — but for
tickets [07](issues/07-log-and-trigonometry.md) and [16](issues/16-subtotal-and-aggregate.md)
(`ready-for-human`): the `uncertain` cases the seventeenth run's answers led to are asked by an
`oracle.ps1 -Area` run before the tag (ADR-0208). Tickets 14 to 18,
decided with the user on 2026-10-10 (item 11 below), are built and done (item 12); their questions, with
every other ticket's `uncertain` cases, are corpus cases the sign-off's Windows run puts to Excel, but
for two of ticket 15's that the corpus cannot ask (what an undo does to a draw, and whether a rename draws
again), which that run asks by hand. *(The seventeenth run asked them, 2026-10-11: an undo and a rename
each draw again in Excel; ExSheet's undo already did, and its rename now does, ADR-0180's note of
2026-10-12.)*
*(Set on 2026-10-11.)*

The functions ExSheet's engine supports, and the queue of those it may support next, each with its
status and a priority. **ADR-0047 decides whether a function is admitted; this file only orders the
queue.** A function is admitted when it matches Excel, edge cases included, or gives an Error Value
for the argument values where it cannot. It never gives a different answer. A priority does not
change that rule, and a function listed here is not a promise.

`dotnet/tests/ExSheet.Engine.Tests/FunctionCatalogueTests.cs` reads this file: the rows marked
**Supported** must be exactly `DeclaredFunction.All`. Admitting a function without changing its row
here fails the build, and so does changing a row without admitting the function. It also reads the
file's list of [Excel's functions not in the queue](#excels-functions-not-in-the-queue): each name is
listed once, under its letter, and has no row; and `LetTests` binds every name the rows and the list
hold that is a name in shape as a `LET` name, as Excel's keyboard took `SUM`, `IRR` and `N` (ADR-0181,
the seventeenth run).

## Status

| Status | Meaning | What moves it on |
|---|---|---|
| **Supported** | Declared in `FunctionLibrary`, with a table of Excel's results in the tests | — |
| **Ready** | Microsoft's documentation pins its behaviour, blanks, text, booleans and Error Values included, or an ADR does with the observations. Its tests can be written now | A ticket |
| **Observe** | The documentation leaves cases open that a user meets. A Windows run has to ask Excel before those tests are written | A Windows run (`docs/specs/exsheet/verify-on-windows-N.md`) |
| **Decide** | It cannot be admitted under the existing ADRs. An ADR has to be written first, with the user | An ADR |
| **Blocked** | Observed in Excel, but nothing yet reproduces every observed case to the digits ADR-0047 compares | An implementation that does |

## Priority

- **P1, next.** Common in the sheets ExSheet is for: budgets, P&L, pricing and cost reports
  (ExSheet spec), and in sheets that users bring over from Excel.
- **P2, soon.** Common, but each one has a usual workaround in the functions above it.
- **P3, later.** Specialised, or needs work out of proportion to how often it is used.

The priority says how much a function is wanted. The status says what stands in its way. A P1
function marked **Decide** waits for its ADR, and the P1 functions marked **Ready** go first.

## Admitting a function

1. A ticket under `issues/`, numbered within this spec, naming the functions it admits.
2. A table of Excel's results in `dotnet/tests/ExSheet.Engine.Tests/FunctionTests.cs`, and the cases in
   `dotnet/tests/ExSheet.Engine.Tests/ExcelCases/` that the next Windows run checks against Excel.
3. The declaration in `dotnet/src/ExSheet.Engine/Formulas/Functions.cs`, with Excel's argument names and
   signature (completion and the argument hint read them; ADR-0051).
4. Its row here becomes **Supported**. ADR-0047's list gets a dated addition naming the function,
   and `The_declared_functions_are_exactly_adr_0047s_set` takes the new name.
5. The table in `dotnet/src/ExSheet.Engine/README.md`, and any value an argument takes from a fixed list
   (`DeclaredFunction.ValuesOf`, ADR-0058).

## Catalogue

### Aggregation

| Function | Status | Priority | Notes |
|---|---|---|---|
| `SUM` | Supported | — | |
| `AVERAGE` | Supported | — | |
| `MIN` | Supported | — | |
| `MAX` | Supported | — | |
| `COUNT` | Supported | — | |
| `COUNTA` | Supported | — | |
| `SUMIF` | Supported | — | Observed Windows cases; text criteria, beyond ASCII where no folding would change the answer (ADR-0047, 2026-12-24), and numeric comparisons. Culture-sensitive numeric text, text ordering, criteria longer than 255 characters, and resizing computed References are refused; ticket 08 |
| `SUMIFS` | Supported | — | As SUMIF; every criteria range must have the result range's shape |
| `COUNTIF` | Supported | — | As SUMIF; absent cells and formula-empty text remain distinct |
| `COUNTIFS` | Supported | — | As COUNTIF; every criteria range must have the same shape |
| `AVERAGEIF` | Supported | — | As SUMIF, including the implicit result footprint; no matching numbers is #DIV/0! |
| `AVERAGEIFS` | Supported | — | As SUMIFS; no matching numbers is #DIV/0! |
| `MAXIFS` | Supported | — | As SUMIFS; no matching numbers is 0 |
| `MINIFS` | Supported | — | As SUMIFS; no matching numbers is 0 |
| `COUNTBLANK` | Supported | — | Counts absent cells and formula-empty text, including whole-column ranges |
| `SUMPRODUCT` | Supported | — | Its arrays, operators on ranges included, reduced to one Value (ADR-0125) |
| `PRODUCT` | Supported | — | |
| `MEDIAN` | Supported | — | |
| `LARGE` | Supported | — | A `k` that is not whole is rounded up, and one below 1 or above the count of the numbers is `#NUM!`, as Excel's (ADR-0047, 2026-10-12) |
| `SMALL` | Supported | — | A `k` that is not whole is truncated, and one below 1 or above the count of the numbers is `#NUM!`, as Excel's (ADR-0047, 2026-10-12) |
| `RANK.EQ` | Supported | — | A `ref` that can never be a Reference is refused on entry |
| `STDEV.S` | Supported | — | |
| `STDEV.P` | Supported | — | |
| `VAR.S` | Supported | — | |
| `VAR.P` | Supported | — | |
| `SUBTOTAL` | Supported | — | Admitted while a Sheet cannot hide a row, behind a test that fails when one can; a cell whose Formula calls `SUBTOTAL` or `AGGREGATE` anywhere is nested and passed over, as Excel does (ADR-0047, 2026-10-10 and 2026-10-12). Ticket 16 |
| `AGGREGATE` | Supported | — | As `SUBTOTAL`; options 0 to 3 pass over a nested cell and 4 to 7 count it; all nineteen function numbers since ADR-0840; text or a boolean given as the array holds no number. Ticket 16 |
| `AVERAGEA` | Supported | — | In a range text counts as 0, TRUE as 1 and FALSE as 0 |
| `MAXA` | Supported | — | As `AVERAGEA` |
| `MINA` | Supported | — | As `AVERAGEA` |
| `STDEVA` | Supported | — | As `AVERAGEA` |
| `STDEVPA` | Supported | — | As `AVERAGEA` |
| `VARA` | Supported | — | As `AVERAGEA` |
| `VARPA` | Supported | — | As `AVERAGEA` |
| `STDEV` | Supported | — | `STDEV.S` under its older name |
| `STDEVP` | Supported | — | `STDEV.P` under its older name |
| `VAR` | Supported | — | `VAR.S` under its older name |
| `VARP` | Supported | — | `VAR.P` under its older name |
| `RANK` | Supported | — | `RANK.EQ` under its older name |
| `RANK.AVG` | Supported | — | As `RANK.EQ` |
| `SUMSQ` | Supported | — | |
| `SUMX2MY2` | Supported | — | A pair with text, a boolean or a blank is passed over; refused with no pair of numbers |
| `SUMX2PY2` | Supported | — | As `SUMX2MY2` |
| `SUMXMY2` | Supported | — | As `SUMX2MY2` |
| `PERCENTOF` | Supported | — | |

### Logic and errors

| Function | Status | Priority | Notes |
|---|---|---|---|
| `IF` | Supported | — | |
| `IFERROR` | Supported | — | Does not catch a refusal, which is the Formula's, nested inside it or not, nor a refused cell it reads, directly or through a range, a name, `INDIRECT`, a Spill Range or a Linked Table (ADR-0047, 2026-10-12, decided with the user; ADR-0125; IFERROR-009, 017 to 020) |
| `ISERROR` | Supported | — | Does not read a refusal, nor a refused cell, as an error: the Formula is refused (ADR-0047, 2026-10-12; ISERROR-011) |
| `AND` | Supported | — | |
| `OR` | Supported | — | |
| `NOT` | Supported | — | |
| `IFNA` | Supported | — | The partner of `XLOOKUP` and `MATCH`. Like `IFERROR`, it catches neither `#CIRC!` nor `#GETTING_DATA` (ADR-0047, ADR-0049), nor a refusal (ADR-0047, 2026-10-12; IFNA-008) |
| `ISBLANK` | Supported | — | |
| `ISNUMBER` | Supported | — | |
| `ISTEXT` | Supported | — | |
| `ISNA` | Supported | — | `#CIRC!` and `#GETTING_DATA` as `ISERROR` treats them |
| `IFS` | Supported | — | |
| `SWITCH` | Supported | — | |
| `XOR` | Supported | — | |
| `NA` | Supported | — | |
| `ERROR.TYPE` | Supported | — | `#GETTING_DATA` and `#CIRC!` are given back, never numbered; Excel's newer Error Values take Excel's numbers, 9 to 14, read by the seventeenth Windows run (ADR-0047, 2026-10-10 and its note of 2026-10-12); a refusal is not numbered, and the Formula is refused (ADR-0047, 2026-10-12; ERRORTYPE-022). Ticket 17 |

### Lookup and reference

| Function | Status | Priority | Notes |
|---|---|---|---|
| `XLOOKUP` | Supported | — | Binary search only over data sorted as the mode says (ADR-0047) |
| `VLOOKUP` | Supported | — | Observed exact/approximate duplicates. Approximate searches require homogeneous, nonblank, error-free, sorted keys; exact text beyond ASCII answers where no folding would change the answer (ADR-0047, 2026-12-24); unobserved error-key outcomes are refused. Ticket 09 |
| `HLOOKUP` | Supported | — | As VLOOKUP, with the keys across the first row |
| `INDEX` | Supported | — | Spills a whole row or column for a row or a column of 0 (ADR-0125); over a range of several rows and several columns, a Spill Range included, `column_num` left out is `#REF!`, as Excel's is (seventeenth run) |
| `MATCH` | Supported | — | As VLOOKUP; descending equality takes the first duplicate. Descending nearest non-equal duplicate choice is refused pending observation |
| `XMATCH` | Supported | — | The modes as `XLOOKUP`'s, and its binary search refused where `XLOOKUP`'s is (Excel's answer recorded, XMATCH-008) |
| `CHOOSE` | Supported | — | |
| `ROW` | Supported | — | |
| `COLUMN` | Supported | — | |
| `ROWS` | Supported | — | |
| `COLUMNS` | Supported | — | |
| `OFFSET` | Supported | — | Volatile (ADR-0124): recalculated after every change, its computed Reference read as it stands |
| `INDIRECT` | Supported | — | Volatile, as `OFFSET`; A1-style text naming a place on the same Sheet, not rewritten by an insertion; R1C1 text (each R and C a number, an offset in brackets from the Formula's own cell, or none, the own row or column; a cell, a whole row or column, the rectangle two parts of the same kind span, or one cell's Spill Range with `#`), a Linked Table's column as structured text, and `A1#`, as the seventeenth run, the two area passes, run 18a and the oracle run of 2026-10-18 observed and by the rule they settle: an R1C1 offset past the Sheet's edge wraps round to the far side, and parts joined by `:` are joined left to right (`R2:R3C2:C3` is B2:C3); `#VALUE!` by decision for a declared Linked Table's bare name (ADR-0049's rule 2); `#REF!` for text that names no place, R1C1 parts of two kinds joined but a cell then a whole column and a whole row then a cell, an R1C1 row or column number 0 or past the Sheet's edge, `#` after a range, a row or a column or inside a join in either style (`A1:A2#`, `R3#`, `A1#:A2`), and A1 text past the Sheet's edge (`XFE1`) included (ADR-0124, 2026-10-10, 2026-10-12, 2026-10-14 and 2026-10-18) *(2026-10-12, decided with the user: a declared Linked Table's bare name stays `#VALUE!`, in either style; in R1C1 style, a row or column number past the Sheet's edge is `#VALUE!` until Excel is asked; A1 text past the edge stays `#REF!`, as `XFE1` was observed to be)* *(2026-10-18: Excel was asked; the R1C1 number past the edge is `#REF!`)*. Ticket 18 |
| `LOOKUP` | Supported | — | Both forms. A vector not sorted is refused, but for a number or text above every one in it, which finds the last |
| `ADDRESS` | Supported | — | A1 and R1C1 styles |
| `FORMULATEXT` | Supported | — | Its own cell is `#CIRC!`; a cell another's array covers is refused |

### Math and rounding

| Function | Status | Priority | Notes |
|---|---|---|---|
| `ROUND` | Supported | — | |
| `ROUNDUP` | Supported | — | |
| `ROUNDDOWN` | Supported | — | |
| `ABS` | Supported | — | |
| `INT` | Supported | — | |
| `MOD` | Supported | — | Excel's sign follows the divisor. The exact remainder; where the divisor is added to it, the sum held at 64 bits and then stored as a double, and a sum stored as the divisor 0, as Excel's (MOD-017 to 032); `#VALUE!` where the evaluations at 64 bits that give Excel's answers still part, as at `MOD(-1E-17,1)` and `MOD(-0.084474,2270)`, until Excel is asked (MOD-033 to 036; ADR-0047, 2026-10-12); where only evaluations at widths no hardware holds give another double, the 64 bits' answer, on a judgment Excel has yet to settle (MOD-039, 040); `#NUM!` from a quotient of 1,125,900,000,000 |
| `MROUND` | Supported | — | Whole-number multiples; fractional multiples with nonzero same-sign operands are #VALUE! until Excel's binary midpoint algorithm is reproduced. Ticket 10 |
| `CEILING.MATH` | Supported | — | Observed sign, significance, mode and coercion; almost-integral division boundaries are #VALUE!, quotient underflow is #NUM!; ticket 10 |
| `FLOOR.MATH` | Supported | — | As CEILING.MATH; ticket 10 |
| `TRUNC` | Supported | — | |
| `POWER` | Supported | — | |
| `SQRT` | Supported | — | |
| `SIGN` | Supported | — | |
| `EXP` | Supported | — | |
| `LN` | Supported | — | |
| `LOG10` | Supported | — | |
| `LOG` | Supported | — | Base 10 when left out, through `LOG10`'s logarithm; base 1 is `#DIV/0!`, as Excel's (the seventeenth run, LOG-007) |
| `PI` | Supported | — | |
| `CEILING` | Supported | — | As `CEILING.MATH` near a multiple; a significance of 0 is refused |
| `FLOOR` | Supported | — | As `CEILING` |
| `CEILING.PRECISE` | Supported | — | `CEILING.MATH` without its mode |
| `ISO.CEILING` | Supported | — | `CEILING.PRECISE` under its other name |
| `FLOOR.PRECISE` | Supported | — | `FLOOR.MATH` without its mode |
| `EVEN` | Supported | — | |
| `ODD` | Supported | — | |
| `QUOTIENT` | Supported | — | |
| `GCD` | Supported | — | |
| `LCM` | Supported | — | |
| `FACT` | Supported | — | Exact, rounded once |
| `FACTDOUBLE` | Supported | — | |
| `COMBIN` | Supported | — | Exact, rounded once |
| `COMBINA` | Supported | — | |
| `PERMUT` | Supported | — | |
| `PERMUTATIONA` | Supported | — | |
| `MULTINOMIAL` | Supported | — | |
| `SQRTPI` | Supported | — | |
| `SERIESSUM` | Supported | — | |
| `ROMAN` | Supported | — | All five forms |
| `ARABIC` | Supported | — | A numeral `ROMAN` writes in none of its forms is refused |
| `BASE` | Supported | — | |
| `DECIMAL` | Supported | — | |
| `MMULT` | Supported | — | Spills |
| `MDETERM` | Supported | — | Exact, rounded once: Excel leaves a rounding error such as 6.66E-16 where the determinant is 0 |
| `MINVERSE` | Supported | — | As `MDETERM`; spills |
| `MUNIT` | Supported | — | Spills |

### Trigonometry

Angles are in radians, reduced by pi as Excel holds it, to 64 bits (ADR-0047, 2026-10-12). Microsoft
documents a limit of 2^27 on the argument of `COT`, `CSC`, `SEC`, `COTH`, `CSCH` and `SECH`; Excel
applies it to `SIN`, `COS`, `TAN`, `COT`, `CSC` and `SEC` (`#NUM!`) and answers `COTH`, `CSCH` and
`SECH` past it, as the engine does (ticket 07; observed 2026-10-11).

| Function | Status | Priority | Notes |
|---|---|---|---|
| `SIN` | Supported | — | `#NUM!` from 2^27, as Excel's |
| `COS` | Supported | — | As `SIN` |
| `TAN` | Supported | — | As `SIN` |
| `COT` | Supported | — | `COT(0)` is `#DIV/0!`, as documented |
| `CSC` | Supported | — | At 0, `#DIV/0!`, as Excel's |
| `SEC` | Supported | — | |
| `ASIN` | Supported | — | Outside −1 to 1, `#NUM!` |
| `ACOS` | Supported | — | As `ASIN` |
| `ATAN` | Supported | — | |
| `ATAN2` | Supported | — | `x_num` first, as Excel; both 0 is `#DIV/0!` |
| `ACOT` | Supported | — | From 0 to pi |
| `SINH` | Supported | — | Past what a number holds, `#NUM!` |
| `COSH` | Supported | — | As `SINH` |
| `TANH` | Supported | — | |
| `COTH` | Supported | — | At 0, `#DIV/0!`, as Excel's; no limit at 2^27, as Excel's |
| `CSCH` | Supported | — | As `COTH` |
| `SECH` | Supported | — | No limit at 2^27, as Excel's |
| `ASINH` | Supported | — | |
| `ACOSH` | Supported | — | Below 1, `#NUM!` |
| `ATANH` | Supported | — | Not strictly between −1 and 1, `#NUM!` |
| `ACOTH` | Supported | — | An absolute value not above 1 is `#NUM!`, as Excel's (the documentation names `#VALUE!` as well) |
| `DEGREES` | Supported | — | |
| `RADIANS` | Supported | — | |

### Date and time

Dates are serial day numbers in Excel's 1900 date system, 29 February 1900 included (ADR-0047).

| Function | Status | Priority | Notes |
|---|---|---|---|
| `DATE` | Supported | — | Months and days out of range roll over, as Excel's do |
| `YEAR` | Supported | — | |
| `MONTH` | Supported | — | |
| `DAY` | Supported | — | |
| `EOMONTH` | Supported | — | A start of serial 0 is in January 1900, as `MONTH` reads it; a boolean typed as the start is `#VALUE!` until Excel is asked (ADR-0047) |
| `EDATE` | Supported | — | From serial 0 to January 1900, March 1900 or January 10000, and with a boolean typed as the months, `#VALUE!` until Excel is asked (ADR-0047) |
| `WEEKDAY` | Supported | — | |
| `NETWORKDAYS` | Supported | — | A boolean typed as a date is `#VALUE!` until Excel is asked (ADR-0047) |
| `WORKDAY` | Supported | — | A boolean typed as a date is `#VALUE!` until Excel is asked (ADR-0047) |
| `DAYS` | Supported | — | |
| `YEARFRAC` | Supported | — | All five bases, month ends, leap days and the 1900 date system; a serial between -1 and 0 is #VALUE! until Excel is asked (YEARFRAC-058), and -1 or below #NUM!; ticket 11 |
| `DATEDIF` | Supported | — | Y, M, D, YM; YD only before a completed anniversary. MD and longer YD intervals are #VALUE!; a serial between -1 and 0 is #VALUE! until Excel is asked (DATEDIF-048), and -1 or below #NUM!; ticket 11 |
| `TIME` | Supported | — | |
| `HOUR` | Supported | — | A serial between -1 and 0 is #VALUE! until Excel is asked (HOUR-005), and -1 or below #NUM! |
| `MINUTE` | Supported | — | A serial between -1 and 0 is #VALUE! until Excel is asked (MINUTE-003), and -1 or below #NUM! (MINUTE-002) |
| `SECOND` | Supported | — | A serial between -1 and 0 is #VALUE! until Excel is asked (SECOND-003), and -1 or below #NUM! |
| `TODAY` | Supported | — | The Sheet Day: a fixed day, or the day in the Consumer's time zone, or else the browser's; `#GETTING_DATA` until one is known (ADR-0121, ADR-0122) |
| `NOW` | Supported | — | Volatile, and moved on each minute; the moment in the Sheet's zone (ADR-0124) |
| `WEEKNUM` | Supported | — | |
| `ISOWEEKNUM` | Supported | — | |
| `DAYS360` | Supported | — | US method: a date on February's last day is refused |
| `NETWORKDAYS.INTL` | Supported | — | |
| `WORKDAY.INTL` | Supported | — | |
| `DATEVALUE` | Supported | — | The texts a cell takes as a typed date |
| `TIMEVALUE` | Supported | — | The texts a cell takes as a typed time |

### Text

| Function | Status | Priority | Notes |
|---|---|---|---|
| `LEFT` | Supported | — | Counts UTF-16 code units, as Excel does |
| `RIGHT` | Supported | — | As `LEFT` |
| `MID` | Supported | — | As `LEFT` |
| `LEN` | Supported | — | As `LEFT` |
| `TRIM` | Supported | — | Only the space character, U+0020, as Excel trims |
| `CONCAT` | Supported | — | |
| `TEXTJOIN` | Supported | — | |
| `CONCATENATE` | Supported | — | |
| `SUBSTITUTE` | Supported | — | |
| `REPLACE` | Supported | — | |
| `FIND` | Supported | — | |
| `SEARCH` | Supported | — | ASCII and the recorded BMP alphabet; other text where no folding would change the answer, else #VALUE! (ADR-0047, 2026-12-24); ticket 12 |
| `UPPER` | Supported | — | ASCII, the recorded BMP casing alphabet and characters that have no case (ADR-0047, 2026-12-24); other characters are #VALUE!; ticket 12 |
| `LOWER` | Supported | — | As UPPER, plus the recorded uppercase Greek sigma contexts; other contexts are #VALUE! |
| `PROPER` | Supported | — | As UPPER, with only isolated sigma letters; other sigma contexts, and a letter directly after a kana or an ideograph, are #VALUE! |
| `REPT` | Supported | — | |
| `EXACT` | Supported | — | |
| `TEXT` | Supported | — | Its code in the invariant spelling, under every culture, shown as a cell format shows it (ADR-0120) |
| `VALUE` | Supported | — | Under the Sheet's culture, as the operators read text (ADR-0124) |
| `NUMBERVALUE` | Supported | — | Its separators are arguments, so it does not depend on a culture |
| `CHAR` | Supported | — | 1 to 127; above it the computer's own character set decides, and it is refused |
| `CODE` | Supported | — | As `CHAR` |
| `UNICHAR` | Supported | — | |
| `UNICODE` | Supported | — | |
| `CLEAN` | Supported | — | |
| `FIXED` | Supported | — | |
| `DOLLAR` | Supported | — | Under en-US; refused under another culture |
| `VALUETOTEXT` | Supported | — | |
| `ARRAYTOTEXT` | Supported | — | |
| `ENCODEURL` | Supported | — | |
| `ASC` | Supported | — | Under a Japanese culture |
| `DBCS` | Supported | — | As `ASC`; a Japanese Excel names it `JIS` |
| `TEXTSPLIT` | Supported | — | Without regard to case: ASCII, and characters without case; others are refused |
| `TEXTBEFORE` | Supported | — | As `TEXTSPLIT` |
| `TEXTAFTER` | Supported | — | As `TEXTSPLIT` |
| `REGEXTEST` | Supported | — | PCRE2's patterns, read by ExSheet itself (ADR-0842); what it does not read is refused |
| `REGEXEXTRACT` | Supported | — | As `REGEXTEST` |
| `REGEXREPLACE` | Supported | — | As `REGEXTEST` |

### Financial

| Function | Status | Priority | Notes |
|---|---|---|---|
| `PMT` | Supported | — | Kept by ADR-0047's exception for `PMT` alone (decided with the user, 2026-10-12): its result may differ from Excel's in its last digits: 23 of the 30 payments Excel was asked differ from ExSheet's by 1 to 11 units in the last place, two of them in the 15th significant digit (note 16), and no evaluation searched gives them all; a Known limitation of 0.1.0 (ADR-0202). Where it answers, the payment is the exact payment rounded once, at the end of each period and at the start (decided with the user, 2026-10-13), held between bounds that decide its double however small the rate (PMT-011, PMT-012; `pmt_exact.py` checked 20,000 inputs against Python's decimal). #VALUE! until Excel is asked where PMT's readings part in kind or beyond the last digits (note 16): at a rate of -1 with periods (PMT-034, PMT-037), below -1 with a whole `nper` or a fraction whose reciprocal is odd (PMT-035, PMT-036; any other fraction is #NUM!), where a quantity a reading computes passes a double's range or falls below its normal numbers (PMT-038 to PMT-044), at a growth below 2^-52 (PMT-045), with no periods at the start (PMT-046), and where a reading magnifies its own roundings more than 2^6 times, as where pv g and fv nearly cancel or `nper` is tiny at the start (PMT-047 to PMT-053). Excel gives a General cell its currency format on entry (the area pass of 2026-10-12 read `$#,##0.00_);[Red]($#,##0.00)` for PMT, PV, FV and NPV); ExSheet gives none |
| `PV` | Supported | — | `type` is read as a truth value; 1+rate is raised to any `nper` by a power that gives every double and Error Value Excel was observed to give for `PV` and `FV`: squaring, 1 over the power to a negative `nper`, the square root at 0.5, else e^(nper ln(1+rate)), the exponential correctly rounded, as XNPV-013 found Excel's, and the logarithm correctly rounded too (ADR-0047, note of 2026-10-12). Where `PV`'s own observations leave other readings (PV-014, PV-015) and where a correctly rounded logarithm parts from glibc's (PV-016), that is the engine's reading, which those cases ask. At a rate of -1 with an `nper` above 0, #VALUE! until Excel is asked (PV-013) |
| `FV` | Supported | — | As `PV`, at a rate of -1 too (FV-023 and FV-024 ask where the power is the engine's reading); with both a present value and a payment, the sum as written, which gives Excel's doubles (FV-014, FV-015, FV-019) |
| `NPV` | Supported | — | Exact (ADR-0844) |
| `XNPV` | Supported | — | Each value divided by 1+rate raised as `PV` raises it to the days over 365, summed from the first: one of the two evaluations that give every observed double (XNPV-001, 004 to 006, 011, 013 to 016). #NUM! at a rate below 0, a check of the rate no evaluation gives: Excel's at -0.5, -1, -1.5 and -2 (XNPV-007 to 010, 012, 017), the engine's at other negative rates (XNPV-020 asks -0.01). #VALUE! at a rate of 0 whose counts and dates are in order (XNPV-019), where the last addition nearly cancels (XNPV-018), and where an Error Value in the rate, the values or the dates fails beside another check that gives another answer (a rate below 0 or of 0, counts that differ, a date before the first wherever it lies, a cell that is not a number, a different Error Value), the order of the checks being unobserved: XNPV reads the rate and every cell before it answers (XNPV-021 to XNPV-030), until Excel is asked. A cell of the values or the dates that is not a number, text, a boolean or a blank, is #VALUE!, whatever else is among them |
| `IRR` | Supported | — | Exact, and refused where more than one rate may fit (ADR-0844) |
| `XIRR` | Supported | — | Exact, and refused where more than one rate may fit (ADR-0844) |
| `RATE` | Supported | — | Exact, and refused where more than one rate may fit (ADR-0844) |
| `MIRR` | Supported | — | |
| `NPER` | Supported | — | |
| `IPMT` | Supported | — | |
| `PPMT` | Supported | — | |
| `CUMIPMT` | Supported | — | |
| `CUMPRINC` | Supported | — | |
| `ISPMT` | Supported | — | |
| `FVSCHEDULE` | Supported | — | |
| `PDURATION` | Supported | — | |
| `RRI` | Supported | — | |
| `EFFECT` | Supported | — | |
| `NOMINAL` | Supported | — | |
| `DOLLARDE` | Supported | — | The price is read as its decimal digits are written |
| `DOLLARFR` | Supported | — | The price is read as its decimal digits are written |
| `SLN` | Supported | — | |
| `SYD` | Supported | — | |
| `DB` | Supported | — | |
| `DDB` | Supported | — | |
| `VDB` | Supported | — | A start within a period is refused |
| `AMORLINC` | Supported | — | |
| `AMORDEGRC` | Supported | — | The last periods are refused: the page does not say which are raised to 50 and 100 percent |
| `ACCRINT` | Supported | — | A settlement after the first interest date is refused |
| `ACCRINTM` | Supported | — | |
| `COUPDAYBS` | Supported | — | A maturity at a month's end has its coupons at month ends |
| `COUPDAYS` | Supported | — | A maturity at a month's end has its coupons at month ends |
| `COUPDAYSNC` | Supported | — | A maturity at a month's end has its coupons at month ends |
| `COUPNCD` | Supported | — | A maturity at a month's end has its coupons at month ends |
| `COUPNUM` | Supported | — | A maturity at a month's end has its coupons at month ends |
| `COUPPCD` | Supported | — | A maturity at a month's end has its coupons at month ends |
| `DISC` | Supported | — | |
| `DURATION` | Supported | — | The days of the period must add up under the basis, or it is refused (ADR-0844) |
| `INTRATE` | Supported | — | |
| `MDURATION` | Supported | — | The days of the period must add up under the basis, or it is refused (ADR-0844) |
| `ODDFPRICE` | Supported | — | The days of the period must add up under the basis, or it is refused (ADR-0844) |
| `ODDFYIELD` | Supported | — | Exact; the days of the period must add up under the basis, or it is refused (ADR-0844) |
| `ODDLPRICE` | Supported | — | The days of the period must add up under the basis, or it is refused (ADR-0844) |
| `ODDLYIELD` | Supported | — | The days of the period must add up under the basis, or it is refused (ADR-0844) |
| `PRICE` | Supported | — | The days of the period must add up under the basis, or it is refused (ADR-0844) |
| `PRICEDISC` | Supported | — | |
| `PRICEMAT` | Supported | — | |
| `RECEIVED` | Supported | — | |
| `TBILLEQ` | Supported | — | More than 182 days are refused |
| `TBILLPRICE` | Supported | — | |
| `TBILLYIELD` | Supported | — | |
| `YIELD` | Supported | — | Exact; the days of the period must add up under the basis, or it is refused (ADR-0844) |
| `YIELDDISC` | Supported | — | |
| `YIELDMAT` | Supported | — | |

### Dynamic arrays

A result of more than one cell spills (ADR-0125, which replaced ADR-0047's refusal).

| Function | Status | Priority | Notes |
|---|---|---|---|
| `FILTER` | Supported | — | Spills (ADR-0125); nothing kept is `#CALC!` without `if_empty`. A blank it keeps is read inside a Formula as `SORT`'s is, which no run has read for `FILTER` (FILTER-012 to 014 ask): `COUNTA` counts it, and a function whose readings of it part, such as `AVERAGE`, makes the Formula #VALUE! |
| `SORT` | Supported | — | Spills (ADR-0125); a blank key sorts after numbers and text in either order and after a boolean ascending, blank keys keeping their order in a descending sort, as Excel's did, and spills as 0 (SORT-011 to 014, 016 to 020, 023 to 025); after a boolean in a descending sort, and blank keys kept in their order ascending, are the engine's by generalisation (SORT-040, 041 ask), and beside an Error Value key the Formula is #VALUE! (SORT-031 asks). An Error Value key that already follows every number, as Excel's did (SORT-015), is answered, since sorting it after the numbers and keeping its place give the one order; with a number after it, beside text, a boolean, a blank or another Error Value, or in a descending sort, the Formula is #VALUE! until Excel is asked (SORT-026, 028 to 032). Of a blank it keeps, read inside a Formula, Excel's `COUNTA` counted it and `INDEX` took it out as a blank (SORT-021, 022); `SUM` answers where every reading gives the one sum, and a function whose readings part makes the Formula #VALUE! (SORT-033 to 039). A `sort_index` that is not a whole number is #VALUE! until Excel is asked (SORT-042) |
| `SORTBY` | Supported | — | Spills (ADR-0125); a blank key sorts last, key by key, as Excel's did after a number in an ascending key (SORTBY-007 to 009), and otherwise as `SORT`'s by generalisation (SORTBY-014 asks a descending key), and a blank it keeps is read as `SORT`'s is, which no run has read for `SORTBY` (SORTBY-011 to 013 ask). An Error Value key makes the Formula #VALUE! until Excel is asked whether it sorts as `SORT`'s or is the result (SORTBY-010) |
| `UNIQUE` | Supported | — | Spills (ADR-0125); a blank is one of a kind only with another blank, never with 0 or empty text, and spills as 0 (UNIQUE-009 to 016). Read inside a Formula, Excel's `COUNTA` counted it and `=` found it equal to empty text (UNIQUE-017, 018); otherwise it is read as `SORT`'s is (UNIQUE-020 to 024 ask) |
| `SEQUENCE` | Supported | — | Spills (ADR-0125) |
| `TRANSPOSE` | Supported | — | Spills (ADR-0125); a blank spills as 0 (TRANSPOSE-004). A blank it keeps is read inside a Formula as `SORT`'s is, which no run has read for `TRANSPOSE` (TRANSPOSE-005 to 007 ask) |
| `LET` | Supported | — | Names bound inside one Formula, as Excel's keyboard accepts them; a function's name, declared or not, and an R1C1 shape that is no A1 Reference are names, a value may be left empty, and `TRUE`, `FALSE` and a name that reads as an A1 Reference are refused on entry (ADR-0181, the seventeenth run). Ticket 14 |
| `VSTACK` | Supported | — | A narrower array is filled with `#N/A`; takes a 3D Reference |
| `HSTACK` | Supported | — | A shorter array is filled with `#N/A`; takes a 3D Reference |
| `TAKE` | Supported | — | A Reference when given one |
| `DROP` | Supported | — | A Reference when given one |
| `CHOOSECOLS` | Supported | — | |
| `CHOOSEROWS` | Supported | — | |
| `EXPAND` | Supported | — | |
| `TOCOL` | Supported | — | |
| `TOROW` | Supported | — | |
| `WRAPROWS` | Supported | — | |
| `WRAPCOLS` | Supported | — | |
| `TRIMRANGE` | Supported | — | A Reference when given one; a range with nothing in it is refused |
| `GROUPBY` | Supported | — | One function, or several named ones side by side by `HSTACK` over one column of values. With two fields or more, `total_depth` must be given. Generated headers (`field_headers` 2) are refused (ADR-0846) |
| `PIVOTBY` | Supported | — | As `GROUPBY`, with one column field and one column of values; headers shown, and a parent's total in `relative_to`, are refused (ADR-0846) |

### Random

| Function | Status | Priority | Notes |
|---|---|---|---|
| `RAND` | Supported | — | Draws from the Sheet Seed, and draws again at each change, never on the clock (ADR-0180). Ticket 15 |
| `RANDBETWEEN` | Supported | — | As `RAND`; a fractional bound and a bound past 2^53 are `#VALUE!` (ADR-0180). Ticket 15 |
| `RANDARRAY` | Supported | — | Volatile. The numbers come from the Consumer's seed, as `RAND`'s do (ADR-0180) |

### Statistics

Computed in doubles as Microsoft writes each formula, and refused where its pages leave a case open
(ADR-0840).

| Function | Status | Priority | Notes |
|---|---|---|---|
| `PERCENTILE.INC` | Supported | — | |
| `PERCENTILE.EXC` | Supported | — | |
| `PERCENTILE` | Supported | — | `PERCENTILE.INC` under its older name |
| `QUARTILE.INC` | Supported | — | |
| `QUARTILE.EXC` | Supported | — | |
| `QUARTILE` | Supported | — | `QUARTILE.INC` under its older name |
| `PERCENTRANK.INC` | Supported | — | Refused for an `x` just above a number that appears more than once, and over a single number |
| `PERCENTRANK.EXC` | Supported | — | Refused for an `x` just above a number that appears more than once |
| `PERCENTRANK` | Supported | — | `PERCENTRANK.INC` under its older name |
| `MODE.SNGL` | Supported | — | Of several, the first met |
| `MODE.MULT` | Supported | — | Spills, in the order the numbers are first met |
| `MODE` | Supported | — | `MODE.SNGL` under its older name |
| `GEOMEAN` | Supported | — | |
| `HARMEAN` | Supported | — | |
| `TRIMMEAN` | Supported | — | |
| `AVEDEV` | Supported | — | |
| `DEVSQ` | Supported | — | |
| `SKEW` | Supported | — | |
| `SKEW.P` | Supported | — | |
| `KURT` | Supported | — | |
| `CORREL` | Supported | — | |
| `PEARSON` | Supported | — | |
| `RSQ` | Supported | — | |
| `COVARIANCE.P` | Supported | — | |
| `COVARIANCE.S` | Supported | — | |
| `COVAR` | Supported | — | `COVARIANCE.P` under its older name |
| `SLOPE` | Supported | — | |
| `INTERCEPT` | Supported | — | |
| `STEYX` | Supported | — | |
| `FORECAST.LINEAR` | Supported | — | |
| `FORECAST` | Supported | — | `FORECAST.LINEAR` under its older name |
| `FREQUENCY` | Supported | — | Spills one more count than there are bins; refused for bins that are not numbers in ascending order |
| `STANDARDIZE` | Supported | — | |
| `PROB` | Supported | — | Refused for a probability of 0 |

### Information

| Function | Status | Priority | Notes |
|---|---|---|---|
| `N` | Supported | — | |
| `T` | Supported | — | |
| `TYPE` | Supported | — | |
| `ISERR` | Supported | — | |
| `ISEVEN` | Supported | — | |
| `ISODD` | Supported | — | |
| `ISLOGICAL` | Supported | — | |
| `ISNONTEXT` | Supported | — | |
| `ISREF` | Supported | — | |
| `ISFORMULA` | Supported | — | As `FORMULATEXT` |

### Logical

| Function | Status | Priority | Notes |
|---|---|---|---|
| `TRUE` | Supported | — | `TRUE()`; without parentheses it is the constant |
| `FALSE` | Supported | — | As `TRUE` |
| `LAMBDA` | Supported | — | Called as `LAMBDA(x,x+1)(2)`, by a `LET` name or by the functions below; `[y]` may be left out. `#CALC!` where a cell does not call it. Functions named in Name Manager are not read (ADR-0845) |
| `MAP` | Supported | — | Each call must answer one Value, or the Formula is refused (ADR-0845); arrays of different sizes are refused |
| `REDUCE` | Supported | — | The accumulator may be an array |
| `SCAN` | Supported | — | Each call must answer one Value, or the Formula is refused (ADR-0845) |
| `BYROW` | Supported | — | Each call must answer one Value, or the Formula is refused (ADR-0845). A function named in the `LAMBDA`'s place, as in `BYROW(A1:C2,SUM)`, is one of the 16 `GROUPBY` offers |
| `BYCOL` | Supported | — | As `BYROW` |
| `MAKEARRAY` | Supported | — | Each call must answer one Value, or the Formula is refused (ADR-0845) |
| `ISOMITTED` | Supported | — | Of a `LAMBDA`'s parameter alone |

### Engineering

Admitted from Microsoft's documentation (ADR-0840).

| Function | Status | Priority | Notes |
|---|---|---|---|
| `BIN2DEC` | Supported | — | |
| `BIN2HEX` | Supported | — | |
| `BIN2OCT` | Supported | — | |
| `DEC2BIN` | Supported | — | |
| `DEC2HEX` | Supported | — | |
| `DEC2OCT` | Supported | — | |
| `HEX2BIN` | Supported | — | |
| `HEX2DEC` | Supported | — | |
| `HEX2OCT` | Supported | — | |
| `OCT2BIN` | Supported | — | |
| `OCT2DEC` | Supported | — | |
| `OCT2HEX` | Supported | — | |
| `BITAND` | Supported | — | |
| `BITOR` | Supported | — | |
| `BITXOR` | Supported | — | |
| `BITLSHIFT` | Supported | — | |
| `BITRSHIFT` | Supported | — | |
| `DELTA` | Supported | — | |
| `GESTEP` | Supported | — | |
| `ERF` | Supported | — | Exact, rounded once (ADR-0841) |
| `ERF.PRECISE` | Supported | — | |
| `ERFC` | Supported | — | |
| `ERFC.PRECISE` | Supported | — | |

### Database

Admitted from Microsoft's documentation (ADR-0840). A criterion is read as `COUNTIF` reads one, but a text
with no operator finds the texts that begin with it, and the rows of the criteria are alternatives.

| Function | Status | Priority | Notes |
|---|---|---|---|
| `DAVERAGE` | Supported | — | |
| `DCOUNT` | Supported | — | |
| `DCOUNTA` | Supported | — | |
| `DGET` | Supported | — | |
| `DMAX` | Supported | — | |
| `DMIN` | Supported | — | |
| `DPRODUCT` | Supported | — | |
| `DSTDEV` | Supported | — | |
| `DSTDEVP` | Supported | — | |
| `DSUM` | Supported | — | A criterion under a label that is not the list's (Excel's computed criterion) is refused |
| `DVAR` | Supported | — | |
| `DVARP` | Supported | — | |

### Statistical

| Function | Status | Priority | Notes |
|---|---|---|---|
| `LINEST` | Supported | — | Exact, each answer rounded once; spills. Variables of which one follows from the others are refused, where Excel leaves one out |
| `LOGEST` | Supported | — | As `LINEST` |
| `TREND` | Supported | — | As `LINEST` |
| `GROWTH` | Supported | — | As `LINEST` |
| `NORM.DIST` | Supported | — | Exact, rounded once (ADR-0841) |
| `NORMDIST` | Supported | — | |
| `NORM.INV` | Supported | — | |
| `NORMINV` | Supported | — | |
| `NORM.S.DIST` | Supported | — | |
| `NORMSDIST` | Supported | — | |
| `NORM.S.INV` | Supported | — | |
| `NORMSINV` | Supported | — | |
| `LOGNORM.DIST` | Supported | — | |
| `LOGNORMDIST` | Supported | — | |
| `LOGNORM.INV` | Supported | — | |
| `LOGINV` | Supported | — | |
| `PHI` | Supported | — | |
| `GAUSS` | Supported | — | |
| `CONFIDENCE.NORM` | Supported | — | |
| `CONFIDENCE` | Supported | — | |
| `CONFIDENCE.T` | Supported | — | |
| `Z.TEST` | Supported | — | |
| `ZTEST` | Supported | — | |
| `EXPON.DIST` | Supported | — | |
| `EXPONDIST` | Supported | — | |
| `WEIBULL.DIST` | Supported | — | |
| `WEIBULL` | Supported | — | |
| `GAMMA.DIST` | Supported | — | |
| `GAMMADIST` | Supported | — | |
| `GAMMA.INV` | Supported | — | |
| `GAMMAINV` | Supported | — | |
| `GAMMA` | Supported | — | |
| `GAMMALN` | Supported | — | |
| `GAMMALN.PRECISE` | Supported | — | |
| `CHISQ.DIST` | Supported | — | |
| `CHISQ.DIST.RT` | Supported | — | |
| `CHIDIST` | Supported | — | |
| `CHISQ.INV` | Supported | — | |
| `CHISQ.INV.RT` | Supported | — | |
| `CHIINV` | Supported | — | |
| `CHISQ.TEST` | Supported | — | |
| `CHITEST` | Supported | — | |
| `POISSON.DIST` | Supported | — | |
| `POISSON` | Supported | — | |
| `BETA.DIST` | Supported | — | |
| `BETADIST` | Supported | — | |
| `BETA.INV` | Supported | — | |
| `BETAINV` | Supported | — | |
| `F.DIST` | Supported | — | |
| `F.DIST.RT` | Supported | — | |
| `FDIST` | Supported | — | |
| `F.INV` | Supported | — | |
| `F.INV.RT` | Supported | — | |
| `FINV` | Supported | — | |
| `F.TEST` | Supported | — | |
| `FTEST` | Supported | — | |
| `T.DIST` | Supported | — | |
| `T.DIST.RT` | Supported | — | |
| `T.DIST.2T` | Supported | — | |
| `TDIST` | Supported | — | |
| `T.INV` | Supported | — | |
| `T.INV.2T` | Supported | — | |
| `TINV` | Supported | — | |
| `T.TEST` | Supported | — | |
| `TTEST` | Supported | — | |
| `FISHER` | Supported | — | |
| `FISHERINV` | Supported | — | |
| `BINOM.DIST` | Supported | — | |
| `BINOMDIST` | Supported | — | |
| `BINOM.DIST.RANGE` | Supported | — | |
| `BINOM.INV` | Supported | — | |
| `CRITBINOM` | Supported | — | |
| `NEGBINOM.DIST` | Supported | — | |
| `NEGBINOMDIST` | Supported | — | |
| `HYPGEOM.DIST` | Supported | — | |
| `HYPGEOMDIST` | Supported | — | |

## Excel's functions not in the queue

The rest of Excel's worksheet functions, as Microsoft documents them. None of them is queued: each
is `#NAME?` (ADR-0047), and none has a status or a priority until a row above catalogues it.
*(They were listed because a `LET` name was refused if it was the name of any of Excel's functions
(ADR-0181's note of 2026-10-11). The seventeenth Windows run saw Excel's keyboard take `SUM`, `IRR`
and `N` as `LET` names, so none is refused now. The list stays as the catalogue's account of what
Excel has beyond its rows, and `LetTests` binds each name-shaped one as a `LET` name.)*

`FunctionCatalogueTests` reads this list with the rows above: each name is listed once, under its own
letter, in order, and has no row. Cataloguing a function moves its name from here to a row; a
function Excel adds is listed here.

- **A**: `AREAS`
- **B**: `BAHTTEXT`, `BESSELI`, `BESSELJ`, `BESSELK`, `BESSELY`
- **C**: `CALL`, `CELL`, `COMPLEX`, `CONVERT`, `COPILOT`, `CUBEKPIMEMBER`, `CUBEMEMBER`,
  `CUBEMEMBERPROPERTY`, `CUBERANKEDMEMBER`, `CUBESET`, `CUBESETCOUNT`, `CUBEVALUE`
- **D**: `DETECTLANGUAGE`
- **E**: `ECMA.CEILING`, `EUROCONVERT`
- **F**: `FIELDVALUE`, `FILTERXML`, `FINDB`, `FORECAST.ETS`, `FORECAST.ETS.CONFINT`,
  `FORECAST.ETS.SEASONALITY`, `FORECAST.ETS.STAT`
- **G**: `GETPIVOTDATA`
- **H**: `HYPERLINK`
- **I**: `IMABS`, `IMAGE`, `IMAGINARY`, `IMARGUMENT`, `IMCONJUGATE`, `IMCOS`, `IMCOSH`, `IMCOT`,
  `IMCSC`, `IMCSCH`, `IMDIV`, `IMEXP`, `IMLN`, `IMLOG10`, `IMLOG2`, `IMPOWER`, `IMPRODUCT`,
  `IMREAL`, `IMSEC`, `IMSECH`, `IMSIN`, `IMSINH`, `IMSQRT`, `IMSUB`, `IMSUM`, `IMTAN`, `INFO`
- **J**: `JIS`
- **L**: `LEFTB`, `LENB`
- **M**: `MIDB`
- **P**: `PHONETIC`, `PY`
- **R**: `REGISTER.ID`, `REPLACEB`, `RIGHTB`, `RTD`
- **S**: `SEARCHB`, `SHEET`, `SHEETS`, `STOCKHISTORY`
- **T**: `TRANSLATE`
- **W**: `WEBSERVICE`

## Order of work

1. **The P1 Ready functions** — done, ticket 01. Their `uncertain` cases go to the next Windows run.
2. **The P1 Observe functions** — observed on October 3 and admitted in tickets 08–09 within
   explicit domains: the criteria of the `SUMIF` family and legacy lookups.
3. **The P1 Decide functions, to the user.** Done: `TEXT`, ticket 02 (ADR-0120), and `TODAY`,
   ticket 03 (ADR-0121, ADR-0122).
4. **The P2 Ready functions** — done, ticket 04.
5. **The P3 Ready functions** — done, ticket 05. No function is Ready any more.
6. **`LOG` and the trigonometric functions** — done, ticket 07. Their `uncertain` cases go to the
   next Windows run. The seventeenth Windows run answered them (2026-10-11).
7. **The October 3 Windows observation run is complete:** all 24 Observe functions and `LET`,
   `RAND`, `RANDBETWEEN`. Tickets 08–12 admit 21 functions within explicitly documented argument
   domains. Observation alone does not mark a function Supported.
8. **Financial iteration remains open**, ticket 13: the measured Excel results are available,
   but the tested candidate solvers do not meet the admission rule.
9. **LET and random functions need decisions**, tickets 14–15. Their observation is complete.
   *(Decided on 2026-10-10: item 11.)*
10. **Existing Supported functions' `uncertain` cases remain a separate Oracle backlog.** The
    October 3 run did not ask them, including LOG and trigonometry's remaining cases.
11. **The last Decide rows, decided with the user on 2026-10-10.** Ready: `RAND` and `RANDBETWEEN`
    (ADR-0180, ticket 15), `LET` (ADR-0181, ticket 14), `SUBTOTAL` and `AGGREGATE` (ticket 16),
    `ERROR.TYPE` (ticket 17) and `INDIRECT` (ticket 18). Blocked: `IRR`, `XIRR` and `RATE`, which
    are not pursued for now (ticket 13; Supported since 2026-12-24, ADR-0844). No row is Decide any more.
12. **Tickets 14 to 18 built** (2026-10-11): `ERROR.TYPE`, `SUBTOTAL`, `AGGREGATE`, `INDIRECT`, `LET`,
    `RAND` and `RANDBETWEEN` are Supported. Their `uncertain` cases, and the questions their tickets
    name, go to the next Windows run. No row is Ready any more.
13. **Excel's functions not in the queue are listed** (2026-10-11, ADR-0181's note of that date): a
    `LET` name is refused if it is the name of any of Excel's functions, as this file lists them, so
    the list beside the rows is what the engine refuses, kept equal to it by `FunctionCatalogueTests`.
    *(2026-10-11, the seventeenth run: Excel's keyboard took a function's name as a `LET` name, so the
    list is no longer what the engine refuses; see the list's paragraph.)*
14. **The area pass of 2026-10-12 asked the financial functions' open cases** (ADR-0202's note of
    that date, `verification/2026-10-12-windows-area/`). `PV` and `FV` read any `type`, and answer an
    `nper` that is not a whole number, or is negative, where every evaluation Excel's doubles leave gives
    the same double; where those part (half a period, a negative fraction, a rate of -1, and `FV` with a
    present value and a payment) and at a rate below -1 with a fractional `nper` they are refused until
    Excel is asked. `XNPV` is refused where the six evaluations it computes part (whole years, the days
    over 365 or times 1/365) and at a rate of -1 or below; 72 evaluations give its two observed doubles
    and part at most other inputs, which is the user's question. `PMT` reads `type` as they do; a non-whole or negative `nper` is
    refused, and five of its payments differ from Excel's by one to three units in the last place,
    which no evaluation searched explains, so whether it is corrected or refused is the user's
    question. `NPV` is Blocked: no evaluation searched gives every double Excel gave for it. Ticket 13
    holds both.
15. **The second area pass of 2026-10-12 asked what the first left open**
    (`verification/2026-10-12-windows-area-2/`). `PV` and `FV` raise 1+rate by a power that gives every
    double and Error Value Excel was observed to give for them, with the exponential and the logarithm
    correctly rounded: Excel's exponential is the correctly rounded one where glibc's is not (XNPV-013),
    and no observed double tells logarithms apart (FV-023 and PV-016 ask). `XNPV` divides by
    that power and sums from the first value, one of the two evaluations (4 candidates) that give its nine
    observed doubles, and is `#NUM!` below 0, a check of the rate none of them gives, which Excel gave at
    -0.5 to -2 and XNPV-020 asks at -0.01. They no longer refuse where the first round's readings parted.
    `PV` at a rate of -1 with an `nper` above 0, and `XNPV` at a rate of 0 and where its last addition
    nearly cancels, are refused until Excel is asked. `NPV` stays Blocked (none of 5,796 evaluations gives
    its 21 observed doubles); ticket 13 holds it.
16. **`PMT` is kept under an exception to ADR-0047** (decided with the user, 2026-10-12: its result may
    differ from Excel's in its last digits, the engine giving the exact payment rounded once): none of
    39,602 evaluations gives its 29 observed payments at a rate other than 0, and Excel's differed from the
    engine's at 19 of them by 1 to 11 units in the last place (PMT-026). *(The decision was taken on digits no
    format displays, and that holds at none of PMT-013 and PMT-026, below; "its last digits" is what was
    observed. Decided with the user on 2026-10-13: at the start of each period too the engine gives the exact
    payment rounded once. Excel's differs from the engine's at 23 of the 30 observed payments, at the end and at
    the start; at two of them, PMT-013 and PMT-026, both payments at the end, in the 15th significant digit.)* Its cases that differ are recorded as
    differences by that decision. 0.1.0 lists its last digits under Known limitations (ADR-0202). `NPV` is not
    part of the exception.
    *(2026-10-12, the third and fourth rounds, the branch's application, not the user's; three questions of it
    were put to the user, and decided on 2026-10-13: the exception holds at the 15th digit, the bound of 2^6 is
    kept, and the payment at the start is rounded once.)* Where it answers, the engine holds the payment at the end of each period
    between bounds that decide its double, (1+rate)^nper - 1 raised from the rate itself, so that it is the exact
    payment rounded once however small the rate (PMT-011, PMT-012). At the start it divided that double by 1+rate
    and rounded again, which gave Excel's double at PMT-008, but lay a unit from the exact payment at the start
    rounded once there, at PMT-014, 015, 025 and 029, where Excel's double lies on the other side of it, and at
    20% of the payments at the start `pmt_exact.py` draws. *(2026-10-13, decided with the user: the payment at
    the start is the exact payment at the start rounded once, as the exception names; it is a unit from Excel's
    at PMT-008, 009, 010 and 019, and a unit nearer Excel's at PMT-014, 015, 025 and 029.)* `spikes/exsheet-financial-evaluation/pmt_exact.py`
    checked 20,000 inputs against Python's decimal at 1200 digits, tiny, subnormal and negative rates and
    fractional and tiny `nper` among them. At PMT-013 and PMT-026, at the end, Excel's double and the exact
    payment rounded once differ in the 15th significant digit, which General shows; at PMT-025, at the start,
    they agree there, as the engine's double now does. PMT's readings are the evaluations within 64
    units in the last place of Excel's at every observed payment: (1+rate)^nper - 1 through log1p and expm1, an
    x87's FYL2XP1 and F2XM1, or exact, in every form that comes so near, and LibreOffice's `ScGetPMT`. Where
    they part in kind, or beyond the last digits, `PMT` refuses until Excel is asked (PMT-034 to PMT-053;
    `Search.cs --refusals` runs them with a double's range over 20,096 inputs, and `--pmt-readings` over
    `pmt_exact.py`'s 20,000): at a rate of -1 with periods, below -1 with a whole `nper` or an odd root, where a
    quantity they compute passes a double's range or falls below its normal numbers, at a growth below 2^-52,
    with no periods at the start, and where one magnifies its own roundings more than 2^6 times, so that they
    give 0, numbers of the other sign or of a few digits, or an Error Value (pv g and fv nearly cancelling, as at
    =PMT(0.1,2,1000,-1210); a growth far below 1 taken as 1 + (g-1); the exponent's rounding; and at the start a
    tiny `nper`, whose nper+1 rounds to 1, or a rate far above 1). Where it answers, every reading run lies
    within 93 units in the last place of its payment.

The retained evidence is `verification/2026-10-03-windows-functions/`. New corpus cases preserve
its IDs, typed fixtures and exact numeric expectations. A deliberate refusal keeps Excel's
observed result in `excelExpect` and names ADR-0047 in `engineDiffersByDecision`. A refusal is the
Formula's, and every Formula's that reads its cell, which no Formula catches (ADR-0047, 2026-10-12,
decided with the user). The engine's
README lists the admitted domains; broadening one requires evidence, not a relaxed assertion.
17. **The rest of Excel's functions, from Microsoft's documentation** (2026-12-24, asked for by the user, ADR-0840), in
    groups: the statistics (ticket 19) first, then `LOOKUP`, the information functions and the calendar ones (ticket 20), then whole numbers, matrices, engineering and text (ticket 21), then the database functions and the regressions (ticket 22), then the probability distributions (ticket 23, ADR-0841),
then the functions that reshape arrays (ticket 24, ADR-0840), then those that take texts apart (ticket 25, ADR-0842). Beside Excel's,
the functions an application declares (ticket 26, ADR-0843). A case the documentation leaves open is refused, and its
    `uncertain` and `documented` cases go to Excel by `oracle.ps1 -Area` before the next release candidate.
