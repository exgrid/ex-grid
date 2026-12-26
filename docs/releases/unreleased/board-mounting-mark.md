Product: ExBoard
Kind: Fixed
Docs: exboard#a-board-drawn-in-the-browser

On Blazor, the element a Board stands in is marked `aria-busy="true"` and `data-ex-mounting="board"` until its script has drawn the Board, as a grid's, a Sheet's and a pivot's are. Nothing said so before, so a test that waits until nothing on the page is mounting went on before the Board was there.
