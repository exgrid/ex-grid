Product: ExBoard
Kind: Added
Docs: exgrid/columns#columns-built-at-run-time
ADR: 0721

A Board's grid column, and a grid built at run time (`GridViewSpec`, `readGridViewSpec`), takes `"tone": "sign"`, a loss toned Negative and a gain Positive, or `"tone": "negative"`, a loss alone, on a number column; the colours are the theme's tone tokens. `draw_board`'s answer says which columns are toned. A tone on a column that is not a number, or one naming a colour, is refused by its path.
