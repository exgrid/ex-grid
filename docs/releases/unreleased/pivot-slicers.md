Product: ExPivot
Kind: Added
Docs: expivot/layout#slicers
ADR: 0881

A placed field can have a **Slicer**, as in Excel: a box above the report with a button for each Item, pressed to show
that Item only, or with Ctrl, Shift or Multi-Select to show several. Add as Slicer in the field's menu makes one,
`slicer: 'buttons'` in the layout does in code, and an AI can ask for one through `draw_board`.
