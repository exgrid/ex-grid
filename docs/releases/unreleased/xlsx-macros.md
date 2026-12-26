Product: ExSheet
Kind: Behaviour
Docs: exsheet/xlsx#workbooks-with-macros
ADR: 1005

A workbook with macros (`.xlsm`, `.xltm`) opens without them, where it was refused. No macro is run or kept: the Open Report
says `macros` (`NotCarriedKind.Macros`), and saving writes a plain `.xlsx`. A page that must not take such a file reads
`hasMacros` on what `openXlsx` answers, or `XlsxReader.HasMacros` in .NET. An add-in (`.xlam`) is still refused.
