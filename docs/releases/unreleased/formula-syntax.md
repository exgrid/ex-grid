Product: ExSheet
Kind: Added
Docs: exsheet/formulas#array-constants-and-reference-operators
ADR: 0834

Formulas read the rest of Excel's syntax: array constants (`{1,2;3,4}`), a range computed on a side
(`=SUM(A1:INDEX(A:A,5))`), a union (`=SUM((A1:A3,C1:C3))`), an intersection (`=B2:D2 C1:C9`) and `@`, which takes the
Value on the Formula's own row or column. Each was refused as it was typed.
