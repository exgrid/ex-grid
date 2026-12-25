Product: ExBoard
Kind: Added
Docs: exboard#the-chart-of-a-pivot
ADR: 0895

A Board's chart may be the chart of one of its pivots: `"chart": {"pivot": "byDesk", "stack": true}`. It draws the pivot's own figures and follows what the user makes of the pivot, over a Snapshot and over a pivot source on a server. `"kind": "level"` draws lines, `"down": true` lays the bars across, and `"across": "values"` places dates or numbers at their values. A stack of what does not add up is refused with what to write instead. `draw_board` offers it, and its answer names the pivot and tells the figures once. A Board read in C# or TypeScript has a new kind of view for it, `BoardPivotChartView`, so a `switch` over a Board's views needs one more case.
