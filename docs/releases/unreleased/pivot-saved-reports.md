Product: ExPivot
Kind: Added
Docs: expivot#saved-reports
ADR: 0887

**Reports** on the Pivot Toolbar opens reports saved under a name, marks the one on screen, saves the report on screen under a
name and deletes it. The list is your application's: hand it in `SavedReports` (`savedReports`), and hear `OnSaveReport` and
`OnDeleteReport` (`onSaveReport`, `onDeleteReport`). Without a list there is no button, as before. A Chrome of your own that
draws the Pivot Toolbar shows the button once it draws the view's `ReportsLabel` (`reports`), and may draw the panel through its
`SaveReport` (`saveReport`) part.
