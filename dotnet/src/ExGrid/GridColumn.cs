using ExGrid.Chrome;
using ExGrid.Columns;
using Microsoft.AspNetCore.Components;

using ExGrid.Cells;

namespace ExGrid;

/// <summary>
/// A Column as CONTEXT.md defines it: one runtime object holding how to extract the
/// value from a row, the declared type, the header label, and the width intent
/// (ADR-0016). The filtering/sorting slice is exposed as <see cref="Info"/> and is what
/// the query engine and <see cref="InMemoryGridSource{TRow}"/> read (ADR-0023).
/// Immutable: the change signal for rendering is a different columns array instance,
/// never a rewritten column (ADR-0003).
/// </summary>
public sealed record GridColumn<TRow>
{
    /// <summary>
    /// A column that paints its value as text — the ordinary kind. <paramref name="name"/>
    /// addresses it and <paramref name="value"/> extracts its value from a row; every
    /// other argument sets the property of the same name and may be left out: the header
    /// is then the name, the width Auto, the column not Editable, its filter
    /// condition-only, both alignments Auto, a Date column's values <see cref="ExGrid.DateType.DateTime"/>,
    /// and there is no verdict, Format or Tone.
    /// </summary>
    public GridColumn(
        string name,
        ColumnType type,
        Func<TRow, object?> value,
        string? header = null,
        ColumnWidthSpec? width = null,
        bool editable = false,
        FilterUiMode filterUi = FilterUiMode.Condition,
        CellAlign align = CellAlign.Auto,
        CellAlign headerAlign = CellAlign.Auto,
        Func<TRow, string, EditVerdict>? validate = null,
        Func<object, string>? format = null,
        Func<object, CellTone>? tone = null,
        DateType? dateType = null)
        : this(name, type, value, header, width, [], null, queryable: true,
            editable: editable, filterUi: filterUi, align: align, headerAlign: headerAlign,
            validate: validate, format: format, tone: tone, dateType: dateType)
    {
    }

    private GridColumn(
        string name,
        ColumnType type,
        Func<TRow, object?> value,
        string? header,
        ColumnWidthSpec? width,
        IReadOnlyList<GridAction> actions,
        RenderFragment<TemplateCellContext<TRow>>? template,
        bool queryable,
        bool mark = false,
        bool editable = false,
        FilterUiMode filterUi = FilterUiMode.Condition,
        CellAlign align = CellAlign.Auto,
        CellAlign headerAlign = CellAlign.Auto,
        Func<TRow, string, EditVerdict>? validate = null,
        Func<object, string>? format = null,
        Func<object, CellTone>? tone = null,
        DateType? dateType = null)
    {
        if (align is not (CellAlign.Auto or CellAlign.Left or CellAlign.Center or CellAlign.Right))
            throw new ArgumentOutOfRangeException(nameof(align), align, null);
        if (headerAlign is not (CellAlign.Auto or CellAlign.Left or CellAlign.Center or CellAlign.Right))
            throw new ArgumentOutOfRangeException(nameof(headerAlign), headerAlign, null);
        ArgumentException.ThrowIfNullOrEmpty(name);
        ArgumentNullException.ThrowIfNull(value);
        // Refused here, at the one construction site, so a cast-in integer cannot reach
        // rendering (which would quietly left-align it as text) while the engine and the
        // overflow rule throw for the same value much later, naming no origin.
        if (type is not (ColumnType.Text or ColumnType.Number or ColumnType.Date or ColumnType.Boolean))
            throw new ArgumentOutOfRangeException(nameof(type), type, $"Unknown ColumnType for column '{name}'.");
        // A date type on a column that is not Date would be a declaration that does nothing,
        // and an undefined one would reach the engine unnamed (ADR-0023, section of 2026-10-02).
        if (dateType is { } declaredDate)
        {
            if (declaredDate is not (DateType.DateTime or DateType.DateOnly or DateType.DateTimeOffset))
                throw new ArgumentOutOfRangeException(nameof(dateType), declaredDate, $"Unknown DateType for column '{name}'.");
            if (type != ColumnType.Date)
                throw new ArgumentException(
                    $"Column '{name}' ({type}) declares a date type; only a Date column holds dates (ADR-0023).", nameof(dateType));
        }
        // The format travels with the slice, for a Source that finds (ADR-0055): the text it
        // matches is the text the row paints, by the one rule ColumnInfo writes down.
        Info = new ColumnInfo<TRow>(name, type, value, queryable, format, dateType ?? DateType.DateTime);
        Header = header ?? name;
        Width = width ?? new ColumnWidthSpec(ColumnWidth.Auto);
        // Refused here rather than in the spec, which is built before the column and cannot
        // say which one it belongs to — and a ladder of generated columns needs the name
        // (ADR-0016, FN-12).
        if (Width.MinWidthPx <= 0)
            throw new ArgumentOutOfRangeException(nameof(width), Width, FormattableString.Invariant(
                $"Column '{name}': default(ColumnWidthSpec) has no bounds and is not a width; leave the width out for Auto (ADR-0016)."));
        if (!Width.Width.IsAuto && Width.Width.FixedPx < Width.MinWidthPx)
            throw new ArgumentOutOfRangeException(nameof(width), Width.Width.FixedPx, FormattableString.Invariant(
                $"Column '{name}': a Fixed width of {Width.Width.FixedPx} is below its MinWidth ({Width.MinWidthPx}) — refused, not clamped (ADR-0016)."));
        Actions = actions;
        Template = template;
        IsMarkColumn = mark;
        Editable = editable;
        FilterUi = filterUi;
        Align = align;
        HeaderAlign = headerAlign;
        Validate = validate;
        Tone = tone;
    }

    /// <summary>
    /// A column whose cells carry declared actions and no value (ADR-0020). Painted as
    /// plain markup, so it adds no component boundary and stays on the memoised row's
    /// path.
    ///
    /// <para>It is <b>unsortable and unfilterable</b>, and says so rather than sorting
    /// every row by nothing: with no value to order by, an accepted sort would reorder
    /// the result in a way nobody could account for — refusing is the same rule as
    /// refusing to copy rather than truncate (ADR-0005).</para>
    /// </summary>
    public static GridColumn<TRow> ActionColumn(
        string name,
        IReadOnlyList<GridAction> actions,
        string? header = null,
        ColumnWidthSpec? width = null)
    {
        ArgumentNullException.ThrowIfNull(actions);
        if (actions.Count == 0)
            throw new ArgumentException($"Action Column '{name}' declares no actions.", nameof(actions));
        if (actions.Any(action => action is null))
            throw new ArgumentException($"Action Column '{name}' declares a null action.", nameof(actions));
        var names = actions.Select(action => action.Name).ToList();
        if (names.Distinct(StringComparer.Ordinal).Count() != names.Count)
        {
            throw new ArgumentException(
                $"Action Column '{name}' declares two actions with the same name; the name is how one is " +
                "told from another when it is reported back.", nameof(actions));
        }

        // Text, because the declared type decides the filter UI and the numeric
        // presentation (ADR-0016/0023) and neither applies here; nothing reads it as a
        // value, because the column is not queryable and paints no text.
        return new GridColumn<TRow>(
            name, ColumnType.Text, static _ => null, header ?? "", width,
            actions.ToArray(), template: null, queryable: false);
    }

    /// <summary>
    /// A column whose cell contents the Consumer paints (ADR-0020). <b>The value accessor
    /// is still required</b>: sorting, filtering and copy all read the value, never the
    /// template — this is the hole <c>MudDataGrid</c> fell into, where Consumers had to walk
    /// the rendered columns to map a column back to a property (ADR-0009).
    ///
    /// <para>Hold the fragment on the column declaration; do not construct it per render.
    /// A new lambda each time makes the column look changed and slips the whole row past
    /// memoisation (ADR-0003).</para>
    ///
    /// <para>The fragment receives a <see cref="TemplateCellContext{TRow}"/> rather than the
    /// bare row: Space enters a Template cell by asking its content to take DOM focus, and
    /// the context is where that request arrives. A control that should be reachable by
    /// keyboard focuses itself when it sees one; the core never reaches into markup it did
    /// not render (ADR-0037). Such a control should also carry <c>tabindex="-1"</c>, or the
    /// grid stops being one tab stop.</para>
    ///
    /// <para>The grid does not judge what such a control writes (ADR-0142): its handler has the
    /// row the template was painted with, and checking that row against the current one before
    /// writing is the Consumer's job (see <see cref="TemplateCellContext{TRow}"/>).</para>
    /// </summary>
    public static GridColumn<TRow> TemplateColumn(
        string name,
        ColumnType type,
        Func<TRow, object?> value,
        RenderFragment<TemplateCellContext<TRow>> template,
        string? header = null,
        ColumnWidthSpec? width = null,
        Func<object, string>? format = null,
        DateType? dateType = null)
    {
        ArgumentNullException.ThrowIfNull(template);
        return new GridColumn<TRow>(name, type, value, header, width, [], template, queryable: true, format: format, dateType: dateType);
    }

    /// <summary>
    /// The Mark Column (ADR-0043): a checkbox on every Detail row, and one in the header
    /// that marks every row of the current result. The marks are the Consumer's — the
    /// grid reports each gesture and asks each painted row whether it is marked — so a grid
    /// declaring this column needs someone holding them: its Source's marks, or the
    /// <c>Marks</c> parameter. At most one per grid; a second is refused by name, because
    /// "all" and the counts would not say which marks they meant.
    ///
    /// <para>Not a boolean field shown as a checkbox: a Row Mark is not the row's data and
    /// is never written to it. Like an Action Column it has no value, so it is unsortable,
    /// unfilterable, and copies as an empty cell.</para>
    /// </summary>
    public static GridColumn<TRow> MarkColumn(
        string name = "Mark",
        string? header = null,
        ColumnWidthSpec? width = null)
        => new(name, ColumnType.Text, static _ => null, header ?? "", width,
            [], template: null, queryable: false, mark: true,
            align: CellAlign.Center, headerAlign: CellAlign.Center);

    /// <summary>The slice filtering and sorting need — handed to the engine as-is.</summary>
    public ColumnInfo<TRow> Info { get; private init; }

    /// <summary>What the column is addressed by — in the Sorts list, the Filter and every
    /// notification that names a column. Unique among a grid's columns.</summary>
    public string Name => Info.Name;

    /// <summary>The declared type: it decides which filter operators exist, how values
    /// compare, and whether a value too wide for the column becomes <c>####</c>
    /// (ADR-0016/0023).</summary>
    public ColumnType Type => Info.Type;

    /// <summary>Which date type a Date column's values are — <see cref="ExGrid.DateType.DateTime"/>
    /// unless declared. A cell of another date type is refused naming the column, and a typed
    /// filter operand reads as this type or is refused (ADR-0023, section of 2026-10-02).</summary>
    public DateType DateType => Info.DateType;

    /// <summary>
    /// One cell's kind (ADR-0050, item 6): the Consumer's per-cell answer where it supplies
    /// one, this column's <see cref="Type"/> where it does not. It is what alignment, the
    /// numeric class and the <c>####</c> decision follow (ADR-0016); sorting and filtering
    /// never ask it — they stay on <see cref="Type"/>. An undefined answer is refused by
    /// name rather than painted as some kind nobody declared.
    /// </summary>
    /// <param name="row">The row the cell is on.</param>
    /// <param name="cellType">The Consumer's per-cell lookup, or null for none.</param>
    internal ColumnType TypeAt(TRow row, Func<TRow, GridColumn<TRow>, ColumnType>? cellType)
    {
        if (cellType is null)
            return Type;
        var type = cellType(row, this);
        if (type is not (ColumnType.Text or ColumnType.Number or ColumnType.Date or ColumnType.Boolean))
            throw new ArgumentOutOfRangeException(nameof(cellType), type,
                $"The per-cell kind for a cell of column '{Name}' is not a ColumnType (ADR-0050).");
        return type;
    }

    /// <summary>
    /// One cell's alignment (ADR-0050, item 7): the Consumer's per-cell answer where it
    /// supplies one other than <see cref="CellAlign.Auto"/>, this column's
    /// <see cref="Align"/> where it does not. <see cref="CellAlign.Auto"/> then leaves the
    /// kind's default to decide (ADR-0016), so the precedence is per cell, then column,
    /// then kind. An undefined answer is refused by name rather than painted as some
    /// alignment nobody declared.
    /// </summary>
    /// <param name="row">The row the cell is on.</param>
    /// <param name="cellAlign">The Consumer's per-cell lookup, or null for none.</param>
    internal CellAlign AlignAt(TRow row, Func<TRow, GridColumn<TRow>, CellAlign>? cellAlign)
    {
        if (cellAlign is null)
            return Align;
        var align = cellAlign(row, this);
        if (align is not (CellAlign.Auto or CellAlign.Left or CellAlign.Center or CellAlign.Right))
            throw new ArgumentOutOfRangeException(nameof(cellAlign), align,
                $"The per-cell alignment for a cell of column '{Name}' is not a CellAlign (ADR-0050).");
        return align == CellAlign.Auto ? Align : align;
    }

    /// <summary>How the value is extracted from a row — what Filter, Sort, copy and the
    /// painted text all read. Null is a Blank (ADR-0023).</summary>
    public Func<TRow, object?> Value => Info.Value;

    /// <summary>The label the header row paints. Defaults to <see cref="Name"/>.</summary>
    public string Header { get; }

    /// <summary>The Consumer's judgement on a commit into this column, or null for none —
    /// which means Accept, so a column that declares nothing behaves exactly as before
    /// (ADR-0034). It receives the current row instance and the committed text, so an
    /// in-row rule ("the break date must precede maturity") is expressible: the row
    /// carries the other values.</summary>
    public Func<TRow, string, EditVerdict>? Validate { get; }

    /// <summary>
    /// The Consumer's judgement on a commit into this column, answered later (ADR-0380 section 1): a rule that asks
    /// its domain, a store or a server before it says. While the answer is out the commit is pending: the editor
    /// stands with the text, and every input made meanwhile waits for it. The token is cancelled when the user
    /// cancels the commit with Escape, and the answer is then not read. Set in place of <see cref="Validate"/>,
    /// never beside it. ExGrid (<see cref="Components.ExGrid{TRow}"/>) asks it.
    /// </summary>
    /// <exception cref="ArgumentException">Set on a column that declares <see cref="Validate"/>: two verdicts on one
    /// commit would leave the grid to pick one, and it does not pick.</exception>
    public Func<TRow, string, CancellationToken, ValueTask<EditVerdict>>? ValidateAsync
    {
        get;
        init
        {
            if (value is not null && Validate is not null)
                throw new ArgumentException($"Column '{Name}' declares Validate already; a column takes one verdict, answered now or later (ADR-0380).", nameof(ValidateAsync));
            field = value;
        }
    }

    /// <summary>
    /// How this column's cells are written (ADR-0850): a list of choices, a number, a date, or a checkbox; any text unless set. Set
    /// on a column declared <see cref="Editable"/>. A commit is then read and judged by it in the browser before
    /// <see cref="Validate"/> or <see cref="ValidateAsync"/> is asked, and the Edit Intent carries the value it reads as
    /// (<see cref="Cells.GridEditIntent{TRow}.Read"/>).
    /// </summary>
    /// <exception cref="ArgumentException">Set on a column that is not <see cref="Editable"/>, or of a type the editor does
    /// not write; or a checkbox on one that shows <see cref="RepeatedValues"/> once.</exception>
    public ColumnEditor<TRow>? Editor
    {
        get;
        init
        {
            if (value is not null && !Editable)
                throw new ArgumentException($"Column '{Name}' is not Editable: no cell of it takes a write, so it has no editor to declare (ADR-0850).", nameof(Editor));
            if (value is not null && !value.Writes(Type))
                throw new ArgumentException($"Column '{Name}' is a {Type} column, which a {value.Kind} editor does not write (ADR-0850).", nameof(Editor));
            if (value is { Kind: ColumnEditorKind.Date } && DateType == DateType.DateTimeOffset)
                throw new ArgumentException($"Column '{Name}' holds instants, whose day depends on the zone it is read in: a Date editor writes days, or dates and times (ADR-0851).", nameof(Editor));
            if (value is { Kind: ColumnEditorKind.Checkbox } && RepeatedValues == RepeatedValues.Once)
                throw new ArgumentException($"Column '{Name}' shows repeated values once and paints checkboxes: only a column that paints its values has any to repeat (ADR-0878).", nameof(Editor));
            field = value;
        }
    }

    /// <summary>
    /// Whether a cell of this column takes a write, asked of its row (ADR-0520). Set on a column declared
    /// <see cref="Editable"/>: a cell is then Editable where its row answers <see langword="true"/>. Where it
    /// answers <see langword="false"/> no Cell Editor opens on the cell, and a paste, a fill or a Delete that
    /// covers it is refused whole, naming it. It reads the row and nothing else: a row whose answer changes is
    /// a new instance (ADR-0003), and ExGrid (<see cref="Components.ExGrid{TRow}"/>) asks it once for each row
    /// it sends to the browser.
    /// </summary>
    /// <exception cref="ArgumentException">Set on a column that is not <see cref="Editable"/>: a column that
    /// takes no write has no row to ask.</exception>
    public Func<TRow, bool>? EditableWhen
    {
        get;
        init
        {
            if (value is not null && !Editable)
                throw new ArgumentException($"Column '{Name}' is not Editable; EditableWhen narrows a column that takes writes to the rows it takes them on (ADR-0520).", nameof(EditableWhen));
            field = value;
        }
    }

    /// <summary>Never <c>default(ColumnWidthSpec)</c>: an unspecified width means Auto
    /// within the default bounds, and the constructor refuses a default spec, or a Fixed
    /// width below its MinWidth, naming the column (ADR-0016, FN-12).</summary>
    public ColumnWidthSpec Width { get; }

    /// <summary>
    /// How the column's text wraps onto as many lines as it takes in the column's width, its rows growing to show them
    /// (ADR-0872), or null, as it is unless set, for one line cut with an ellipsis. The text's own line breaks are shown.
    /// Over a source that cannot fit its rows (<see cref="IRowFitSource{TRow}"/>), a cell shows the lines its row has room
    /// for. Text and Boolean columns wrap; a number or a date is shown whole or as <c>####</c> (ADR-0016).
    /// </summary>
    /// <exception cref="ArgumentException">Set on a Number or Date column, on one that paints actions, a template or
    /// checkboxes, or on one whose width is Auto: an Auto width is taken from the text, which leaves nothing to wrap
    /// at.</exception>
    public GridColumnWrap? Wrap
    {
        get;
        init
        {
            if (value is not null && !PaintsValue)
                throw new ArgumentException($"Column '{Name}' wraps and paints {(Actions.Count > 0 ? "actions" : Template is not null ? "a template" : "checkboxes")}: only text wraps (ADR-0872).", nameof(Wrap));
            if (value is not null && OverflowRules.HashesWhenOverflowing(Type))
                throw new ArgumentException($"Column '{Name}' holds {(Type == ColumnType.Number ? "numbers" : "dates")} and wraps: a {(Type == ColumnType.Number ? "number" : "date")} over two lines reads as two, so it is shown whole or as #### (ADR-0016, ADR-0872).", nameof(Wrap));
            if (value is not null && Width.Width.IsAuto)
                throw new ArgumentException($"Column '{Name}' wraps and declares no width: an Auto width is taken from the text, which leaves nothing to wrap at. Give it a width in pixels (ADR-0872).", nameof(Wrap));
            field = value;
        }
    }

    /// <summary>
    /// Whether rows one after another that hold the same value in the column each show it, as they do unless this is set, or
    /// are painted as one, with the value in the first of them in sight and no rule between them (ADR-0878). Of the look
    /// alone: every row still holds its value, and is selected, copied, edited, sorted and filtered by itself. The same value
    /// is asked for, and not the same text; a blank joins nothing; and a run ends where one to its left does, of the columns
    /// that show repeats once. A cell that a Find marks, that has a Cell State, a bar, an icon or a mark, or whose Change Highlight is lit shows its
    /// value; and in a tree a run is of rows at one depth.
    /// </summary>
    /// <exception cref="ArgumentException">Set to <see cref="Columns.RepeatedValues.Once"/> on a column that paints actions, a
    /// template or checkboxes, which paints no value to repeat.</exception>
    /// <exception cref="ArgumentOutOfRangeException">Not a value of the enumeration.</exception>
    public RepeatedValues RepeatedValues
    {
        get;
        init
        {
            if (!Enum.IsDefined(value))
                throw new ArgumentOutOfRangeException(nameof(RepeatedValues), value, $"Column '{Name}': there is no such way to show repeated values (ADR-0878).");
            if (value == RepeatedValues.Once && (!PaintsValue || Editor is { Kind: ColumnEditorKind.Checkbox }))
                throw new ArgumentException($"Column '{Name}' shows repeated values once and paints {(Actions.Count > 0 ? "actions" : Template is not null ? "a template" : "checkboxes")}: only a column that paints its values has any to repeat (ADR-0878).", nameof(RepeatedValues));
            field = value;
        }
    }

    /// <summary>The actions this column's cells carry — empty for every other column
    /// (ADR-0020).</summary>
    public IReadOnlyList<GridAction> Actions { get; }

    /// <summary>
    /// Whether a row carries one of this column's <see cref="Actions"/>, or null, where every row carries every
    /// action (ADR-0020's note of 2026-12-10). An action a row withholds paints no button, takes no press and no
    /// Space, and is not announced: a row with nothing to open has no button whose one outcome is a refusal. A cell
    /// whose row carries none of the actions is empty; where it carries some, each withheld one keeps its place, so
    /// an action stands at one place down the column. Set on an Action Column:
    /// <c>GridColumn&lt;Row&gt;.ActionColumn(…) with { ActionAvailable = (row, action) =&gt; … }</c>.
    /// <para>It is asked for each action of each row the grid paints, a group or a total row among them, as the row
    /// crosses to the browser, and again as a press arrives, so it stays a comparison. It answers from the row alone:
    /// a row is sent again when a new instance of it arrives (ADR-0003), and a rule that reads anything else is
    /// handed over as a new column, which sends the rows the browser shows again. A press on a button the row, as it
    /// is now, withholds is refused as <see cref="Cells.ActionRefusalReason.ActionWithheld"/>.</para>
    /// </summary>
    /// <exception cref="ArgumentException">Set on a column that is not an Action Column: it has no actions for a
    /// row to withhold.</exception>
    public Func<TRow, GridAction, bool>? ActionAvailable
    {
        get;
        init
        {
            if (value is not null && Actions.Count == 0)
                throw new ArgumentException($"Column '{Name}' is not an Action Column; it has no actions for a row to withhold (ADR-0020).", nameof(ActionAvailable));
            field = value;
        }
    }

    /// <summary>Whether this is the grid's Mark Column (ADR-0043), declared through
    /// <see cref="MarkColumn"/>.</summary>
    public bool IsMarkColumn { get; }

    /// <summary>What a Computed Column was made from (ADR-0894), given by <see cref="ComputedColumns.With{TRow}"/>, or null:
    /// its menu edits and removes it, where <c>OnComputedColumnChanged</c> is heard. The grid computes nothing by it:
    /// <see cref="Value"/> does.</summary>
    /// <exception cref="ArgumentException">Set on a column of another name, or one that is no Number column.</exception>
    public ComputedColumnDefinition? Computed
    {
        get;
        init
        {
            if (value is not null && (value.Name != Name || Type != ColumnType.Number))
                throw new ArgumentException($"Column '{Name}': Computed is the definition the Number column of its name was made from (ADR-0894).", nameof(Computed));
            field = value;
        }
    }

    /// <summary>What the Consumer paints in this column's cells, or null (ADR-0020) — handed
    /// the row and the core's focus request for the cell (ADR-0037).</summary>
    public RenderFragment<TemplateCellContext<TRow>>? Template { get; }

    /// <summary>Whether the query engine will sort or filter on this column. False for an
    /// Action or Mark Column, which has no value to order by (ADR-0020/0043), and for a column
    /// the Consumer declares so with <c>IsQueryable = false</c>, because its source cannot
    /// order or filter by it: a header click then sorts nothing and its menu offers commands
    /// only. An Action or Mark Column declared queryable is refused: it has no value to order
    /// or filter by.</summary>
    public bool IsQueryable
    {
        get => Info.IsQueryable;
        init
        {
            if (value && (IsMarkColumn || Actions.Count > 0))
                throw new ArgumentException(
                    $"Column '{Info.Name}' is an Action or Mark Column, which has no value to sort or filter by; it cannot be declared queryable (ADR-0020/0043).",
                    nameof(IsQueryable));
            Info = Info with { IsQueryable = value };
        }
    }

    /// <summary>Whether the user may group the rows by the column (ADR-0862), by dropping its header on the Group Panel or
    /// from its menu. True unless set, for a column that is <see cref="IsQueryable"/>.</summary>
    public bool IsGroupable { get; init; } = true;

    /// <summary>The cells' alignment (ADR-0016): Auto derives from the type — the
    /// ex-cell-numeric behaviour — and an explicit value beats the derivation.</summary>
    public CellAlign Align { get; }

    /// <summary>The header cell's own alignment; Auto is the header's default (left).</summary>
    public CellAlign HeaderAlign { get; }

    /// <summary>
    /// The column's display format (ADR-0006): the text a non-null value paints as, or
    /// null for the value's own text — a date or a time in one ISO form by its type, in the
    /// invariant culture (ADR-0006, note of 2026-10-01), a <see cref="double"/> in at most 15
    /// significant digits as Excel's General shows it (note of 2026-10-26), anything else its own
    /// <c>ToString()</c>. A null value paints empty either way —
    /// an absent value is a Cell State, not a format's business. This is the ONE text the
    /// grid shows for a value, so it is also what copy puts in <c>text/plain</c>, what the
    /// value list offers, what the Auto width estimates over and what the editor opens
    /// with (ADR-0005/0016) — except that with no Format the editor opens on a
    /// <see cref="double"/> whole, so an unchanged commit never writes the rounded digits back;
    /// the raw, locale-free <c>text/html</c> form never goes through it. The Consumer's delegate
    /// owns the culture: the grid takes no view on separators.
    /// </summary>
    public Func<object, string>? Format => Info.Format;

    /// <summary>
    /// The column's tone rule (ADR-0006): what a non-null value means — a gain, a loss —
    /// for the theme to paint, or null for no rule. The Consumer declares WHEN; the
    /// theme's tokens say what colour, and the bare grid paints none, as Excel's default
    /// number format does. A null value has no tone and the rule is not asked. Painted as
    /// an interned class per <see cref="CellTone"/>, so the rule may return a different
    /// answer per row at no allocation; it is called once per painted cell, on the row's
    /// render path, and should stay a comparison.
    /// </summary>
    public Func<object, CellTone>? Tone { get; }

    /// <summary>Whether this column's filter offers a value list, only conditions, or
    /// both (ADR-0009). Declared here because only the Consumer knows the cardinality;
    /// the runtime safety net is <see cref="Chrome.DistinctValues.TooMany"/>.</summary>
    public FilterUiMode FilterUi { get; }

    /// <summary>
    /// Whether the Cell Editor opens on this column's cells (ADR-0007/0010). Off by
    /// default: this is a display-first grid, and a cell that edits when nobody wired
    /// <c>OnEdit</c> would type into nothing. The grid never holds the committed value
    /// either way — an edit leaves as an intent.
    /// </summary>
    public bool Editable { get; }

    /// <summary>
    /// Whether this column's cells paint their value as text. False for Action, Template
    /// and Mark columns, and that is what takes them out of the Overflow decision and
    /// the Auto width observation: <c>####</c> is about a value that does not fit
    /// (ADR-0016), and there is no text here to measure or to hash.
    /// </summary>
    internal bool PaintsValue => Template is null && Actions.Count == 0 && !IsMarkColumn;
}
