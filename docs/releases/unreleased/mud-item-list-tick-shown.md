Product: ExPivot
Kind: Fixed
Docs: expivot/layout
ADR: 0410, 0451

Under `ExPivot.MudBlazor` on a very slow Blazor Server connection, an Item pressed in Filter… and then ticked by "(Select All)" is shown as ticked, and so are the boxes of the Field List, Group… and Conditional Formatting…: each says what the report will use once the last press is drawn.
