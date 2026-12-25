using ExPivot.Engine;

namespace ExPivot.Chrome;

/// <summary>
/// The Chrome slots an <see cref="IPivotChrome"/> fills with Razor when the Script Core draws the pivot
/// (<c>ExPivot.Components.ExPivot</c>, ADR-0410): each named here is asked for through its view overload, and the
/// Script Core draws its own part for every slot not named. The report grid's slots are the grid Chrome's
/// (<see cref="IPivotChrome.GridChrome"/>), named by its own <c>ScriptSlots</c>.
/// </summary>
[Flags]
public enum PivotScriptSlots
{
    /// <summary>No slot: the Script Core draws every part.</summary>
    None = 0,

    /// <summary>A placed field's menu and the Layout menu, through <see cref="IPivotChrome.Menu(PivotMenuView)"/>.</summary>
    Menu = 1,

    /// <summary>The Pivot Toolbar, through <see cref="IPivotChrome.Toolbar(PivotToolbarView)"/>.</summary>
    Toolbar = 2,

    /// <summary>The Stale Report's notice, through <see cref="IPivotChrome.StaleReport(PivotStaleReportView)"/>.</summary>
    StaleReport = 4,

    /// <summary>The report filter band, through <see cref="IPivotChrome.ReportFilters(PivotReportFiltersView)"/>.</summary>
    ReportFilters = 8,

    /// <summary>Filter…, through <see cref="IPivotChrome.ItemFilter(PivotItemFilterView)"/>.</summary>
    ItemFilter = 16,

    /// <summary>Field Settings…, through <see cref="IPivotChrome.FieldSettings(PivotFieldSettingsView)"/>.</summary>
    FieldSettings = 32,

    /// <summary>Value Field Settings…, through
    /// <see cref="IPivotChrome.ValueFieldSettings(PivotValueFieldSettingsView)"/>.</summary>
    ValueFieldSettings = 64,

    /// <summary>The PivotTable Fields pane, through <see cref="IPivotChrome.FieldList(PivotFieldListView)"/>.</summary>
    FieldList = 128,

    /// <summary>Show Details' sheet tabs, through <see cref="IPivotChrome.DetailsTabs(PivotDetailsTabsView)"/>.</summary>
    DetailsTabs = 256,

    /// <summary>Show Details' dialog, through <see cref="IPivotChrome.DetailsDialog(PivotDetailsDialogView)"/>.</summary>
    DetailsDialog = 512,

    /// <summary>Label Filters…, through <see cref="IPivotChrome.LabelFilter(PivotLabelFilterView)"/> (ADR-0641).</summary>
    LabelFilter = 1024,

    /// <summary>Value Filters… and Top 10…, through <see cref="IPivotChrome.ValueFilter(PivotValueFilterView)"/>
    /// (ADR-0641).</summary>
    ValueFilter = 2048,

    /// <summary>Group…, through <see cref="IPivotChrome.Group(PivotGroupView)"/> (ADR-0783).</summary>
    Group = 4096,

    /// <summary>Empty Cells…, through <see cref="IPivotChrome.EmptyCells(PivotEmptyCellsView)"/> (ADR-0885).</summary>
    EmptyCells = 8192,

    /// <summary>Save Report As…, through <see cref="IPivotChrome.SaveReport(PivotSaveReportView)"/> (ADR-0887).</summary>
    SaveReport = 16384,

    /// <summary>Conditional Formatting…, through <see cref="IPivotChrome.ConditionalFormats(PivotConditionalFormatsView)"/>
    /// (ADR-0913).</summary>
    ConditionalFormats = 32768,

    /// <summary>Calculated Field… of the Field List, through
    /// <see cref="IPivotChrome.CalculatedField(PivotCalculatedFieldView)"/> (ADR-0914).</summary>
    CalculatedField = 65536,
}

/// <summary>
/// The attributes a pivot slot's Razor writes on its controls when the Script Core draws the pivot (ADR-0410
/// section 2): the adapter's script wires each control it finds by them, in the browser, so nothing a key means
/// waits on the circuit. The contents carry no handler of their own for what an attribute says.
/// </summary>
public static class PivotScriptSlotAttributes
{
    /// <summary>On a menu's control for one command, the command's index in <see cref="PivotMenuView.Items"/>, once
    /// for every item. The script gives it the command's role, <c>menuitemradio</c> for a choice and marked while
    /// it is the current one, marks it disabled where its command is, runs its command on a press, and gives the
    /// first enabled one the keyboard as the menu opens.</summary>
    public const string MenuItem = "data-ex-pivot-menu-item";

    /// <summary>On a button: what a press on it does. The Pivot Toolbar's <c>reports</c> (Reports ▾), <c>layout</c> (Layout ▾),
    /// <c>refresh</c> and <c>field-list</c> (the Field List's toggle); the Stale Report's <c>retry</c>; a panel's
    /// <c>ok</c> and <c>cancel</c>; on the report filter band, the field whose Filter… it opens. The script
    /// runs it in the pivot's Input Order (ADR-0240).</summary>
    public const string Press = "data-ex-pivot-press";

    /// <summary>On a control the pivot gives the keyboard to, by its name: the Pivot Toolbar's <c>reports</c>, <c>layout</c>,
    /// <c>refresh</c> and <c>field-list</c>; the Stale Report's <c>retry</c>; a report filter's button, by its
    /// field. After a menu closes, the keyboard
    /// goes back to the button that opened it.</summary>
    public const string Control = "data-ex-pivot-control";

    /// <summary>On an element the pivot places a popup's frame in, by its name: the Pivot Toolbar's
    /// <c>reports</c> and <c>layout</c>, each inside an element positioned around its button; <c>report-filters</c>, where the report
    /// filter band stands; and a report filter's field, inside an element positioned around its button. Draw it empty: the pivot's frame stands in it alone, and a Razor child beside the frame
    /// would be moved around it by Blazor's diff.</summary>
    public const string Anchor = "data-ex-pivot-anchor";

    /// <summary>On a panel's text field, or an element holding it: Filter…'s <c>search</c>, Value Field
    /// Settings…' <c>caption</c> and <c>number-format</c>, and Group…'s <c>start</c>, <c>end</c>, <c>width</c> and
    /// <c>days</c>, Empty Cells…'s <c>text</c>, Save Report As…'s <c>name</c>, Calculated Field…'s <c>name</c> and <c>formula</c>, and Conditional
    /// Formatting…'s numbers and colours by their ids. The script reads its text as it is typed, and writes the
    /// draft into it where the two differ, so draw it with the text its view opens with and no value bound after: a
    /// render arrives a round trip behind the typing.</summary>
    public const string Text = "data-ex-pivot-text";

    /// <summary>On a panel's choice, or an element holding it: Field Settings…' <c>subtotals</c> on each radio
    /// button, beside <see cref="Value"/>, and <c>sort</c>; Value Field Settings…' <c>aggregation</c> and
    /// <c>show-values-as</c>. A select is a native <c>select</c> whose options' values are the view's (an order's
    /// index, a choice's <see cref="PivotChoiceView.Value"/>): a component that answers its choice in .NET would
    /// reach the pivot a round trip after the OK that applies it.</summary>
    public const string Choice = "data-ex-pivot-choice";

    /// <summary>Beside <see cref="Choice"/> on a radio button: the value it chooses, <c>automatic</c> or
    /// <c>none</c>.</summary>
    public const string Value = "data-ex-pivot-value";

    /// <summary>On Filter…'s checkbox for one Item: the Item's index in <see cref="PivotItemFilterView.Items"/>. The
    /// script ticks the Item the checkbox was drawn for. On Group…'s checkbox for one unit of dates: the unit's index in
    /// <see cref="PivotGroupView.Units"/>, and on Conditional Formatting…'s, its <see cref="PivotFormatControlView.Item"/>.</summary>
    public const string Item = "data-ex-pivot-item";

    /// <summary>On Filter…'s (Select All): a press ticks every Item listed, or unticks them while all are.</summary>
    public const string All = "data-ex-pivot-all";

    /// <summary>On a panel's first control, or an element holding it: the one each of the pivot's requests for the
    /// keyboard is for.</summary>
    public const string First = "data-ex-pivot-first";

    /// <summary>On a field of the Field List, the element the browser drags: the field's
    /// <see cref="PivotFieldListFieldView.Name"/>. Its checkbox inside ticks the field into the layout, or takes it
    /// out. Draw it <c>draggable</c>.</summary>
    public const string Field = "data-ex-pivot-field";

    /// <summary>On an entry of an Area, the element the browser drags and drops on: the entry's
    /// <see cref="PivotFieldListEntryView.Key"/>. The script keeps it draggable while no menu or panel of its stands
    /// under it.</summary>
    public const string Entry = "data-ex-pivot-entry";

    /// <summary>On an Area's box, which takes a drop past its entries: the Area's
    /// <see cref="PivotFieldListAreaView.Name"/>.</summary>
    public const string Area = "data-ex-pivot-area";

    /// <summary>On the Field List's list of fields: an entry dropped there is taken out of the layout.</summary>
    public const string Fields = "data-ex-pivot-fields";

    /// <summary>On Defer Layout Update's checkbox, or an element holding it.</summary>
    public const string Defer = "data-ex-pivot-defer";

    /// <summary>On a sheet tab: its <see cref="PivotDetailsTabView.Key"/>; a press selects its sheet.</summary>
    public const string Tab = "data-ex-pivot-tab";

    /// <summary>On a sheet tab's close button, beside the tab and not inside it: the tab's
    /// <see cref="PivotDetailsTabView.Key"/>; a press closes its sheet.</summary>
    public const string CloseTab = "data-ex-pivot-close-tab";
}

/// <summary>One command of a pivot menu, as the Script Core hands it (ADR-0061).</summary>
/// <param name="Id">The command's id, which is also the id of its word, stable for an icon.</param>
/// <param name="Label">What it is called, in the pivot's words.</param>
/// <param name="Enabled">Whether it can be pressed: one that would change nothing is disabled.</param>
/// <param name="Checked">For a choice among others, the Layout menu's, whether it is the current one; null on a
/// plain command.</param>
/// <param name="Heading">The heading of the group of choices that starts at this command; null where it
/// continues the group above.</param>
public sealed record PivotMenuItemView(string Id, string Label, bool Enabled, bool? Checked, string? Heading);

/// <summary>
/// A pivot menu's contents when the Script Core draws the pivot (ADR-0410 section 3): a placed field's menu, or
/// the Layout menu, data only. The Razor draws one control per item, in order, each marked with
/// <see cref="PivotScriptSlotAttributes.MenuItem"/>, and a group's heading where one starts; it handles none of
/// their presses or focus. The frame, Escape and what closes the menu are the pivot's.
/// </summary>
/// <param name="Name">The menu's accessible name, which its frame carries.</param>
/// <param name="Items">The commands, in Excel's order.</param>
public sealed record PivotMenuView(string Name, IReadOnlyList<PivotMenuItemView> Items);

/// <summary>
/// The Pivot Toolbar when the Script Core draws the pivot (ADR-0061, ADR-0410): data only, drawn again at each
/// change. The Razor draws, on the left, an element marked <see cref="PivotScriptSlotAttributes.Anchor"/>
/// <c>report-filters</c> where the report filter band stands while <see cref="ReportFilters"/>, and on the right,
/// in this order, Reports ▾ where <see cref="ReportsLabel"/> is given, Layout ▾, Refresh where <see cref="RefreshLabel"/> is given, and the Field List's toggle, each
/// marked with <see cref="PivotScriptSlotAttributes.Press"/> and <see cref="PivotScriptSlotAttributes.Control"/>;
/// Reports ▾ and Layout ▾ each stand in a positioned element holding the anchor <c>reports</c> or <c>layout</c>, where its
/// menu opens.
/// </summary>
/// <param name="LayoutLabel">Layout ▾'s words.</param>
/// <param name="LayoutMenuOpen">Whether the Layout menu is open.</param>
/// <param name="RefreshLabel">Refresh's words, while the source can be refreshed (ADR-0066); null otherwise, and
/// then there is no button.</param>
/// <param name="FieldListLabel">The Field List's toggle's words.</param>
/// <param name="FieldListShown">Whether the Field List is shown.</param>
/// <param name="ReportFilters">Whether the report filter band stands.</param>
/// <param name="Refusal">What the report could not do with the last change, in words, said as an alert; null
/// otherwise.</param>
public sealed record PivotToolbarView(
    string LayoutLabel,
    bool LayoutMenuOpen,
    string? RefreshLabel,
    string FieldListLabel,
    bool FieldListShown,
    bool ReportFilters,
    string? Refusal)
{
    /// <summary>Reports ▾'s words, while the Consumer hands Saved Reports (ADR-0887); null otherwise, and then there is no
    /// button.</summary>
    public string? ReportsLabel { get; init; }

    /// <summary>Whether the menu of Saved Reports is open.</summary>
    public bool ReportsMenuOpen { get; init; }
}

/// <summary>
/// The Stale Report's notice when the Script Core draws the pivot (ADR-0067, ADR-0410): data only. The Razor draws
/// the sentence and Retry, marked <see cref="PivotScriptSlotAttributes.Press"/> and
/// <see cref="PivotScriptSlotAttributes.Control"/> <c>retry</c>, inside the pivot's polite live region; it adds no
/// live region of its own.
/// </summary>
/// <param name="Message">The whole sentence.</param>
/// <param name="AsOfText">When the data on screen arrived, as the sentence writes it.</param>
/// <param name="Reason">What happened, as the sentence ends it.</param>
/// <param name="RetryLabel">Retry's words.</param>
/// <param name="RetryEnabled">Whether Retry can be pressed: not while what it would ask is already out.</param>
public sealed record PivotStaleReportView(string Message, string AsOfText, string Reason, string RetryLabel, bool RetryEnabled);

/// <summary>One field of the report filter band (ADR-0061).</summary>
/// <param name="Field">The field's name, which its button and its anchor are marked with.</param>
/// <param name="Caption">Its caption.</param>
/// <param name="Summary">What it shows: (All), the one Item shown, or (Multiple Items).</param>
/// <param name="Filtered">Whether it hides Items.</param>
/// <param name="Open">Whether its Filter… is open.</param>
/// <param name="ButtonLabel">The button's accessible name: "Filter Region".</param>
public sealed record PivotReportFiltersEntryView(string Field, string Caption, string Summary, bool Filtered, bool Open, string ButtonLabel);

/// <summary>
/// The report filter band when the Script Core draws the pivot (ADR-0061, ADR-0410): data only. The Razor draws, per
/// field, its caption and a button marked <see cref="PivotScriptSlotAttributes.Press"/> and
/// <see cref="PivotScriptSlotAttributes.Control"/> with the field, beside an empty element marked
/// <see cref="PivotScriptSlotAttributes.Anchor"/> with the field, both in a positioned element, where Filter… opens.
/// </summary>
/// <param name="Name">The band's accessible name, which a <c>role="group"</c> around it carries.</param>
/// <param name="Filters">One per field in Filters, in their order.</param>
public sealed record PivotReportFiltersView(string Name, IReadOnlyList<PivotReportFiltersEntryView> Filters);

/// <summary>A choice a panel offers (ADR-0061).</summary>
/// <param name="Value">The choice, as the option's value carries it.</param>
/// <param name="Label">What it is called.</param>
/// <param name="Enabled">Whether it may be chosen: an Aggregation the source does not answer is offered, and not
/// available (ADR-0066).</param>
/// <param name="Reason">Why it may not be chosen, in words; null while it may.</param>
public sealed record PivotChoiceView(string Value, string Label, bool Enabled, string? Reason);

/// <summary>
/// Field Settings… when the Script Core draws the pivot (ADR-0061, ADR-0410): the draft as data, drawn again at each
/// change. The Razor draws the subtotals' two radio buttons, each marked <see cref="PivotScriptSlotAttributes.Choice"/>
/// <c>subtotals</c> and <see cref="PivotScriptSlotAttributes.Value"/> <c>automatic</c> or <c>none</c>, the first also
/// <see cref="PivotScriptSlotAttributes.First"/>; the order as a native select marked <c>sort</c>, its options'
/// values the orders' indexes; and OK and Cancel, marked <see cref="PivotScriptSlotAttributes.Press"/>.
/// </summary>
/// <param name="Caption">The field's caption, the panel's title.</param>
/// <param name="Subtotals">The draft's subtotals: Automatic (<c>true</c>) or None.</param>
/// <param name="Sorts">The orders there are, each by its words.</param>
/// <param name="Sort">The draft's order, by its index in <paramref name="Sorts"/>.</param>
/// <param name="SubtotalsLabel">The subtotals' group's words.</param>
/// <param name="AutomaticLabel">Automatic's words.</param>
/// <param name="NoneLabel">None's words.</param>
/// <param name="SortOrderLabel">The order's words.</param>
/// <param name="OkLabel">OK's words.</param>
/// <param name="CancelLabel">Cancel's words.</param>
public sealed record PivotFieldSettingsView(
    string Caption,
    bool Subtotals,
    IReadOnlyList<string> Sorts,
    int Sort,
    string SubtotalsLabel,
    string AutomaticLabel,
    string NoneLabel,
    string SortOrderLabel,
    string OkLabel,
    string CancelLabel);

/// <summary>
/// Value Field Settings… when the Script Core draws the pivot (ADR-0061, ADR-0410): the draft as data, drawn again at
/// each change. The Razor draws the caption's text field, marked <see cref="PivotScriptSlotAttributes.Text"/>
/// <c>caption</c> and <see cref="PivotScriptSlotAttributes.First"/>; the Aggregation and Show Values As as native
/// selects marked <see cref="PivotScriptSlotAttributes.Choice"/>; the number format's text field marked
/// <c>number-format</c>; the sample and the refusal; and OK and Cancel, marked
/// <see cref="PivotScriptSlotAttributes.Press"/>.
/// </summary>
/// <param name="Title">The panel's title.</param>
/// <param name="SourceCaption">The Pivot Field's caption, the Source Name.</param>
/// <param name="Caption">The caption its field opens with; the script writes the draft's after.</param>
/// <param name="Aggregation">The draft's Aggregation, as its choice's value.</param>
/// <param name="Aggregations">Every Aggregation, with whether the source answers it.</param>
/// <param name="ShowValuesAs">The draft's Show Values As, as its choice's value.</param>
/// <param name="ShowValuesAsChoices">Every Show Values As.</param>
/// <param name="NumberFormat">The number format its field opens with; the script writes the draft's after.</param>
/// <param name="NumberFormatPlaceholder">What an empty number format means: General.</param>
/// <param name="Sample">A number shown in the draft's format, or the reason it cannot be.</param>
/// <param name="Refusal">Why OK last refused, in words; null otherwise.</param>
/// <param name="CustomNameLabel">The caption's words.</param>
/// <param name="SummarizeByLabel">The Aggregation's words.</param>
/// <param name="ShowValuesAsLabel">Show Values As' words.</param>
/// <param name="NumberFormatLabel">The number format's words.</param>
/// <param name="OkLabel">OK's words.</param>
/// <param name="CancelLabel">Cancel's words.</param>
public sealed record PivotValueFieldSettingsView(
    string Title,
    string SourceCaption,
    string Caption,
    string Aggregation,
    IReadOnlyList<PivotChoiceView> Aggregations,
    string ShowValuesAs,
    IReadOnlyList<PivotChoiceView> ShowValuesAsChoices,
    string NumberFormat,
    string NumberFormatPlaceholder,
    string Sample,
    string? Refusal,
    string CustomNameLabel,
    string SummarizeByLabel,
    string ShowValuesAsLabel,
    string NumberFormatLabel,
    string OkLabel,
    string CancelLabel)
{
    /// <summary>
    /// The Base Field, drawn under Show Values As as a native select marked
    /// <see cref="PivotScriptSlotAttributes.Choice"/> <c>base-field</c>; null where Show Values As takes none
    /// (ADR-0780).
    /// </summary>
    public PivotBaseChoiceView? BaseField { get; init; }

    /// <summary>
    /// The Base Item, drawn under the Base Field as a native select marked
    /// <see cref="PivotScriptSlotAttributes.Choice"/> <c>base-item</c>; null where Show Values As takes none
    /// (ADR-0780). Its choices are another list once the Base Field is another, so the select is keyed by
    /// <see cref="BaseField"/>'s chosen value.
    /// </summary>
    public PivotBaseChoiceView? BaseItem { get; init; }
}

/// <summary>
/// What a Show Values As is calculated in or against, in Value Field Settings… (ADR-0780): the Base Field or the Base
/// Item.
/// </summary>
/// <param name="Label">Its words.</param>
/// <param name="Chosen">The draft's, as its choice's value.</param>
/// <param name="Choices">Every one offered: each Pivot Field, or (previous), (next) and the Base Field's Items.</param>
/// <param name="Note">What to say under it: that the Items are on their way, that only the first of them are listed, or
/// why they cannot be; null otherwise.</param>
public sealed record PivotBaseChoiceView(string Label, string Chosen, IReadOnlyList<PivotChoiceView> Choices, string? Note);

/// <summary>
/// Label Filters… and Date Filters… when the Script Core draws the pivot (ADR-0641, ADR-0882, ADR-0410): the draft as
/// data, drawn again at each change. The Razor draws the comparison as a native select marked <see cref="PivotScriptSlotAttributes.Choice"/>
/// <c>comparison</c> and <see cref="PivotScriptSlotAttributes.First"/>, its options' values the comparisons' indexes;
/// while <see cref="PivotLabelFilterView.Operand"/>, the operand's text field, or date input where
/// <see cref="PivotLabelFilterView.Dates"/>, marked <see cref="PivotScriptSlotAttributes.Text"/> <c>value</c>, and, while
/// <see cref="Between"/>, <see cref="And"/> and the second operand's marked <c>value2</c>; the hints; the refusal; and OK and
/// Cancel, marked <see cref="PivotScriptSlotAttributes.Press"/>.
/// </summary>
/// <param name="Title">The panel's title: <c>Label Filter (Region)</c> or <c>Date Filter (Placed)</c>.</param>
/// <param name="Show">The words before the comparison, which also name the operands.</param>
/// <param name="Comparisons">The comparisons there are, each by its words, in the engine's order.</param>
/// <param name="Comparison">The draft's comparison, by its index in <paramref name="Comparisons"/>.</param>
/// <param name="Value">The operand its field opens with; the script writes the draft's after.</param>
/// <param name="Value2">The second operand its field opens with; the script writes the draft's after.</param>
/// <param name="Between">Whether the comparison takes a second operand.</param>
/// <param name="And">The word between the two operands.</param>
/// <param name="Hints">The lines on the wildcards under the operands; empty for an ordering comparison.</param>
/// <param name="FrameLabel">The panel's name: <c>Label Filters…</c> or <c>Date Filters…</c>.</param>
/// <param name="OkLabel">OK's words.</param>
/// <param name="CancelLabel">Cancel's words.</param>
public sealed record PivotLabelFilterView(
    string Title,
    string Show,
    IReadOnlyList<string> Comparisons,
    int Comparison,
    string Value,
    string Value2,
    bool Between,
    string And,
    IReadOnlyList<string> Hints,
    string FrameLabel,
    string OkLabel,
    string CancelLabel)
{
    /// <summary>Whether it is Date Filters… (ADR-0882), whose operands are days: draw each in a date input, whose value is
    /// written <c>yyyy-MM-dd</c>.</summary>
    public bool Dates { get; init; }

    /// <summary>Whether the comparison takes an operand: every one does but a period of Date Filters…, such as last
    /// month.</summary>
    public bool Operand { get; init; } = true;

    /// <summary>Why the last OK did nothing, until the draft changes, or null.</summary>
    public string? Refusal { get; init; }
}

/// <summary>
/// Value Filters… or Top 10… when the Script Core draws the pivot (ADR-0641, ADR-0410): the draft as data, drawn again
/// at each change. The Razor draws native selects marked <see cref="PivotScriptSlotAttributes.Choice"/>
/// <c>value-field</c>, <c>comparison</c> and, for Top 10, <c>basis</c>, their options' values the indexes in
/// <see cref="Values"/>, <see cref="Comparisons"/> and <see cref="Bases"/>; the operand's text field marked
/// <see cref="PivotScriptSlotAttributes.Text"/> <c>operand</c>, and, while <see cref="Between"/>, <see cref="And"/> and the
/// second operand's marked <c>operand2</c>; the refusal; and OK and Cancel, marked
/// <see cref="PivotScriptSlotAttributes.Press"/>. Value Filters…' first control, marked
/// <see cref="PivotScriptSlotAttributes.First"/>, is the Value Field; Top 10…' is the comparison.
/// </summary>
/// <param name="Title">The panel's title: <c>Value Filter (Region)</c> or <c>Top 10 Filter (Region)</c>.</param>
/// <param name="Top">Whether it is Top 10…: Show [Top] [10] [Items] by [Value Field].</param>
/// <param name="Show">The words the panel's line begins with.</param>
/// <param name="Values">The Value Fields, each by its caption, in the layout's order.</param>
/// <param name="Value">The draft's Value Field, by its index in <paramref name="Values"/>.</param>
/// <param name="Comparisons">The comparisons there are, each by its words: eight, or Top 10's Top and Bottom.</param>
/// <param name="Comparison">The draft's comparison, by its index in <paramref name="Comparisons"/>.</param>
/// <param name="Operand">The operand its field opens with; the script writes the draft's after.</param>
/// <param name="Operand2">The second operand its field opens with; the script writes the draft's after.</param>
/// <param name="Between">Whether the comparison takes a second operand.</param>
/// <param name="And">The word between the two operands.</param>
/// <param name="Bases">What Top 10's operand counts, each by its words; empty for Value Filters….</param>
/// <param name="Basis">The draft's basis, by its index in <paramref name="Bases"/>.</param>
/// <param name="By">The word before Top 10's Value Field.</param>
/// <param name="Refusal">Why OK last refused, in words, or <see langword="null"/>.</param>
/// <param name="FrameLabel">The panel's name: <c>Value Filters…</c> or <c>Top 10…</c>.</param>
/// <param name="ValueFieldLabel">The Value Field's choice's name.</param>
/// <param name="BasisLabel">The basis' choice's name.</param>
/// <param name="OkLabel">OK's words.</param>
/// <param name="CancelLabel">Cancel's words.</param>
public sealed record PivotValueFilterView(
    string Title,
    bool Top,
    string Show,
    IReadOnlyList<string> Values,
    int Value,
    IReadOnlyList<string> Comparisons,
    int Comparison,
    string Operand,
    string Operand2,
    bool Between,
    string And,
    IReadOnlyList<string> Bases,
    int Basis,
    string By,
    string? Refusal,
    string FrameLabel,
    string ValueFieldLabel,
    string BasisLabel,
    string OkLabel,
    string CancelLabel);

/// <summary>One unit Group… offers a field of dates (ADR-0783).</summary>
/// <param name="Label">What it is called: Years.</param>
/// <param name="Chosen">Whether the draft groups by it.</param>
public sealed record PivotGroupUnitView(string Label, bool Chosen);

/// <summary>
/// Group… when the Script Core draws the pivot (ADR-0783, ADR-0410): the draft as data, drawn again at each change. The
/// Razor draws the start's text field, marked <see cref="PivotScriptSlotAttributes.Text"/> <c>start</c> and
/// <see cref="PivotScriptSlotAttributes.First"/>, and the end's, marked <c>end</c>, both inputs of the type
/// <see cref="BoundType"/>; for numbers the width's, marked <c>width</c>; for <see cref="Dates"/> a checkbox per unit,
/// marked <see cref="PivotScriptSlotAttributes.Item"/> with its index, and the number of days' field, marked
/// <c>days</c>; the note, the refusal; and OK and Cancel, marked <see cref="PivotScriptSlotAttributes.Press"/>.
/// </summary>
/// <param name="Title">The panel's title: <c>Grouping (Age)</c>.</param>
/// <param name="Dates">Whether the field holds dates: grouped by <paramref name="Units"/>, and not by a width.</param>
/// <param name="BoundType">The type of the inputs the start and the end are typed in: <c>text</c>, <c>date</c> or
/// <c>datetime-local</c>.</param>
/// <param name="StartLabel">The start's words.</param>
/// <param name="Start">The start its field opens with; the script writes the draft's after.</param>
/// <param name="EndLabel">The end's words.</param>
/// <param name="End">The end its field opens with; the script writes the draft's after.</param>
/// <param name="ByLabel">The width's words, and the units'.</param>
/// <param name="Width">The width its field opens with; the script writes the draft's after. Empty for dates.</param>
/// <param name="Units">The units, the smallest first; empty for numbers.</param>
/// <param name="DaysLabel">The number of days' words.</param>
/// <param name="Days">The number of days its field opens with; the script writes the draft's after. Empty for
/// numbers.</param>
/// <param name="DaysEnabled">Whether the number of days may be set: Days is the one unit chosen.</param>
/// <param name="Note">What is said of the start and the end while the field's smallest and largest value are asked for,
/// and why they could not be told; <see langword="null"/> otherwise.</param>
/// <param name="Refusal">Why OK last refused, in words, or <see langword="null"/>.</param>
/// <param name="FrameLabel">The panel's name: <c>Group…</c>.</param>
/// <param name="OkLabel">OK's words.</param>
/// <param name="CancelLabel">Cancel's words.</param>
public sealed record PivotGroupView(
    string Title,
    bool Dates,
    string BoundType,
    string StartLabel,
    string Start,
    string EndLabel,
    string End,
    string ByLabel,
    string Width,
    IReadOnlyList<PivotGroupUnitView> Units,
    string DaysLabel,
    string Days,
    bool DaysEnabled,
    string? Note,
    string? Refusal,
    string FrameLabel,
    string OkLabel,
    string CancelLabel);

/// <summary>
/// Save Report As… when the Script Core draws the pivot (ADR-0887, ADR-0410): the draft as data, drawn again at each change.
/// The Razor draws the name's field, marked <see cref="PivotScriptSlotAttributes.Text"/> <c>name</c> and
/// <see cref="PivotScriptSlotAttributes.First"/>; the note, in an element of the role <c>status</c> that always stands; the
/// refusal; and OK and Cancel, marked <see cref="PivotScriptSlotAttributes.Press"/>.
/// </summary>
/// <param name="Title">The panel's title: <c>Save Report</c>.</param>
/// <param name="NameLabel">The name's words: <c>Report name</c>.</param>
/// <param name="Name">The name its field opens with; the script writes the draft's after.</param>
/// <param name="Note">That the name is a Saved Report's, which OK replaces, or <see langword="null"/>.</param>
/// <param name="Refusal">Why OK last refused, in words, or <see langword="null"/>.</param>
/// <param name="FrameLabel">The panel's name: <c>Save Report As…</c>.</param>
/// <param name="OkLabel">OK's words.</param>
/// <param name="CancelLabel">Cancel's words.</param>
public sealed record PivotSaveReportView(
    string Title,
    string NameLabel,
    string Name,
    string? Note,
    string? Refusal,
    string FrameLabel,
    string OkLabel,
    string CancelLabel);

/// <summary>
/// Empty Cells… when the Script Core draws the pivot (ADR-0885, ADR-0410): the draft as data, drawn again at each change.
/// The Razor draws the text's field, marked <see cref="PivotScriptSlotAttributes.Text"/> <c>text</c> and
/// <see cref="PivotScriptSlotAttributes.First"/>; the refusal; and OK and Cancel, marked
/// <see cref="PivotScriptSlotAttributes.Press"/>.
/// </summary>
/// <param name="Title">The panel's title: <c>Empty Cells</c>.</param>
/// <param name="TextLabel">The text's words: <c>For empty cells show</c>.</param>
/// <param name="Text">The text its field opens with; the script writes the draft's after.</param>
/// <param name="Refusal">Why OK last refused, in words, or <see langword="null"/>.</param>
/// <param name="FrameLabel">The panel's name: <c>Empty Cells…</c>.</param>
/// <param name="OkLabel">OK's words.</param>
/// <param name="CancelLabel">Cancel's words.</param>
public sealed record PivotEmptyCellsView(
    string Title,
    string TextLabel,
    string Text,
    string? Refusal,
    string FrameLabel,
    string OkLabel,
    string CancelLabel);

/// <summary>What a control of Conditional Formatting… is (ADR-0913).</summary>
public enum PivotFormatControlKind
{
    /// <summary>One of several choices: a native select marked <see cref="PivotScriptSlotAttributes.Choice"/> with the control's
    /// id.</summary>
    Choice,

    /// <summary>A number as typed: a text field marked <see cref="PivotScriptSlotAttributes.Text"/> with the control's id.</summary>
    Number,

    /// <summary>A colour: an <c>input</c> of the type <c>color</c>, marked as a number's field is.</summary>
    Colour,

    /// <summary>On or off: a checkbox marked <see cref="PivotScriptSlotAttributes.Item"/> with the control's
    /// <see cref="PivotFormatControlView.Item"/>.</summary>
    Check,
}

/// <summary>A control of a rule's in Conditional Formatting… (ADR-0913).</summary>
/// <param name="Id">The control, by a name no other rule's has: key it by this.</param>
/// <param name="Label">What it is called, which it carries as its accessible name.</param>
/// <param name="Kind">What it is.</param>
/// <param name="Value">The chosen value, or the text its field opens with; null for a checkbox.</param>
/// <param name="Choices">The choices of a <see cref="PivotFormatControlKind.Choice"/>; empty for any other.</param>
/// <param name="Item">A checkbox's number in the panel; null for any other.</param>
/// <param name="Checked">Whether a checkbox is on.</param>
public sealed record PivotFormatControlView(string Id, string Label, PivotFormatControlKind Kind, string? Value, IReadOnlyList<PivotChoiceView> Choices, int? Item, bool Checked);

/// <summary>A line of a rule's controls in Conditional Formatting… (ADR-0913).</summary>
/// <param name="Id">The line, by a name no other rule's has: key it by this.</param>
/// <param name="Label">What stands before the controls; empty where they say it themselves.</param>
/// <param name="Controls">The controls, in order.</param>
public sealed record PivotFormatRowView(string Id, string Label, IReadOnlyList<PivotFormatControlView> Controls);

/// <summary>A rule in Conditional Formatting…'s list (ADR-0913).</summary>
/// <param name="Key">The rule: its button is marked <see cref="PivotScriptSlotAttributes.Press"/> with this.</param>
/// <param name="Label">What it says: <c>is greater than 1000 (Light Red Fill)</c>.</param>
/// <param name="Selected">Whether its controls are the ones shown.</param>
public sealed record PivotFormatRuleView(string Key, string Label, bool Selected);

/// <summary>A button under Conditional Formatting…'s list (ADR-0913).</summary>
/// <param name="Id">What it does, <c>new</c>, <c>delete</c>, <c>up</c> or <c>down</c>: it is marked
/// <see cref="PivotScriptSlotAttributes.Press"/> with this.</param>
/// <param name="Label">What it is called.</param>
/// <param name="Enabled">Whether it can be pressed.</param>
public sealed record PivotFormatCommandView(string Id, string Label, bool Enabled);

/// <summary>
/// Conditional Formatting… when the Script Core draws the pivot (ADR-0913, ADR-0410): the draft as data, drawn again at each
/// change. The Razor draws the rules' buttons, the selected one, or <c>new</c> where there is no rule, also marked
/// <see cref="PivotScriptSlotAttributes.First"/>; the buttons under the list; the selected rule's controls, each marked as its
/// <see cref="PivotFormatControlKind"/> says; the refusal; and OK and Cancel, marked
/// <see cref="PivotScriptSlotAttributes.Press"/>.
/// </summary>
/// <param name="Title">The panel's title: <c>Conditional Formatting: Sum of Revenue</c>.</param>
/// <param name="RulesLabel">The list's accessible name: <c>Rules</c>.</param>
/// <param name="Rules">The rules, the first to set a part of a look first.</param>
/// <param name="None">What stands in place of an empty list.</param>
/// <param name="Commands">The buttons under the list, in order.</param>
/// <param name="Rows">The selected rule's controls, a line at a time; none without a rule.</param>
/// <param name="Refusal">Why OK last refused, in words, or <see langword="null"/>.</param>
/// <param name="FrameLabel">The panel's name: <c>Conditional Formatting…</c>.</param>
/// <param name="OkLabel">OK's words.</param>
/// <param name="CancelLabel">Cancel's words.</param>
public sealed record PivotConditionalFormatsView(
    string Title,
    string RulesLabel,
    IReadOnlyList<PivotFormatRuleView> Rules,
    string None,
    IReadOnlyList<PivotFormatCommandView> Commands,
    IReadOnlyList<PivotFormatRowView> Rows,
    string? Refusal,
    string FrameLabel,
    string OkLabel,
    string CancelLabel);

/// <summary>A calculated field in Calculated Field…'s list (ADR-0914).</summary>
/// <param name="Name">Its name: its button is marked <see cref="PivotScriptSlotAttributes.Press"/> with <c>select:</c> and
/// this.</param>
/// <param name="Formula">Its formula, in the fields' captions.</param>
/// <param name="Selected">Whether it is the one the name names.</param>
public sealed record PivotCalculatedFieldItemView(string Name, string Formula, bool Selected);

/// <summary>A field Calculated Field… puts into the formula with a press (ADR-0914).</summary>
/// <param name="Name">The field's name: its button is marked <see cref="PivotScriptSlotAttributes.Press"/> with
/// <c>insert:</c> and this.</param>
/// <param name="Label">What it is called.</param>
/// <param name="InsertLabel">The button's accessible name: <c>Insert Revenue</c>.</param>
public sealed record PivotCalculatedFieldInsertView(string Name, string Label, string InsertLabel);

/// <summary>A button of Calculated Field… (ADR-0914).</summary>
/// <param name="Id">What it does, <c>add</c>, <c>modify</c> or <c>delete</c>: it is marked
/// <see cref="PivotScriptSlotAttributes.Press"/> with this.</param>
/// <param name="Label">What it is called.</param>
/// <param name="Enabled">Whether it can be pressed. One that cannot be is marked <c>aria-disabled</c> and never disabled, so
/// that the press that made it so leaves the keyboard on it.</param>
public sealed record PivotCalculatedFieldCommandView(string Id, string Label, bool Enabled);

/// <summary>
/// Calculated Field… when the Script Core draws the pivot (ADR-0914, ADR-0410): the draft as data, drawn again at each
/// change. The Razor draws the calculated fields' buttons; the name's field, marked <see cref="PivotScriptSlotAttributes.Text"/>
/// <c>name</c> and <see cref="PivotScriptSlotAttributes.First"/>; the formula's, marked <c>formula</c>; the fields a press puts
/// into it; the note; Add, Modify and Delete; the refusal; and OK and Cancel, marked
/// <see cref="PivotScriptSlotAttributes.Press"/>.
/// </summary>
/// <param name="Title">The panel's title: <c>Calculated Field</c>.</param>
/// <param name="FieldsLabel">The list's accessible name: <c>Calculated fields</c>.</param>
/// <param name="Fields">The calculated fields of the draft.</param>
/// <param name="None">What stands in place of an empty list.</param>
/// <param name="NameLabel">The name's words.</param>
/// <param name="Name">The text the name's field opens with; the script writes the draft's after.</param>
/// <param name="FormulaLabel">The formula's words.</param>
/// <param name="Formula">The text the formula's field opens with; the script writes the draft's after.</param>
/// <param name="InsertLabel">The words before the fields a press puts into the formula.</param>
/// <param name="Insertable">Those fields.</param>
/// <param name="Note">What a field in the formula stands for, a sentence.</param>
/// <param name="Commands">Add, Modify and Delete, in order.</param>
/// <param name="Refusal">Why the last press was refused, in words, or <see langword="null"/>.</param>
/// <param name="FrameLabel">The panel's name: <c>Calculated Field</c>.</param>
/// <param name="OkLabel">OK's words.</param>
/// <param name="CancelLabel">Cancel's words.</param>
public sealed record PivotCalculatedFieldView(
    string Title,
    string FieldsLabel,
    IReadOnlyList<PivotCalculatedFieldItemView> Fields,
    string None,
    string NameLabel,
    string Name,
    string FormulaLabel,
    string Formula,
    string InsertLabel,
    IReadOnlyList<PivotCalculatedFieldInsertView> Insertable,
    string Note,
    IReadOnlyList<PivotCalculatedFieldCommandView> Commands,
    string? Refusal,
    string FrameLabel,
    string OkLabel,
    string CancelLabel);

/// <summary>Calculated Field…'s button in the Field List (ADR-0914).</summary>
/// <param name="Label">Its words.</param>
/// <param name="Open">Whether its panel stands under it.</param>
public sealed record PivotCalculatedFieldButtonView(string Label, bool Open);

/// <summary>One Item as Filter… lists it (ADR-0061).</summary>
/// <param name="Key">A text naming the Item, the same while the panel stands wherever the Item comes in the list: a
/// Chrome keys the Item's checkbox by it, so a box keeps its Item as the list moves.</param>
/// <param name="Label">Its label.</param>
/// <param name="Ticked">Whether it is shown in the draft.</param>
public sealed record PivotItemChoiceView(string Key, string Label, bool Ticked);

/// <summary>
/// Filter… when the Script Core draws the pivot (ADR-0061, ADR-0066, ADR-0410): the draft as data, drawn again at
/// each change. The Razor draws the search, marked <see cref="PivotScriptSlotAttributes.Text"/> <c>search</c> and
/// <see cref="PivotScriptSlotAttributes.First"/>; (Select All), marked <see cref="PivotScriptSlotAttributes.All"/>,
/// and a checkbox per Item marked <see cref="PivotScriptSlotAttributes.Item"/> with its index; the note, the
/// refusal; and OK and Cancel, marked <see cref="PivotScriptSlotAttributes.Press"/>.
/// </summary>
/// <param name="Caption">The field's caption, which names the list.</param>
/// <param name="Search">The search its field opens with; the script writes the draft's after.</param>
/// <param name="Items">The Items the search leaves, in the field's order.</param>
/// <param name="AllTicked">(Select All)'s state: <c>true</c> for every Item, <c>false</c> for none, null for some.</param>
/// <param name="Loading">Whether the Items are on their way, with nothing yet to list.</param>
/// <param name="Updating">Whether newer Items are on their way while those shown stand: mark the list busy, and
/// neither blank nor dim it (ADR-0066).</param>
/// <param name="Unavailable">Why the Items cannot be listed, said in place of the list; null while they can.</param>
/// <param name="Note">A note under the Items; null otherwise.</param>
/// <param name="CanApply">Whether OK may be pressed.</param>
/// <param name="Refusal">Why OK cannot apply, in words; null while it can.</param>
/// <param name="SearchLabel">The search's words.</param>
/// <param name="SelectAllLabel">(Select All)'s words.</param>
/// <param name="LoadingLabel">What is said while the Items are on their way.</param>
/// <param name="OkLabel">OK's words.</param>
/// <param name="CancelLabel">Cancel's words.</param>
public sealed record PivotItemFilterView(
    string Caption,
    string Search,
    IReadOnlyList<PivotItemChoiceView> Items,
    bool? AllTicked,
    bool Loading,
    bool Updating,
    string? Unavailable,
    string? Note,
    bool CanApply,
    string? Refusal,
    string SearchLabel,
    string SelectAllLabel,
    string LoadingLabel,
    string OkLabel,
    string CancelLabel);

/// <summary>A declared field as the Field List lists it (ADR-0061).</summary>
/// <param name="Name">The field's name, which marks the element dragged
/// (<see cref="PivotScriptSlotAttributes.Field"/>).</param>
/// <param name="Key">The name its checkbox is handed in by (<see cref="PivotScriptSlotAttributes.Control"/>).</param>
/// <param name="Caption">What it is called.</param>
/// <param name="Placed">Whether it stands in an Area: its checkbox is ticked.</param>
/// <param name="Filtered">Whether it hides Items now.</param>
/// <param name="Count">Its count of Items, written in the pivot's culture, where the source counted them; null
/// otherwise.</param>
/// <param name="CountLabel">The count as said, "12 Items"; null with the count.</param>
/// <param name="Dragging">Whether it is the one being dragged.</param>
public sealed record PivotFieldListFieldView(string Name, string Key, string Caption, bool Placed, bool Filtered, string? Count, string? CountLabel, bool Dragging);

/// <summary>A folder in the Field List (ADR-0910).</summary>
/// <param name="Key">The name its button is marked with (<see cref="PivotScriptSlotAttributes.Press"/>).</param>
/// <param name="Name">What it is called.</param>
/// <param name="Open">Whether what it holds is listed under it.</param>
/// <param name="Toggles">Whether a press opens or closes it: not while a search stands, which opens every folder it
/// leaves. Mark the button <c>aria-disabled</c> then, never disabled.</param>
/// <param name="InUse">Whether the report has any field of it, or of its folders.</param>
/// <param name="Used">How many of its fields the report has: "2/14".</param>
/// <param name="UsedLabel">The same as said: "2 of 14 fields in the report".</param>
public sealed record PivotFieldListFolderView(string Key, string Name, bool Open, bool Toggles, bool InUse, string Used, string UsedLabel);

/// <summary>A row of the Field List's list (ADR-0910): a folder or a field, the other null.</summary>
/// <param name="Level">Its level, from 1, for <c>aria-level</c> and the indent; null where the list has no
/// folders.</param>
/// <param name="Folder">The folder it is.</param>
/// <param name="Field">The field it is, one of <see cref="PivotFieldListView.Fields"/>.</param>
public sealed record PivotFieldListRowView(int? Level, PivotFieldListFolderView? Folder, PivotFieldListFieldView? Field);

/// <summary>A placed entry of an Area (ADR-0061).</summary>
/// <param name="Key">The name its element (<see cref="PivotScriptSlotAttributes.Entry"/>), its button
/// (<see cref="PivotScriptSlotAttributes.Press"/>, <see cref="PivotScriptSlotAttributes.Control"/>) and the anchor
/// under it (<see cref="PivotScriptSlotAttributes.Anchor"/>) are marked with.</param>
/// <param name="Caption">What it is called: the field's caption, a Value Field's, Σ Values.</param>
/// <param name="MenuLabel">The button's accessible name: "Options for Region".</param>
/// <param name="Filtered">Whether its field hides Items now.</param>
/// <param name="Values">Whether it is Σ Values.</param>
/// <param name="MenuOpen">Whether its menu, or a panel the menu opened, stands under it.</param>
/// <param name="Dragging">Whether it is the one being dragged.</param>
/// <param name="DropBefore">Whether a drop now would land before it.</param>
public sealed record PivotFieldListEntryView(string Key, string Caption, string MenuLabel, bool Filtered, bool Values, bool MenuOpen, bool Dragging, bool DropBefore);

/// <summary>One Area of the Field List (ADR-0061).</summary>
/// <param name="Area">Which Area.</param>
/// <param name="Name">The Area's name as the script reads it, which marks its box
/// (<see cref="PivotScriptSlotAttributes.Area"/>).</param>
/// <param name="Title">Its words: Filters, Columns, Rows, Values.</param>
/// <param name="Entries">What stands in it, in order, Σ Values where it stands.</param>
/// <param name="DropTarget">Whether what is dragged is over it, and may be dropped there.</param>
/// <param name="OverCap">While a drop there would pass the leaf cap, the words that say so, as a status: a hint,
/// never a refusal (ADR-0370 section 3); null otherwise.</param>
public sealed record PivotFieldListAreaView(PivotArea Area, string Name, string Title, IReadOnlyList<PivotFieldListEntryView> Entries, bool DropTarget, string? OverCap);

/// <summary>
/// The PivotTable Fields pane when the Script Core draws the pivot (ADR-0061, ADR-0410): data only, drawn again at
/// each change. The Razor draws the heading with Hide (<see cref="PivotScriptSlotAttributes.Press"/> <c>close</c>);
/// the search, marked <see cref="PivotScriptSlotAttributes.Text"/> and <see cref="PivotScriptSlotAttributes.Control"/>
/// <c>search</c>, drawn with the text it opens with and no value bound after; the list of fields, marked
/// <see cref="PivotScriptSlotAttributes.Fields"/>, one draggable element per field marked
/// <see cref="PivotScriptSlotAttributes.Field"/> holding its checkbox, and a button per folder pressed by its key
/// (<see cref="Rows"/>, ADR-0910); the four Areas' boxes and their entries, each
/// entry's button pressed and handed in by its key and an empty anchor under it, where its menu and panels open;
/// and Defer Layout Update (<see cref="PivotScriptSlotAttributes.Defer"/>) with Update
/// (<see cref="PivotScriptSlotAttributes.Press"/> <c>update</c>). Every drag and drop is the browser's, read by the
/// script; key the fields and entries, so the element the browser drags stays through a render.
/// </summary>
/// <param name="Title">The pane's name: "PivotTable Fields".</param>
/// <param name="HideLabel">Hide's accessible name.</param>
/// <param name="ChooseCaption">The caption above the fields.</param>
/// <param name="SearchLabel">The search's accessible name and placeholder.</param>
/// <param name="Search">The search its field opens with; the script writes the pane's after.</param>
/// <param name="Fields">The declared fields the search leaves, in declaration order, whatever folder they stand
/// in.</param>
/// <param name="DragCaption">The caption above the Areas.</param>
/// <param name="Areas">The four Areas, in Excel's order.</param>
/// <param name="DropRemoves">Whether a drop on the list of fields takes what is dragged out of the layout.</param>
/// <param name="DeferLabel">Defer Layout Update's words.</param>
/// <param name="Deferred">Whether Defer Layout Update is ticked.</param>
/// <param name="UpdateLabel">Update's words.</param>
/// <param name="CanUpdate">Whether Update would apply anything.</param>
public sealed record PivotFieldListView(
    string Title,
    string HideLabel,
    string ChooseCaption,
    string SearchLabel,
    string Search,
    IReadOnlyList<PivotFieldListFieldView> Fields,
    string DragCaption,
    IReadOnlyList<PivotFieldListAreaView> Areas,
    bool DropRemoves,
    string DeferLabel,
    bool Deferred,
    string UpdateLabel,
    bool CanUpdate)
{
    /// <summary>The rows to draw: the folders and, of the open ones and outside every folder, the fields (ADR-0910). Where the
    /// list has no folders, a row for each of <see cref="Fields"/>.</summary>
    public IReadOnlyList<PivotFieldListRowView> Rows { get; init; } = [.. Fields.Select(field => new PivotFieldListRowView(null, null, field))];

    /// <summary>Calculated Field…'s button, under the fields (ADR-0914): marked <see cref="PivotScriptSlotAttributes.Press"/> and
    /// <see cref="PivotScriptSlotAttributes.Control"/> <c>calculated-field</c>, with an empty anchor of that name under it, where its
    /// panel opens. <see langword="null"/> where the Consumer offers none, and then nothing is drawn.</summary>
    public PivotCalculatedFieldButtonView? CalculatedField { get; init; }
}

/// <summary>A sheet tab at the report's foot (ADR-0059): the report's own, first, or a Show Details sheet's.</summary>
/// <param name="Key">The name the tab is marked and handed in by (<see cref="PivotScriptSlotAttributes.Tab"/>,
/// <see cref="PivotScriptSlotAttributes.Control"/>), and its close by
/// (<see cref="PivotScriptSlotAttributes.CloseTab"/>).</param>
/// <param name="Title">What the tab reads.</param>
/// <param name="Selected">Whether it is the selected sheet.</param>
/// <param name="PanelId">The id of the panel its records stand in, for the tab's <c>aria-controls</c>; null on the
/// report's tab.</param>
/// <param name="CloseLabel">Its close button's accessible name; null on the report's tab, which does not close.</param>
public sealed record PivotDetailsTabView(string Key, string Title, bool Selected, string? PanelId, string? CloseLabel);

/// <summary>
/// Show Details' sheet tabs when the Script Core draws the pivot (ADR-0059, ADR-0410): data only, drawn again at
/// each change. The Razor draws a tab list named <see cref="Name"/>, one tab per <see cref="Tabs"/> marked
/// <see cref="PivotScriptSlotAttributes.Tab"/> and <see cref="PivotScriptSlotAttributes.Control"/>, and a close
/// button beside each tab that closes, marked <see cref="PivotScriptSlotAttributes.CloseTab"/>. Which sheet is
/// selected, and which tab takes the keyboard, are the pivot's.
/// </summary>
/// <param name="Name">The tab list's accessible name.</param>
/// <param name="Tabs">The report's tab, then each Show Details sheet's, in the order they opened.</param>
public sealed record PivotDetailsTabsView(string Name, IReadOnlyList<PivotDetailsTabView> Tabs);

/// <summary>
/// What Show Details' dialog draws inside the pivot's modal frame when the Script Core draws the pivot (ADR-0059,
/// ADR-0410): its title, an empty element marked <see cref="PivotScriptSlotAttributes.Anchor"/> <c>records</c> where
/// the records stand, and Close, marked <see cref="PivotScriptSlotAttributes.Press"/> and
/// <see cref="PivotScriptSlotAttributes.Control"/> <c>close</c>, which takes the keyboard as the dialog opens. The
/// frame, its backdrop and Escape are the pivot's.
/// </summary>
/// <param name="Title">The cell the records are behind, which names the dialog.</param>
/// <param name="CloseLabel">Close's words.</param>
public sealed record PivotDetailsDialogView(string Title, string CloseLabel);
