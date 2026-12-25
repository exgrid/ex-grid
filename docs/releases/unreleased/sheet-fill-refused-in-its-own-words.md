Product: ExSheet
Kind: Fixed
Docs: exsheet#a-first-sheet
ADR: 0035

Ctrl+R over more cells than a fill reads at once, over Ctrl+A say, no longer says that the clipboard holds too much: "Nothing was changed: that is more than the Sheet reads at once. Use a smaller block." A paste too large to read says the same.
