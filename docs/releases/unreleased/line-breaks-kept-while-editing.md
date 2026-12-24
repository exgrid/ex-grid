Product: ExGrid
Kind: Fixed
Docs: exgrid/appearance#text-that-wraps
ADR: 0879

Editing a value that has line breaks no longer drops them: it opens in an editor of several lines, in the cell and in the Formula Bar, where Alt+Enter breaks a line and Enter commits. Such an editor is as tall as its text. In Mantine, MUI and MudBlazor the Formula Bar's field is now a `textarea`, one line high as before; a stylesheet or a test that named it `input` names it `textarea`. A cell editor of your own that draws an `input` still writes the breaks back while nothing is typed; draw a `textarea` when the view's `lines` (`Lines` in C#) is set.
