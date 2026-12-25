Product: ExPivot
Kind: Added
Docs: expivot/values#calculated-fields
ADR: 0914

A user can write a **calculated field**: a name and a formula over the sums of fields, such as `=(Revenue-Cost)/Revenue`, in **Calculated Field…** of the PivotTable Fields pane. Every subtotal and grand total computes the formula over its own records. The layout carries it, so a saved report, a server and an AI's `draw_board` give the same figures. A layout that has one is written as version 9, which an earlier version of ExPivot refuses to read. The button is there by default; `ShowCalculatedFields="false"` (`showCalculatedFields`) takes it away.
