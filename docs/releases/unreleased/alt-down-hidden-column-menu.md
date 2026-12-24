Product: ExGrid
Kind: Fixed
Docs: reference/keyboard
ADR: 0039

On a grid whose column menu is hidden, ExSheet's and ExPivot's among them, Alt+↓ scrolled the rows by a page, the Focus's out of sight, because the key was left to the browser. The grid now takes it there too, and nothing moves.
