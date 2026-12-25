Product: ExGrid
Kind: Fixed
Docs: exgrid/sorting-filtering
ADR: 0350

In Blazor, a grid with a date column is drawn in a browser without JavaScript's Temporal, which is every Safari before 27.3. It threw `Column 'TradeDate' holds dates, and a date typed into its filter is made with Temporal` as an unhandled exception, and no grid was shown; a Board with such a grid was refused. In every browser, a `DateTimeOffset` ticked in a filter's value list now filters, where it threw.
