Product: ExPivot
Kind: Fixed
Docs: expivot/values#show-details
ADR: 0641

In Blazor, the records a handler of `OnShowDetails` pages with `PivotDetails.DetailsAsync` leave out what a Value Filter or Top 10 on an inner field hides. They came back with every record the filter had taken out of the report, so they did not add up to the cell; ExPivot's own tab and dialog were right.
