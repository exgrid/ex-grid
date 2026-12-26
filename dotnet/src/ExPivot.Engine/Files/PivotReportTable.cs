using System.Globalization;

namespace ExPivot.Engine;

/// <summary>How a report is read whole (<see cref="PivotReportTable.ReadAsync"/>).</summary>
public sealed record PivotReportTableOptions
{
    /// <summary>The report's display settings: its culture, its words and its Order Key policies, as the application gives
    /// them to its component. A component's defaults when null.</summary>
    public PivotReportSettings? Settings { get; init; }

    /// <summary>The cap on the answer's leaves, as a report's request carries it (ADR-0066); the source's default when
    /// null.</summary>
    public int? MaxLeaves { get; init; }
}

/// <summary>A report filter of a <see cref="PivotReportTable"/>.</summary>
/// <param name="Caption">The field's caption.</param>
/// <param name="Shows">What the filter shows, in the report's words: <c>(All)</c>, the one Item shown, <c>(Multiple
/// Items)</c>, or a Date Filter's sentence.</param>
public sealed record PivotTableFilter(string Caption, string Shows);

/// <summary>A header over value columns of a <see cref="PivotReportTable"/>.</summary>
/// <param name="Label">Its text.</param>
/// <param name="FirstColumn">The first value column under it, from 0.</param>
/// <param name="ColumnCount">How many value columns it covers.</param>
/// <param name="RowCount">How many of the header's rows it covers, its own the first.</param>
public sealed record PivotTableHeader(string Label, int FirstColumn, int ColumnCount, int RowCount);

/// <summary>A label cell of a <see cref="PivotTableRow"/>.</summary>
/// <param name="Text">The text; empty for a cell that carries none.</param>
/// <param name="Indent">The Compact form's indent, in levels.</param>
public sealed record PivotTableLabel(string Text, int Indent);

/// <summary>What a value cell of a <see cref="PivotTableRow"/> holds.</summary>
public enum PivotTableValueKind
{
    /// <summary>A number.</summary>
    Number = 0,

    /// <summary>An Error Value.</summary>
    Error,

    /// <summary>No value.</summary>
    Empty,
}

/// <summary>A value cell of a <see cref="PivotTableRow"/>.</summary>
/// <param name="Kind">A number, an Error Value, or a cell with no value.</param>
/// <param name="Text">The text the report shows: an empty cell's is the layout's
/// <see cref="PivotLayout.EmptyCells"/>, or empty.</param>
/// <param name="Raw">A number in full, in invariant digits; for any other cell, its text.</param>
public sealed record PivotTableValue(PivotTableValueKind Kind, string Text, string Raw);

/// <summary>A row of a <see cref="PivotReportTable"/>.</summary>
/// <param name="Role">What the row stands for.</param>
/// <param name="Labels">Its label in each label column.</param>
/// <param name="Values">Its value in each value column.</param>
public sealed record PivotTableRow(PivotRowRole Role, IReadOnlyList<PivotTableLabel> Labels, IReadOnlyList<PivotTableValue> Values);

/// <summary>A report not read, refused by name: the report source refused the report or a report filter's Items.</summary>
public sealed class PivotTableException : Exception
{
    /// <summary>A refusal saying <paramref name="message"/>, with the report source's own where it gave one.</summary>
    public PivotTableException(string message, PivotReportRefusal? refusal = null)
        : base(message) => Refusal = refusal;

    /// <summary>The report source's own refusal, where it gave one.</summary>
    public PivotReportRefusal? Refusal { get; }
}

/// <summary>
/// A whole report as plain data: one Report Version, every row of it (ADR-0886). What <see cref="ToCsv"/> and
/// <see cref="ToHtml"/> write, and any writer of the application's own.
/// </summary>
public sealed partial class PivotReportTable
{
    private PivotReportTable(string sourceVersion, string cultureName, IReadOnlyList<PivotTableFilter> filters, IReadOnlyList<IReadOnlyList<PivotTableHeader>> headerTiers,
        IReadOnlyList<string> labelHeaders, IReadOnlyList<string> valueHeaders, IReadOnlyList<PivotTableRow> rows)
    {
        SourceVersion = sourceVersion;
        CultureName = cultureName;
        Filters = filters;
        HeaderTiers = headerTiers;
        LabelHeaders = labelHeaders;
        ValueHeaders = valueHeaders;
        Rows = rows;
    }

    /// <summary>The Source Version the report was computed from.</summary>
    public string SourceVersion { get; }

    /// <summary>The name of the culture its texts are written in; empty for the invariant culture.</summary>
    public string CultureName { get; }

    /// <summary>What each field in Filters shows, in the layout's order.</summary>
    public IReadOnlyList<PivotTableFilter> Filters { get; }

    /// <summary>The header's rows above the leaf headers, the topmost first, each with its headers from the left.</summary>
    public IReadOnlyList<IReadOnlyList<PivotTableHeader>> HeaderTiers { get; }

    /// <summary>The header of each label column.</summary>
    public IReadOnlyList<string> LabelHeaders { get; }

    /// <summary>The leaf header of each value column.</summary>
    public IReadOnlyList<string> ValueHeaders { get; }

    /// <summary>The report's rows, in order.</summary>
    public IReadOnlyList<PivotTableRow> Rows { get; }

    /// <summary>
    /// Reads the whole report <paramref name="layout"/> makes of <paramref name="source"/>'s data. The source is asked for one
    /// Window of every row, so the table is one Report Version, the data as it stands when read.
    /// </summary>
    /// <param name="source">The report source: <see cref="PivotReportSource.From"/> over a Pivot Source, or a server's.</param>
    /// <param name="layout">The Pivot Layout the report is made under.</param>
    /// <param name="options">The settings and the cap on leaves.</param>
    /// <param name="cancellationToken">Cancels the read.</param>
    /// <exception cref="PivotTableException">The source refused.</exception>
    /// <exception cref="OperationCanceledException">The read was cancelled.</exception>
    public static async ValueTask<PivotReportTable> ReadAsync(PivotReportSource source, PivotLayout layout, PivotReportTableOptions? options = null,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(source);
        ArgumentNullException.ThrowIfNull(layout);
        options ??= new PivotReportTableOptions();
        cancellationToken.ThrowIfCancellationRequested();
        var asked = new PivotReportRequest("table", layout, options.Settings ?? PivotReportSettings.From(new PivotOptions()), new PivotReportWindow(0, int.MaxValue))
        {
            MarkChanges = false,
        };
        if (options.MaxLeaves is { } maxLeaves)
            asked = asked with { MaxLeaves = maxLeaves };
        var update = await source.WindowAsync(asked, cancellationToken).ConfigureAwait(false);
        if (update.Refusal is { } refusal)
            throw new PivotTableException(refusal.Message, refusal);
        var metadata = update.Metadata ?? throw new InvalidOperationException("Internal: a Window not refused has its metadata.");
        var rows = update.Rows ?? throw new InvalidOperationException("Internal: a Window asked with no baseline has its rows.");
        if (rows.Count != metadata.RowCount)
            throw new InvalidOperationException("Internal: a Window of every row does not hold every row.");

        var fields = PivotFieldGroups.Under(source.Fields, metadata.Layout.Groups);
        var filters = new List<PivotTableFilter>();
        foreach (var placement in metadata.Layout.Filters)
        {
            var field = fields.FirstOrDefault(candidate => candidate.Name == placement.Field)
                ?? throw new InvalidOperationException($"Internal: the report filter '{placement.Field}' names no field of the source.");
            filters.Add(new PivotTableFilter(field.Caption, await FilterTextAsync(source, metadata, placement, cancellationToken).ConfigureAwait(false)));
        }

        var tiers = metadata.HeaderTierCount;
        var emptyCells = metadata.Layout.EmptyCells ?? "";
        var shownEmpty = new PivotTableValue(PivotTableValueKind.Empty, emptyCells, emptyCells);
        var noFigure = new PivotTableValue(PivotTableValueKind.Empty, "", "");
        return new PivotReportTable(metadata.SourceVersion, metadata.Settings.CultureName, filters.AsReadOnly(),
            // A span's tier is its top one, counted up from the leaf headers (ADR-0032).
            Array.AsReadOnly(Enumerable.Range(0, tiers).Select(at => (IReadOnlyList<PivotTableHeader>)Array.AsReadOnly(metadata.HeaderSpans
                .Where(span => span.Tier == tiers - at).OrderBy(span => span.FirstColumn)
                .Select(span => new PivotTableHeader(span.Label, span.FirstColumn, span.ColumnCount, span.TierSpan)).ToArray())).ToArray()),
            Array.AsReadOnly(metadata.LabelColumns.Select(column => column.Header).ToArray()),
            Array.AsReadOnly(metadata.ValueColumns.Select(column => column.Header).ToArray()),
            Array.AsReadOnly(rows.Select(row => new PivotTableRow(row.Role,
                Array.AsReadOnly(row.Labels.Select(cell => new PivotTableLabel(cell.Text ?? "", cell.Indent)).ToArray()),
                // A row that shows no figures shows nothing for an empty cell either (ADR-0885).
                Array.AsReadOnly(row.Values.Select(value => value is null ? row.CarriesValues ? shownEmpty : noFigure : ValueOf(value)).ToArray()))).ToArray()));
    }

    /// <summary>
    /// What a report filter shows, in the report's words, as the report filter band says it: <c>(All)</c> while it filters
    /// nothing, a Date Filter's sentence, the one Item shown, or <c>(Multiple Items)</c>.
    /// </summary>
    /// <param name="source">The report source that answered the report.</param>
    /// <param name="metadata">The report's metadata.</param>
    /// <param name="placement">The field's placement in the layout's Filters.</param>
    /// <param name="cancellationToken">Cancels the question for the field's Items.</param>
    /// <exception cref="PivotTableException">The source did not list the field's Items.</exception>
    public static async ValueTask<string> FilterTextAsync(PivotReportSource source, PivotReportMetadata metadata, PivotFieldPlacement placement,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(source);
        ArgumentNullException.ThrowIfNull(metadata);
        ArgumentNullException.ThrowIfNull(placement);
        string Word(string id) => PivotWords.Resolve(id, word => metadata.Settings.Words.TryGetValue(word, out var own) ? own : null);
        if (placement.DateFilter is { } filter)
        {
            // Said in its own words only where nothing else filters the field: Hidden Items beside it leave Items no sentence
            // of the filter's names (ADR-0882).
            if (placement.FiltersCarried > 1)
                return Word(PivotWords.MultipleItems);
            var comparison = Word("date-filter-" + System.Text.Json.JsonNamingPolicy.CamelCase.ConvertName(filter.Comparison.ToString()));
            if (filter.Value is not { } first)
                return comparison;
            var format = PivotFieldGroups.Under(source.Fields, metadata.Layout.Groups).FirstOrDefault(field => field.Name == placement.Field)?.Format ?? "d";
            string Day(DateOnly day) => PivotNumberFormat.Apply(day.ToDateTime(TimeOnly.MinValue), format, metadata.Culture);
            var days = filter.Value2 is { } last ? $"{Day(first)} {Word("label-filter-and")} {Day(last)}" : Day(first);
            return PivotWords.Fill(Word("date-filter-said"), comparison, days);
        }
        if (placement.HiddenItems.Count == 0)
            return Word(PivotWords.All);
        // Asking for two Items more than are hidden shows two that are not, where there are two.
        var listed = await source.ItemsAsync(new PivotReportItemsQuery(metadata.Version, placement.Field, Max: placement.HiddenItems.Count + 2), cancellationToken)
            .ConfigureAwait(false);
        if (listed.Refusal is { } refusal)
            throw new PivotTableException(refusal.Message, refusal);
        var shown = listed.Items.Where(item => !item.IsHidden).ToArray();
        // None shown, over data that no longer holds the one Item shown, is said as the band says it.
        return shown.Length == 1 ? shown[0].Label : Word(PivotWords.MultipleItems);
    }

    private static PivotTableValue ValueOf(PivotDisplayValue value)
    {
        if (value.Error is { } error)
            return new PivotTableValue(PivotTableValueKind.Error, value.Text, error);
        // An exact number from its own digits, any other as the shortest text that reads back as the same double.
        var raw = value.Exact is { } exact ? exact.ToString(CultureInfo.InvariantCulture) : value.Number.ToString("R", CultureInfo.InvariantCulture);
        return new PivotTableValue(PivotTableValueKind.Number, value.Text, raw);
    }
}
