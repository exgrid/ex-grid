Product: ExSheet
Kind: Added
Docs: exsheet/formatting#number-formats
ADR: 0830

The Number Format codes practical workbooks carry are read and shown as Excel shows them, in a cell, in `TEXT` and in an opened `.xlsx`, which was refused for them before: accounting's `*` fill, conditions (`[>=1000]`), a currency or a locale in brackets (`[$€-407]`, `[$-409]`), the Japanese era, elapsed time (`[h]:mm`), fractions of a second, fractions (`# ?/?`), engineering notation and `General` beside a text. Format Cells and the toolbar offer Accounting and Fraction, and Comma Style sets Excel's code.
