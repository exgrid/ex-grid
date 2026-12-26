Product: ExGrid
Kind: Behaviour
Docs: exgrid/data#live-updates-and-the-change-highlight
ADR: 0068

A cell whose value just changed is marked in a light blue. It was yellow, and amber in MudBlazor, MUI and Mantine. Where
you set `--ex-change-highlight-background` yourself, nothing changes. To have the yellow back, set it to
`color-mix(in srgb, Mark 40%, transparent)`.
