Product: ExChart
Kind: Added
Docs: exchart/tooltip#selecting-points
ADR: 0935

The user can select points of a chart: a click selects one, Ctrl or Cmd with it one more, and a drag with Shift held every point in a box; Select points in the toolbar does the same with no key held, on a phone too. What is not selected is drawn paler. A page takes it by hearing `onSelectionChanged` (`OnSelectionChanged` in Blazor), which says each point as its series, position and Row Key, and hands it back as `selected` (`Selected`). A chart whose page does not hear it is as it was.
