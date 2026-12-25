Product: ExBoard
Kind: Added
Docs: exboard#the-draw-board-tool
ADR: 0802

A Board's input computes columns from its own by a formula over the row, `"computed": [{"name": "variance", "formula": "=[@pnl]-[@budget]"}]`, and every grid, pivot, chart, figure, sheet and link reads them as any other column. Formulas take `+ - * /`, parentheses and plain numbers, and are computed in decimals over integers and decimals; the Snapshot you bind stays as you handed it in. A row with a value missing or a divisor of 0 is Blank, and `draw_board`'s answer says how many are and why; the sum of a column that divides by a column is refused, and a grid's `"aggregation": "ratioOfSums"` gives its groups and its grand total the sums divided. The input holds the formulas as `BoardInput.Computed` (`BoardInput.computed`) and computes a Snapshot with them through `WithComputed` (`withComputed`). An input held on a server computes none. `draw_board`'s definition describes it, and grows by about 1,000 characters. In TypeScript, `ShapedColumn` gains a `computed` member, so code that builds one itself writes it.
