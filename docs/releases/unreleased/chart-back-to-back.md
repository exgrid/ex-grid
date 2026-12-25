Product: ExChart
Kind: Added
Docs: exchart/series#bars-back-to-back
ADR: 0955

Two quantities can stand back to back, as puts and calls at every strike or the ages of two groups. Say `Mirrored = true` on an Amount (`mirrored: true` in TypeScript), and its bars run the other way from zero while its values stay as you handed them in, in the labels, the tooltip, the table and the files. Both sides are read on one scale, whose axis writes lengths and no sign. A value below zero is not drawn there and is counted in a note.
