# A JSON file of rows is read under a declared Schema, in three layouts

*Asked for by the user, 2026-12-26, as the eighth of the ten formats ADR-1000 begins.*

Databases, data teams and web services hand tables over as JSON: BigQuery, DuckDB and most logs write NDJSON, an object on each line; Polars and
pandas write a list for each column, or a list of objects. Other grids and pivots take these as they come. Ours read JSON only for a Board's
input ([ADR-0341](0341-a-board-input-declares-its-columns-and-a-source-answers-its-shape-first.md)): a list of objects, held as one text, with an
object made of every row on the way.

## What is decided

**A `JsonTableSchema` says how the file lays its rows out, and what each column is.** It is read by `ReadAsync` in .NET and `readJsonSnapshot` in
TypeScript, beside the CSV's.

| `Layout` | The file | |
|---|---|---|
| `Rows` (`'rows'`), when nothing is declared | a list of objects | `[{"desk": "FX"}, {"desk": "Rates"}]` |
| `Lines` (`'lines'`) | an object on each line: NDJSON, JSON Lines | `{"desk": "FX"}` |
| `Columns` (`'columns'`) | an object with a list for each column | `{"desk": ["FX", "Rates"]}` |

- **The layout is declared, not told from the file.** A file of one line that begins with `{` may be either of two of them. One declared wrongly is
  refused, and the refusal names the others.
- **The kinds are declared, never guessed**, as ADR-0341 decided for the same reason: JSON tells no decimal from a double, no integer and no date.
  There is no suggested Schema either. A CSV is what a person drops on a page; JSON comes from a program, whose author can say.
- **Values are read as a Board Input reads them**: a decimal exactly from its digits, a number's or a string's (BigQuery writes a string); a value its
  kind does not read is refused, never converted; `null` and a missing member are Blanks, and an empty string is a text.
- **A Date is ISO 8601's text**, with a `T` or a space, since databases write a space. Two more ways are declared by column: `DateFormats`, as a CSV's
  column has them, which reads the `Z` JavaScript writes and holds the clock shown; and `Epoch`, for a number counted from 1970 in seconds,
  milliseconds, microseconds or nanoseconds, which is pandas' own default.
- **A member no column reads is passed over.** It must be JSON, and nothing is made of it.
- **A declared member no row has is refused by name**, as a CSV's missing header is: a column wholly Blank because its member was misspelt looks like
  data. A writer that leaves nulls out, as BigQuery does, may truly write none, so a column can say it is `Optional`.
- **A declared member written twice in a row is refused**, and so are lists of different lengths, and a row that is not an object.
- **The file is JSON, strictly**: no comment, no trailing comma, no bare `NaN`, and nesting to 64, which is what System.Text.Json reads by default. What
  is not JSON is refused by the line it stops at, and a value by its row and column.
- It is in UTF-8, or UTF-16 by its byte-order mark, packed with gzip or not, to the same limit ([ADR-1001](1001-a-csv-is-read-as-the-tools-that-write-one-leave-it.md)).
- A row, or a value of a list, is at most 64 MiB, as a CSV's record is.

**A Board Input is not changed.** What it reads from a tool's answer and what a file holds convert alike, by one piece of code.

## How it is read

.NET's `Utf8JsonReader` reads the tokens, across buffers, so the file is never held whole. The browser has nothing alike: `JSON.parse` takes one text,
which an engine limits to about 512 MB, makes an object of each row, and loses a number's digits past a double's. So the TypeScript package has a
scanner of its own, about 250 lines, over the bytes. It is held to `JSON.parse` over 4,000 changed texts, and to .NET's by the shared cases.

A million rows of six columns, Node 22 on 4 vCPUs: by lines 0.86 s (104 MB), by rows 0.82 s, by columns 0.47 s (50 MB). `JSON.parse` alone, before a value
is checked or a column is made, takes 0.71 s for the rows.

*Rejected: reading a list for each column written as an object by row number* (`{"desk": {"0": "FX"}}`), which pandas writes when no layout is asked for:
the numbers are its index, and may be anything. It is refused as no list, and the page says what to write. *Rejected: rows as lists under a list of
names* (pandas' `split`). Nothing but pandas was found to write it. *Rejected: reaching into nested objects by a path.* A database's `UNNEST` or a
line of the application's code says better what a row is.
