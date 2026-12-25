Product: ExGrid
Kind: Added
Docs: exgrid/editing#saving-changes-together
ADR: 0858

A source from `GridSource.From` can keep what the user has changed and not saved: `TrackUnsaved()` (`trackUnsaved` for React) answers the rows added, changed and deleted, marks their cells, and puts them back on `Discard()`. Live data goes on underneath: the user's own values stay on top of it, and what is typed while a save is under way stays unsaved. `CommitEditAsync()` (`commitEdit()`) takes in what still stands in the editor before a save reads the rows.
