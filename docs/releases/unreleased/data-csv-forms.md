Product: Data
Kind: Added
Docs: data#csv-files-as-other-tools-write-them
ADR: 1001

A CSV is read as the tools that write one leave it, in .NET and in TypeScript. The Schema says how many lines stand above the table (`SkipLines`, `skipLines`), how a comment line begins (`Comment`), that empty lines are skipped (`SkipEmptyLines`), and what a field is quoted with (`Quote`: double, single or none). It is read in UTF-16 and Windows-1252 as well as UTF-8 and Shift-JIS. A file packed with gzip is unpacked, up to 2 GiB or what `MaxUnpackedBytes` says. A suggested Schema finds the title above a table and the empty lines in it, and marks both.
