Product: ExSheet
Kind: Fixed
Docs: exsheet#a-first-sheet
ADR: 0980

Copying one whole column of a Sheet was refused as too large. It copies now, all 1,048,576 cells, and pastes back into a Sheet with its Formulas; one paste reads up to 64 MB for it, where 16 MB was the limit.
