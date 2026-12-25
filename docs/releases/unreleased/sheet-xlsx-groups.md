Product: ExSheet
Kind: Fixed
Docs: exsheet/xlsx#two-packages--and-no-component
ADR: 0820

The groups of an `.xlsx` file's rows and columns (Excel's Group, on the Data tab) open with the Sheet and are written
again, collapsed ones as they were. They were dropped, and the Open Report did not say so, so a file saved from the
Sheet had no groups left, and the rows a collapsed one had hidden stood hidden with nothing to open them by. ExSheet
draws no outline: Unhide shows those rows. The Sheet Document records the groups, as its version 15 (`RowOutline` and
`ColumnOutline`), and they move with their rows and columns when others are inserted or deleted.
