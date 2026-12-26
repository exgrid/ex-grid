using System.Globalization;
using System.Runtime.CompilerServices;
using ExGrid.Cells;
using ExGrid.Columns;
using ExGrid.Data;
using ExGrid.Rows;

namespace ExGrid;

/// <summary>
/// A grid built at run time from a source's shape (ADR-0342): the columns a grid view's spec shows,
/// over a Snapshot, with no row type of the Consumer's. A row is a position in the Snapshot
/// (<see cref="ShapedRow"/>), and the sort and the filter are executed by
/// <see cref="GridSource.From{TRow}(IReadOnlyList{TRow})"/>, with its semantics. Hand
/// <see cref="Columns"/>, <see cref="Source"/> and <see cref="PinnedColumnCount"/> to an
/// <c>ExGrid</c> of <c>TRow="ShapedRow"</c>.
/// <para>Each column's text comes from its format code: the one the spec writes, or the kind's
/// default — an integer <c>#,##0</c>, a date <c>yyyy-mm-dd</c>, or <c>yyyy-mm-dd hh:mm:ss</c> when
/// the Snapshot's column holds a time of day, so a time is never hidden — and text and booleans as
/// they are.</para>
/// <para>Where the spec gathers its rows into groups or totals them (ADR-0801), the source shows a row for each group and a
/// last one for the total, each a <see cref="ShapedRow"/> of another <see cref="ShapedRow.Kind"/>. Hand the grid
/// <see cref="KindOf"/> and <see cref="PinnedTrailingRowCount"/> as well, and with groups <see cref="RowToggleColumn"/>,
/// <see cref="RowToggleLabel"/> and the <see cref="RowGroups{TRow}.IsOpen"/> and <see cref="RowGroups{TRow}.SetOpen"/> of the
/// source's <see cref="InMemoryGridSource{TRow}.Groups"/>.</para>
/// </summary>
public sealed class ShapedGrid
{
    /// <summary>The format an integer column shows in when the spec writes none.</summary>
    public const string IntegerFormat = "#,##0";

    /// <summary>The format a date column shows in when the spec writes none.</summary>
    public const string DateFormat = "yyyy-mm-dd";

    /// <summary>The format a date column holding a time of day shows in when the spec writes none.</summary>
    public const string DateTimeFormat = "yyyy-mm-dd hh:mm:ss";

    // The columns as the spec shows them, but for the total's word, which stands where the columns shown put it.
    private readonly IReadOnlyList<GridColumn<ShapedRow>> _declared;
    private readonly CultureInfo _culture;

    private ShapedGrid(
        Snapshot snapshot, GridViewSpecReading spec, IReadOnlyList<GridColumn<ShapedRow>> declared, ShapedRow[] rows, InMemoryGridSource<ShapedRow> source, CultureInfo culture)
    {
        _declared = declared;
        _culture = culture;
        Snapshot = snapshot;
        Rows = Array.AsReadOnly(rows);
        Spec = spec;
        Columns = Arranged(spec.ViewState.Columns);
        Source = source;
        PinnedColumnCount = spec.ViewState.PinnedColumnCount;
        PinnedTrailingRowCount = spec.GrandTotalRow ? 1 : 0;
        RowToggleColumn = spec.GroupBy.Count == 0 ? null : spec.GroupBy[0];
        RowToggleLabel = spec.GroupBy.Count == 0 ? null : row => row.Kind == RowKind.Group ? string.Join(", ", PathOf(row, _culture)) : null;
    }

    /// <summary>The Snapshot shown.</summary>
    public Snapshot Snapshot { get; }

    /// <summary>The spec it was built from.</summary>
    public GridViewSpecReading Spec { get; }

    /// <summary>The columns, in the spec's order at its widths.</summary>
    public IReadOnlyList<GridColumn<ShapedRow>> Columns { get; }

    /// <summary>Every row of the Snapshot, in its base order, each made once (<see cref="ShapedRow"/>). The rows that stand for
    /// groups and for the total are the source's, and not here.</summary>
    public IReadOnlyList<ShapedRow> Rows { get; }

    /// <summary>The source, already under the spec's sort and filter. Each row is its own Row Key, so
    /// <see cref="InMemoryGridSource{TRow}.ReplaceAll(System.Collections.Generic.IReadOnlyList{TRow})"/> with some of <see cref="Rows"/>, in their
    /// order, narrows it and keeps the sort and the filter the user has set.</summary>
    public InMemoryGridSource<ShapedRow> Source { get; }

    /// <summary>How many leading columns the spec pins.</summary>
    public int PinnedColumnCount { get; }

    /// <summary>What kind of row each is drawn as (ADR-0024): <see cref="ShapedRow.Kind"/>, one delegate to hand to the
    /// grid.</summary>
    public static Func<ShapedRow, RowKind> KindOf { get; } = row => row.Kind;

    /// <summary>How many trailing rows stay in sight at the bottom: 1, the grand total's, or 0 without one (ADR-0801).</summary>
    public int PinnedTrailingRowCount { get; }

    /// <summary>The column whose cells open and close the groups, the outermost grouped by; null without groups
    /// (ADR-0801).</summary>
    public string? RowToggleColumn { get; }

    /// <summary>A group's row named by its path, <c>Rates, Ann</c>, which its toggle is called by, and null for any other row
    /// (ADR-0801). One delegate for the grid's life; none without groups, since the grid takes a label beside its toggles
    /// alone.</summary>
    public Func<ShapedRow, string?>? RowToggleLabel { get; }

    /// <summary>The path of a group's row as its cells write it, the outermost first and a Blank <c>(Blank)</c> (ADR-0801).</summary>
    /// <param name="row">A group's row.</param>
    /// <param name="culture">The culture it is written in; the invariant culture by default.</param>
    /// <exception cref="ArgumentException"><paramref name="row"/> stands for no group.</exception>
    public IReadOnlyList<string> PathOf(ShapedRow row, CultureInfo? culture = null)
    {
        ArgumentNullException.ThrowIfNull(row);
        if (row.Kind != RowKind.Group)
            throw new ArgumentException("The row stands for no group.", nameof(row));
        return [.. row.Path.Select((value, level) =>
        {
            var shown = ShownBy(Spec.GroupBy[level]);
            return value is null ? MadeText.Blank.ToString() : WriterOf(shown, HasTime(Snapshot[shown.Column])) is { } write
                ? write(value, culture ?? CultureInfo.InvariantCulture)
                : DisplayText.Of(value);
        })];
    }

    /// <summary>The columns as <paramref name="shown"/> has them, a View State's: in its order at its widths, without those it
    /// leaves out. Without groups the grand total's row reads <c>Total</c> in the first of them that shows no figure
    /// (ADR-0801).</summary>
    /// <exception cref="ArgumentException"><paramref name="shown"/> names a column the spec does not show.</exception>
    public IReadOnlyList<GridColumn<ShapedRow>> Arranged(IReadOnlyList<ColumnViewState> shown)
    {
        ArgumentNullException.ThrowIfNull(shown);
        var columns = ArrangedOf(_declared, shown);
        if (!Spec.GrandTotalRow)
            return columns;
        var at = Array.FindIndex(columns, column => Spec.GroupBy.Count > 0 ? column.Name == Spec.GroupBy[0] : ShownBy(column.Name).Aggregation is null);
        if (at >= 0)
        {
            var value = columns[at].Value;
            columns[at] = With(columns[at], row => row.Kind == RowKind.Total ? MadeText.Total : value(row), columns[at].Width);
        }
        return columns;
    }

    internal static GridColumn<ShapedRow>[] ArrangedOf(IReadOnlyList<GridColumn<ShapedRow>> declared, IReadOnlyList<ColumnViewState> shown) =>
        [.. shown.Select(state =>
        {
            var column = declared.FirstOrDefault(one => one.Name == state.Column)
                ?? throw new ArgumentException($"The grid shows no column '{state.Column}'.", nameof(shown));
            return state.Width == column.Width.Width ? column
                : With(column, column.Value, new ColumnWidthSpec(state.Width, column.Width.MinWidthPx, column.Width.MaxWidthPx));
        })];

    // A shaped column with another value or another width, and all else it was built with (Column, below).
    private static GridColumn<ShapedRow> With(GridColumn<ShapedRow> column, Func<ShapedRow, object?> value, ColumnWidthSpec width) =>
        new(column.Name, column.Type, value, header: column.Header, width: width, format: column.Format, tone: column.Tone,
            dateType: column.Type == ColumnType.Date ? column.DateType : null);

    private ShapedColumn ShownBy(string name) => Spec.Columns.First(column => column.Column == name);

    /// <summary>
    /// The grid <paramref name="spec"/> describes, over <paramref name="snapshot"/>, its text written
    /// in <paramref name="culture"/> (the invariant culture by default, as a column's default text is,
    /// so the same value reads the same on every host).
    /// </summary>
    /// <exception cref="BoardRefusedException">The Snapshot lacks a column the spec shows, or holds it
    /// of another kind.</exception>
    public static ShapedGrid Of(Snapshot snapshot, GridViewSpecReading spec, CultureInfo? culture = null)
    {
        ArgumentNullException.ThrowIfNull(snapshot);
        ArgumentNullException.ThrowIfNull(spec);
        culture ??= CultureInfo.InvariantCulture;
        var widths = spec.ViewState.Columns.ToDictionary(c => c.Column, c => c.Width, StringComparer.Ordinal);
        var columns = new GridColumn<ShapedRow>[spec.Columns.Count];
        for (var i = 0; i < columns.Length; i++)
        {
            var shown = spec.Columns[i];
            if (!snapshot.TryGetColumn(shown.Column, out var held) || held.Kind != shown.Kind)
            {
                throw new BoardRefusedException(spec.Data, held is null
                    ? $"Input '{spec.Data}' declares column '{shown.Column}', which its source does not have."
                    : $"Input '{spec.Data}', column '{shown.Column}': declared {BoardInput.NameOf(shown.Kind)}, and its source holds {BoardInput.NameOf(held.Kind)}.");
            }
            columns[i] = Column(spec, shown, HasTime(held), widths[shown.Column], culture, row => snapshot.ValueAt(row.At, held));
        }
        var rows = ShapedRow.Of(snapshot);
        var source = SourceOf(snapshot, spec, columns, rows);
        source.OnColumnsChanged([.. columns.Select(c => c.Info)]);
        source.OnSortChanged(spec.ViewState.Sorts);
        source.OnFilterChanged(spec.ViewState.Filter);
        return new ShapedGrid(snapshot, spec, columns, rows, source, culture);
    }

    private static bool HasTime(SnapshotColumn held) => held is DateColumn { HasTime: true };

    // The source over the rows: each keyed by its place in the Snapshot, one per row, so a key crosses to the Script Core as a
    // whole number (ADR-0140), and, where the spec says so, gathered into groups and totalled in a last row (ADR-0801). Every
    // figure is computed when the rows change, over the Snapshot's own values.
    private static InMemoryGridSource<ShapedRow> SourceOf(Snapshot snapshot, GridViewSpecReading spec, GridColumn<ShapedRow>[] columns, ShapedRow[] rows)
    {
        if (spec.GroupBy.Count == 0 && !spec.GrandTotalRow)
            return GridSource.From<ShapedRow>(rows, row => row.Position);
        var figured = spec.Columns.Where(shown => shown.Aggregation is not null)
            // A count is a count whatever it counts, and is written as one.
            .Select(shown => (shown.Column, shown.Computed, Aggregation: shown.Aggregation!.Value, Held: snapshot[shown.Column],
                Code: Parsed(shown, shown.Aggregation == ShapedAggregation.Count ? IntegerFormat : CodeOf(shown, hasTime: false)!)))
            .ToArray();
        IReadOnlyDictionary<string, ShapedFigure> FiguresOf(IReadOnlyList<ShapedRow> under)
        {
            var figures = new Dictionary<string, ShapedFigure>(StringComparer.Ordinal);
            foreach (var (column, computed, aggregation, held, code) in figured)
            {
                var result = aggregation == ShapedAggregation.RatioOfSums
                    ? RatioOf(computed ?? throw new InvalidOperationException($"Internal: column '{column}' has no formula."), snapshot, under)
                    : Folded(snapshot, held, aggregation, under);
                if (!result.IsEmpty)
                    figures.Add(column, new ShapedFigure(aggregation, result, code));
            }
            return figures.AsReadOnly();
        }
        Func<IReadOnlyList<ShapedRow>, IReadOnlyList<ShapedRow>>? trailing = null;
        if (spec.GrandTotalRow)
        {
            ShapedRow? total = null;
            trailing = result =>
            {
                // A group opened or closed changes no row, so the total stands as it was made.
                if (total is null || !SameRows(total.Rows, result))
                    total = ShapedRow.OfTotal(result, FiguresOf(result));
                return [total];
            };
        }
        static object KeyOf(ShapedRow row) => row.Kind == RowKind.Detail ? row.Position : row.Key;
        if (spec.GroupBy.Count == 0)
            return GridSource.From(rows, KeyOf, trailing!);
        // A group is ordered by the figures its row holds, computed once with it.
        var known = new ConditionalWeakTable<GridRowGroup<ShapedRow>, IReadOnlyDictionary<string, ShapedFigure>>();
        return GridSource.From(rows,
            new GridRowGrouping<ShapedRow>([.. spec.GroupBy.Select(name => columns.First(column => column.Name == name))], group =>
            {
                var figures = FiguresOf(group.Rows);
                known.Add(group, figures);
                return ShapedRow.OfGroup(group, figures);
            })
            {
                OpenLevels = spec.OpenLevels,
                OrderValue = (group, column) => known.TryGetValue(group, out var figures) && figures.TryGetValue(column, out var figure) && figure.Result.IsNumber
                    ? Orderable(figure.Result.Number)
                    : null,
            },
            KeyOf, trailing);
    }

    private static AggregateResult Folded(Snapshot snapshot, SnapshotColumn held, ShapedAggregation aggregation, IReadOnlyList<ShapedRow> under)
    {
        var sum = new AggregateAccumulator();
        foreach (var row in under)
            sum.Add(snapshot.ValueAt(row.At, held));
        return sum.Read(aggregation switch
        {
            ShapedAggregation.Sum => Aggregation.Sum,
            ShapedAggregation.Count => Aggregation.Count,
            ShapedAggregation.Average => Aggregation.Average,
            ShapedAggregation.Max => Aggregation.Max,
            ShapedAggregation.Min => Aggregation.Min,
            _ => throw new InvalidOperationException($"Internal: {aggregation} is folded from no values."),
        });
    }

    // A ratio's own total (ADR-0802), which is Blank, and so no figure, where its divisor sums to 0.
    private static AggregateResult RatioOf(ComputedColumn computed, Snapshot snapshot, IReadOnlyList<ShapedRow> under) =>
        computed.RatioOfSums(snapshot, under.Select(row => row.At)) switch
        {
            null => AggregateResult.Empty,
            decimal exact => AggregateResult.Of(exact),
            double number => AggregateResult.Of(number),
            var other => throw new InvalidOperationException($"Internal: a ratio of sums came to a {other.GetType().Name}."),
        };

    // One past the numbers a grid's engine compares stands at their end, and one it would read as 0 at 0, rather than be
    // refused as a value of the data is.
    private static double Orderable(double number) => Math.Abs(number) < 1e-27 ? 0 : Math.Clamp(number, -7.9e28, 7.9e28);

    private static bool SameRows(IReadOnlyList<ShapedRow> a, IReadOnlyList<ShapedRow> b)
    {
        if (a.Count != b.Count)
            return false;
        for (var i = 0; i < a.Count; i++)
        {
            if (!ReferenceEquals(a[i], b[i]))
                return false;
        }
        return true;
    }

    /// <summary>
    /// The grid <paramref name="spec"/> describes, its rows fetched a page at a time from a source held
    /// where the data lives (ADR-0343): each fetch is handed the grid's query, its range, sort and filter
    /// (ADR-0025), and answered with the rows as a Snapshot. Each page is checked as a whole Snapshot is,
    /// and one lacking a column the spec shows, or holding it of another kind, fails that fetch. A date
    /// column the spec writes no format for shows its time (<see cref="DateTimeFormat"/>): a shape does not
    /// say whether a page will hold one.
    /// </summary>
    /// <param name="spec">The grid view's spec, read against the input's declared shape.</param>
    /// <param name="fetch">Answers a query with a page of rows. Called again, with the same query, when
    /// the source is told its data moved on (<see cref="FetchingGridSource{TRow}.NotifyChanged()"/>).</param>
    /// <param name="culture">The culture the text is written in; the invariant culture by default.</param>
    /// <param name="readAheadRows">How many rows past the Window each fetch asks for.</param>
    /// <exception cref="BoardRefusedException">A format code the spec writes cannot be read, or it groups its rows or totals
    /// them, which pages of them cannot answer (ADR-0801).</exception>
    public static FetchedShapedGrid Fetch(GridViewSpecReading spec, Func<GridQuery, CancellationToken, ValueTask<ShapedPage>> fetch,
        CultureInfo? culture = null, int readAheadRows = 60)
    {
        ArgumentNullException.ThrowIfNull(spec);
        ArgumentNullException.ThrowIfNull(fetch);
        GridViewSpec.CheckUngathered(spec);
        culture ??= CultureInfo.InvariantCulture;
        var widths = spec.ViewState.Columns.ToDictionary(c => c.Column, c => c.Width, StringComparer.Ordinal);
        var columns = new GridColumn<ShapedRow>[spec.Columns.Count];
        for (var i = 0; i < columns.Length; i++)
        {
            var shown = spec.Columns[i];
            var name = shown.Column;
            // A page's column found once per page, not once per cell: the rows of one page share it.
            (Snapshot Page, SnapshotColumn Column)? last = null;
            columns[i] = Column(spec, shown, hasTime: true, widths[name], culture, row =>
            {
                var held = last is { } known && ReferenceEquals(known.Page, row.Page) ? known.Column : row.Page[name];
                last = (row.Page, held);
                return row.Page.ValueAt(row.At, held);
            });
        }
        var source = GridSource.Fetch<ShapedRow>(async (query, cancellation) =>
        {
            var page = await fetch(query, cancellation).ConfigureAwait(false);
            Check(page.Rows, spec);
            return new GridPage<ShapedRow>(ShapedRow.Of(page.Rows, page.Start), page.Start, page.TotalCount);
        }, readAheadRows);
        // The query first, so the first page is fetched under it, never once without it and again.
        source.OnSortChanged(spec.ViewState.Sorts);
        source.OnFilterChanged(spec.ViewState.Filter);
        source.OnColumnsChanged([.. columns.Select(c => c.Info)]);
        return new FetchedShapedGrid(spec, columns, source);
    }

    private static void Check(Snapshot page, GridViewSpecReading spec)
    {
        foreach (var shown in spec.Columns)
        {
            if (!page.TryGetColumn(shown.Column, out var held) || held.Kind != shown.Kind)
            {
                throw new BoardRefusedException(spec.Data, held is null
                    ? $"Input '{spec.Data}' declares column '{shown.Column}', which a page its source answered does not have."
                    : $"Input '{spec.Data}', column '{shown.Column}': declared {BoardInput.NameOf(shown.Kind)}, and a page its source answered holds {BoardInput.NameOf(held.Kind)}.");
            }
        }
    }

    // The format code a number's or a date's column writes its values through: its own, or its kind's; null for text and a
    // boolean, which show as they are.
    private static string? CodeOf(ShapedColumn shown, bool hasTime) => shown.Format ?? shown.Kind switch
    {
        SnapshotKind.Integer => IntegerFormat,
        SnapshotKind.Date => hasTime ? DateTimeFormat : DateFormat,
        _ => null,
    };

    private static FormatCode Parsed(ShapedColumn shown, string code) => FormatCode.TryParse(code, out var parsed, out var reason)
        ? parsed
        : throw new BoardRefusedException(shown.Column, $"Column '{shown.Column}': the format code \"{code}\" {reason}.");

    // How a value of the column is written, in the culture it is given; null where it shows as it is.
    private static Func<object, CultureInfo, string>? WriterOf(ShapedColumn shown, bool hasTime) => CodeOf(shown, hasTime) is { } code
        ? Parsed(shown, code).Format
        : null;

    private static GridColumn<ShapedRow> Column(
        GridViewSpecReading spec, ShapedColumn shown, bool hasTime, ColumnWidth width, CultureInfo culture, Func<ShapedRow, object?> value)
    {
        var write = WriterOf(shown, hasTime);
        // A column of text counted writes the count alone.
        Func<object, string>? format = write is null && shown.Aggregation is null ? null : held => held switch
        {
            ShapedFigure figure => figure.Text(culture),
            MadeText text => text.ToString(),
            _ => write is null ? DisplayText.Of(held) : write(held, culture),
        };
        var type = shown.Kind switch
        {
            SnapshotKind.Text => ColumnType.Text,
            SnapshotKind.Date => ColumnType.Date,
            SnapshotKind.Boolean => ColumnType.Boolean,
            _ => ColumnType.Number,
        };
        // A row that stands for others has no value of the column's kind: its path in the columns grouped by, and its figures
        // (ADR-0801).
        var level = spec.GroupBy.ToList().IndexOf(shown.Column);
        object? Held(ShapedRow row) => row.Kind switch
        {
            RowKind.Detail => value(row),
            RowKind.Group when level >= 0 && level <= row.Level => row.Path[level] ?? MadeText.Blank,
            _ => row.Figures.GetValueOrDefault(shown.Column),
        };
        return new GridColumn<ShapedRow>(
            shown.Column, type, Held, header: HeaderOf(shown),
            width: new ColumnWidthSpec(width), format: format, tone: Toned(shown.Tone),
            dateType: type == ColumnType.Date ? DateType.DateTime : null);
    }

    // The header a column is drawn under: what its figures are is said beside it, unless they are sums (ADR-0801).
    private static string HeaderOf(ShapedColumn shown) => shown.Aggregation switch
    {
        null or ShapedAggregation.Sum or ShapedAggregation.RatioOfSums => shown.Header,
        ShapedAggregation.Count => $"{shown.Header} (count)",
        ShapedAggregation.Average => $"{shown.Header} (average)",
        ShapedAggregation.Max => $"{shown.Header} (max)",
        ShapedAggregation.Min => $"{shown.Header} (min)",
        var other => throw new InvalidOperationException($"Internal: a grid shows no {other}."),
    };

    // A number column's tone rule (ADR-0721): none where the spec writes no tone. A NaN has no sign and is toned none;
    // a Blank is never offered to the rule (ADR-0006). A figure is toned as its column's values are, but a count, which has
    // no sign to read (ADR-0801).
    private static Func<object, CellTone>? Toned(ShapedTone? tone) => tone switch
    {
        null => null,
        { } written => value =>
        {
            var sign = value switch
            {
                decimal number => Math.Sign(number),
                long number => Math.Sign(number),
                double number => double.IsNaN(number) ? 0 : Math.Sign(number),
                ShapedFigure { Aggregation: ShapedAggregation.Count } or MadeText => 0,
                ShapedFigure figure => figure.Result.IsNumber ? Math.Sign(figure.Result.Number) : 0,
                _ => throw new InvalidOperationException($"A number column tones the numbers it reads, and was handed a {value.GetType().Name}."),
            };
            return sign < 0 ? CellTone.Negative : sign > 0 && written == ShapedTone.Sign ? CellTone.Positive : CellTone.None;
        },
    };
}

/// <summary>What a cell of a made row says where the column's own kind has no value for it: <c>Total</c>, or a group's Blank
/// (ADR-0801). A type of its own, so that a column's format passes it by, whose text the grid reads.</summary>
internal sealed class MadeText
{
    private readonly string _text;

    private MadeText(string text) => _text = text;

    internal static MadeText Total { get; } = new("Total");

    internal static MadeText Blank { get; } = new("(Blank)");

    public override string ToString() => _text;
}

/// <summary>
/// A figure of a group or of the grand total, as its cell holds it (ADR-0801): the Aggregation's answer, exact where its
/// column's values are, written by its column's format. A cell holds it in place of a number, so that a count is told from an
/// amount; the grid reads the text a copy carries through <see cref="ToString"/>.
/// </summary>
public sealed class ShapedFigure
{
    private readonly FormatCode _code;

    internal ShapedFigure(ShapedAggregation aggregation, AggregateResult result, FormatCode code)
    {
        Aggregation = aggregation;
        Result = result;
        _code = code;
    }

    /// <summary>What the figure is.</summary>
    public ShapedAggregation Aggregation { get; }

    /// <summary>The Aggregation's answer, a number or an error, and never empty: a group every value of which is a Blank has no
    /// figure.</summary>
    public AggregateResult Result { get; }

    /// <summary>The figure as its cell shows it, written in <paramref name="culture"/>, the invariant culture by default.</summary>
    public string Text(CultureInfo? culture = null) => ErrorText ?? _code.Format(Result.Exact is { } exact ? exact : Result.Number, culture ?? CultureInfo.InvariantCulture);

    /// <summary>The figure's own text, which a copy carries as its raw value: every digit of an exact one.</summary>
    public override string ToString() => ErrorText ?? (Result.Exact is { } exact ? exact.ToString(CultureInfo.InvariantCulture) : Result.Number.ToString("R", CultureInfo.InvariantCulture));

    private string? ErrorText => Result.Error switch
    {
        AggregateError.None => null,
        AggregateError.DivideByZero => "#DIV/0!",
        AggregateError.NotANumber => "#NUM!",
        var error => throw new InvalidOperationException($"Internal: a Snapshot holds no error, and a figure of its values is {error}."),
    };
}

/// <summary>
/// A row of a grid built from a source's shape (ADR-0342): where it stands in the Snapshot, and
/// nothing else. One is made per row when the grid is built and kept, so a row keeps its reference
/// and its render is skipped while it does not change (ADR-0003).
/// <para>In a grid that gathers its rows or totals them (ADR-0801) some stand for others: a group's and the grand total's.
/// Such a row is none of the Snapshot's, so <see cref="Page"/>, <see cref="At"/> and <see cref="Position"/> refuse it: read
/// <see cref="Kind"/> first, and its <see cref="Rows"/>.</para>
/// </summary>
public sealed class ShapedRow
{
    private static readonly IReadOnlyDictionary<string, ShapedFigure> NoFigures = new Dictionary<string, ShapedFigure>().AsReadOnly();

    private readonly Snapshot? _page;
    private readonly SnapshotRow _at;
    private readonly int _position;

    private ShapedRow(Snapshot page, SnapshotRow at, int position)
    {
        _page = page;
        _at = at;
        _position = position;
    }

    private ShapedRow(RowKind kind, IReadOnlyList<ShapedRow> rows, IReadOnlyDictionary<string, ShapedFigure> figures, string key)
    {
        Kind = kind;
        Rows = rows;
        Figures = figures;
        Key = key;
    }

    /// <summary>What kind of row it is: one of the data (<see cref="RowKind.Detail"/>), a group's, or the grand total's.</summary>
    public RowKind Kind { get; }

    /// <summary>The Snapshot the row is stored in: the grid's whole Snapshot, or, in a grid whose rows
    /// are fetched (<see cref="ShapedGrid.Fetch"/>), the page it came back in.</summary>
    /// <exception cref="InvalidOperationException">The row stands for others.</exception>
    public Snapshot Page => _page ?? throw StandsForOthers();

    /// <summary>Where the row is stored in <see cref="Page"/>.</summary>
    /// <exception cref="InvalidOperationException">The row stands for others.</exception>
    public SnapshotRow At => _page is null ? throw StandsForOthers() : _at;

    /// <summary>The row's position, from 0: in the Snapshot's base order, or, in a grid whose rows are
    /// fetched, in the order of the query it was fetched for.</summary>
    /// <exception cref="InvalidOperationException">The row stands for others.</exception>
    public int Position => _page is null ? throw StandsForOthers() : _position;

    /// <summary>The rows of the data a group's row or the grand total's stands for, shown or not; empty for a row of the data,
    /// which stands for itself alone.</summary>
    public IReadOnlyList<ShapedRow> Rows { get; } = [];

    /// <summary>The figures of a group's row or the grand total's, by the column each stands in; none for a column in which
    /// every one of its rows is Blank, nor for a row of the data.</summary>
    public IReadOnlyDictionary<string, ShapedFigure> Figures { get; } = NoFigures;

    /// <summary>How deep a group's row stands: 0 for the outermost column grouped by, and for any other row.</summary>
    public int Level => Math.Max(Path.Count - 1, 0);

    /// <summary>A group's values in the columns grouped by, down to its own, as the grid's columns read them; null for a Blank.
    /// Empty for any other row.</summary>
    public IReadOnlyList<object?> Path { get; private init; } = [];

    /// <summary>Whether the rows of a group's row are shown under it; false for any other row.</summary>
    public bool IsOpen { get; private init; }

    // The Row Key of a row that stands for others: a group's is its path, which no other text can spell.
    internal string Key { get; } = "";

    internal static ShapedRow OfGroup(GridRowGroup<ShapedRow> group, IReadOnlyDictionary<string, ShapedFigure> figures) =>
        new(RowKind.Group, group.Rows, figures, $"g{string.Concat(group.Path.Select(value =>
        {
            var text = value is null ? null : value is DateTime date ? date.Ticks.ToString(CultureInfo.InvariantCulture) : Convert.ToString(value, CultureInfo.InvariantCulture);
            return text is null ? "/" : string.Create(CultureInfo.InvariantCulture, $"/{text.Length}:{text}");
        }))}") { Path = group.Path, IsOpen = group.IsOpen };

    internal static ShapedRow OfTotal(IReadOnlyList<ShapedRow> rows, IReadOnlyDictionary<string, ShapedFigure> figures) => new(RowKind.Total, rows, figures, "total");

    private static InvalidOperationException StandsForOthers() =>
        new("The row stands for a group, or for the grand total, and is none of the Snapshot's: read its Kind, and its Rows (ADR-0801).");

    internal static ShapedRow[] Of(Snapshot snapshot, int start = 0)
    {
        var rows = new ShapedRow[snapshot.RowCount];
        var all = snapshot.Rows;
        for (var i = 0; i < rows.Length; i++)
            rows[i] = new ShapedRow(snapshot, all[i], start + i);
        return rows;
    }
}

/// <summary>
/// A grid built from a source's shape whose rows are fetched a page at a time (ADR-0343): made by
/// <see cref="ShapedGrid.Fetch"/>. Hand <see cref="Columns"/>, <see cref="Source"/> and
/// <see cref="PinnedColumnCount"/> to an <c>ExGrid</c> of <c>TRow="ShapedRow"</c>.
/// </summary>
public sealed class FetchedShapedGrid
{
    internal FetchedShapedGrid(GridViewSpecReading spec, IReadOnlyList<GridColumn<ShapedRow>> columns, FetchingGridSource<ShapedRow> source)
    {
        Spec = spec;
        Columns = columns;
        Source = source;
        PinnedColumnCount = spec.ViewState.PinnedColumnCount;
    }

    /// <summary>The spec it was built from.</summary>
    public GridViewSpecReading Spec { get; }

    /// <summary>The columns, in the spec's order at its widths.</summary>
    public IReadOnlyList<GridColumn<ShapedRow>> Columns { get; }

    /// <summary>The source, already under the spec's sort and filter, which fetches each page.</summary>
    public FetchingGridSource<ShapedRow> Source { get; }

    /// <summary>How many leading columns the spec pins.</summary>
    public int PinnedColumnCount { get; }

    /// <summary>The columns as <paramref name="shown"/> has them, a View State's: in its order at its widths, without those it
    /// leaves out.</summary>
    /// <exception cref="ArgumentException"><paramref name="shown"/> names a column the spec does not show.</exception>
    public IReadOnlyList<GridColumn<ShapedRow>> Arranged(IReadOnlyList<ColumnViewState> shown)
    {
        ArgumentNullException.ThrowIfNull(shown);
        return ShapedGrid.ArrangedOf(Columns, shown);
    }
}

/// <summary>
/// One answer of a source held where the data lives to a fetched grid's query (ADR-0343): the rows as
/// a Snapshot, the position the first holds in the query's order, and how many rows the whole filtered
/// result holds. Refused, as a <see cref="GridPage{TRow}"/> is, when the rows run past that count.
/// </summary>
public sealed record ShapedPage
{
    /// <summary>An answer of <paramref name="rows"/> starting at <paramref name="start"/> of a result
    /// <paramref name="totalCount"/> rows long.</summary>
    public ShapedPage(Snapshot rows, int start, int totalCount)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentOutOfRangeException.ThrowIfNegative(start);
        ArgumentOutOfRangeException.ThrowIfNegative(totalCount);
        if (start + rows.RowCount > totalCount)
            throw new ArgumentOutOfRangeException(nameof(rows), rows.RowCount, $"A page of {rows.RowCount} rows at {start} runs past a TotalCount of {totalCount}.");
        Rows = rows;
        Start = start;
        TotalCount = totalCount;
    }

    /// <summary>The rows, in the query's order; their <see cref="Snapshot.Version"/> is the version of
    /// the data they were read from.</summary>
    public Snapshot Rows { get; }

    /// <summary>The position of the first row in the query's order.</summary>
    public int Start { get; }

    /// <summary>How many rows the whole filtered result holds.</summary>
    public int TotalCount { get; }
}
