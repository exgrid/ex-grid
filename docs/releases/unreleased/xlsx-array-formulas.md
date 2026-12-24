Product: ExSheet
Kind: Added
Docs: exsheet/xlsx#two-packages--and-no-component
ADR: 0834

An `.xlsx` opens with its array formulas (entered with Ctrl+Shift+Enter) where a spilling Formula fills the same cells
with the same Values. Any other still refuses the file, naming the cell. Saved again, it is an ordinary Formula that spills.
