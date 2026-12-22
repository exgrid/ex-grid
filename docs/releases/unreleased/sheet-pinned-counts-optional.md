Product: ExSheet
Kind: Breaking
Docs: exsheet/workbook#frozen-panes
ADR: 0730

Blazor's `ExSheet.PinnedColumnCount` is an `int?`, null by default, beside a new `PinnedRowCount`: where either is set
it fixes the panes of every Sheet, a count left null at 0, and Freeze Panes is not offered; where neither is, each
Sheet shows its own Frozen Panes. Markup that sets `PinnedColumnCount` keeps working and pins as before; code that
reads it as an `int` reads an `int?`. The same holds for `pinnedColumnCount` and the new `pinnedRowCount` in
TypeScript, which were already optional.
