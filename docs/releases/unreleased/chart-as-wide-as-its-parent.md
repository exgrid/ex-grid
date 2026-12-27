Product: ExChart
Kind: Added
Docs: exchart#as-wide-as-its-parent
ADR: 1022

`width="stretch"` (Blazor: `Width="ViewportSize.Stretch"`) draws a chart as wide as its parent and draws it again as that changes, its ticks, labels and legend laid out for the new width. A parent only as wide as its contents, as `MudExGridPaper` is unless given a width, has none to give: Blazor's log names it, and `onParentWithoutWidth` hears it.
