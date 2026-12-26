# A Parquet file is read into a Snapshot by the package itself

*Asked for by the user, 2026-12-26, as the ninth of the ten formats ADR-1000 begins.*

Parquet is what a data platform keeps its tables in: pandas, Polars, DuckDB, Spark, BigQuery and Snowflake all write it. The Snapshot's fourth way
in ([ADR-0064](./0064-the-snapshot-is-the-familys-immutable-data-held-in-columns.md)) left it to the Consumer, who would add a Parquet library, read the
columns and append them. In a browser that library is a WebAssembly module of megabytes, or one that answers numbers where the file holds decimals.
The file is held in columns under declared types, with dictionaries for its texts, which is nearly what a Snapshot is.

## What is decided

**`SnapshotParquet.ReadAsync` in .NET and `readParquetSnapshot` in TypeScript read a file into a Snapshot.** They are in `ExGrid.Data` and `@ex-grid/data`,
beside the CSV's and JSON's. The code is ours, once in each language, and nothing is installed.

- **Nothing is declared**, because the file says its types:

  | Parquet | Snapshot |
  |---|---|
  | `STRING`, `ENUM`, `JSON`, `UUID` | Text |
  | `DECIMAL`, of any physical type | Decimal, exactly |
  | `INT_8` to `UINT_64`, and `INT32` and `INT64` with no annotation | Integer |
  | `DATE`, `TIME`, `TIMESTAMP`, and `INT96`, as old Spark writes a timestamp | Date |
  | `FLOAT`, `DOUBLE` | Double |
  | `BOOLEAN` | Boolean |

- **A column of any other type is refused by name**: a list, a struct, a map, a half-width float, and bytes that no annotation says are text. Some
  old writers leave texts so, and a guess would show a key or a picture as text. The refusal says that the columns to read can be named, which leaves
  such a column out.
- **A value its kind cannot hold is refused by its row and column**, never rounded: a decimal of more than 28 places, a `UINT_64` past an Integer, a
  timestamp of a year after 9999 or finer than 100 nanoseconds. ADR-0065 has the same rules for Arrow.
- **A timestamp is the clock that is written.** One "adjusted to UTC" shows UTC's, because Parquet does not say which zone the writer's was.
- **`Columns` (`columns`) names the columns to read**, in the order the Snapshot holds them. **`RecordKey` (`recordKey`)** names the key, as elsewhere.

## Only what is asked for is read

The footer lies at the file's end and says where each column's pages lie. So of a `Blob`, or of a stream that can be moved about in, the last 64 KiB are
read, then the pages of the columns named, and nothing else. A stream that cannot be moved about in is held whole first.

- **Pages** of both versions are read, packed with Snappy, GZIP, ZSTD or LZ4_RAW, or not at all.
- **Encodings**: plain, the dictionary's, run lengths, the three delta ones and the byte-stream split. That is every one the writers above were seen to use.
- **`LZO`, `BROTLI` and the old `LZ4` are refused by name**, with the codecs to write instead. The old `LZ4` was written in two ways that a file does not
  tell apart, and the format withdrew it.
- **An encrypted file is refused, saying so.**

*Rejected: a filter that skips row groups by their statistics.* A filter is the Consumer's (ADR-0001), and a database reads a part of a table better.
*Rejected: writing Parquet.* A Snapshot travels as Arrow ([ADR-0065](./0065-a-snapshot-travels-as-apache-arrow.md)), which every tool named here reads.
*Rejected: a separate package.* A bundler leaves out what an application does not import: one that imports no Parquet reader grows by nothing, and the
reader with all it needs is 20 KB of a gzipped bundle. *Rejected: several files as one table*, as Spark leaves a folder: what joins them is the
application's to know.

## A file is held to what it says

Parquet writes a run of one value in a few bytes however long it is, and front-coded texts can repeat one long beginning. So a small file can truly hold
a billion rows, which no check of its lengths would find.

- **The rows times the columns read, at eight bytes each, are held to `MaxUnpackedBytes` before a page is read.** It is ADR-1001's limit, 2 GiB unless
  the Consumer says otherwise. What the pages unpack to, and what front-coded texts are written out to, count against it too.
- **A length is refused before it is given memory where the packed bytes cannot hold it**, as in ADR-1000.
- **Every length, offset and code is checked before it is followed**, and a page's checksum is held to where there is one. 46,000 changed files were read
  or refused with a reason, and both languages answered each alike.
- **More than 2,147,483,647 rows are refused**, which is a Snapshot's limit.

## What it costs

A million rows of twelve columns, on 4 vCPUs:

| File | Size | Node 26 | .NET 10 |
|---|---:|---:|---:|
| not packed | 58.4 MB | 1.0 s | 0.25 s |
| Snappy | 46.7 MB | 1.1 s | 0.35 s |
| ZSTD | 37.5 MB | 1.4 s | 0.56 s |

One column of the twelve holds a different text in every row, and takes 0.75 s of the time in Node, because every text is looked up in the column's
dictionary. Each of the others takes 13 to 90 ms.

## Where it is held

`tests/cases/parquet/parquet-read.json`, 96 cases over files that pyarrow, Polars, DuckDB, fastparquet and pandas wrote, and over files made byte by byte for
what none of them writes. Its answers are the values those files were made from, not what a reader of ours said. Vitest and xUnit run it, with
`parquet-read.test.ts` and `ParquetLoadTests`; the two codecs that are new are in `compression/unpack.json`. DA-25 to DA-27.
