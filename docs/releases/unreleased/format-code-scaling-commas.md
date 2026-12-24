Product: ExGrid
Kind: Fixed
Docs: exgrid/columns#columns-built-at-run-time
ADR: 0342

A format code whose scaling commas follow its decimals, such as `$#,##0.0,,"M"`, now divides as Excel does: 125,000,000 is `$125.0M`. It was written undivided with the unit beside it, `$125,000,000.0M`, in a grid built from a source's shape, a Board's grid, and a chart's values. `#,##0,,"M"`, with no decimals, was always right.
