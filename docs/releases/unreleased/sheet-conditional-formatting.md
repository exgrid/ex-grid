Product: ExSheet
Kind: Added
Docs: exsheet/formatting#conditional-formatting
ADR: 0770

A Sheet holds Conditional Formats, Excel's rules that colour a cell, and colour scales: a cell compared with operands, a text, a date, blanks, errors, duplicates, the top or bottom N, the average, or a Formula. The toolbar's `ConditionalFormatItem` (`'conditionalFormat'` on a React toolbar), which the default row does not hold, offers Excel's menu, a rule dialog and Manage Rules, and `SheetEdit.AddConditionalFormat`, `SetConditionalFormats` and `ClearConditionalFormats` set the rules from code, each one undo step. The Sheet Document records them as its version 16. Opening and saving an `.xlsx` carries them both ways; data bars, icon sets and the other rules ExSheet has no place for stay in the Open Report as `conditionalFormatting`, each now with a `detail` that names what was left.
