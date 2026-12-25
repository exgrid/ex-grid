Product: ExSheet
Kind: Fixed
Docs: exsheet/workbook#a-workbook-in-one-exsheet
ADR: 0831

A Formula may name a Sheet in letters of any script without quotes, `=売上!B2`, as Excel writes it. It was refused on
entry, `INDIRECT("売上!B2")` was `#REF!`, and an `.xlsx` file that held one did not open.
