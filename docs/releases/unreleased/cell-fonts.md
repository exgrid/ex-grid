Product: ExGrid
Kind: Added
Docs: exgrid/appearance#font--fill-and-borders-per-cell
ADR: 0875

A cell may be in a font of its own: `CellAppearance.Font` (`font` in React), a size, a family or both. The browser measures
each such font once per page, and the cell's `####`, its lines, its Auto width and its editor go by that font's widths. A grid with
`cellLayout` whose source fits its rows (`GridSource.from`) makes a row as tall as its largest text. For a source or a page that
fits text itself, `@ex-grid/core` gains `gridPaintedFont`, `gridCellTextMeasure` and `GridRowFit.heightPxForFont`.
