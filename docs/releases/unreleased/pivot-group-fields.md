Product: ExPivot
Kind: Added
Docs: expivot/layout#group-numbers-and-dates
ADR: 0783

Excel's Group… groups a field of numbers into ranges and a field of dates by years, quarters, months, days, hours,
minutes and seconds, from the field's menu or the report's Context Menu, and Ungroup puts the field back. In code it is
`PivotLayout.Groups` (`groups`), and a Chrome of your own draws the panel in its `group` slot (`IPivotChrome.Group`). A
model can ask for sales by month or orders by size with `draw_board`. A layout that groups a field is saved as version 4,
which an earlier ExPivot refuses to read; every other layout is saved as before.
