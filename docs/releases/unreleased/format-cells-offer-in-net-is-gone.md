Product: ExSheet
Kind: Breaking
Docs: exsheet/formatting#format-cells
ADR: 0370

The `ExSheet` package no longer has `FormatCellsDraft`, `FormatCellsOffer` and the types only they used: `FormatCellsTab`, `NumberFormatCategory`, `NumberFormatCategoryOffer`, `FontStyle`, `BorderEdge`, `BorderPreset`, `ColourTarget` and `PaletteSwatch`. They were left over from the Format Cells drawn in .NET, which 0.2.0 replaced: nothing has handed out a draft since, and the tabs `FormatCellsOffer` listed lacked Protection. A Chrome that draws Format Cells in Razor reads every choice from the `SheetFormatCellsView` it is handed, as before.
