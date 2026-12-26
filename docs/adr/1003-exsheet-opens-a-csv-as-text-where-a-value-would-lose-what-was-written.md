# ExSheet opens a CSV, and a field stays text where a Value would lose what was written

*Decided on 2026-12-26, in the project thread that builds the data formats the user chose to have built ("all ten", 2026-12-26),
for 0.7.0. This is item 4, "ExSheet opens and saves a CSV". What is chosen inside that is this ADR's, and is open to them.*

## Context

ExSheet opened an `.xlsx` ([ADR-0330](./0330-exsheet-opens-and-saves-xlsx-with-a-reader-and-writer-of-its-own.md)) and no CSV. A CSV
could be read into a Snapshot only, under a declared Schema ([ADR-0064](./0064-the-snapshot-is-the-familys-immutable-data-held-in-columns.md)),
which is right for a pivot, whose columns are known, and wrong for a sheet, which takes any file and has no columns to declare.

The spreadsheets that open a CSV read each field as if it were typed, and that has cost their users data for thirty years:
`00123` becomes 123, the last digit of a sixteen-digit card number becomes 0, `3-4` becomes a day in March, and the names of
genes were changed so that Excel would leave them alone. Excel has since had settings to turn some of it off. None of them tells
the user what was changed.

## Decision

### 1. It is ExSheet.Xlsx's, over two pieces that stand by themselves

`CsvWorkbookReader.ReadAsync` and `CsvWorkbookWriter.WriteAsync` are in `ExSheet.Xlsx`, `openCsvWorkbook` and `saveCsvWorkbook` in
`@ex-grid/sheet-xlsx`: the package that turns files into Workbooks and back. An application with a Sheet in it that opens files
carries it already. Its name says one of its two formats, which its description makes up for.

- **`CsvRecordReader`** of `ExGrid.Data` (`openCsvRecords` of `@ex-grid/data`) reads a CSV's records as the texts written in them:
  no header, no kinds, no Schema, records of any length. It is the CSV reader the family has (its separators, encodings, quotes,
  comments, gzip, limits and pacing: [ADR-1001](./1001-a-csv-is-read-as-the-tools-that-write-one-leave-it.md)), stopped before its Schema. It is public, because a
  preview or a mapping dialog of an application's own needs the same.
- **`ConstantReading.Read`** of `ExSheet.Engine` (`readConstant`) reads one field as section 2 says. It is public for a reader of another
  text format.
- *(Rejected: a package of its own, `ExSheet.Csv`. The user chose no new package for these ten items, and nobody opens a CSV into
  a Sheet who does not also save it as an `.xlsx`.)*

### 2. A field is a Value only where nothing written is lost

A field is read as typing reads it ([ADR-0048](./0048-a-sheet-document-holds-entries-and-exsheet-holds-the-one-undo-stack.md)), and stays text, saying why, where the Value
would not hold all that is written:

| Reason | For example | What a Value would lose |
|---|---|---|
| `LeadingZeros` | `00123` | The zeros of a code |
| `TooManyDigits` | `4000123412341234`; a time finer than a microsecond | Digits: a cell holds fifteen before its decimal separator |
| `Exponent` | `12E5`, with no sign and no decimal separator | That it is a part's number. A program writes `1.2E+6` |
| `PlusSign` | `+81312345678` | The plus of a telephone's number |
| `Date` | `3-4`, `9/30/26`, `Sep 2026`, `3:1` | That nobody said the year, its century, or the day |
| `Offset` | `2026-09-30T12:00:00Z` | The offset from UTC, which no cell holds |
| `AnotherCulture` | `1.234,56` under en-US | Nothing: it is text for typing too. It is said because the user expects a number |
| `Formula` | `=A1+1` | A file's text never becomes a Formula |

- **What is read**: numbers under the culture, with its group separators; percentages; `TRUE` and `FALSE`; the Error Values' names;
  a date that says its day, its month and a year of four digits, in the culture's order; a time with minutes of two digits; and
  ISO 8601's dates and date-times under every culture, to the microsecond, because that is what programs write.
- **A fraction is read to the nearest double, whatever its digits.** Typing keeps fifteen
  ([ADR-0047](./0047-the-formula-engine-is-exsheets-own-and-answers-as-excel-or-not-at-all.md)); a program that wrote `0.30000000000000004` wrote that double and no
  other, and a file saved here opens as it was.
- **Each field is judged by itself**, not by its column. A column of codes in which one has no leading zero opens as text and
  numbers. Judging the column would need the whole of it before its first cell is known, and would turn a million amounts into
  text for one `00` among them. **`TextColumns`** is how a user who sees it says so, and `AllText` keeps every field.
- **`KeptAsText` is returned**, by column and reason, with how many there are and the first cell and its text. ExSheet shows no list of its
  own, as with the Open Report: the application tells its user.
- *(Rejected: reading as Excel does, with an option to be careful. The first rule of this family is to say a thing cannot be done
  rather than be quietly wrong, and a user who does not know the option is the one it hurts.)*
- *(Rejected: opening every field as text, or asking for each column's kind first, as an import wizard does. The first makes a
  sheet that adds nothing up. The second is an application's dialog, which `CsvRecordReader` and `TextColumns` are enough to build.)*

### 3. What the file does not say is declared or found

- **`Culture` is the file's**, by default the Workbook's: a German file opens in an American Workbook with its amounts read, and shown
  as the Workbook shows them. It is never guessed: `1.234` is a different number in each.
- **The separator is found** from the file's first megabyte as a suggested Schema finds it, or taken from a first line `sep=;`,
  which Excel reads too and which is then no record. It is returned.
- **The encoding is not guessed**: a byte order mark, `Encoding`, or UTF-8, and a byte that is not of it refuses the file.
- **One Sheet**, named by `SheetName`; the first record is row 1, whether or not it is a header. Columns open as wide as their
  longest field, to 60 characters, as widths an entry gave, so a later entry widens them.
- **The file is refused whole, naming the line**, for a quote left open or out of place, more records than 1,048,576, more fields in one than 16,384, or
  more fields that hold something than `MaxCells` (10,000,000, as an `.xlsx`). Nothing is cut to fit.

### 4. Saving writes the Values, so that they come back

- **One Sheet**, the one shown or named, through the family's CSV writer ([ADR-1004](./1004-a-table-leaves-the-grid-as-csv-or-xlsx-by-functions-the-application-calls-over-its-own-source.md)): a
  record for each row from the first to the last that holds a Value, and in each a field for every column to the last that does.
  Hidden rows and columns are written, as Excel writes them.
- **A field is the Value in full and without its format**: `1234.5` for a cell showing `$1,234.50`, where Excel writes the text it
  shows and loses the rest. `Values.Text` writes what is shown, whatever the column's width, and the number itself where the format
  cannot show it.
- **A date is ISO's** (`2026-09-30`, `2026-09-30 18:00:00`), to the millisecond, whatever its format, because the short date of a culture is
  another day in another. A number shown as a time of day below one day is `18:00:00`. A day Excel does not have, a duration
  of a day or more, and a time between two seconds are written as their numbers.
- **A whole number of sixteen digits or more is written with its exponent** (`1.234E+15`), because its digits would open as text by
  section 2. Every number a Sheet holds comes back as it was, to the last bit.
- **The culture is the Workbook's**, for the decimal separator, and `;` parts the fields where that is a comma, as Excel does. A
  byte order mark is written unless declined, without which Excel reads another encoding.
- **`SanitizeFormulas`** is off unless set ([ADR-0591](./0591-what-is-copied-or-exported-is-the-data-as-it-is-and-a-formula-in-it-is-the-consumers-to-neutralise.md)), and never touches an Error Value.
- **What does not come back** is what a CSV cannot say: the Formulas, the formats, the other Sheets, and that a text such as `125` was
  one. *(Not built: quoting such a text to mean that it is one. No reader but this one would know, and Excel ignores it.)*
- **Half of a surrogate pair refuses the save**, before a byte is written.

## Consequences

- Shared cases hold both languages to each part: `tests/cases/data/csv-records.json`, `tests/cases/sheet/constant-reading.json`
  and `tests/cases/sheet-xlsx/csv.json`.
- Measured in Node on a cloud machine, a file of 100,000 records and 900,000 fields (6.4 MB): 1.0 s to read, 2.4 s for the
  Workbook to open, which an `.xlsx` of as many cells takes too, and 0.7 s to save.
- The rule of section 2 is this family's and not Excel's, so the page says so beside each reason.
