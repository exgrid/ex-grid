Product: ExSheet
Kind: Added
Docs: exsheet/formatting#typefaces-and-sizes
ADR: 0875

A cell's Font has a typeface and a size, and its row grows to hold it. They are set in Format Cells' Font tab, by four Toolbar
Items you place (`fontName`, `fontSize`, `increaseFontSize`, `decreaseFontSize`) or by a `CellFormatChange` (`fontName`, `fontSize`,
`fontSizeBy`). `fontNames` (`FontNames`) says which typefaces are offered. Text that names neither is in the Workbook's Normal
Font, painted in the Sheet's own font as before, and other sizes in proportion to it. The Sheet Document records them, as its
version 21.
