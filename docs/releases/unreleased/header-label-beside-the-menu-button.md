Product: ExGrid
Kind: Fixed
Docs: exgrid/columns#a-compact-header
ADR: 1030

In a column too narrow for its header, the label is cut before the ▾ and no longer painted over it, under either header display. The label now stands in an element of its own, and the standard header's sort mark with it, for a stylesheet that reached into the header cell.
