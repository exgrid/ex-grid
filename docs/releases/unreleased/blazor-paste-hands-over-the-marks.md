Product: ExGrid
Kind: Fixed
Docs: exgrid/clipboard#paste
ADR: 0050

In Blazor, `GridPasteIntent.MarkFor` hands over the mark a pasted cell carried in the family's own HTML (`ClipboardData.MarkAttribute`), as `markFor` does in script. It answered null for every cell.
