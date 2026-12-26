Product: Data
Kind: Added
Docs: data#from-a-json-file-of-rows
ADR: 1007

A JSON file of rows is read into a Snapshot, in .NET (`JsonTableSchema`) and in TypeScript (`readJsonSnapshot`): a list of objects, an object on each line (NDJSON, JSON Lines), or a list for each column. The Schema declares the layout and each column's kind; decimals are read exactly, and dates as text or as a number counted from 1970. A file packed with gzip is unpacked. A value that does not convert, a member no row has and a file that is not JSON are refused, saying where.
