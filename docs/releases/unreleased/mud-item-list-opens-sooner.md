Product: ExPivot
Kind: Fixed
Docs: expivot/layout
ADR: 0451

Under `ExPivot.MudBlazor`, a field's `Filter…` with many Items no longer freezes the page as it opens. In a Blazor WebAssembly application 2,000 Items took 3 seconds and take half a second, and 10,000 took 47 seconds and take 2. It looks and works as before.
