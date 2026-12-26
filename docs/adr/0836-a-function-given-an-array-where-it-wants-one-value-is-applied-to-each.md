# A function given an array where it wants one Value is applied to each

*Decided on 2026-12-24, in the project thread that builds items 1 to 5 of the gap analysis, "ExSheet opens a practical
Excel file", which the user asked to have built. What was chosen inside that is this ADR's, and is open to them. It
carries out what ADR-0125 left as "Not yet: functions lifted over arrays".*

## Context

Excel 365 applies a function to each Value of an array where it wants one: `ROUND(A1:A3,0)` is three Values. ExSheet
refused the whole Formula. So `=SUM(SUMIF(A:A,{"East","West"},C:C))`, `=MAX(IF(B2:B9="Tea",C2:C9))` and
`=SUM(LARGE(C2:C9,{1,2,3}))`, which practical workbooks are full of, were `#VALUE!`, and an `.xlsx` that held an array
formula around one of them did not answer as Excel had.

ADR-0125 expected a pass for every function of the declared set. One is enough: the call is made once for each Value,
with that Value alone in the argument's place, by the evaluator, before the function is asked.

## Decision

### 1. One call for each Value

Where an argument that wants one Value is given several, the function is applied to each and its answers are an array.
Arrays given to several such arguments are paired as an operator pairs them (ADR-0125): one Value, one row or one column
is repeated, and past an array's end the Value is `#N/A`. Each call is an ordinary one. A range's Value is given as its
cell, so a blank, or a number typed as text, is read as it would be alone; an Error Value is that element's answer, and
the others stand.

Which arguments want one Value is what ADR-0834 already holds for every declared function, a case for each. An argument
the function reads as a range (`SUM`'s, `SUMIF`'s first) is handed to every call whole.

### 2. What a function hands on

`IF`'s values, and `CHOOSE`'s, `IFS`'s and `SWITCH`'s, and the fallback of `IFERROR` and `IFNA`, do not make the call an
array by themselves: `=IF(TRUE,A1:A3)` is the range. Where the test is an array, they are paired with it.

**An empty cell handed on is 0 in the array**, so `=MIN(IF(A1:A5<>"Tokyo",B1:B5))` counts one. A Microsoft Q&A answer
(4945954) records Excel's 0 for that Formula, with `IF(B1:B5<>"",…)` as the remedy.

An array given only as the fallback is not read where the first argument is no error: `=IFERROR(1,{1,2})` is 1.

An argument whose text shows one Value is still computed only when the function asks for it, so `=IFERROR(A1,…)`
computes no fallback it does not need. One that may be an array is computed first; what refused it refuses the Formula
only if it is read.

### 3. The Analysis ToolPak's functions

`EOMONTH`, `EDATE`, `NETWORKDAYS`, `WORKDAY`, `YEARFRAC`, `MROUND` and the others that came from the ToolPak (`ISEVEN`,
`WEEKNUM`, `BIN2DEC`, `PRICE`, …, which ADR-0840 admitted) are applied to an array's Values and never to a
range's, as Excel has it: `=EOMONTH(+A1:A3,0)` spills, and `=EOMONTH(A1:A3,0)` is `#VALUE!`, here the Formula's refusal.
Those that read an argument whole keep it so: `GCD`'s, `LCM`'s, `MULTINOMIAL`'s and `XIRR`'s, `FVSCHEDULE`'s rates.
`NETWORKDAYS.INTL` and `WORKDAY.INTL` came later, and no page says what a range of dates is to them, so they are taken the
same way. A function added to the declared set that came from the ToolPak needs its line in `Lifting` (`lifting.ts`).

### 4. What stays refused

- **An element that would itself be several Values**: `XLOOKUP` with an array of keys and several columns to return,
  `INDEX` with an array and a 0, `SEQUENCE`, `OFFSET` and `INDIRECT` given an array. Excel's arrays hold no arrays, and
  it answers with part of the result, or an Error Value, by rules that were not observed.
- **An array where a function reads it whole otherwise**: `TEXTJOIN`'s delimiters, which Excel takes in turn, and
  `XLOOKUP`'s and `XMATCH`'s modes.
- **An argument that says which part of an array is wanted, or how it is made** (`TAKE`'s rows, `LINEST`'s constant): each
  element would be an array.
- **`RANDBETWEEN` and `XNPV`'s rate**: each element would need a draw of its own (ADR-0180), and the other was not
  observed.

The refusal is the Formula's, as every refusal is (ADR-0047).

### 5. The shape of a refused Formula

A refused Anchor spills refusals over its array's shape where the text settles it (ADR-0125, 2026-10-13). The text now
settles it through a function too: `=LEN(A1:A3)` is three cells, and `=IF(A1:A3>1,B1:B3)` three. That ends one of the
Known limitations of `0.1.0` (ADR-0202) for such calls; `FILTER` and its kin stay as they were.

### 6. Array formulas of a file

ADR-0834 opens a Formula entered with Ctrl+Shift+Enter where a spilling Formula fills the same cells with the same
Values. Three things follow here:

- One around a lifted function answers as it did in Excel: `{=MAX(IF(…))}` opens as `=MAX(IF(…))`.
- `{=INDEX(B1:B9,SMALL(IF(…),1))}`, the usual way to list matches before `FILTER`, opens as it stands. If the index it
  computes were 0, for the whole column, its cell would show the first Value as in Excel, and more would spill beside
  it: a difference the reader sees, not another figure.
- `=@(…)`, an array's first Value, is saved as an array formula of one cell and no longer as `SINGLE`, which Excel 2019
  and LibreOffice do not know.

## Consequences

- `=ROUND(A1:A3,0)` and its like spill where they were `#VALUE!`, so cells below an existing one may fill.
- Thirteen recorded cases in which Excel lifted and ExSheet refused, by decision, are now Excel's answer in both engines
  (IF-014, IFERROR-009 and 017, UNIQUE-019 and nine more).
- The work is one call for each Value. `=SUM(1/COUNTIF(A1:A5000,A1:A5000))` scans 5000 cells 5000 times, as 5000
  `COUNTIF` cells would.
- **Only those thirteen were run on Excel.** The rest follows Microsoft's documentation, what is known of the ToolPak's
  functions (Exceljet, "Why some Excel functions won't spill"), and a comparison with LibreOffice, where 52 Formulas
  agreed and three parted, over an empty cell `IF` hands on and a Value past an array's end, where Excel's documented
  answers were taken.
- `TYPE` is not applied: it answers 64 for an array, as Excel does. A `LAMBDA` and an application's own function (ADR-0845,
  ADR-0843) are given what is written, whole.
- What an empty cell handed on is to `&` (`=IF({1;1},A1:A2)&"x"`) follows from the 0, and was not asked of Excel.
