Product: ExSheet
Kind: Fixed
Docs: exsheet/xlsx#two-packages--and-no-component
ADR: 0834

An `.xlsx` Formula that takes one Value of a range, as Excel 2019's did, opens with the `@` Excel 365 shows
(`=A1:A3*2` as `=@A1:A3*2`) and gives the figure Excel gave. It opened as a Formula that spills, with another figure or
`#SPILL!`. A workbook with an array constant, a union, an intersection or `@` was refused whole, and opens.
