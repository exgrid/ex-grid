Product: ExBoard
Kind: Added
Docs: exboard#a-sheet-to-work-in
ADR: 0890

What a call changes of a sheet's cells is told and can be gone through. An accepted answer lists each cell with what it held and what it holds (`BoardSpecAnswer.Revisions`, `revisions` in TypeScript), before anything is drawn, so an application can record it or ask for approval, and the answer's text names the cells to the model. With `ReviewChanges` (`reviewChanges`), off unless set, the changed cells are marked on the screen and a strip under the sheet keeps each one or puts it back, as one step of undo.
