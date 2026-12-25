Product: ExGrid
Kind: Added
Docs: stability#safari
ADR: 0017

Safari 26 and later on a Mac is a supported browser for every product, beside Chrome and Edge. A copy draws no dashed outline there, because Safari does not tell a page when the clipboard changes, and a React page that filters a column of dates hands the grid a Temporal polyfill for Safari before 27.3, as it already had to.
