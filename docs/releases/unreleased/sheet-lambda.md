Product: ExSheet
Kind: Added
Docs: exsheet/functions#functions-at-work
ADR: 0845

`LAMBDA`, and the functions that call one: `MAP`, `REDUCE`, `SCAN`, `BYROW`, `BYCOL`, `MAKEARRAY` and `ISOMITTED`. A Formula writes a function and calls it, `=LAMBDA(x,y,x*(1+y))(200,10%)`, names it with `LET`, or runs it over each row: `=BYROW(B2:D5,LAMBDA(row,MAX(row)))`. A parameter written `[y]` may be left out. `.xlsx` files carry them both ways.
