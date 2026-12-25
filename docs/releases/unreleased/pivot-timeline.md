Product: ExPivot
Kind: Added
Docs: expivot/layout#timelines
ADR: 0883

A field of dates can have a **Timeline**, as in Excel: a tile for each year, quarter, month or day above the report, pressed
or dragged over to show those days. Add as Timeline in the field's menu makes one, `slicer: 'months'` in the layout does in
code, and an AI can ask for one through `draw_board`.
