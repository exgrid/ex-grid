# Functions are admitted from Microsoft's documentation, and refused where it leaves a case open

*Decided on 2026-12-24, in the project thread "ExSheet の関数を増やす". The user asked for the functions Excel has and
ExSheet does not to be built, group by group (items 6 to 9 of the comparison with other spreadsheet components). The
rule for admitting one is ADR-0047's and does not change; how it is met for a function no Windows run has asked Excel
about, and what follows here, is this thread's, said in the pull requests for the user to see.*

## Context

ADR-0047 admits a function when it matches Excel or refuses. Every function admitted before this one was read against
Excel itself, by a Windows run made before it was built or shortly after. 148 of Excel's 525 names were declared that
way. The functions that are left are many and mostly plain arithmetic that Microsoft's reference states in full, with
worked examples. Waiting for a run before each group would leave them all `#NAME?`, and a Formula with one of them is
refused whole.

## Decision

1. **A function is built from its page in Microsoft's reference.** What the page states is the behaviour: the
   formula, what is truncated, which argument gives which Error Value, what text, booleans and blanks do in a range
   and typed. The page's examples are corpus cases of source `documented`, to the digits the page shows.
2. **What the page leaves open and a user would meet is refused** (ADR-0047's refusal: the Formula is `#VALUE!` or
   `#NAME?`, and no Formula catches it), and the refusal is named in the catalogue row. What the page says in words
   and shows no example of is a corpus case of source `uncertain`. Both kinds are asked of Excel by
   `oracle.ps1 -Area` before the next release candidate, as ADR-0208 requires, and an answer that differs corrects
   the engine.
3. **Excel's last digits are not claimed.** A result is computed in doubles as the page writes the formula, by a
   method that keeps the digits where the plain one loses them, and both engines give the same double. Where Excel is
   later seen to give another last digit, the difference is recorded as the case's, not silently accepted.
4. **A 3D Reference is read as a range by the functions Microsoft lists for one** (`AVERAGEA`, `MAXA`, `MINA`,
   `STDEV`, `STDEVA`, `STDEVP`, `STDEVPA`, `VAR`, `VARA`, `VARP`, `VARPA`, `HSTACK` and `VSTACK`, beside the ones
   declared before) **and refuses the Formula of any other function admitted here**, because each function Excel was
   asked about answered in one of five ways (ADR-0331 section 7) and the reference does not say which.
5. **An older name is the same function** as the one that replaced it, where Microsoft says so: `STDEV` is
   `STDEV.S`, `RANK` is `RANK.EQ`, `PERCENTILE` is `PERCENTILE.INC`. It keeps its own name in the Formula and in the
   file.
6. **The two engines are held together by a differential run of their own**
   (`packages/sheet-engine/differential/functions.differential.ts`): random calls of each function over numbers,
   texts, booleans, blanks and Error Values, every answer compared by its bits.

## The first group: statistics

`AVERAGEA`, `MAXA`, `MINA`, `STDEVA`, `STDEVPA`, `VARA`, `VARPA`; `STDEV`, `STDEVP`, `VAR`, `VARP`, `RANK`;
`RANK.AVG`; `SUMSQ`, `SUMX2MY2`, `SUMX2PY2`, `SUMXMY2`; `PERCENTILE`, `PERCENTILE.INC`, `PERCENTILE.EXC`;
`QUARTILE`, `QUARTILE.INC`, `QUARTILE.EXC`; `PERCENTRANK`, `PERCENTRANK.INC`, `PERCENTRANK.EXC`; `MODE`,
`MODE.SNGL`, `MODE.MULT`; `GEOMEAN`, `HARMEAN`, `TRIMMEAN`; `AVEDEV`, `DEVSQ`; `SKEW`, `SKEW.P`, `KURT`; `CORREL`,
`PEARSON`, `RSQ`; `COVAR`, `COVARIANCE.P`, `COVARIANCE.S`; `SLOPE`, `INTERCEPT`, `STEYX`, `FORECAST`,
`FORECAST.LINEAR`; `FREQUENCY`; `STANDARDIZE`; `PROB`.

`AGGREGATE` answers its function numbers 13 and 16 to 19 with them, as Excel was seen to (AGGREGATE-027 to 031,
IFERROR-018, which were refused until now).

Refused, and asked: `PERCENTRANK` for an `x` just above a number that appears more than once, and over a single
number; `FREQUENCY` with bins that are not numbers in ascending order; `PROB` with a probability of 0, which the page
calls an error and its formula does not; the `SUMX2MY2` family with no pair of numbers.

## The second group: lookup, information and the calendar

`LOOKUP`, `ADDRESS`, `FORMULATEXT`; `N`, `T`, `TYPE`, `ISERR`, `ISEVEN`, `ISODD`, `ISLOGICAL`, `ISNONTEXT`, `ISREF`,
`ISFORMULA`; `TRUE()`, `FALSE()`; `WEEKNUM`, `ISOWEEKNUM`, `DAYS360`, `NETWORKDAYS.INTL`, `WORKDAY.INTL`, `DATEVALUE`,
`TIMEVALUE`.

- **`LOOKUP` answers over an unsorted vector in one case**: a number or a text greater than every Value of its kind in
  the vector finds the last of them, and Error Values, blanks and Values of another kind are passed over. The page asks
  for ascending order and says nothing of this, but `LOOKUP(2,1/(A1:A9="x"),B1:B9)` and `LOOKUP(9.99E+307,A:A)` are in
  workbooks everywhere for exactly it, and any search that halves a vector ends there, since every comparison sends it
  onwards. Any other vector not in ascending order is refused, as `VLOOKUP`'s is. The cases are `uncertain` and are
  asked of Excel.
- **`FORMULATEXT` and `ISFORMULA` read a Formula, not a Value**, and depend on the cell as any Reference does, so a
  Formula rewritten by an inserted row is read again. Their own cell is `#CIRC!`, where Excel answers: a limit of this
  engine, said in the catalogue.
- **The corrected file names**: `NETWORKDAYS.INTL`, `WORKDAY.INTL` and `ECMA.CEILING` are written without `_xlfn.`,
  as the grammar in \[MS-XLSX\] lists them; the engine wrote them prefixed before.

Refused, and asked: `LOOKUP` with a result vector of another size; `ADDRESS` with an empty sheet name; `TYPE` and
`ISFORMULA` of several cells, and `ISFORMULA` and `FORMULATEXT` of a cell another cell's array covers; `ISEVEN` and
`ISODD` of a boolean; `WEEKNUM` of serial 0, and an ISO week before March 1900; `DAYS360` by the US method on
February's last day, where the page's rule and the answers people report part, and backwards from a 31st;
`DATEVALUE` of a time alone, `TIMEVALUE` of a date alone, and a text ExSheet does not read as a typed date.

## The third group: whole numbers, matrices, engineering and text

`CEILING`, `FLOOR`, `CEILING.PRECISE`, `ISO.CEILING`, `FLOOR.PRECISE`, `EVEN`, `ODD`, `QUOTIENT`, `GCD`, `LCM`, `FACT`,
`FACTDOUBLE`, `COMBIN`, `COMBINA`, `PERMUT`, `PERMUTATIONA`, `MULTINOMIAL`, `SQRTPI`, `SERIESSUM`, `ROMAN`, `ARABIC`,
`BASE`, `DECIMAL`; `MMULT`, `MDETERM`, `MINVERSE`, `MUNIT`; the twelve conversions from `BIN2DEC` to `OCT2HEX`,
`BITAND`, `BITOR`, `BITXOR`, `BITLSHIFT`, `BITRSHIFT`, `DELTA`, `GESTEP`; `CHAR`, `CODE`, `UNICHAR`, `UNICODE`, `CLEAN`,
`FIXED`, `DOLLAR`, `VALUETOTEXT`, `ARRAYTOTEXT`, `ENCODEURL`, `ASC`, `DBCS`.

- **What has a whole or an exact answer is computed exactly and rounded once**: the factorials and counts, `MDETERM` and
  `MINVERSE`, of the doubles the cells hold. A matrix of 2, 4; 1, 2 has determinant 0 and no inverse, and is answered so. Excel eliminates in rounded
  arithmetic, and its page says that a singular matrix may give a determinant such as 1E-16 in place of 0; its last digits
  can therefore differ from these, and the exact answer is the one given. A matrix of more than 64 rows is refused,
  because exact arithmetic on it takes too long.
- **A character the computer's own settings decide is refused**: `CHAR` and `CODE` answer 1 to 127, which every
  character set of Windows shares. `UNICHAR` and `UNICODE` answer all of them.
- **`DOLLAR` answers under en-US**, whose currency it writes, and is refused under another culture. `ASC` and `DBCS`
  answer under a Japanese culture; under another, a text with nothing to change is itself and any other is refused. A
  Japanese Excel shows `DBCS` as `JIS`, and the file says `DBCS`.
- **`ENCODEURL` refuses `~`, `!`, `*`, `'`, `(` and `)`**, which encoders disagree on, until Excel is asked.

Left out: `BAHTTEXT` and `PHONETIC`, which read what ExSheet does not hold; the functions that count bytes
(`LENB` and its kin), whose answer depends on the language Excel runs in; and `CELL`, `INFO`, `SHEET`, `SHEETS` and
`AREAS`, which ask about the workbook and not about Values.

Refused, and asked: `CEILING` and `FLOOR` with a significance of 0; a boolean or a text in a range `GCD`, `LCM` and
`MULTINOMIAL` read; `FACTDOUBLE(-1)`; `COMBINA` of fewer items than are chosen; `ARABIC` of numerals `ROMAN` writes in
none of its forms; `DECIMAL` where its page says "`#NUM!` or `#VALUE!`"; `SERIESSUM` at 0; and places past 10.

## The fourth group: the database functions and the regressions

`DAVERAGE`, `DCOUNT`, `DCOUNTA`, `DGET`, `DMAX`, `DMIN`, `DPRODUCT`, `DSTDEV`, `DSTDEVP`, `DSUM`, `DVAR`, `DVARP`;
`LINEST`, `LOGEST`, `TREND`, `GROWTH`.

- **A database function's criterion is read as `COUNTIF` reads one**, with the one difference Excel's advanced filter
  has: a text with no operator finds the texts that begin with it, and `="=text"` those that equal it. The criteria of
  one row must all hold, the rows are alternatives, and a blank cell asks nothing.
- **A regression is solved exactly**: the normal equations in whole numbers, from the doubles in the cells, and each
  answer rounded once. Excel solves in rounded arithmetic, so its last digits can differ; Microsoft's own examples agree
  to every digit printed. Where one variable follows from the others Excel leaves one out by a tolerance of its own;
  the question then has no one answer, and it is refused.

Refused, and asked: a criterion under a label that is not the list's, which is Excel's computed criterion; `<>text`
where a record only begins with the text; a number's criterion against a text that reads as it; `DGET` of a blank; the
statistics of a regression that leaves nothing over, or has no more observations than coefficients.

## The fifth group: arrays taken apart and put together

`VSTACK`, `HSTACK`, `TAKE`, `DROP`, `CHOOSECOLS`, `CHOOSEROWS`, `EXPAND`, `TOCOL`, `TOROW`, `WRAPROWS`, `WRAPCOLS`,
`TRIMRANGE`, `RANDARRAY` and `PERCENTOF`.

- **`TAKE`, `DROP` and `TRIMRANGE` give a Reference when they are given one**, as `INDEX` and `OFFSET` do, so
  `=ROW(TAKE(A2:C4,-1))` is 4 and `SUMIF` takes one as its range. Their pages do not say it; Excel's trim references
  (`A1.:.E10`) are `TRIMRANGE` of the range, and three independent accounts of the functions name all three among
  those that return cell references. Asked of Excel in `ExcelCases/taking.json`.
- **A blank cell in an array put together is still blank inside a Formula and shows 0 when it spills**, as
  `TRANSPOSE`'s is (ADR-0125).
- **`RANDARRAY` has one draw, as a call of `RAND` has** ([ADR-0180](0180-rand-and-randbetween-draw-from-the-sheet-seed-and-draw-again-at-each-change.md)),
  and its numbers are the ones SplitMix64 gives when it is started from that draw, row by row. The same Entries, seed
  and count of changes give the same array.
- `VSTACK` and `HSTACK` read a 3D Reference, one array from each Sheet of the span, as Microsoft's list of the functions
  that take one says. The others refuse it.

Refused, and asked: a blank cell as a count of `TAKE` or `DROP`; an argument of `VSTACK` or `HSTACK` that is one Error
Value or left empty; an `ignore` that is none of `TOCOL`'s four; a text among an array of column numbers; `TRIMRANGE`
of a range with nothing in it; whole draws between fractional bounds.

## Considered options

- **Observe each function first, as before.** Kept for what documentation cannot settle (the financial functions'
  records of 2026-10-03 are used as they are). For the rest it puts the user at a Windows PC before anything can be
  used, and the reference already answers most of what a run would ask.
- **Answer the open cases as LibreOffice or the obvious reading does.** That is the quietly wrong answer ADR-0047
  refuses: `PERCENTRANK` alone has LibreOffice round where Excel's page cuts.
