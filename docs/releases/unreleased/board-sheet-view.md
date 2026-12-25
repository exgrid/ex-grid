Product: ExBoard
Kind: Added
Docs: exboard#a-sheet-to-work-in
ADR: 0800

A Board takes a fifth kind of view, `sheet`: a spreadsheet drawn by ExSheet, which the user works in. The Board writes its cells by address, a formula given to a range filled down it as Excel fills one, with formats, widths and frozen rows and columns, and its formulas read the Board's inputs by name, `=SUMIFS(trades[pnl],trades[desk],$A2)`, so no row is written into the Board and a link narrows what they read. A formula that could never answer is refused by its cell before anything is drawn. What the user types is kept in the Board Diff (`BoardDiff.Sheets`, `BoardDiff.sheets`), and `draw_board` refuses to write such a sheet anew until the call says so, naming each cell it would lose. `draw_board`'s answer gives each formula's figure, and its definition describes the view and grows from about 18,100 to 23,200 characters. An input held on a server is refused.
