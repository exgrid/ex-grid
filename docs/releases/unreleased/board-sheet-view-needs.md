Product: ExBoard
Kind: Breaking
Docs: exboard#a-sheet-to-work-in
ADR: 0800

ExBoard now draws sheets with ExSheet and depends on it. Put ExSheet's stylesheet on a page whose Boards may hold one, `ExSheetStylesheet` or `@ex-grid/sheet/styles.css`; a Board without a sheet draws as before. A Blazor page loads a second script, `_content/ExBoard/ex-board-sheet.min.js`, 178 kB gzipped, once a Board holds a sheet; a host that lists the scripts it serves or allows lists it too. Code that handles every kind of view handles one more: in TypeScript `BoardView` and `BoundView` gain the member of `kind: 'sheet'`, and `BoardMounts`, for an adapter of your own over `createBoardWith`, needs `sheet`; in C# `BoardSheetView` and `BoundSheetView` join the subclasses of `BoardView` and `BoundView`.
