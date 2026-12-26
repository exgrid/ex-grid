Product: ExGrid
Kind: Fixed
Docs: exgrid/appearance#built-in-chrome-or-mudblazor-s
ADR: 1010

Under MudBlazor, Mantine and MUI, a grid whose header you paint in your primary (`--ex-header-background`) keeps menus and panels you can read. They took the header's ground while the design system's controls kept its own letters, so a column menu was dark grey on violet, and its Apply violet on violet. They now stand on the theme's surface. Under the built-in Chrome, a selected column's header with a ground of your own keeps the letters of `--ex-header-color`.
