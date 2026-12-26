namespace ExGrid.Docs;

/// <summary>
/// The Keyboard reference's rows (ADR-0110): every key of the four products, under the property named for
/// its product, each linking the section of the page that explains it and citing the decision behind it. A
/// key goes here only once a page explains it; the build checks that the section exists and that each cited
/// record does. The selection page's own key table is drawn from the rows that link it, so the two are one
/// list. A row says what its page and its decision say: change those first, and this row with them.
/// <para>Each row names the keys it explains as the products' key tables do (<c>Canonical</c>): ExGrid's,
/// <c>@ex-grid/core</c>'s <c>keys/grid-keys.ts</c>, and the keys ExSheet and ExPivot declare to their grids. A key one of those tables takes and
/// no row of its product names fails <c>KeyboardCompletenessTests</c>, so a key added to a table is added
/// here, with the page that explains it.</para>
/// </summary>
internal static class KeyboardByHand
{
    private const string Selection = "exgrid/selection#the-keyboard";
    private const string Editing = "exgrid/editing#editable-columns-and-the-edit-intent";
    private const string Bulk = "exgrid/editing#bulk-changes--delete-and-undo";
    private const string Undo = "exgrid/editing#undo-and-redo";
    private const string Reading = "exchart/tooltip#reading-by-key-and-by-touch";
    private const string Zooming = "exchart/tooltip#zooming-and-moving";
    private const string Navigating = "exchart/tooltip#navigator";
    private const string Selecting = "exchart/tooltip#selecting-points";
    private const string ManyColumns = "exchart/scatter#rows-read-on-many-columns";
    private const string Tree = "exchart/series#treemaps-and-sunbursts";
    private const string Sankey = "exchart/series#sankey-diagrams";
    private const string Chord = "exchart/series#chord-diagrams";
    private const string Funnel = "exchart/series#funnels-and-pyramids";
    private const string Org = "exchart/series#organization-charts";
    private const string Gauges = "exchart/series#gauges";
    private const string Around = "exchart/series#radar-charts-and-bars-around-a-middle";
    private const string Maps = "exchart/series#maps";
    private const string Tasks = "exchart/series#gantt-charts-and-timelines";
    private const string Network = "exchart/series#networks";
    private const string Drawing = "exchart/tooltip#drawing-on-the-chart";
    private const string Opening = "exchart/tooltip#bars-that-open";

    /// <summary>ExGrid's keys, which ExSheet's and ExPivot's grids answer too.</summary>
    public static IReadOnlyList<KeyRow> ExGrid { get; } =
    [
        new("Moving and selecting", "[←] [→] [↑] [↓]", "Move the Focus one cell; the selection collapses to it.", Selection, ["ADR-0012"], Canonical: ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]),
        new("Moving and selecting", "[Shift] + arrow", "Extend the range holding the Focus by one cell. The Focus stays.", Selection, ["ADR-0012", "ADR-0052"], Canonical: ["Shift+ArrowLeft", "Shift+ArrowRight", "Shift+ArrowUp", "Shift+ArrowDown"]),
        new("Moving and selecting", "[Ctrl] + arrow", "Jump to the first or last row or column of the result.", Selection, ["ADR-0012"], Canonical: ["Control+ArrowLeft", "Control+ArrowRight", "Control+ArrowUp", "Control+ArrowDown"]),
        new("Moving and selecting", "[Ctrl] + [Shift] + arrow", "Extend to that edge — a whole column in two keys, however many rows it has.", Selection, ["ADR-0012"], Canonical: ["Control+Shift+ArrowLeft", "Control+Shift+ArrowRight", "Control+Shift+ArrowUp", "Control+Shift+ArrowDown"]),
        new("Moving and selecting", "[Home] / [End]", "The row's first or last cell. With [Shift], extend to it.", Selection, ["ADR-0012"], Canonical: ["Home", "End", "Shift+Home", "Shift+End"]),
        new("Moving and selecting", "[Ctrl] + [Home] / [End]", "The first or last cell of the whole result.", Selection, ["ADR-0012"], Canonical: ["Control+Home", "Control+End"]),
        new("Moving and selecting", "[PageUp] / [PageDown]", "Move a Viewport's height. With [Shift], extend.", Selection, ["ADR-0012"], Canonical: ["PageUp", "PageDown", "Shift+PageUp", "Shift+PageDown"]),
        new("Moving and selecting", "[Enter] / [Shift] + [Enter]",
            "With a range selected, move the Focus down each column in turn, wrapping back to the start. With one cell, move down.", Selection,
            ["ADR-0012", "ADR-0052"], Canonical: ["Enter", "Shift+Enter"]),
        new("Moving and selecting", "[Tab] / [Shift] + [Tab]", "The same, along each row. Neither ever leaves the selection.", Selection, ["ADR-0012"], Canonical: ["Tab", "Shift+Tab"]),
        new("Moving and selecting", "[Ctrl] + [A]", "Select everything.", Selection, ["ADR-0012"], Canonical: ["Control+a"]),
        new("Moving and selecting", "[Ctrl] + [Space] / [Shift] + [Space]", "Make the range whole columns / whole rows.", Selection, ["ADR-0012"], Canonical: ["Control+ ", "Shift+ "]),
        new("Moving and selecting", "[Ctrl] + [.]", "Move the Focus to the next corner of its range.", Selection, ["ADR-0052"], Canonical: ["Control+."]),
        new("Moving and selecting", "[Ctrl] + [Backspace]", "Scroll the Focus into view, and change nothing else.", Selection, ["ADR-0052"], Canonical: ["Control+Backspace"]),
        new("Moving and selecting", "[Shift] + [Backspace]", "Collapse the selection to the Focus.", Selection, ["ADR-0052"], Canonical: ["Shift+Backspace"]),
        // Outside ExGrid's key table, and answered only on a grid given a RowPanel (ADR-0876).
        new("Moving and selecting", "[F6] / [Shift] + [F6]",
            "On a row whose panel is open, go into the panel. [Shift] + [F6] comes back to the row. Only on a grid that opens panels under its rows.",
            "exgrid/data#a-panel-under-a-row", ["ADR-0876"]),
        new("Menus, and leaving the grid", "[Alt] + [↓]", "Open the Focus column's menu: sorting, the filter, and moving or sizing the column without a drag. On a cell that carries a Cell Button, press that button instead. Where the column menu is hidden, do nothing.", Selection, ["ADR-0039", "ADR-0044", "ADR-0581", "ADR-0734"], Canonical: ["Alt+ArrowDown"]),
        new("Menus, and leaving the grid", "[Shift] + [F10] or the menu key", "Open the Context Menu over the selection.", Selection, ["ADR-0036"], Canonical: ["Shift+F10", "ContextMenu"]),
        new("Menus, and leaving the grid", "In a menu: [↑] / [↓], [Home] / [End]",
            "Move among the items that can run, wrapping at the ends; [Home] and [End] go to the first and the last.", Selection, ["ADR-0039"]),
        new("Menus, and leaving the grid", "In a menu: [Enter] / [Space]", "Run the item, and close the menu.", Selection, ["ADR-0039"]),
        new("Menus, and leaving the grid", "In a menu: [Tab] / [Shift] + [Tab]",
            "Close the menu as a Cancel would. Over a column's filter, move to the filter's first or last control instead.", Selection,
            ["ADR-0039", "ADR-0044"]),
        new("Menus, and leaving the grid", "[Escape]",
            "Close what is open. With nothing open, the next [Tab] leaves the grid, typed at once as typed slowly. A [Tab] typed before the grid could tell, straight after a click or a key that might have opened something, stays in the grid, and the grid says so: press it again.",
            Selection, ["ADR-0012", "ADR-0230"], Canonical: ["Escape"]),
        new("Editing", "A character", "On an editable cell, start typing over its value.", Editing, ["ADR-0010"]),
        new("Editing", "[F2]", "Edit the cell's value with a caret. A double-click does the same. In an open edit, switch between Enter and Edit mode, and say the mode.", Editing, ["ADR-0010", "ADR-0580"], Canonical: ["F2"]),
        new("Editing", "[Backspace]", "Empty the cell and start typing in it. Nothing is written until the edit commits.", Editing, ["ADR-0035"], Canonical: ["Backspace"]),
        new("Editing", "[Enter] / [Tab] while editing", "Commit, and move on as [Enter] and [Tab] do, cycling inside the selection.", Editing,
            ["ADR-0010", "ADR-0012"]),
        new("Editing", "Arrow keys, [Shift] + arrow, [Shift] + [Home] or [Ctrl] + arrow while typing over a value",
            "Commit, then move or extend the selection as the same key does with no edit open. After [F2] in the cell they move the caret, or select text.", Editing,
            ["ADR-0010", "ADR-0012"]),
        new("Editing", "[Escape] while editing", "Cancel the edit; nothing is written.", Editing, ["ADR-0010"]),
        new("Editing", "[Ctrl] + [Enter] while editing", "Write what was typed into every selected cell, as one paste.", Bulk, ["ADR-0007"], Canonical: ["Control+Enter"]),
        new("Editing", "[Ctrl] + [D] / [Ctrl] + [R]", "Fill down / fill right across the selection, as one paste.", Bulk, ["ADR-0035"], Canonical: ["Control+d", "Control+r"]),
        new("Editing", "[Delete]", "Clear the selected cells: one OnClear, never a paste of empty text.", Bulk, ["ADR-0054"], Canonical: ["Delete"]),
        // Outside ExGrid's key table, and answered only on a grid given the handler (ADR-0858).
        new("Editing", "[Ctrl] + [Shift] + [+]", "Add rows above the selection, as many as it has, forwarded as OnInsertRows. The number pad's [+] needs no [Shift].",
            "exgrid/editing#adding-and-deleting-rows", ["ADR-0858"]),
        new("Editing", "[Ctrl] + [-]", "Delete the rows the selection touches, forwarded as OnDeleteRows.", "exgrid/editing#adding-and-deleting-rows", ["ADR-0858"]),
        new("Editing", "[Ctrl] + [Z]", "Undo the last step of the history you give the grid, and select the cells it put back; without one, forwarded as OnUndo. While editing, it undoes the typing instead, from the edit's own history.", Undo, ["ADR-0007", "ADR-0790", "ADR-0380"], Canonical: ["Control+z"]),
        new("Editing", "[Ctrl] + [Y] / [Ctrl] + [Shift] + [Z]", "Redo the step last undone, or forwarded as OnRedo. While editing, it redoes the typing undone instead.", Undo, ["ADR-0007", "ADR-0790", "ADR-0380"], Canonical: ["Control+y", "Control+Shift+z"]),
        new("Clipboard", "[Ctrl] + [C] / [Ctrl] + [Insert]",
            "Copy the selection: the text each cell shows, and its full values for Excel. Rows off screen are copied too, or the copy is refused.",
            "exgrid/clipboard#copy", ["ADR-0005"], Canonical: ["Control+c", "Control+Insert"]),
        // Outside ExGrid's key table, and answered only on the grid the Script Core draws, where the item is offered (ADR-0005).
        new("Clipboard", "[Ctrl] + [Shift] + [C]",
            "Copy with headers: the selection with each column's header as its first row, as the Context Menu's item copies it. Only on a grid that offers the item.",
            "exgrid/clipboard#copy", ["ADR-0005"]),
        new("Clipboard", "[Ctrl] + [V] / [Shift] + [Insert]", "Paste into the selection, under the shape rules, as one paste.", "exgrid/clipboard#paste",
            ["ADR-0014"], Canonical: ["Control+v", "Shift+Insert"]),
        new("Clipboard", "[Escape] after a copy", "Take away the dashed outline of what was copied.", "exgrid/clipboard#copy", ["ADR-0170"]),
        new("Clipboard", "[Escape] while a copy or a paste is under way", "Cancel it: nothing is written, and the grid says so.", "exgrid/clipboard#a-copy-that-takes-time", ["ADR-0980", "ADR-0240"]),
        new("Find", "[Ctrl] + [F]",
            "Open the find panel. It searches the column headers and every row of the result, or the selection when several cells are selected.",
            "exgrid/sorting-filtering#with-gridsource-from", ["ADR-0055", "ADR-0333"], Canonical: ["Control+f"]),
        new("Find", "[Enter] / [Shift] + [Enter] in the find panel", "Go to the next match / the previous one.",
            "exgrid/sorting-filtering#with-gridsource-from", ["ADR-0055"]),
        new("Find", "[Ctrl] + [H]",
            "Open the find panel with Replace: the current match, or every match at once, written by your application. Refused where nothing can be replaced.",
            "exgrid/sorting-filtering#replace", ["ADR-0332"], Canonical: ["Control+h"]),
        new("Action cells", "[Space] on an Action cell",
            "Press its action. On a cell with several, enter it: [←] and [→] choose one, and [Space] presses it.",
            "exgrid/columns#mark--template-and-action-columns", ["ADR-0020", "ADR-0037"], Canonical: [" "]),
    ];

    /// <summary>ExSheet's keys: ExGrid's, and those of a sheet.</summary>
    public static IReadOnlyList<KeyRow> ExSheet { get; } =
    [
        new("The grid's keys", "ExGrid's keys",
            "The keys that move, select and copy are ExGrid's, inside a Sheet as in any grid.", "exsheet#what-exsheet-is", ["ADR-0046"]),
        new("Entries and Formulas", "[F2]", "Edit the cell's Entry, a Formula's text included.", "exsheet/formulas#typing-a-formula", ["ADR-0051"], Canonical: ["F2"]),
        new("Entries and Formulas", "[Enter] / [Escape] while editing",
            "Commit the Entry, or cancel it. A Formula the Sheet cannot read is not committed: the edit stays open.",
            "exsheet/formulas#typing-a-formula", ["ADR-0047", "ADR-0051"]),
        new("Entries and Formulas", "[Tab] in the completion list", "Accept what the list has chosen: a function, a Linked Table, a column, or an argument's value.",
            "exsheet/formulas#completion--hints-and-pointing", ["ADR-0051", "ADR-0058"]),
        new("Entries and Formulas", "Arrow keys while a Formula is typed",
            "Point at a cell and write its Reference where one can go. With [Shift], write a range; [Shift] + [Home] writes one to the row's first column. With [Ctrl], point at the edge of the data, and with [Ctrl] + [Shift], write the range from the cell being edited to it.",
            "exsheet/formulas#completion--hints-and-pointing", ["ADR-0051"]),
        new("Entries and Formulas", "[F4] while a Formula is typed", "Cycle the Reference at the caret through $A$1, A$1, $A1 and A1 — in a range, the end at the caret; a range being pointed at, whole. With the caret inside the text, it is left selected, from after any Sheet qualifier; at the text's end, the caret stays after it.",
            "exsheet/formulas#completion--hints-and-pointing", ["ADR-0051"], Canonical: ["F4"]),
        new("Entries and Formulas", "[Ctrl] + [D] / [Ctrl] + [R]", "Fill down / fill right.",
            "exsheet#a-first-sheet", ["ADR-0035", "ADR-0050"], Canonical: ["Control+d", "Control+r"]),
        new("Entries and Formulas", "[Delete]", "Clear the contents, and keep the formats.", "exsheet#a-first-sheet", ["ADR-0054"], Canonical: ["Delete"]),
        new("Entries and Formulas", "[Ctrl] + [F]", "Find text as it is shown, within the Sheet or the whole Workbook.",
            "exsheet/workbook#find-and-replace", ["ADR-0055", "ADR-0332"], Canonical: ["Control+f"]),
        new("Entries and Formulas", "[Ctrl] + [H]",
            "Find with Replace: the Entry's text, a Formula's included, within the Sheet or the whole Workbook. Replace All is one undo step.",
            "exsheet/workbook#find-and-replace", ["ADR-0332"], Canonical: ["Control+h"]),
        new("Entries and Formulas", "[Ctrl] + [+] / [Ctrl] + [-]",
            "Insert / delete the whole rows or the whole columns the selection spans. Any other selection is refused.",
            "exsheet#a-first-sheet", ["ADR-0050"], Canonical: ["Control++", "Control+-"]),
        new("Entries and Formulas", "[Ctrl] + [9] / [Ctrl] + [0] / [Ctrl] + [(]",
            "Hide the rows the selection spans / hide its columns / show the rows hidden inside it. [Ctrl] + [(] is [Ctrl] + [Shift] + [9] on a US layout.",
            "exsheet/workbook#hidden-rows-and-columns", ["ADR-0731"], Canonical: ["Control+9", "Control+0", "Control+(", "Control+Shift+("]),
        new("Entries and Formulas", "[Ctrl] + [Shift] + [L]",
            "Turn the AutoFilter on or off: over the current region around a lone cell, or over the range selected. Each cell of its header row then carries a button.",
            "exsheet/workbook#filtering", ["ADR-0733"], Canonical: ["Control+Shift+L", "Control+Shift+l"]),
        new("Entries and Formulas", "[Alt] + [↓] on a header cell of the AutoFilter",
            "Open the column's filter: sort, clear its filter, check the values to show, or a Text Filter or a Number Filter.",
            "exsheet/workbook#filtering", ["ADR-0733", "ADR-0734"]),
        new("Entries and Formulas", "[Alt] + [↓] on a cell whose Data Validation is a list",
            "Open the list under the cell, the value it holds chosen: [↑], [↓], [Home], [End] and a first letter move, [Enter] enters the item, [Escape] closes it.",
            "exsheet/workbook#data-validation", ["ADR-0773", "ADR-0774"]),
        new("Entries and Formulas", "[Shift] + [F2]",
            "Open the cell's Note, or a new one, beside the cell. [Ctrl] + [Enter] writes it, and [Escape] gives it up. On a cell with a Comment Thread, open the thread.",
            "exsheet/workbook#notes-and-comments", ["ADR-0776"], Canonical: ["Shift+F2"]),
        new("Entries and Formulas", "[Ctrl] + [Shift] + [F2]",
            "Open the cell's Comment Thread ready for a reply, or a new one, beside the cell. [Ctrl] + [Enter] posts it, and [Escape] closes the panel. On a cell with a Note, open the Note.",
            "exsheet/workbook#notes-and-comments", ["ADR-0776"], Canonical: ["Control+Shift+F2"]),
        new("Entries and Formulas", "[Ctrl] + [Z] / [Ctrl] + [Y]", "Undo / redo, on the Sheet's one undo stack.",
            "exsheet#undo--and-commands-of-your-own", ["ADR-0048"], Canonical: ["Control+z", "Control+y"]),
        new("Formatting", "[Ctrl] + [B] / [I] / [U] / [5]",
            "Toggle bold, italic, underline and strikethrough on the selection, as one undo step.",
            "exsheet/formatting#from-the-keyboard--and-from-your-code", ["ADR-0071"], Canonical: ["Control+b", "Control+i", "Control+u", "Control+5"]),
        new("Formatting", "[Ctrl] + [2] / [3] / [4]", "Bold, italic and underline, as [Ctrl] + [B], [I] and [U] are.",
            "exsheet/formatting#from-the-keyboard--and-from-your-code", ["ADR-0071"], Canonical: ["Control+2", "Control+3", "Control+4"]),
        new("Formatting", "[Ctrl] + [Shift] + [~] [!] [@] [#] [$] [%] [^]",
            "General, #,##0.00, a time, a date, the currency, a percentage and scientific.",
            "exsheet/formatting#from-the-keyboard--and-from-your-code", ["ADR-0071"],
            Canonical: ["Control+Shift+~", "Control+Shift+!", "Control+Shift+@", "Control+Shift+#", "Control+Shift+$", "Control+Shift+%", "Control+Shift+^"]),
        new("Formatting", "[Ctrl] + [Shift] + [&] / [_]", "Draw an outline round each range / remove the borders.",
            "exsheet/formatting#from-the-keyboard--and-from-your-code", ["ADR-0071"], Canonical: ["Control+Shift+&", "Control+Shift+_"]),
        new("Formatting", "[Ctrl] + [1]", "Open Format Cells on the Focus cell's format.", "exsheet/formatting#format-cells", ["ADR-0071"], Canonical: ["Control+1"]),
        new("Formatting", "[Escape] in Format Cells", "Close it and set nothing, as Cancel does.", "exsheet/formatting#format-cells", ["ADR-0071"]),
        new("The Sheet Toolbar", "[Ctrl] + [F1]", "Hide or show the toolbar, where ShowToolbar is bound both ways.",
            "exsheet/formatting#the-sheet-toolbar", ["ADR-0100"], Canonical: ["Control+F1"]),
        new("The Sheet Toolbar", "[Alt] released alone, or [F10]",
            "Show the KeyTips: each row's letter, then each item's, so that [Alt], [H], [1] sets bold and [Alt], [H], [O], [E] opens Format Cells. [Escape] goes back one level.",
            "exsheet/formatting#the-sheet-toolbar", ["ADR-0100"], Canonical: ["Alt+Alt", "F10"]),
        new("Sheet Tabs", "[Ctrl] + [Page Up], [Ctrl] + [Page Down]",
            "Show the Sheet before or after the one shown. Each Sheet keeps its own Selection and scroll position.",
            "exsheet/workbook#sheet-tabs", ["ADR-0331"], Canonical: ["Control+PageUp", "Control+PageDown"]),
        new("Sheet Tabs", "[←], [→], [Home], [End] on a tab",
            "Show the Sheet before or after, the first or the last. [Enter] or [Escape] hands the keyboard back to the grid.",
            "exsheet/workbook#sheet-tabs", ["ADR-0331"]),
        new("Sheet Tabs", "[Shift] + [F11]",
            "Add an empty Sheet before the one shown, named Sheet and the next number, and show it. One undo step.",
            "exsheet/workbook#sheet-tabs", ["ADR-0331"], Canonical: ["Shift+F11"]),
        new("Sheet Tabs", "[Shift] + [F10], the menu key on a tab",
            "Open the tab's menu: Rename, Delete, Move Left, Move Right, Copy. [↑] [↓] choose, [Enter] does it, [Escape] closes it.",
            "exsheet/workbook#sheet-tabs", ["ADR-0331"]),
        new("Sheet Tabs", "[Enter] / [Escape] in a tab's name",
            "Commit the name being edited on its tab, or keep the old one. A name Excel refuses is refused by name.",
            "exsheet/workbook#sheet-tabs", ["ADR-0331"]),
    ];

    /// <summary>ExPivot's keys: ExGrid's on the report, and those of its pane and panels.</summary>
    public static IReadOnlyList<KeyRow> ExPivot { get; } =
    [
        new("The report", "ExGrid's keys", "The report is one ExGrid: moving, selecting and copying are ExGrid's.", "expivot#a-first-pivot",
            ["ADR-0059"]),
        new("The report", "[Shift] + [F10], then Show Details", "Open the records behind the selected value, as a double-click does.",
            "expivot/values#show-details", ["ADR-0059"], Canonical: ["Shift+F10"]),
        new("The report", "[Escape] in Show Details' dialog", "Close the dialog. The report keeps the keyboard.", "expivot/values#show-details",
            ["ADR-0059", "ADR-0070"]),
        new("The report", "[Ctrl] + [F]",
            "Find over the report as shown: column labels, row labels, values and totals, by their displayed text. A collapsed group is not searched inside.",
            "expivot/layout#find", ["ADR-0332", "ADR-0333"]),
        new("The report", "[Ctrl] + [H]", "Opens nothing: a report is not written. The Pivot Toolbar says so, in Excel's words.",
            "expivot/layout#find", ["ADR-0332"]),
        new("The PivotTable Fields pane", "[Space] on a field's checkbox", "Place the field where Excel puts it, or take it out of every Area.",
            "expivot/layout#the-pivottable-fields-pane", ["ADR-0061"]),
        new("The PivotTable Fields pane", "[Enter] on an entry's ▾",
            "Open its menu, which moves it up, down or to another Area: the keyboard's way to drag it.",
            "expivot/layout#the-pivottable-fields-pane", ["ADR-0061"]),
        new("The PivotTable Fields pane", "[Escape] in a menu or a panel",
            "Close it. A panel's changes are discarded unless OK applied them, and the keyboard goes back to what opened it.",
            "expivot/layout#the-pivottable-fields-pane", ["ADR-0061"]),
    ];

    /// <summary>ExChart's keys: those that read its plots, its legend, its menu and its 3D surface.</summary>
    public static IReadOnlyList<KeyRow> ExChart { get; } =
    [
        new("The values", "[←] / [→]",
            "Read the values at the position before or after. Where the positions run down the side, [↑] and [↓] do.", Reading, ["ADR-0930"]),
        new("The values", "[↑] / [↓]",
            "Go to the series above or below at that position, then on into the next panel, and from the first panel up to what happened. The series the keys are on is bold in the tooltip.",
            Reading, ["ADR-0930"]),
        new("The values", "[Home] / [End]", "The first or the last position.", Reading, ["ADR-0930"]),
        new("The values", "[PageUp] / [PageDown]", "A tenth of the positions back or on.", Reading, ["ADR-0930"]),
        new("The values", "[Enter] / [Space]", "A click on the point the keys are on, raised as OnPointClick.", Reading, ["ADR-0930", "ADR-0258"]),
        new("The values", "[Escape]", "Dismiss the tooltip, wherever the keyboard is. The next arrow key brings it back.", Reading, ["ADR-0930", "ADR-0583"]),
        new("Zooming and moving", "[+] / [-]", "Zoom in or out about the position the keys are on.", Zooming, ["ADR-0933"]),
        new("Zooming and moving", "[Shift] + [←] / [→]", "Move a narrowed chart along its axis. Where the positions run down the side, [↑] and [↓] do.", Zooming, ["ADR-0933"]),
        new("Zooming and moving", "[Ctrl] + the wheel", "Zoom about the pointer. [Shift] with the wheel moves a narrowed chart along.", Zooming, ["ADR-0933"]),
        new("The Navigator", "[←] / [→]", "On a handle of the frame: move that end by a position.", Navigating, ["ADR-0934"]),
        new("The Navigator", "[PageUp] / [PageDown]", "On a handle: a tenth of the positions on or back, as a slider goes.", Navigating, ["ADR-0934"]),
        new("The Navigator", "[Home] / [End]", "On a handle: as far as that end goes.", Navigating, ["ADR-0934"]),
        new("Selecting points", "[Ctrl] + [Enter]", "Select the point the keys are on as well, or no longer; [Enter] alone selects it and no other.", Selecting, ["ADR-0935"]),
        new("Selecting points", "[Shift] + drag", "Select every point in a box; with [Ctrl] too, those as well.", Selecting, ["ADR-0935"]),
        new("Selecting points", "[Escape]", "Let every selected point go, once no tooltip stands.", Selecting, ["ADR-0935"]),
        new("Rows on many columns", "[←] / [→]", "Go to the row before or after, in the order of the first scale, and read its value on every column.", ManyColumns, ["ADR-0949"]),
        new("Rows on many columns", "Drag, then [Shift] + drag", "A drag chooses the rows in it, and one after it leaves those of them that are in it too; [Shift] chooses anew.", ManyColumns, ["ADR-0949"]),
        new("Treemaps and sunbursts", "[←] / [→]", "Go to the part before or after, as they are drawn, and read its value and its shares.", Tree, ["ADR-0950"]),
        new("Treemaps and sunbursts", "[↑] / [↓]", "Go to the first part of the branch before or after.", Tree, ["ADR-0950"]),
        new("Treemaps and sunbursts", "Click the name of a branch", "Select every part in it; with [Ctrl], those as well.", Tree, ["ADR-0950"]),
        new("Sankey diagrams", "[←] / [→]", "Go to the band before or after, as they leave their names, and read its value and its shares; from a name, to the first band that arrives or leaves.", Sankey, ["ADR-0951"]),
        new("Sankey diagrams", "[↑] / [↓]", "Go from a band to the name it leaves or the one it reaches, and from name to name.", Sankey, ["ADR-0951"]),
        new("Sankey diagrams", "Click a bar", "Select every band that meets it; with [Ctrl], those as well.", Sankey, ["ADR-0951"]),
        new("Chord diagrams", "[←] / [→]", "Go to the ribbon before or after, as they leave their names around the ring, and read its value and its shares; from a name, to the first ribbon that arrives or leaves.", Chord, ["ADR-0953"]),
        new("Chord diagrams", "[↑] / [↓]", "Go from a ribbon to the name it leaves or the one it reaches, and from name to name.", Chord, ["ADR-0953"]),
        new("Chord diagrams", "Click an arc", "Select every ribbon that meets it; with [Ctrl], those as well.", Chord, ["ADR-0953"]),
        new("Funnels and pyramids", "[↑] / [↓]", "Go to the stage above or below, and read its value and its shares.", Funnel, ["ADR-0952"]),
        new("Funnels and pyramids", "[←] / [→]", "Go to the same stage of the series beside.", Funnel, ["ADR-0952"]),
        new("Organization charts", "[↑] / [↓]", "Go to the name above, or to the first of those under, and read it; in a list, to the next of the list. Where the tree runs across the page, [←] and [→] do.", Org, ["ADR-0954"]),
        new("Organization charts", "[←] / [→]", "Go to the next name on the same level. Where the tree runs across the page, [↑] and [↓] do.", Org, ["ADR-0954"]),
        new("Gauges", "[←] / [→]", "Go to the dial before or after, or to the ring outside or inside, and read its value and its share.", Gauges, ["ADR-0959"]),
        new("Gauges", "[↑] / [↓]", "Go to the dial above or below, or to the ring outside or inside.", Gauges, ["ADR-0959"]),
        new("Charts around a middle", "[←] / [→]", "Go around to the name before or after, from the last to the first, and read every series there.", Around, ["ADR-0960"]),
        new("Charts around a middle", "[↑] / [↓]", "Go to the series further out or further in at the same name.", Around, ["ADR-0960"]),
        new("Maps", "[←] / [→] / [↑] / [↓]", "Go to the nearest name in that direction, and read every series there.", Maps, ["ADR-0961"]),
        new("Maps", "[Home] / [End]", "Go to the first or the last name of the chart, wherever it stands.", Maps, ["ADR-0961"]),
        new("Gantt charts and timelines", "[←] / [→]", "Go to the task before or after on the line, in time.", Tasks, ["ADR-0962"]),
        new("Gantt charts and timelines", "[↑] / [↓]", "Go to the nearest task in time on the line above or below, the bracket of a heading among them.", Tasks, ["ADR-0962"]),
        new("Gantt charts and timelines", "[Home] / [End]", "Go to the first or the last task.", Tasks, ["ADR-0962"]),
        new("Gantt charts and timelines", "Drag along the bars", "Narrow to the days gone over, from on a bar or beside one.", Tasks, ["ADR-0962"]),
        new("Gantt charts and timelines", "Click the bracket of a heading", "Select every task under it; with [Ctrl], those too.", Tasks, ["ADR-0962", "ADR-0935"]),
        new("Networks", "[←] / [→]", "Go to the Edge before or after, and read the names it joins; from a name, to the last or the first that meets it.", Network, ["ADR-0954"]),
        new("Networks", "[↑] / [↓]", "Go from an Edge to either of the names it joins, and from name to name.", Network, ["ADR-0954"]),
        new("Networks", "Click a line", "Select the two names it joins; with [Ctrl], those as well.", Network, ["ADR-0954"]),
        new("Drawing on a chart", "[Enter]", "While a kind is chosen, put an end at the point the keys read; on what is drawn, write its text.", Drawing, ["ADR-0942"]),
        new("Drawing on a chart", "[Tab]", "Go to the next thing drawn, and then to each of its ends.", Drawing, ["ADR-0942"]),
        new("Drawing on a chart", "[←] [→] [↑] [↓]", "Move what is drawn, or the end the keyboard is on, by one step; with [Shift], by five.", Drawing, ["ADR-0942"]),
        new("Drawing on a chart", "[Alt] + click or drag", "Put an end where the pointer is, and not on the value beside it.", Drawing, ["ADR-0942"]),
        new("Drawing on a chart", "[Delete] / [Backspace]", "Take it away.", Drawing, ["ADR-0942"]),
        new("Drawing on a chart", "[Escape]", "Let go of the end that was put, then of the kind; in the text, leave it as it was.", Drawing, ["ADR-0942"]),
        new("Bars that open", "[Enter] / [Space]", "Go into the position the keys are on, where it opens.", Opening, ["ADR-0937"]),
        new("Bars that open", "[Backspace]", "Go back one level, to the bar that was gone into.", Opening, ["ADR-0937"]),
        new("The legend and the menu", "[Enter] / [Space] on a legend entry", "Hide its series, or show it again.", "exchart/panels#the-legend", ["ADR-0271"]),
        new("The legend and the menu", "[Shift] + [F10] or the menu key", "Open the chart's context menu, with the keyboard on the plots.",
            "exchart/tooltip#the-context-menu", ["ADR-0281"]),
        new("The legend and the menu", "In the menu: [↑] / [↓], [Home] / [End]", "Move among the items that can run; [Escape] closes the menu.",
            "exchart/tooltip#the-context-menu", ["ADR-0582"]),
        new("A 3D surface", "Arrow keys", "Turn the surface as a drag would; with [Shift], move it. Seen flat, as a contour map, it leaves them to the page.", "exchart/surface#a-surface", ["ADR-0274"]),
        new("A 3D surface", "[+] / [-]", "Zoom in or out.", "exchart/surface#a-surface", ["ADR-0274"]),
        new("A 3D surface", "[Enter] / [Space]", "Read a point with the keys, seen flat too; on the point read, draw its slice along the first axis, and pressed again along the second.", "exchart/surface#a-surface", ["ADR-0969"]),
        new("A 3D surface", "[Ctrl] + [Enter]", "On the point read: lay its slice over those drawn, or take it away.", "exchart/surface#several-slices-at-once", ["ADR-0969"]),
        new("A 3D surface", "[←] / [→] / [↑] / [↓] while reading", "Go to the next point that holds a value along either axis, right and up being the greater however it is turned.", "exchart/surface#a-surface", ["ADR-0969"]),
        new("A 3D surface", "[Home] / [End], [PageUp] / [PageDown] while reading", "Go to the first or the last point along the first axis, or to the highest or the lowest of all.", "exchart/surface#a-surface", ["ADR-0969"]),
        new("A 3D surface", "[Escape]", "Stop reading: the arrow keys turn it again.", "exchart/surface#a-surface", ["ADR-0969"]),
        new("A 3D surface", "[Ctrl] + click", "Lay a slice over those drawn, or take it away.", "exchart/surface#several-slices-at-once", ["ADR-0969"]),
    ];
}
