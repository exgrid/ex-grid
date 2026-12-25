Product: ExSheet
Kind: Added
Docs: exsheet/functions#functions-at-work
ADR: 0846

`GROUPBY` and `PIVOTBY` group a table and total each group in one Formula: `=GROUPBY(A1:A13,D1:D13,SUM,3,,-2)` lists the regions with the largest first, and `=PIVOTBY(A2:A13,C2:C13,D2:D13,SUM)` sets them against the quarters. The function is one of 16 by name, several side by side with `HSTACK`, or a `LAMBDA`. Where a total or a label stands has not been compared with Excel itself yet and may differ from it.
