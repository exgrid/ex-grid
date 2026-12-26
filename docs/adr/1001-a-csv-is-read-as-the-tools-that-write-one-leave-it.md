# A CSV is read as the tools that write one leave it

*Asked for by the user, 2026-12-26, as the second of the ten formats ADR-1000 begins.*

[ADR-0064](./0064-the-snapshot-is-the-familys-immutable-data-held-in-columns.md) reads a CSV under a Schema, strictly, in UTF-8 or Shift-JIS.
Files that systems export are often not what that reads: Excel saves "Unicode Text" in UTF-16 and, in Western Europe and the Americas, "CSV"
in Windows-1252; a reporting system writes a title and a date above the table; a data team hands over `.csv.gz`; a file ends with a line too
many. Other readers open these. Ours refused each, and the application had to repair the file first.

**Strict stays.** Nothing here makes a value read where it was refused. What is added says what is *around* the records, is declared in the
Schema as everything else is, and is told by the file itself only where the file truly says it.

## What the Schema declares

| | C# | TypeScript | Left out |
|---|---|---|---|
| Lines above the table | `SkipLines = 3` | `skipLines: 3` | none |
| Lines that are comments | `Comment = '#'` | `comment: '#'` | none |
| Empty lines between records | `SkipEmptyLines = true` | `skipEmptyLines: true` | refused, as before |
| The quote | `Quote = CsvQuote.Single`, `None` | `quote: 'single'`, `'none'` | a double quote |
| The encoding | `Utf16LittleEndian`, `Utf16BigEndian`, `Windows1252` | `'utf-16le'`, `'utf-16be'`, `'windows-1252'` | UTF-8 |

- **A line skipped is a line of the file, whatever it holds.** A quote in a title opens nothing. Refusals go on counting the file's lines, so the
  line they name is the one an editor shows.
- **A comment begins a line.** The character anywhere else is text, and so is a line inside a quoted field. It may not be a letter, a digit, a
  space, a quote, the separator, or what a number begins with (`+ - . (`), because a record could then be taken for a comment and be lost.
- **The quote is a closed set**, as the separator is. `None` is for exports that quote nothing, where `6" pipe` is a text and not a fault.

## What the file says itself

- **UTF-16's byte-order mark is read**, and wins over the Schema, as UTF-8's always did. It was refused by name until now.
- **A file packed with gzip is unpacked.** It begins with two bytes no text file begins with, so nothing is declared. It is held to its checksum
  and to the length it ends with. The framework in .NET reads a file cut short as if it ended there, so that length is checked by our code.
  - A file of several packed files one after another is refused. Browsers unpack the first alone, and reading part of the rows without a word is
    the one thing a reader may not do.
  - It unpacks to at most 2 GiB, or what `MaxUnpackedBytes` (`maxUnpackedBytes`) says, and is refused past that.
- **Empty lines after the last record are no records**, where records have more than one field. Nothing is lost by it. In a file of one column an
  empty line is a Blank, at the end as anywhere, because there nothing tells the two apart.

UTF-16 and Windows-1252 are rewritten as UTF-8 before the records are cut, so the tokenizer and the field readers did not change. What the
encoding does not hold (half of a surrogate pair, the five bytes Windows-1252 writes nothing with) becomes a byte UTF-8 does not hold, and is
refused by row and column under the file's own encoding's name. A browser reads those five bytes as control characters nobody can see.

## What a suggestion proposes

- **The lines above the table**, when the sample's first lines hold fewer fields than the run of alike records after them, at most 20 records
  down. It is looked for only when no separator splits the whole sample alike, so a file read before is suggested as before.
- **That empty lines are skipped**, when some stand among the records.

Each is a mark on the file, with the lines named, for the user to confirm. A comment character, a quote and an encoding without a mark are
options the caller passes: nothing in a file tells a comment from a title, or Windows-1252 from another code page.

*Rejected: reading short records by filling them with Blanks.* A record with a field missing in its middle would put every later value in the
wrong column. *Rejected: skipping lines at the file's end.* A total's line there is refused by name, which is how the reader learns that a file
has one. *Rejected: other code pages.* Each is a table to carry, and systems that write them today can write UTF-8.

## What it costs

A million rows of six columns, 41 MB, Node 22 on 4 vCPUs, best of three: 0.74 s before and 0.75 s after; packed with gzip (11 MB) 1.28 s; in
UTF-16 (82 MB) 1.36 s. The page is given its turn while a file is unpacked and rewritten, as while it is read.

## Where it is held

`tests/cases/data/csv-read.json` and `csv-suggest.json`, run by Vitest and xUnit, with `csv-file-form.test.ts` and `CsvFileFormTests`. DA-21, DA-22.
