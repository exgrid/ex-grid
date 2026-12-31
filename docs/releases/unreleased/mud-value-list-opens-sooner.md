Product: ExGrid
Kind: Fixed
Docs: exgrid/sorting-filtering
ADR: 0451

Under `ExGrid.MudBlazor`, a filter panel with a long list of values opens about three times as fast in a Blazor WebAssembly application: 600 values took 1.7 seconds and take 0.5. Ticking a value and typing in its search are quicker too, on both hosting models. It looks and works as before.
