Product: ExGrid
Kind: Fixed
Docs: exgrid/appearance
ADR: 0630

In Safari, a grid given a `font` whose web font arrives after the grid is drawn measures it again, as it does in Chrome. Amounts too wide for their cells in that font were cut off, and now show `####`. Safari does not say that a font failed to load, so `onFontProblem` is not called for that there.
