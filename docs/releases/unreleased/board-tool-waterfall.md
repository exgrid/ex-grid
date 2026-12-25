Product: ExBoard
Kind: Behaviour
Docs: exboard#the-draw-board-tool
ADR: 0751

`draw_board`'s definition (`BoardSpec.Tool`, `boardSpecTool`) tells a model that a chart draws a waterfall: the series kind
`change`, with `total` naming the column that marks a total and `sum` naming the bar the chart adds up itself. A host that
hands it to its model changes nothing; a model asked what moved the P&L can now answer with one, and without adding up.
