Product: ExPivot
Kind: Behaviour
Docs: expivot/values#where-the-values-stand
ADR: 0782

A field dropped below **Σ Values** in Rows or Columns, or on the empty part of the Area under it, now stands below it:
its Items are laid out inside each Value Field's block. It landed above Σ Values before, wherever it was
dropped. Drop it on Σ Values, or tick it, to put it above. A Field List of your own that calls `PivotLayoutEdits.Place`
or `Move` (`placeField`, `moveEntry`) counts Σ Values among the entries an index names, as `EntriesIn` (`entriesIn`) lists
them.
