# A file packed with LZ4 or ZSTD is unpacked by the package itself

*Asked for by the user, 2026-12-26: the data formats the family reads must not fall behind what other grids, sheets and pivots open.
Ten were found missing; this is the first of them.*

[ADR-0065](./0065-a-snapshot-travels-as-apache-arrow.md) had Arrow written uncompressed, and a compressed file read only with a codec the
Consumer hands in. In .NET that is `Apache.Arrow.Compression`'s; `@ex-grid/data` had no way to take one, and refused. The files people
have are compressed. Measured on 2026-12-26: `DataFrame.to_feather` of pandas 3.1.2 and `write_feather` of pyarrow pack with LZ4 unless told
otherwise, so **the file a data team sends most readily was the one refused**.

## What is decided

- **Both packages unpack LZ4 frame and ZSTD themselves**, the two codecs Arrow's format names. Nothing is installed, passed or switched on:
  the file says how it is packed.
- **The code is ours, once in each language**: `packages/data/src/compression` and `dotnet/src/Shared/Compression`. No browser this library
  supports undoes ZSTD in `DecompressionStream`, .NET has it only from .NET 11 and not in a browser, and nothing in either platform reads
  LZ4. Reading Parquet needs the same two (ADR-1008).
- **`SnapshotArrow.ReadAsync` keeps `codecs`.** An application on a server that has a native codec may hand it in, and it is then used.
- **What is written stays uncompressed**, for ADR-0065's reason: HTTP compresses it as well, and undoes it natively.

*Rejected: a dependency in `@ex-grid/data`*, which has none, for what is 5.5 KB of a gzipped bundle. *Rejected: a seam for a codec in
TypeScript, as .NET had.* It would answer pandas' default file with a sentence about npm packages. *Rejected: loading the unpacking only when
a file needs it.* A package that ships one module would become one that ships two, for those 5.5 KB.

## A packed file is held to what it says

A packed file from outside is the first input of this package where a few bytes can stand for very many. So:

- **A length is refused before it is given memory where the bytes cannot hold it.** LZ4 makes at most 255 bytes of one, and a ZSTD block
  at most 128 KiB, which the blocks' headers add up to without unpacking any. In .NET the buffer is `Apache.Arrow`'s to allocate, before a
  codec is asked, so there the refusal comes after the allocation.
- **Every length, offset and code is checked before it is followed.** 60,000 damaged files unpacked, or were refused with a reason, and none
  read outside its bytes; a smaller number of them is a test of each platform.
- **A checksum the file carries is held to.** pyarrow writes none, and other writers do.
- **A dictionary is refused.** ZSTD may name one that the file does not hold.
- **What truly unpacks to very much is unpacked**, up to 2 GiB a buffer. How large a file an application takes is its own to say, and the
  Security page says so.

A buffer that cannot be unpacked refuses the file whole. `@ex-grid/data` names the column; `ExGrid.Data.Arrow` does not, because
`Apache.Arrow` asks a codec without saying for which.

## What it costs

A million rows of ten columns, Node 22 on 4 vCPUs, five reads each:

| File | Size | Read |
|---|---:|---:|
| uncompressed | 52.0 MB | 0.37 s |
| LZ4 | 27.6 MB | 0.48 s |
| ZSTD | 21.9 MB | 1.07 s |

The read yields between one buffer and the next, as it does between chunks of rows. No slice was longer than 43 ms, which is what the
uncompressed read's longest was. In .NET `Apache.Arrow` unpacks a record batch whole, so there the read yields between two batches.

## Where it is held

`tests/cases/compression/unpack.json`, over files the codecs' own libraries packed, and `tests/cases/arrow/read-compressed.json`, over files
pandas, pyarrow and Polars wrote, both run by Vitest and xUnit. DA-19 and DA-20.
