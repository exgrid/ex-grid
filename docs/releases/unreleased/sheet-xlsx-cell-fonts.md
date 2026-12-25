Product: ExSheet
Kind: Behaviour
Docs: exsheet/xlsx
ADR: 0875

An `.xlsx` opens with its cells' typefaces and sizes and is saved with them, and so is the workbook's own font: a file in
Arial 10 or 游ゴシック is saved in it, where every file was saved in Calibri 11 before. `fontNamesAndSizes` in the Open Report now
reports only what a Font cannot have: a size outside 1 to 409 points, or a name that is blank or longer than 31 characters.
