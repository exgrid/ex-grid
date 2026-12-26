Product: Data
Kind: Added
Docs: data#from-a-parquet-file
ADR: 1008

A Parquet file is read into a Snapshot, in .NET (`SnapshotParquet.ReadAsync`) and in TypeScript (`readParquetSnapshot`), with no other library. The file says its own types, so nothing is declared, and decimals are read exactly. Pages packed with Snappy, GZIP, ZSTD or LZ4_RAW are unpacked. The columns to read can be named, and then only their part of the file is read. A list, a struct and a value that its kind cannot hold are refused by name.
