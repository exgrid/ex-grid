namespace ExGrid.Chrome;

/// <summary>
/// The ids of the words the built-in Chrome gives the core's own fields, beside
/// <see cref="GridCommandIds"/> (ADR-0036/0051): the core holds no English of its own for an
/// accessible name either. The built-in Chrome resolves each through <c>ExGrid.CommandLabel</c>,
/// falling back to <see cref="BuiltInCommandLabels"/>; a Chrome that paints the field names it
/// in its own words.
/// </summary>
public static class GridLabelIds
{
    /// <summary>The grid's own name, on its root and its Keyboard Field, where the Consumer gave it no
    /// <c>AriaLabel</c> (ADR-0620).</summary>
    public const string Grid = "grid";

    /// <summary>The Formula Bar's Name Box, as its accessible name (ADR-0051).</summary>
    public const string NameBox = "name-box";

    /// <summary>The Search Box's field, and its placeholder (ADR-0852).</summary>
    public const string SearchBox = "search-box";

    /// <summary>The Search Box's button that empties it (ADR-0852).</summary>
    public const string SearchBoxClear = "search-box-clear";

    /// <summary>A field of the Filter Row: <c>{label}</c> is its column's header (ADR-0853).</summary>
    public const string FilterRowField = "filter-row-field";

    /// <summary>The Formula Bar's text field, as its accessible name (ADR-0051).</summary>
    public const string FormulaBar = "formula-bar";

    /// <summary>The live region's sentence once a paste starts to be read, said once while it is under
    /// way, with the root <c>aria-busy</c> (ADR-0240 section 12).</summary>
    public const string PasteUnderWay = "paste-under-way";

    /// <summary>The live region's sentence when an Escape typed to cancel a paste came after the paste had
    /// raised its Edit Intent: the paste stands (ADR-0240 section 12).</summary>
    public const string PasteAlreadyLanded = "paste-already-landed";

    /// <summary>Where <see cref="CellEditor"/> holds the edited cell's column header.</summary>
    public const string ColumnPlaceholder = "{column}";

    /// <summary>Where <see cref="CellEditor"/> holds the edited cell's row number, counted from 1.</summary>
    public const string RowPlaceholder = "{row}";

    /// <summary>The Cell Editor's field, as its accessible name: the cell it edits, by
    /// <see cref="ColumnPlaceholder"/> and <see cref="RowPlaceholder"/> (ADR-0580).</summary>
    public const string CellEditor = "cell-editor";

    /// <summary>The Cell Editor's accessible description, and F2's announcement, in Enter mode (ADR-0580).</summary>
    public const string EditorModeEnter = "editor-mode-enter";

    /// <summary>The Group Panel, the band that holds the columns the rows are grouped by (ADR-0862).</summary>
    public const string GroupPanel = "group-panel";

    /// <summary>What the Group Panel says while it holds none (ADR-0862).</summary>
    public const string GroupPanelEmpty = "group-panel-empty";

    /// <summary>A Group Panel's button that takes a column out; <c>{label}</c> is the column's header (ADR-0862).</summary>
    public const string GroupPanelRemove = "group-panel-remove";

    /// <summary>The Cell Editor's accessible description, and F2's announcement, in Edit mode (ADR-0580).</summary>
    public const string EditorModeEdit = "editor-mode-edit";

    /// <summary>The Cell Editor's accessible description, and F2's announcement, in Point mode (ADR-0580).</summary>
    public const string EditorModePoint = "editor-mode-point";

    /// <summary>The editing dialog's button that commits the edit, as Enter does but moving nothing (ADR-0045 Q11,
    /// ADR-0700).</summary>
    public const string EditDialogCommit = "edit-dialog-commit";

    /// <summary>The editing dialog's button that cancels the edit, as Escape does (ADR-0045 Q27, ADR-0700).</summary>
    public const string EditDialogCancel = "edit-dialog-cancel";

    /// <summary>The words of the bar a Fill by touch stands with, which say what the handle does (ADR-0700 section
    /// 11).</summary>
    public const string FillBar = "fill-bar";

    /// <summary>The Fill bar's button that writes the previewed Fill, once (ADR-0045 Q10, ADR-0700 section 11).</summary>
    public const string FillApply = "fill-apply";

    /// <summary>The Fill bar's button that ends the Fill and writes nothing (ADR-0045 Q27, ADR-0700 section 11).</summary>
    public const string FillCancel = "fill-cancel";

    /// <summary>The editing dialog's button that opens its stage of choosing a Reference by touch, where the edit can
    /// point (ADR-0045 Q14, ADR-0700 section 12).</summary>
    public const string EditDialogPoint = "edit-dialog-point";

    /// <summary>The words the editing dialog says while its stage of choosing a Reference stands (ADR-0700 section
    /// 12).</summary>
    public const string EditDialogPointing = "edit-dialog-pointing";

    /// <summary>The button that ends that stage keeping the Reference chosen, back to the edit (ADR-0045 Q14, ADR-0700
    /// section 12).</summary>
    public const string EditDialogPointDone = "edit-dialog-point-done";

    /// <summary>The button that ends that stage, the edit's text and caret back as they stood at its start (ADR-0045
    /// Q21, ADR-0700 section 12).</summary>
    public const string EditDialogPointCancel = "edit-dialog-point-cancel";
}
