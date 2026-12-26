Product: ExGrid
Kind: Fixed
Docs: exgrid/clipboard#a-copy-that-takes-time
ADR: 0980

Under Blazor a copy of several hundred thousand rows never ended and said nothing, on WebAssembly and on the Server. Its rows now cross in parts, with only the copied columns: one column of a million rows is copied in about three seconds, and 100,000 rows in a tenth of the time they took.
