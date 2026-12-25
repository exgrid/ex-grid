Product: ExGrid
Kind: Fixed
ADR: 0003

A press on a button in a cell, begun in the moment the grid had just scrolled down, was lost: the rows that stayed on
screen were taken out of the page and put back as the new rows were drawn, and the browser gives no click to a press
that began on an element since moved. A row that stays is no longer moved. It was found on ExPivot's `−` and `+`, and
held for every button and link in a cell.
