Product: ExGrid
Kind: Added
Docs: exgrid/editing#undo-and-redo
ADR: 0790

A fetching source shows an undo of data a server holds. After the server has taken an undo or a redo, call `readRestored` (`ReadRestoredAsync` in Blazor) with a function that answers the page and, beside it, where the cells it put back stand; the grid selects them and goes to the first, however many thousand rows away, and what is typed at once after it is typed there. `readAgain` (`ReadAgainAsync`) reads the rows again after a write of the user's own, at once and unmarked by the Change Highlight, and answers when they have arrived, so an `onEdit` that waits for it keeps the typed text in its cell until then.
