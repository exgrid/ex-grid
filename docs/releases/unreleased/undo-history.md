Product: ExGrid
Kind: Added
Docs: exgrid/editing#undo-and-redo
ADR: 0790

ExGrid has undo and redo. Give the source and the grid the same `GridUndoStack` (`history`; `History` in Blazor), and Ctrl+Z and Ctrl+Y undo and redo one gesture at a time, a paste of many rows and rows added or deleted included, and select and bring into view the cells they put back; live changes made meanwhile stay, and a cell somebody else has changed since is named and not overwritten. The grid takes any history, so an application whose store has one, `redux-undo` or `zundo` say, hands that instead, and tells the source whose a change is with `by` on `replaceAll` and `apply` (`GridChangeBy` in Blazor). `onUndo` and `onRedo` work as before.
