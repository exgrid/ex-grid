Product: ExSheet
Kind: Added
Docs: exsheet/workbook#tab-colours-and-hidden-sheets
ADR: 0735

A Sheet Tab's menu gains Tab Color, Hide and Unhide…, as Excel's: a tab can be drawn in a colour, and a Sheet hidden
and shown again, its cells and the Formulas reading them as they were. The handle's `setTabColour`, `hideSheet` and
`unhideSheet` (`SetTabColourAsync`, `HideSheetAsync` and `UnhideSheetAsync` in Blazor) do the same from code. The Sheet
Document records both, as its version 14, and `.xlsx` carries them both ways; a file with a hidden sheet now opens it
hidden, where it opened shown; the Open Report says `hiddenSheet` only for a very hidden sheet, or where every
sheet is hidden, and no longer lists a tab colour.
