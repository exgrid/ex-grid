Product: ExGrid
Kind: Added
Docs: exgrid/appearance#bars-and-icons-in-a-cell
ADR: 0771

A cell's appearance can hold a `Bar` (`bar`), a band behind the text from one share of the cell's width to another, with a fade, an outline and an axis, and an `Icon` (`icon`), a drawing of your own at the text's left with the words a screen reader is told. The text keeps clear of the icon, so a number that does not fit beside it shows `####`. Both are drawn under every Chrome, in ExGrid for React and for Blazor.
