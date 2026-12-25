using System.Text.RegularExpressions;
using ExSheet.Engine.Formulas;

namespace ExSheet.Engine;

/// <summary>A Linked Table as a Sheet knows it (CONTEXT.md, ADR-0049): its name, its columns, its key, and whether its data has arrived.</summary>
/// <param name="Name">The name Formulas use, as declared; matched without regard to case.</param>
/// <param name="Columns">The column names, in order, as declared; matched without regard to case.</param>
/// <param name="IsWaiting">
/// Whether no snapshot is held: none has arrived yet, or the last was refused because a key repeated
/// in it. Every Formula that reads the table shows <c>#GETTING_DATA</c>.
/// </param>
/// <param name="RowCount">How many rows the current snapshot holds; 0 while waiting.</param>
/// <param name="Key">
/// The key column, one of <paramref name="Columns"/> as declared there, when the key is one column;
/// <see langword="null"/> for a table declared without one (ADR-0049, 2026-09-30), and for a key of
/// several columns, which <see cref="KeyColumns"/> names. No key appears twice in a snapshot of it.
/// </param>
public sealed record LinkedTable(string Name, IReadOnlyList<string> Columns, bool IsWaiting, int RowCount, string? Key = null)
{
    /// <summary>
    /// The key's columns, as declared there: one for a key of one column, several for a key of
    /// several (ADR-0058, amended 2026-10-03), none for a table declared without a key.
    /// </summary>
    public IReadOnlyList<string> KeyColumns { get; init; } = Key is null ? [] : [Key];
}

public sealed partial class Sheet
{
    /// <summary>The Linked Tables declared, held by the Workbook so that every one of its Sheets reads them (ADR-0331).</summary>
    private Dictionary<string, TableState> LinkedStates => Workbook.LinkedStates;

    /// <summary>For each table name, declared or not, the Formula cells that name it in a structured reference.</summary>
    private readonly Dictionary<string, HashSet<CellAddress>> _tableReaders = new(StringComparer.OrdinalIgnoreCase);

    /// <summary>The Linked Tables declared on the Sheet's Workbook, which any of its Sheets reads (ADR-0331), in the order they were declared.</summary>
    internal IReadOnlyList<LinkedTable> LinkedTables =>
        [.. LinkedStates.Values.OrderBy(t => t.Order).Select(t => new LinkedTable(t.Name, t.Columns, t.Data is null, t.RowCount, t.Key.Count == 1 ? t.Key[0] : null) { KeyColumns = t.Key })];

    /// <summary>Declares a Linked Table (<see cref="Workbook.DeclareLinkedTable(string, IReadOnlyList{string}, string?)"/>), with one key column or none: what it changed on this Sheet.</summary>
    internal SheetChange DeclareLinkedTable(string name, IReadOnlyList<string> columns, string? key = null) =>
        DeclareLinkedTable(name, columns, key is null ? (IReadOnlyList<string>)[] : [key]);

    /// <summary>Declares a Linked Table (<see cref="Workbook.DeclareLinkedTable(string, IReadOnlyList{string}, IReadOnlyList{string})"/>): what it changed on this Sheet.</summary>
    internal SheetChange DeclareLinkedTable(string name, IReadOnlyList<string> columns, IReadOnlyList<string> key)
    {
        ArgumentNullException.ThrowIfNull(name);
        ArgumentNullException.ThrowIfNull(columns);
        ArgumentNullException.ThrowIfNull(key);
        if (WhyNotALinkedTable(name, columns) is { } why) throw new ArgumentException(why, IsTableName(name) ? nameof(columns) : nameof(name));
        if (Workbook.TableNamed(name) is not null) throw new ArgumentException($"'{name}' is a table of the Workbook.", nameof(name));
        if (Workbook.Held.Names.Any(n => string.Equals(n.Name, name, StringComparison.OrdinalIgnoreCase))) throw new ArgumentException($"'{name}' is a Defined Name of the Workbook.", nameof(name));
        if (WhyNotAKey(name, columns, key) is { } whyNotKey) throw new ArgumentException(whyNotKey, nameof(key));
        if (LinkedStates.TryGetValue(name, out var held))
        {
            // The same declaration again changes nothing; other columns or another key replace it (ADR-0049).
            if (held.Columns.SequenceEqual(columns, StringComparer.Ordinal) && held.Key.SequenceEqual(KeyAsDeclared(columns, key), StringComparer.Ordinal)) return SheetChange.None;
            LinkedStates.Remove(name);
            Declare(name, columns, key, held.Order);
        }
        else
        {
            Declare(name, columns, key);
        }
        // A declaration that takes effect is a change, as a snapshot is: what the Sheet's Formulas
        // read changes (ADR-0180, 2026-10-11).
        CountChange();
        return RecalculateReaders(name);
    }

    internal void Declare(string name, IReadOnlyList<string> columns, IReadOnlyList<string> key, int? order = null)
    {
        var index = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        for (var i = 0; i < columns.Count; i++) index[columns[i]] = i;
        LinkedStates[name] = new TableState(name, [.. columns], index, KeyAsDeclared(columns, key), order ?? NextOrder());
    }

    /// <summary>The key's columns as the columns spell them, so that <c>id</c> and <c>Id</c> declare the same key.</summary>
    private static string[] KeyAsDeclared(IReadOnlyList<string> columns, IReadOnlyList<string> key) =>
        [.. key.Select(k => columns.First(column => string.Equals(column, k, StringComparison.OrdinalIgnoreCase)))];

    private int NextOrder() => Tables.Count == 0 ? 0 : LinkedStates.Values.Max(t => t.Order) + 1;

    /// <summary>Why a name and columns cannot be declared as a Linked Table, or <see langword="null"/> when they can.</summary>
    internal static string? WhyNotALinkedTable(string name, IReadOnlyList<string> columns)
    {
        if (!IsTableName(name)) return $"'{name}' is not a name a Linked Table can have.";
        if (columns.Count == 0) return "A Linked Table has at least one column.";
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var column in columns)
        {
            if (string.IsNullOrEmpty(column)) return "A column name is empty.";
            if (!seen.Add(column)) return $"The column '{column}' is declared twice.";
        }
        return null;
    }

    /// <summary>Why a key cannot be declared with a table's columns, or <see langword="null"/> when it can (ADR-0049, 2026-09-30).</summary>
    internal static string? WhyNotAKey(string name, IReadOnlyList<string> columns, IReadOnlyList<string> key)
    {
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var column in key)
        {
            if (column is null || !columns.Contains(column, StringComparer.OrdinalIgnoreCase)) return $"The key '{column}' is not one of the columns of '{name}'.";
            if (!seen.Add(column)) return $"The key column '{column}' of '{name}' is named twice.";
        }
        return null;
    }

    /// <summary>The declarations, as a Sheet Document records them (ADR-0049).</summary>
    internal IReadOnlyList<SheetDocumentTable> TableDeclarations =>
        [.. LinkedStates.Values.OrderBy(t => t.Order).Select(t => new SheetDocumentTable(t.Name, t.Columns, t.Key.Count == 1 ? t.Key[0] : null) { KeyColumns = t.Key })];

    /// <summary>Takes a Linked Table's snapshot (<see cref="Workbook.PushLinkedTable"/>): what it changed on this Sheet.</summary>
    internal SheetChange PushLinkedTable(string name, IEnumerable<IReadOnlyList<Value?>> rows)
    {
        ArgumentNullException.ThrowIfNull(name);
        ArgumentNullException.ThrowIfNull(rows);
        if (!LinkedStates.TryGetValue(name, out var table)) throw new InvalidOperationException($"No Linked Table named '{name}' is declared.");
        var width = table.Columns.Count;
        var columns = new List<Value?>[width];
        for (var c = 0; c < width; c++) columns[c] = [];
        var count = 0;
        foreach (var row in rows)
        {
            if (row is null || row.Count != width) throw new ArgumentException($"Row {count} does not hold one Value for each of the {width} columns of '{table.Name}'.", nameof(rows));
            for (var c = 0; c < width; c++)
            {
                if (row[c] is { IsError: true, Error: ErrorValue.GettingData or ErrorValue.Circ } state)
                {
                    throw new ArgumentException($"{state.Error.ToText()} is not data a Linked Table can hold.", nameof(rows));
                }
                columns[c].Add(row[c]);
            }
            count++;
        }
        // A snapshot is a change, refused or taken: what the Sheet's Formulas read changes (ADR-0180).
        CountChange();
        if (table.Key.Count > 0 && FirstRepeat([.. table.Key.Select(k => (IReadOnlyList<Value?>)columns[table.ColumnIndex[k]])]) is (var first, var second))
        {
            // The table waits again, so its readers show #GETTING_DATA, which IFERROR does not
            // catch. The previous snapshot is not kept: it would show an older value (ADR-0049,
            // 2026-09-30).
            table.Data = null;
            table.RowCount = 0;
            var waiting = RecalculateReaders(table.Name);
            var parts = table.Key.Select(k => columns[table.ColumnIndex[k]]).ToList();
            throw new RepeatedKeyException(
                table.Name, table.Key, [.. parts.Select(p => p[first]!.Value)], first, [.. parts.Select(p => p[second]!.Value)], second, waiting);
        }
        // The snapshot is built whole before it replaces the old one.
        table.Data = [.. columns.Select(c => (IReadOnlyList<Value?>)c.AsReadOnly())];
        table.Refusing = [.. columns.Select(c => c.Any(v => v is { IsRefused: true }))];
        table.RowCount = count;
        return RecalculateReaders(table.Name);
    }

    /// <summary>
    /// The first two rows whose keys the lookup a Pointing Scope writes cannot tell apart, or
    /// <see langword="null"/>. A key of one column is compared as <c>XLOOKUP</c>'s exact match
    /// compares; a key of several, part by part as the <c>=</c> operator compares, which its lookup
    /// uses (ADR-0058, amended 2026-10-03), so numbers equal at Excel's fifteen digits are one. A row
    /// whose key, or any part of it, is blank or an Error Value is passed over: a blank is not a key,
    /// and an Error Value matches nothing.
    /// </summary>
    private static (int First, int Second)? FirstRepeat(IReadOnlyList<IReadOnlyList<Value?>> parts)
    {
        var several = parts.Count > 1;
        var seen = new Dictionary<string, int>(StringComparer.Ordinal);
        var rows = parts[0].Count;
        for (var row = 0; row < rows; row++)
        {
            var identity = new System.Text.StringBuilder();
            var isKey = true;
            foreach (var part in parts)
            {
                if (part[row] is not { IsError: false } key)
                {
                    isKey = false;
                    break;
                }
                var (kind, number, text) = ExactMatchIdentity(key);
                if (several && kind == ValueKind.Number) number = Arithmetic.AtFifteenDigits(number);
                identity.Append((int)kind).Append(':')
                    .Append(number.ToString("R", System.Globalization.CultureInfo.InvariantCulture)).Append(':')
                    .Append(text?.Length ?? -1).Append(':').Append(text).Append('|');
            }
            if (!isKey) continue;
            var written = identity.ToString();
            if (seen.TryGetValue(written, out var first)) return (first, row);
            seen.Add(written, row);
        }
        return null;
    }

    /// <summary>
    /// What <c>XLOOKUP</c>'s exact match (<c>SameKindEqual</c>) compares of a Value: its kind, and
    /// then its number, its text in Excel's collation (<see cref="TextOrder"/>, which does not tell
    /// case apart) or its boolean. Two Values match exactly when their identities are equal.
    /// </summary>
    private static (ValueKind Kind, double Number, string? Text) ExactMatchIdentity(Value value) => value.Kind switch
    {
        ValueKind.Text => (ValueKind.Text, 0, TextOrder.EqualityKey(value.Text)),
        ValueKind.Number => (ValueKind.Number, value.Number, null),
        _ => (ValueKind.Boolean, value.Boolean ? 1 : 0, null),
    };

    /// <summary>Recalculates every Formula that reads the table, on any Sheet of the Workbook (ADR-0331).</summary>
    private SheetChange RecalculateReaders(string name)
    {
        var readers = new HashSet<SheetCell>();
        foreach (var sheet in Workbook.Sheets)
        {
            if (sheet._tableReaders.TryGetValue(name, out var cells)) readers.UnionWith(cells.Select(c => new SheetCell(sheet, c)));
        }
        // Nothing reads the table, but a volatile Formula is recalculated whatever the change (ADR-0124).
        if (readers.Count == 0 && !Workbook.Sheets.Any(s => s.HasVolatileFormulas)) return SheetChange.None;
        return Recalculate(readers, []);
    }

    /// <summary>What a structured reference reads (ADR-0049).</summary>
    private Operand TableColumn(string name, string column)
    {
        if (!LinkedStates.TryGetValue(name, out var table)) return Operand.Of(ErrorValue.Name);
        if (table.Data is null) return Operand.Of(ErrorValue.GettingData);
        return table.ColumnIndex.TryGetValue(column, out var index) ? Operand.Of(table.Data[index]) : Operand.Of(ErrorValue.Ref);
    }

    /// <summary>
    /// Whether a Linked Table's column holds a refusal (<see cref="Value.Refusal"/>): a Value the
    /// Consumer read from a cell whose Formula ExSheet refused, and pushed. A Formula that reads the
    /// column is refused, as one that reads the cell is (ADR-0047; 2026-10-12, decided with the user: a
    /// refusal is never caught, anywhere).
    /// </summary>
    private bool ColumnHoldsRefusal(string name, string? column) =>
        column is not null && LinkedStates.TryGetValue(name, out var table) && table.Data is not null
        && table.ColumnIndex.TryGetValue(column, out var index) && table.Refusing[index];

    /// <summary>Whether a Formula's text names a Linked Table's column that holds a refusal (<see cref="ColumnHoldsRefusal"/>).</summary>
    private bool ReadsRefusingTable(Node node)
    {
        foreach (var reference in node.StructuredReferences)
        {
            if (ColumnHoldsRefusal(reference.Structured.Table, reference.Structured.ColumnAlone)) return true;
        }
        return false;
    }

    /// <summary>Whether a Formula reads a declared Linked Table whose first snapshot has not arrived.</summary>
    private bool ReadsWaitingTable(Node node)
    {
        foreach (var reference in node.StructuredReferences)
        {
            if (LinkedStates.TryGetValue(reference.Structured.Table, out var table) && table.Data is null) return true;
        }
        return false;
    }

    /// <summary>
    /// The tables a Formula reads: those its structured references name, and every bare name it holds, which
    /// is refused once a Linked Table of that name is declared (TABLE-024; 2026-10-13, decided with the user),
    /// so that the declaration recalculates it.
    /// </summary>
    private static IEnumerable<string> TablesRead(Node formula) =>
        formula.StructuredReferences.Select(r => r.Structured.Table).Concat(BareNames(formula)).Distinct(StringComparer.OrdinalIgnoreCase);

    /// <summary>The names a Formula holds that no <c>LET</c> or <c>LAMBDA</c> binds, which a Linked Table's name could be.</summary>
    private static IEnumerable<string> BareNames(Node node) => node switch
    {
        NameNode { Binding: null } name => [name.Name],
        NameNode => [],
        IntersectionNode i => BareNames(i.Left).Concat(BareNames(i.Right)),
        ParenthesesNode p => BareNames(p.Inner),
        UnaryNode u => BareNames(u.Operand),
        PercentNode p => BareNames(p.Operand),
        BinaryNode b => b.Operands.SelectMany(BareNames),
        FunctionNode f => f.Arguments.SelectMany(BareNames),
        LambdaNode l => BareNames(l.Calculation),
        InvokeNode i => i.Parts.SelectMany(BareNames),
        LetNode l => l.Bindings.SelectMany(b => BareNames(b.Value)).Concat(BareNames(l.Calculation)),
        _ => [],
    };

    private void RegisterTableReaders(CellAddress formulaCell, Node formula)
    {
        foreach (var table in TablesRead(formula))
        {
            if (!_tableReaders.TryGetValue(table, out var set)) _tableReaders[table] = set = [];
            set.Add(formulaCell);
        }
    }

    private void UnregisterTableReaders(CellAddress formulaCell, Node formula)
    {
        foreach (var table in TablesRead(formula))
        {
            if (_tableReaders.TryGetValue(table, out var set) && set.Remove(formulaCell) && set.Count == 0) _tableReaders.Remove(table);
        }
    }

    [GeneratedRegex(@"^[A-Za-z_\\][A-Za-z0-9_.]{0,254}\z", RegexOptions.CultureInvariant)]
    private static partial Regex TableNamePattern();

    [GeneratedRegex(@"^[Rr][0-9]*[Cc][0-9]*\z|^[RrCc]\z", RegexOptions.CultureInvariant)]
    private static partial Regex RowColumnPattern();

    private static bool IsTableName(string name) =>
        TableNamePattern().IsMatch(name)
        && !CellAddress.TryParse(name, out _)
        && !RowColumnPattern().IsMatch(name)
        && !name.Equals("TRUE", StringComparison.OrdinalIgnoreCase)
        && !name.Equals("FALSE", StringComparison.OrdinalIgnoreCase);

    internal sealed class TableState(string name, IReadOnlyList<string> columns, Dictionary<string, int> columnIndex, IReadOnlyList<string> key, int order)
    {
        public string Name { get; } = name;

        public IReadOnlyList<string> Columns { get; } = columns;

        public Dictionary<string, int> ColumnIndex { get; } = columnIndex;

        /// <summary>The key's columns, as <see cref="Columns"/> spells them; empty for none.</summary>
        public IReadOnlyList<string> Key { get; } = key;

        public int Order { get; } = order;

        /// <summary>The current snapshot, column by column; <see langword="null"/> until the first arrives, and after one is refused.</summary>
        public IReadOnlyList<Value?>[]? Data { get; set; }

        /// <summary>For each column of <see cref="Data"/>, whether it holds a refusal (<see cref="Value.Refusal"/>).</summary>
        public bool[] Refusing { get; set; } = [];

        public int RowCount { get; set; }
    }
}
