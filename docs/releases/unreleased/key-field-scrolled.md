Product: ExGrid
Kind: Fixed
Docs: reference/keyboard
ADR: 0080

In a grid or a Sheet scrolled down, Japanese typed straight onto a cell in a Pinned Column is composed in that cell, in every browser. It was drawn a screenful below. In Safari the page and the grid no longer scroll by themselves while a cell in a Pinned Column, or one scrolled away, is selected. In Safari 27, a grid scrolled inside a page no longer scrolls the page: a page down in the grid took the page back to its top.
