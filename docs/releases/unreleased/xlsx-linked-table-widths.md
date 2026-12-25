Product: ExSheet
Kind: Behaviour
Docs: exsheet/xlsx#saving
ADR: 0891

The worksheet a Linked Table is saved on has columns as wide as what they hold, where every column had the default width and an amount could open as `1.23E+09`. `XlsxSaveOptions.LinkedTableFormat` (`linkedTableFormat` in TypeScript) names a column's Number Format, so that a date column is written as dates and not as numbers such as `46380`; nothing changes there unless it is set.
