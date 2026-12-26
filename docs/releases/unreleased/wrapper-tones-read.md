Product: ExGrid
Kind: Behaviour
Docs: exgrid/appearance#visual-tokens
ADR: 1010

A loss and a gain read at 4.5 to 1 or better under MudBlazor, Mantine and MUI. They were the palette's error and success as they are, which are made to be filled: MudBlazor's green read 2 to 1 on white. The hue is still your palette's, darker in a light scheme and paler in a dark one; so is an Error cell. Where you set `--ex-tone-negative-color`, `--ex-tone-positive-color` or `--ex-state-error-color` yourself, nothing changes. To have the palette's own colours back, set them to those.
