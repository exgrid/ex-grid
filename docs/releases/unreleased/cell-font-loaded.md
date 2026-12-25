Product: ExGrid
Kind: Added
Docs: exgrid/appearance#font-size-and-family
ADR: 0875

`onGridCellFontLoaded` in `@ex-grid/core` tells a Consumer that sized a column with `gridCellTextMeasure` that a web font its cells name has arrived, once the font has been measured. It answers `undefined` where there is nothing to wait for.
