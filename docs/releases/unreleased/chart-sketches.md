Product: ExChart
Kind: Added
Docs: exchart/tooltip#drawing-on-the-chart
ADR: 0942

The user can draw on a chart: lines, arrows, horizontal and vertical lines, areas, measures that say the change between two points, retracements and notes. Each stands in the data's terms, a date and a price, so it stays in place when the chart is zoomed, resized or given new data. A page takes it by hearing `onSketchesChanged` (`OnSketchesChanged` in Blazor), which says the whole list as JSON a page can keep, and hands it back as `sketches` (`Sketches`). A chart whose page does not hear it is as it was.
