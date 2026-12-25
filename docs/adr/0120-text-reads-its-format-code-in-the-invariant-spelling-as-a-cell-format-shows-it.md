# TEXT reads its format code in the invariant spelling, and shows a Value as a cell format would

*(Decided with the user on 2026-10-03, from the function catalogue's P1 Decide list,
`docs/specs/exsheet-functions/spec.md`.)*

`TEXT(value, format_text)` formats a Value with a number format code given as text. Excel reads
that code in the system's locale: German Excel writes a year `"JJJJ"`, and `"yyyy"` there is not a
year. The code is a string inside the Formula, so a workbook written in one locale reads its `TEXT`
codes differently in another.

[ADR-0047](./0047-the-formula-engine-is-exsheets-own-and-answers-as-excel-or-not-at-all.md) writes
every Formula in one spelling, whatever the Sheet's culture: English function names, `,` between
arguments, `.` as the decimal separator. A `TEXT` code read in the Sheet's culture would make the
same Formula mean two things.

## The decision

- **`format_text` is read in the invariant spelling, under every culture.** It is the code a cell
  format records ([ADR-0071](./0071-a-sheets-cell-format-is-document-data-painted-on-white-paper.md),
  `NumberFormat`): `y m d h s` for dates and times, `,` grouping thousands, `.` marking decimals.
  `TEXT(A1,"yyyy-mm-dd")` is a date under en-US, ja-JP and de-DE alike.
- **The result is what a cell in that format shows, under the Sheet's culture.** Separators, month
  and day names are the culture's, as a formatted cell's are. `TEXT(1234.5,"#,##0.00")` is
  `1,234.50` under en-US and `1.234,50` under de-DE. One renderer serves both, so `TEXT` and a cell
  format cannot drift apart.
- **A code is read as written, never as the built-in format it spells.** `"m/d/yyyy"` is Excel's
  built-in short date, which a cell shows in the culture's own pattern (`2026/09/26` under ja-JP).
  Typed into `TEXT`, it is a code of its own and shows `9/26/2026`, as written.
- **Width plays no part.** A number never becomes `####` for want of a column. A Value that the
  format cannot show at all, such as a negative number in a date format, is `#VALUE!`.
- **A colour in the code is ignored.** `TEXT` returns text, and text carries no colour.
- **The value is coerced as Excel's `TEXT` coerces it.** A blank is 0. Text that reads as a number
  under the Sheet's culture is that number. Other text goes to the code's text section, or stays as
  it is when there is none. A boolean stays `TRUE` or `FALSE`. An Error Value is the result.

## Refused until a Windows run answers

Under ADR-0047's rule, a code or a Value whose Excel answer is not known gives an Error Value, never
another answer:

- **A code outside `NumberFormat`'s subset** is `#VALUE!`: conditions, locale and elapsed-time
  brackets, fractions, `*` fill, and the rest `NumberFormat` refuses for a cell.
- **`General` with a number whose General text is longer than 11 characters** is `#VALUE!`. Excel
  is reported to fit `TEXT`'s General to a width, as it fits a cell's. Which width it uses is to be
  observed. Below 11 characters every reading agrees.
- **An empty `format_text`** is `#VALUE!`.

*(2026-10-12)* **The seventeenth Windows run answered two of these, and they follow Excel's answer.**

- **`General` is General fitted to 11 characters**, as a cell's General is fitted to its column:
  `TEXT(1/3,"General")` is `0.333333333` (TEXTFN-017). So `TEXT(0.00001,"General")` is `0.00001`, as a cell
  shows it, and not General in full, `1E-05`.
  - The run asked a positive number only. Two readings it did not settle stay `#VALUE!` until Excel is asked
    *(both answered by the area pass: see the note of 2026-10-12, the area passes, below)*.
  - A negative number whose General differs as its minus sign takes one of the 11 characters or not
    (`-1/3`: `-0.33333333` or `-0.333333333`; TEXTFN-025).
  - A number under a lone `@`, which shows numbers in General, whose fitted General is not its General in full
    (`1/3`; TEXTFN-028).
- **An empty `format_text` shows a number as empty text** (TEXTFN-018). Text and booleans are coerced as for any
  code without a text section: text stays as it is, and a boolean stays `TRUE` or `FALSE` (TEXTFN-023 and 024,
  observed by the area pass).
- **Fractions and conditions stay refused.** Excel answers `TEXT(4.34,"# ?/?")` with `4 1/3` and
  `TEXT(5,"[<=9]0;0.0")` with `5` (TEXTFN-019, 020). ADR-0202 lets a function refuse the arguments where it
  disagrees, and the reason is this ADR's "One renderer serves both".
  - `TEXT` shows what a cell format shows. Admitting a fraction or a condition is a cell-format feature (Format
    Cells, a document's codes, painting), not a correction to `TEXT`.
  - One fraction does not pin Excel's approximation: which denominators it searches, and how it breaks a tie.
  - Both cases record Excel's answer beside the refusal.

*(2026-10-12, the area passes)* **Both readings the seventeenth run left open are answered, and follow Excel's
answer** (`verification/2026-10-12-windows-area/` and `-area-2/`, ADR-0202). `TEXT(-1/3,"General")` is
`-0.333333333` (TEXTFN-025) and `TEXT(1/3,"@")` is `0.333333333` (TEXTFN-028).

- **`General` is General at its own limit, 11 characters, as a wide column shows a positive number (GW-004), and
  the minus sign is not one of them**: a negative number takes one character more than its magnitude, of eleven
  digits and of twelve alike (TEXTFN-029, 030).
- **A code of a text section alone, such as `@`, shows a number as `TEXT`'s General does**, fitted to those 11
  characters, and not as General in full: a negative number, twelve digits, a small number and a section with a
  literal, which is left out (TEXTFN-031 to 034).
- Every case of `text.json` is `observed`.

*(2026-12-24)* **Fractions, conditions, locale and elapsed-time brackets and `*` fill are read, by a cell and by
`TEXT` alike** ([ADR-0830](./0830-a-number-format-reads-the-codes-practical-workbooks-carry-and-an-accounting-format-fills-its-cell.md)).
SheetJS's data, generated by Excel, settled the fraction's approximation, which is what kept them out. TEXTFN-019 and
020 now answer as Excel does, `4 1/3` and `5`. What this section and the note below say of them is the record of
2026-10-12.

## What differs from Excel, by decision

- **Under a culture whose Excel spells codes in its own language** (de-DE, fr-FR, …), a Formula
  written there for Excel uses the local codes. ExSheet reads them as invariant codes. `"JJJJ"` is
  not a code ExSheet reads, so it is refused with `#VALUE!` rather than shown some other way. Under
  en-US, en-GB and ja-JP, Excel's codes are the invariant ones, and the answers are the same.

*(2026-10-12)* The seventeenth run read it under de-DE. German Excel answers `TEXT(1234.5,"#,##0.00")` with
`1234,5000`, because it reads `,` as its decimal separator and `.` as its grouping, so the invariant code is
another code to it. ExSheet shows `1.234,50`. The case records Excel's answer beside ExSheet's (TEXTFN-009). Fractions and conditions are refused by decision too, with Excel's
answers recorded beside the refusals (TEXTFN-019, 020; the note under "Refused until a Windows run
answers").

## Considered options

- **The Sheet's culture, as Excel does.** Rejected: the same Formula would mean two things in two
  cultures. It also breaks ADR-0047's one spelling for every Formula.
- **Both spellings, the invariant one first.** Rejected: a code can read differently in the two
  spellings. Under de-DE, `"0,00"` is two decimals to German Excel and a thousands separator to the
  invariant reading. Guessing between them is the quiet wrong answer this project refuses.

## Consequences

- `TEXT` joins the declared set (ADR-0047's dated additions). Its row in the catalogue is
  Supported, and its cases are in the Excel case corpus. The cases not settled by Microsoft's
  documentation are marked `uncertain` for the next Windows run.
- A Consumer who localises the Formula Bar in future (ADR-0047 keeps localised syntax out of the
  first version) translates `TEXT` codes along with function names. Both are display over the same
  stored form.
