Product: Data
Kind: Fixed
Docs: data#from-a-csv--under-a-schema
ADR: 0064

`readCsvSnapshot` in `@ex-grid/data` was slow on a large file, and now reads it about three times as fast: a million rows of twelve columns (94 MB) take 1.2 to 1.6 seconds in Chromium, from 3.7 to 4.8. What it reads and refuses is the same, and a Decimal column takes less than half the memory it did.
