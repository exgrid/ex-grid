Product: ExBoard
Kind: Breaking
Docs: exboard#one-large-figure
ADR: 0760

A Board's views have a new kind, so code that handles every kind handles one more: in TypeScript `BoardView` and `BoundView` gain the member of `kind: 'figure'` (`BoardFigureView`, `BoundFigureView`), and a `switch` checked for being exhaustive no longer compiles until it has a case for it; in C# `BoardFigureView` and `BoundFigureView` join the subclasses of `BoardView` and `BoundView`. A Board that writes no figure reads and draws as before.
