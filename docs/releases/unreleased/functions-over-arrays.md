Product: ExSheet
Kind: Behaviour
Docs: exsheet/formulas#functions-over-arrays
ADR: 0836

A function given a range or an array where it wants one Value is applied to each, as in Excel 365:
`=SUM(SUMIF(A:A,{"East","West"},C:C))`, `=MAX(IF(B2:B9="Tea",C2:C9))`, `=VLOOKUP(A2:A9,E:G,3,FALSE)`. Each was
`#VALUE!`. A Formula such as `=ROUND(A1:A3,0)` that showed `#VALUE!` in one cell now spills into the cells below it, and is
`#SPILL!` where they hold something.
