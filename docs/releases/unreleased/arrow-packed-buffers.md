Product: Data
Kind: Added
Docs: data/arrow#compressed-files
ADR: 1000

`readArrowSnapshot` in `@ex-grid/data` and `SnapshotArrow.ReadAsync` in `ExGrid.Data.Arrow` read an Arrow file or stream whose buffers are packed with LZ4 frame or ZSTD, with nothing to install or pass: a Feather file as pandas writes it by default opens. Until now `@ex-grid/data` refused one, and `ExGrid.Data.Arrow` needed the codecs of `Apache.Arrow.Compression` handed in, which it still takes.
