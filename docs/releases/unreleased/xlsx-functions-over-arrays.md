Product: ExSheet
Kind: Added
Docs: exsheet/xlsx#two-packages--and-no-component
ADR: 0836

An `.xlsx` opens with its array formulas around such a function, `{=MAX(IF(…))}` and
`{=INDEX(…,SMALL(IF(…),1))}` among them, and gives the figures Excel stored. The first Value of an array, `=@(…)`, is
saved as an array formula, which Excel 2019 and LibreOffice read.
