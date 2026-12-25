Product: ExSheet
Kind: Added
Docs: exsheet/formatting#text-over-empty-cells
ADR: 0874

Centre Across Selection, a fifth horizontal alignment: a heading is centred over its own cell and the empty ones after it
that are aligned the same, with nothing merged. Format Cells offers it, `HorizontalAlignment.CenterAcross`
(`'centerAcross'` in TypeScript) sets it from code, and `.xlsx` carries it both ways. Code of yours that switches over
the alignments has one more to answer.
