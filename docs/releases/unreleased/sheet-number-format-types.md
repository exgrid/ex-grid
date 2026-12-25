Product: ExSheet
Kind: Breaking
Docs: exsheet/formatting#number-formats
ADR: 0830

`DisabledNumberFormatCategory` of `@ex-grid/sheet` holds `'special'` alone, and `SheetWords.commaStyleUnread` with its two word ids is gone: Accounting, Fraction and Comma Style are no longer disabled. A translation that names `formatCells.disabled.accounting`, `formatCells.disabled.fraction` or `commaStyleUnread` drops them.
