Product: ExChart
Kind: Added
Docs: exchart/spec#a-line-a-desk-from-one-long-table
ADR: 0811

A Chart Spec draws a long table as a series a value: `"split": "desk"` makes a line or a bar a desk, each in its own colour, and a second split in the same panel is dashed, or of other colours where it is bars. A series also says its `line`, its `marker` and, with `colourAs`, whose colour it takes. Two rows of a line at one position are now refused in words that name the rows, the position and `split`. `draw_chart`'s definition describes them.
