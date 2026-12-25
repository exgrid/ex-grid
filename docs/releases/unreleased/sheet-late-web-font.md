Product: ExSheet
Kind: Fixed
Docs: exsheet/formatting#typefaces-and-sizes
ADR: 0875

A number entered or formatted while its web font was still loading no longer turns to `####` when the font arrives wider: its column is widened once more, in the same undo step, and `OnWorkbookChanged` (`onWorkbookChanged` in React) hears the document.
