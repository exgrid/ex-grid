Product: ExSheet
Kind: Fixed
Docs: exsheet#a-first-sheet
ADR: 0051

The Formula Bar goes on showing the active cell however far the Sheet is scrolled, and takes an edit of it there. It went blank once the cell was more than about a screen out of view. An edit begun in a cell and then scrolled that far is entered at Enter: a Formula whose Reference was picked by scrolling to another cell and pressing it was thrown away.
