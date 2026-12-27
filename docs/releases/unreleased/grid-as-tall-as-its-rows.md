Product: ExGrid
Kind: Added
Docs: exgrid#as-tall-as-its-rows
ADR: 1021

`viewportHeight="rows"` (Blazor: `ViewportHeight="ViewportSize.Rows"`) makes a grid as tall as its rows, up to 600 pixels, past which it scrolls; `{ rowsUpTo: 360 }` (`ViewportSize.RowsUpTo(360)`) says another most. The height is worked out from the rows and never measured, so it is right in the first paint.
