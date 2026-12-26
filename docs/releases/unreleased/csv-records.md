Product: Data
Kind: Added
Docs: exsheet/csv#the-records-alone
ADR: 1003

A CSV's records are read as the texts written in them, with no Schema and no header: `CsvRecordReader` in .NET, `openCsvRecords` in TypeScript. It is for a preview or a mapping dialog of your own; the separators, encodings, quotes, comments and gzip are the ones a Schema reads.
