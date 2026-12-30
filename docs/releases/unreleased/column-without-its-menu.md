Product: ExGrid
Kind: Added
Docs: exgrid/columns#a-column-without-its-menu
ADR: 1030

A column can leave its own menu out with `hideColumnMenu` (`HideColumnMenu` in Blazor), while the other columns keep theirs. Its header has no ▾, an Auto width and Size to fit count no room for one, and Alt+↓ does nothing on it.
