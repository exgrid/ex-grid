Product: ExPivot
Kind: Added
Docs: expivot/layout#folders-in-the-field-list
ADR: 0910

The Field List can stand in **folders**, so a source of a hundred fields is looked through by name. An application arranges its fields under folders of its own, up to five deep, with `FieldFolders` (`fieldFolders` in React). Each folder says how many of its fields the report has, and the search looks in every one. A layout knows nothing of folders, so saved reports open as before. A Pivot Chrome of your own that draws `Fields` keeps its flat list; drawing `Rows` instead gives it the folders.
