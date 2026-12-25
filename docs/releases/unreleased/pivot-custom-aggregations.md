Product: ExPivot
Kind: Added
Docs: expivot/values#your-own-aggregations
ADR: 0888

An application can offer aggregations of its own in Value Field Settings, such as an **average price**: total revenue over total units, computed again at every subtotal and grand total. Each is arithmetic over the built-in aggregations and is kept in the layout, so a saved report, a server and an AI's `draw_board` give the same figures. A layout that has one is written as version 7, which an earlier version of ExPivot refuses to read.
