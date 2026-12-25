Product: ExGrid
Kind: Added
Docs: exgrid/editing#validation
ADR: 0806

`readTypedValue(type, text, locale)` in `@ex-grid/core` reads a number, a date, text or a boolean a user typed as the filter panel reads an operand, or says why it cannot, never guessing between two readings, and `typedValueText(value, locale)` writes the text an editor opens on so that it reads back as the same value.
