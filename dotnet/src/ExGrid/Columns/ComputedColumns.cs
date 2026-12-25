using System.Globalization;
using System.Text.Json.Serialization;
using ExGrid.Columns;
using ExGrid.Data;

namespace ExGrid;

/// <summary>
/// A Computed Column of a grid as it was defined (ADR-0894): plain JSON, the Script Core's own members, which the Consumer
/// holds and may store.
/// </summary>
/// <param name="Name">The column's name, unique among the grid's columns.</param>
/// <param name="Header">The header's text.</param>
/// <param name="Formula">The formula, beginning with <c>=</c>: <c>+ - * /</c>, a sign, parentheses, plain numbers, and
/// <c>[@name]</c> for the row's value in the column of that name, a Number column or another Computed Column.</param>
/// <param name="Format">An Excel number format code, such as <c>#,##0.00</c>; the number as it is where null.</param>
/// <param name="After">The name of the column it stands right after; at the end where null, or where there is no such column.</param>
public sealed record ComputedColumnDefinition(
    [property: JsonPropertyName("name")] string Name,
    [property: JsonPropertyName("header")] string Header,
    [property: JsonPropertyName("formula")] string Formula,
    [property: JsonPropertyName("format"), JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Format = null,
    [property: JsonPropertyName("after"), JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? After = null);

/// <summary>What a user asked of a grid's Computed Columns (ADR-0894), for <see cref="ComputedColumns.After"/> to apply:
/// a <see cref="ComputedColumnAdded"/>, a <see cref="ComputedColumnEdited"/> or a <see cref="ComputedColumnRemoved"/>.</summary>
public abstract record ComputedColumnChange
{
    private protected ComputedColumnChange()
    {
    }
}

/// <summary>A column to add after the column <paramref name="After"/>. Its name is the holder's to give.</summary>
/// <param name="Header">The header's text.</param>
/// <param name="Formula">The formula, its columns by their names.</param>
/// <param name="Format">The number format code, or null.</param>
/// <param name="After">The column whose menu it was asked for from.</param>
public sealed record ComputedColumnAdded(string Header, string Formula, string? Format, string After) : ComputedColumnChange;

/// <summary>The column <paramref name="Name"/>, as it is to be from now on, where it stands.</summary>
/// <param name="Name">The column's name.</param>
/// <param name="Header">The header's text.</param>
/// <param name="Formula">The formula, its columns by their names.</param>
/// <param name="Format">The number format code, or null.</param>
public sealed record ComputedColumnEdited(string Name, string Header, string Formula, string? Format) : ComputedColumnChange;

/// <summary>The column <paramref name="Name"/>, to take away.</summary>
/// <param name="Name">The column's name.</param>
public sealed record ComputedColumnRemoved(string Name) : ComputedColumnChange;

/// <summary>A definition the columns were made without, and why.</summary>
/// <param name="Definition">The definition.</param>
/// <param name="Reason">Why, in a sentence that begins with <c>it</c>: <c>it reads column 'cost', which is not there</c>.</param>
public sealed record ComputedColumnRefusal(ComputedColumnDefinition Definition, string Reason);

/// <summary>A grid's columns with its Computed Columns among them.</summary>
/// <param name="Columns">The columns, for the grid and for its source alike.</param>
/// <param name="Refused">The definitions left out, which the Consumer shows or drops: a page still opens with them.</param>
/// <typeparam name="TRow">The row's type.</typeparam>
public sealed record ColumnsWithComputed<TRow>(IReadOnlyList<GridColumn<TRow>> Columns, IReadOnlyList<ComputedColumnRefusal> Refused);

/// <summary>
/// A grid's Computed Columns (ADR-0894): columns a user adds by a formula over the row. The grid reports what was asked
/// (<c>OnComputedColumnChanged</c>) and the Consumer holds the definitions; these apply a change to them, and put them among
/// the grid's columns.
/// </summary>
public static class ComputedColumns
{
    private const string Prefix = "computed-";

    /// <summary><paramref name="definitions"/> after <paramref name="change"/>: a column added gets the first name
    /// <c>computed-1</c>, <c>computed-2</c> and so on past those in use.</summary>
    /// <exception cref="ArgumentException">The change names a column that is not among the definitions.</exception>
    public static IReadOnlyList<ComputedColumnDefinition> After(IReadOnlyList<ComputedColumnDefinition> definitions, ComputedColumnChange change)
    {
        ArgumentNullException.ThrowIfNull(definitions);
        ArgumentNullException.ThrowIfNull(change);
        var after = definitions.ToList();
        switch (change)
        {
            case ComputedColumnAdded added:
                var last = after.Max(definition => NumberOf(definition.Name)) ?? 0;
                after.Add(new ComputedColumnDefinition(string.Create(CultureInfo.InvariantCulture, $"{Prefix}{last + 1}"),
                    added.Header, added.Formula, added.Format, added.After));
                break;
            case ComputedColumnEdited edited:
                var at = PlaceOf(edited.Name);
                after[at] = after[at] with { Header = edited.Header, Formula = edited.Formula, Format = edited.Format };
                break;
            case ComputedColumnRemoved removed:
                after.RemoveAt(PlaceOf(removed.Name));
                break;
            default:
                throw new ArgumentException($"{change.GetType().Name} is no change to a Computed Column.", nameof(change));
        }
        return after.AsReadOnly();

        int PlaceOf(string name) => after.FindIndex(definition => definition.Name == name) is >= 0 and var found ? found
            : throw new ArgumentException($"There is no Computed Column '{name}' among the definitions (ADR-0894).", nameof(change));
    }

    /// <summary>
    /// <paramref name="columns"/> with a column for each of <paramref name="definitions"/>, after the column it names or at the
    /// end: a Number column whose value is its formula over the row, a <see cref="decimal"/> of at
    /// most fifteen significant digits unless it is whole (ADR-0894). Hold what it
    /// answers until the columns or the definitions change, as any columns are held (ADR-0003).
    /// </summary>
    /// <param name="columns">The grid's own columns.</param>
    /// <param name="definitions">The definitions; of two after one column, the later stands the nearer.</param>
    /// <param name="queryable">False over a source that fetches, whose server cannot sort or filter by a column it does not
    /// know.</param>
    /// <param name="culture">The culture a format writes in; the current one, asked as each value is written, where null.</param>
    /// <param name="width">The columns' width; Auto where null.</param>
    /// <typeparam name="TRow">The row's type.</typeparam>
    public static ColumnsWithComputed<TRow> With<TRow>(IReadOnlyList<GridColumn<TRow>> columns, IReadOnlyList<ComputedColumnDefinition> definitions,
        bool queryable = true, CultureInfo? culture = null, ColumnWidthSpec? width = null)
    {
        ArgumentNullException.ThrowIfNull(columns);
        ArgumentNullException.ThrowIfNull(definitions);
        return new Maker<TRow>(columns, definitions, queryable, culture, width).Make();
    }

    // The number of a name this class gave: a whole number of at most nine digits, without leading zeros.
    private static int? NumberOf(string name)
        => name.StartsWith(Prefix, StringComparison.Ordinal) && name.Length <= Prefix.Length + 9
            && int.TryParse(name.AsSpan(Prefix.Length), NumberStyles.None, CultureInfo.InvariantCulture, out var number)
            && name[Prefix.Length] != '0'
            ? number : null;

    private sealed class Maker<TRow>
    {
        private readonly IReadOnlyList<GridColumn<TRow>> columns;
        private readonly bool queryable;
        private readonly CultureInfo? culture;
        private readonly ColumnWidthSpec? width;
        private readonly Dictionary<string, GridColumn<TRow>> declared;
        private readonly Dictionary<string, ComputedColumnDefinition> byName = new(StringComparer.Ordinal);
        private readonly List<string> order = [];
        private readonly List<ComputedColumnRefusal> refused = [];

        // Each is made after those it reads, whatever their order: one that is being made and read is a circle.
        private readonly Dictionary<string, Made> made = new(StringComparer.Ordinal);

        internal Maker(IReadOnlyList<GridColumn<TRow>> columns, IReadOnlyList<ComputedColumnDefinition> definitions, bool queryable,
            CultureInfo? culture, ColumnWidthSpec? width)
        {
            this.columns = columns;
            this.queryable = queryable;
            this.culture = culture;
            this.width = width;
            declared = columns.ToDictionary(column => column.Name, StringComparer.Ordinal);
            foreach (var definition in definitions)
            {
                if (declared.ContainsKey(definition.Name) || !byName.TryAdd(definition.Name, definition))
                    refused.Add(new ComputedColumnRefusal(definition, $"it is named '{definition.Name}', as another column is"));
                else
                    order.Add(definition.Name);
            }
        }

        internal ColumnsWithComputed<TRow> Make()
        {
            foreach (var name in order)
            {
                if (!made.ContainsKey(name))
                    MakeOne(byName[name]);
            }

            // Each stands right after the column it names, so of two after one column the later is the nearer, as a column
            // inserted is. One whose own is yet to be placed waits for it; where every one left waits, on columns not there or
            // on each other, the first goes at the end.
            var placed = columns.ToList();
            var left = order.Where(name => made[name].Column is not null).ToList();
            while (left.Count > 0)
            {
                var next = left.FindIndex(name => byName[name].After is { } anchor && placed.Exists(column => column.Name == anchor));
                var one = left[Math.Max(next, 0)];
                left.Remove(one);
                placed.Insert(next < 0 ? placed.Count : placed.FindIndex(column => column.Name == byName[one].After) + 1, made[one].Column!);
            }
            return new ColumnsWithComputed<TRow>(placed.AsReadOnly(), refused.AsReadOnly());
        }

        private void MakeOne(ComputedColumnDefinition definition)
        {
            made[definition.Name] = Made.Begun;
            var circle = false;
            string? without = null;
            var read = RowFormula.TryRead(definition.Formula, name =>
            {
                if (!byName.TryGetValue(name, out var other))
                {
                    return !declared.TryGetValue(name, out var column) ? RowFormulaColumn.None
                        : column.Type == ColumnType.Number ? RowFormulaColumn.Number : RowFormulaColumn.Other;
                }
                if (!made.ContainsKey(name))
                    MakeOne(other);
                var reads = made[name];
                circle |= reads == Made.Begun;
                if (reads == Made.Refused)
                    without ??= name;
                return RowFormulaColumn.Number;
            }, out var formula, out var reason);
            if (circle)
                reason = "it reads itself, or a column that reads it";
            else if (without is not null)
                reason = $"it reads column '{without}', which is left out";
            FormatCode? format = null;
            if (reason is null && definition.Format is { } code)
            {
                if (!FormatCode.TryParse(code, out format, out var why))
                    reason = $"its format code {why}";
                else if (format.IsDate)
                    reason = "its format code writes dates";
            }
            if (!read || reason is not null)
            {
                made[definition.Name] = Made.Refused;
                refused.Add(new ComputedColumnRefusal(definition, reason ?? throw new InvalidOperationException("Internal: a formula was refused without a reason.")));
                return;
            }
            var operands = formula!.Reads.ToDictionary(name => name, name => made.TryGetValue(name, out var other) ? other.Computes! : ValueOf(declared[name]),
                StringComparer.Ordinal);
            decimal? Computes(TRow row) => formula.Over(name => operands[name](row));
            made[definition.Name] = new Made(Computes, new GridColumn<TRow>(definition.Name, ColumnType.Number,
                row => Computes(row) is { } value ? FifteenDigits.Of(value) : null, definition.Header, width,
                format: format is null ? null : value => format.Format(value, culture ?? CultureInfo.CurrentCulture))
            {
                IsQueryable = queryable,
                Computed = definition,
            });
        }

        // A column's value as the decimal the grid compares it as (ADR-0023); a Blank for one no decimal holds, which the
        // column itself is refused for where it is sorted or filtered by.
        private static Func<TRow, decimal?> ValueOf(GridColumn<TRow> column) => row => column.Value(row) switch
        {
            null => null,
            decimal exact => exact,
            double number => Reading(number, static value => DecimalReading.Of(value)),
            float number => Reading(number, static value => DecimalReading.Of((float)value)),
            sbyte whole => whole,
            byte whole => whole,
            short whole => whole,
            ushort whole => whole,
            int whole => whole,
            uint whole => whole,
            long whole => whole,
            ulong whole => whole,
            var other => throw new InvalidOperationException($"Column '{column.Name}' is a Number column, and a value of it is a {other.GetType().Name} (ADR-0023)."),
        };

        private static decimal? Reading(double number, Func<double, decimal> read)
        {
            if (!double.IsFinite(number))
                return null;
            try
            {
                var value = read(number);
                return value == 0m && number != 0 ? null : value;
            }
            catch (OverflowException)
            {
                // Beyond a decimal's range: a Blank, as the note above says (ADR-0894 section 2).
                return null;
            }
        }

        private sealed record Made(Func<TRow, decimal?>? Computes, GridColumn<TRow>? Column)
        {
            internal static readonly Made Begun = new(null, null);
            internal static readonly Made Refused = new(_ => null, null);
        }
    }
}
