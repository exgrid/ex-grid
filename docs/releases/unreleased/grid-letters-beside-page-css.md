Product: ExGrid
Kind: Fixed
Docs: exgrid/appearance#built-in-chrome-or-mudblazor-s
ADR: 1010

On a page whose own CSS colours `button`, `label`, `td` or `p`, the built-in menus, panels and dialogs keep letters you can read, also under the pointer and while pressed. A label was white on white on a dark page that does not declare `color-scheme: dark`. The menus and panels, whose ground is `--ex-header-background`, are now written in `--ex-header-color`, so a Theme with a dark header reads there too.
