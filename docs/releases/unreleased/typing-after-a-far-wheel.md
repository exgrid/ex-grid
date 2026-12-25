Product: ExGrid
Kind: Fixed
Docs: exgrid/selection#the-page-follows-the-focus
ADR: 0204

What is typed after the wheel has left the selected cell far behind goes into that cell. Once the cell was more than about a screen out of view, a character, F2, Backspace or an IME's text did nothing and was lost, in ExSheet and in a grid over a server's rows. The grid now scrolls back to the cell and starts the edit there, as Excel does. Over a server the typing waits for the row, and what follows it lands in its order.
