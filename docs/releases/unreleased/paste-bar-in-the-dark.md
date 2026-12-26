Product: ExGrid
Kind: Fixed
Docs: exgrid/appearance#visual-tokens
ADR: 0029

The bar across the top edge while a paste is under way could hardly be seen in a dark scheme. Where `--ex-pasting-bar` is not set it takes the Focus outline's colour, which a Wrapper maps from its theme, and without one a lighter tone of the system's highlight in the dark.
