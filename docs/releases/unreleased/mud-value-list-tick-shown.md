Product: ExGrid
Kind: Fixed
Docs: exgrid/sorting-filtering
ADR: 0410, 0451

Under `ExGrid.MudBlazor` on Blazor Server, a value pressed in a filter panel just after a search was typed, before the list was narrowed, no longer leaves another value shown as unticked. The filter applied was right, and the list said otherwise. On a very slow connection, a box pressed and then ticked by "(Select All)" is shown as ticked too.
