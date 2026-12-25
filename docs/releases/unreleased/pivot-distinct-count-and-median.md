Product: ExPivot
Kind: Added
Docs: expivot/values#distinct-count-and-median
ADR: 0880

A Value Field can be summarised by **Distinct Count**, which counts each different value once, so customers rather than
orders, and by **Median**. Both are right at every subtotal and grand total, in the browser and from a server, and an AI
can ask for them through `draw_board`.
