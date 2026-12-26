Product: Data
Kind: Added
Docs: data#from-a-csv--under-a-schema
ADR: 0064

A CSV separated by pipes is read, in .NET (`CsvSeparator.Pipe`) and in TypeScript (`separator: 'pipe'`), in Shift-JIS too, where the second byte of a character such as `ポ` is a pipe's. `CsvSchema.SuggestAsync` and `suggestCsvSchema` can now suggest it, so a page that names the suggested separator needs a word for the pipe.
