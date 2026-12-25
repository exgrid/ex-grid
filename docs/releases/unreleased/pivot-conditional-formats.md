Product: ExPivot
Kind: Added
Docs: expivot/values#conditional-formatting
ADR: 0913

**Conditional Formatting…** in a value field's menu, and in the menu of a right click on its figures, gives them a look by what they
are: data bars, colour scales, icon sets, the top or bottom figures, those above or below the average, those compared with a number,
and errors. The rules belong to the value field, hold on when the report is pivoted, and are saved with its layout
(`ConditionalFormats`, `conditionalFormats`), whose JSON is version 8 where there is one. Totals take part only where a rule says so,
and a written Excel file has the figures without the looks. An AI can ask for rules through `draw_board`. A Chrome of your own may
draw the panel through its `ConditionalFormats` (`conditionalFormats`) part; without it, ExPivot's own is drawn.
