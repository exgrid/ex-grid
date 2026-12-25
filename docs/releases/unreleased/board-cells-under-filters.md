Product: ExBoard
Kind: Fixed
Docs: exboard#links-narrow-by-values
ADR: 0884

A cell selected in a pivot no longer narrows other views to rows that a Label Filter or a Value Filter of the pivot leaves
out. Only hidden Items were left out before, so a grand total stood for rows the report did not show.
A server that answers for a pivot's cells itself gets those rows from `PivotEngine.RowsShown` (`rowsShown` in TypeScript), which is new.
