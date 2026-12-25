Product: ExGrid
Kind: Added
Docs: exgrid/columns#header-buttons
ADR: 0911

A column's header or a Header Group can carry **a button of your own**, a drop-down at its right edge. In ExGrid for React you name the headers with `headerButton`, and hear a press, with where the header stands, through `onHeaderButtonPress`. Alt+↓ on a cell of its column presses it too. Nothing changes for a grid that names none.
