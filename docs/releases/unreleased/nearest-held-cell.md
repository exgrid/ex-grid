Product: ExGrid
Kind: Added
Docs: exsheet/formatting#text-over-empty-cells
ADR: 0874

`nearestHeldCell`, in `@ex-grid/core` and `@ex-grid/react`: say which cells of a row hold something, and a text too long for its cell runs
on over the empty ones beside it. `cellLayout` may answer `centerTo`, the last column a cell's content is centred across.
Without `nearestHeldCell` a grid cuts text at its own cell's edge, as before.
