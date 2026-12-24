Product: ExPivot
Kind: Fixed
ADR: 0451

In Blazor on .NET 10, a field ticked or moved while the report before it was still being computed or fetched left the Field List on the new layout and the report on the old one, busy for good. A question that a newer one calls off, and a Refresh that the source gives up itself, are now answered, so the report the user asked for last is the one shown. A pivot on a Board had the same defect.
