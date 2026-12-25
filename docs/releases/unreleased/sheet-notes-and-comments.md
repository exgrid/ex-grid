Product: ExSheet
Kind: Added
Docs: exsheet/workbook#notes-and-comments
ADR: 0776

A cell of a Sheet holds a note, or a thread of comments with replies that is resolved and reopened, as in Excel. A triangle in the cell's corner tells which, the text shows while the cell is selected or the pointer rests on it, and Shift+F2 and Ctrl+Shift+F2 open them beside the cell. The Context Menu offers them, and the toolbar's `CommentsItem` (`'comments'` on a React toolbar), which the default row does not hold, adds Delete, Previous and Next. `CommentAuthor` (`commentAuthor`) says who is writing; without it they are signed Author. `SheetEdit.Annotate`, `SetAnnotations` and `ClearAnnotations` set them from code. The Sheet Document records them as its version 18. Opening and saving an `.xlsx` carries them both ways, and the Open Report's `notesAndComments` now has a `detail` that names what of them was left.
