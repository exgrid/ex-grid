using System.Globalization;
using System.Text.Json;

namespace ExGrid.Data;

/// <summary>
/// A Board Input (ADR-0341): the name a Board gives a piece of its data, and each column's name and
/// kind, written by whoever composed the Board while they knew what the data means. A workflow binds
/// it to a source at run time; the source's shape is checked against it before any row is drawn, and
/// a mismatch is refused naming the input and the column. Kinds are never inferred from rows. Beside the
/// columns its source holds it may have others the user fills in, kept by the key that names a row (ADR-0806), and compute
/// others from them all, by a formula over the row (ADR-0802).
/// </summary>
public sealed class BoardInput
{
    private static readonly string[] DeclarationKeys = ["columns", "key", "entered", "computed"];
    private static readonly string[] ColumnKeys = ["name", "type"];
    private static readonly string[] ComputedKeys = ["name", "formula"];
    private static readonly string[] EnteredKeys = ["name", "type", "choices", "startsAs", "ask", "reads"];

    private static readonly Dictionary<string, SnapshotKind> Kinds = new(StringComparer.Ordinal)
    {
        ["text"] = SnapshotKind.Text,
        ["decimal"] = SnapshotKind.Decimal,
        ["double"] = SnapshotKind.Double,
        ["integer"] = SnapshotKind.Integer,
        ["date"] = SnapshotKind.Date,
        ["boolean"] = SnapshotKind.Boolean,
    };

    private static readonly string[] DateForms =
        ["yyyy-MM-dd", "yyyy-MM-ddTHH:mm", "yyyy-MM-ddTHH:mm:ss", "yyyy-MM-ddTHH:mm:ss.FFFFFFF"];

    private readonly ComputedColumn[] computed;

    /// <summary>An input named <paramref name="name"/> declaring <paramref name="columns"/>, in
    /// order. An empty name, no columns, a column named twice and a kind a Snapshot does not hold are
    /// refused.</summary>
    public BoardInput(string name, IEnumerable<DataShapeColumn> columns)
        : this(name, columns, [])
    {
    }

    /// <summary>An input named <paramref name="name"/> declaring <paramref name="columns"/>, in order, and
    /// computing <paramref name="computed"/> from them (ADR-0802), each a name and a formula beginning with
    /// <c>=</c>, which reads the columns and those before it. A formula that cannot be read is refused as a
    /// declaration of columns that cannot be is.</summary>
    public BoardInput(string name, IEnumerable<DataShapeColumn> columns, IEnumerable<(string Name, string Formula)> computed)
        : this(name, columns, computed, [], [])
    {
    }

    /// <summary>An input named <paramref name="name"/> declaring <paramref name="columns"/>, in order, with
    /// <paramref name="entered"/> the user fills in beside them, kept under the <paramref name="key"/> whose values together
    /// name one row (ADR-0806), and computing <paramref name="computed"/> from them all (ADR-0802). A key that names no row,
    /// choices of a column that is no text and a start from a column of another kind are refused as a declaration of columns
    /// that cannot be is.</summary>
    public BoardInput(string name, IEnumerable<DataShapeColumn> columns, IEnumerable<(string Name, string Formula)> computed,
        IEnumerable<string> key, IEnumerable<EnteredColumn> entered)
    {
        ArgumentException.ThrowIfNullOrEmpty(name);
        ArgumentNullException.ThrowIfNull(columns);
        ArgumentNullException.ThrowIfNull(computed);
        ArgumentNullException.ThrowIfNull(key);
        ArgumentNullException.ThrowIfNull(entered);
        Name = name;
        // What a source holds is computed by nothing and filled in by nobody, whatever shape the columns were taken from.
        var declared = new DataShape(columns.Select(column => column with { Computed = null, Entered = null }));
        Columns = declared.Columns;
        if (Columns.Count == 0)
            throw new ArgumentException($"Input '{name}' declares no column.", nameof(columns));
        Key = key.ToArray().AsReadOnly();
        Entered = entered.ToArray().AsReadOnly();
        EnteredColumn.Check(name, Columns, Key, Entered, (_, message) => new ArgumentException(message, nameof(entered)));
        DataShapeColumn[] read = [.. Columns, .. Entered.Select(column => new DataShapeColumn(column.Name, column.Kind) { Entered = column })];
        this.computed = ComputedColumn.Read(name, read, [.. computed], (_, _, message) => new ArgumentException(message, nameof(computed)));
        Computed = this.computed.AsReadOnly();
        Shape = this.computed.Length == 0 && Entered.Count == 0 ? declared
            : new DataShape([.. read, .. this.computed.Select(column => new DataShapeColumn(column.Name, column.Kind) { Computed = column })]);
    }

    /// <summary>The input's name, as the Board's views name it in their <c>data</c>.</summary>
    public string Name { get; }

    /// <summary>The columns declared, in order: what a source holds, and what its shape is checked
    /// against.</summary>
    public IReadOnlyList<DataShapeColumn> Columns { get; }

    /// <summary>The Computed Columns (ADR-0802), in order; empty for an input that computes none.</summary>
    public IReadOnlyList<ComputedColumn> Computed { get; }

    /// <summary>The columns whose values together name one row, by which what the user fills in is kept
    /// (ADR-0806); empty for an input with no Entered Column.</summary>
    public IReadOnlyList<string> Key { get; }

    /// <summary>The Entered Columns (ADR-0806), in order; empty for an input the user fills nothing in of.</summary>
    public IReadOnlyList<EnteredColumn> Entered { get; }

    /// <summary>Every column a view may name, as a shape: the columns declared, then the Entered Columns, then
    /// the Computed Columns.</summary>
    public DataShape Shape { get; }

    /// <summary>The JSON name of each kind, as a declaration writes it: <c>text</c>, <c>decimal</c>,
    /// <c>double</c>, <c>integer</c>, <c>date</c> and <c>boolean</c>.</summary>
    public static IReadOnlyCollection<string> KindNames => Kinds.Keys;

    /// <summary>The JSON name of <paramref name="kind"/>.</summary>
    public static string NameOf(SnapshotKind kind) =>
        Kinds.First(k => k.Value == kind).Key;

    /// <summary>
    /// Reads a declaration as a Board writes it, <c>{"columns": [{"name": "desk", "type": "text"}, …]}</c>,
    /// and beside <c>columns</c>, where the user fills any in,
    /// <c>"key": ["id"], "entered": [{"name": "decision", "type": "text"}, …]</c>, and where the input computes any,
    /// <c>"computed": [{"name": "variance", "formula": "=[@pnl]-[@budget]"}, …]</c>.
    /// A member the declaration does not have, a missing or empty name, a type that is none of
    /// <see cref="KindNames"/>, a column named twice, an empty list, a key that names no row, choices of a
    /// column that is no text, a start from a column of another kind and a formula that cannot be read are refused, naming the path.
    /// </summary>
    /// <param name="name">The input's name, the key it stands under in the Board.</param>
    /// <param name="declaration">The declaration.</param>
    /// <param name="path">Where the declaration stands, such as <c>inputs.trades</c>, for the refusal.</param>
    /// <exception cref="BoardRefusedException">The declaration cannot be read.</exception>
    public static BoardInput Read(string name, JsonElement declaration, string path)
    {
        ArgumentNullException.ThrowIfNull(name);
        ArgumentNullException.ThrowIfNull(path);
        if (name.Length == 0)
            throw new BoardRefusedException(path, "An input has an empty name.");
        if (declaration.ValueKind != JsonValueKind.Object)
            throw new BoardRefusedException(path, $"Input '{name}' is not an object.");
        foreach (var member in declaration.EnumerateObject())
        {
            if (Array.IndexOf(DeclarationKeys, member.Name) < 0)
                throw new BoardRefusedException($"{path}.{member.Name}", $"Input '{name}' has no member '{member.Name}'.");
        }
        if (!declaration.TryGetProperty("columns", out var list) || list.ValueKind != JsonValueKind.Array)
            throw new BoardRefusedException($"{path}.columns", $"Input '{name}' declares its columns as a list.");
        var columns = new List<DataShapeColumn>();
        var named = new HashSet<string>(StringComparer.Ordinal);
        var i = 0;
        foreach (var column in list.EnumerateArray())
        {
            var at = $"{path}.columns[{i++}]";
            if (column.ValueKind != JsonValueKind.Object)
                throw new BoardRefusedException(at, $"A column of input '{name}' is not an object.");
            foreach (var member in column.EnumerateObject())
            {
                if (Array.IndexOf(ColumnKeys, member.Name) < 0)
                    throw new BoardRefusedException($"{at}.{member.Name}", $"A column of input '{name}' has no member '{member.Name}'.");
            }
            if (!column.TryGetProperty("name", out var nameValue) || nameValue.ValueKind != JsonValueKind.String || nameValue.GetString() is not { Length: > 0 } columnName)
                throw new BoardRefusedException($"{at}.name", $"A column of input '{name}' has no name.");
            if (!named.Add(columnName))
                throw new BoardRefusedException($"{at}.name", $"Input '{name}' declares column '{columnName}' twice.");
            if (!column.TryGetProperty("type", out var typeValue) || typeValue.ValueKind != JsonValueKind.String
                || !Kinds.TryGetValue(typeValue.GetString()!, out var kind))
            {
                throw new BoardRefusedException($"{at}.type",
                    $"Column '{columnName}' of input '{name}' declares no type; it is one of {string.Join(", ", Kinds.Keys)}, never guessed from the data.");
            }
            columns.Add(new DataShapeColumn(columnName, kind));
        }
        if (columns.Count == 0)
            throw new BoardRefusedException($"{path}.columns", $"Input '{name}' declares no column.");
        var key = ReadKey(name, declaration, $"{path}.key");
        var entered = ReadEntered(name, declaration, $"{path}.entered");
        var computed = ReadComputed(name, declaration, $"{path}.computed");
        // Read here for a refusal that names its path, which the constructor has none of.
        EnteredColumn.Check(name, columns, key, entered, (at, message) => new BoardRefusedException($"{path}.{at}", message));
        ComputedColumn.Read(name, [.. columns, .. entered.Select(column => new DataShapeColumn(column.Name, column.Kind))], computed, (i, member, message) => new BoardRefusedException($"{path}.computed[{i}].{member}", message));
        return new BoardInput(name, columns, computed, key, entered);
    }

    private static List<string> ReadKey(string input, JsonElement declaration, string path)
    {
        var key = new List<string>();
        if (!declaration.TryGetProperty("key", out var list))
            return key;
        var said = $"Input '{input}' lists the columns that name a row, in 'key'.";
        if (list.ValueKind != JsonValueKind.Array || list.GetArrayLength() == 0)
            throw new BoardRefusedException(path, said);
        foreach (var name in list.EnumerateArray())
            key.Add(name.ValueKind == JsonValueKind.String ? name.GetString()! : throw new BoardRefusedException($"{path}[{key.Count}]", said));
        return key;
    }

    // A declaration's entered columns, each of the right form; what they say of one another is read after.
    private static List<EnteredColumn> ReadEntered(string input, JsonElement declaration, string path)
    {
        var entered = new List<EnteredColumn>();
        if (!declaration.TryGetProperty("entered", out var list))
            return entered;
        if (list.ValueKind != JsonValueKind.Array)
            throw new BoardRefusedException(path, $"Input '{input}' lists the columns the user fills in, in 'entered'.");
        foreach (var column in list.EnumerateArray())
        {
            var at = $"{path}[{entered.Count}]";
            if (column.ValueKind != JsonValueKind.Object)
                throw new BoardRefusedException(at, $"A column of input '{input}' the user fills in is not an object.");
            foreach (var member in column.EnumerateObject())
            {
                if (Array.IndexOf(EnteredKeys, member.Name) < 0)
                    throw new BoardRefusedException($"{at}.{member.Name}", $"A column of input '{input}' the user fills in has no member '{member.Name}'.");
            }
            if (!column.TryGetProperty("name", out var nameValue) || nameValue.ValueKind != JsonValueKind.String || nameValue.GetString() is not { Length: > 0 } name)
                throw new BoardRefusedException($"{at}.name", $"A column of input '{input}' the user fills in has no name.");
            if (!column.TryGetProperty("type", out var typeValue) || typeValue.ValueKind != JsonValueKind.String || !Kinds.TryGetValue(typeValue.GetString()!, out var kind))
                throw new BoardRefusedException($"{at}.type", $"Column '{name}' of input '{input}' declares no type; it is one of {string.Join(", ", Kinds.Keys)}.");
            List<string>? choices = null;
            if (column.TryGetProperty("choices", out var choicesValue))
            {
                var said = $"The choices of column '{name}' are texts, one at least.";
                if (choicesValue.ValueKind != JsonValueKind.Array)
                    throw new BoardRefusedException($"{at}.choices", said);
                choices = [.. choicesValue.EnumerateArray().Select(choice => choice.ValueKind == JsonValueKind.String ? choice.GetString()!
                    : throw new BoardRefusedException($"{at}.choices", said))];
            }
            string? startsAs = null;
            if (column.TryGetProperty("startsAs", out var startsValue))
            {
                startsAs = startsValue.ValueKind == JsonValueKind.String ? startsValue.GetString()
                    : throw new BoardRefusedException($"{at}.startsAs", $"Column '{name}' starts as a column of the input, named by a string.");
            }
            string? ask = null;
            if (column.TryGetProperty("ask", out var askValue))
            {
                ask = askValue.ValueKind == JsonValueKind.String ? askValue.GetString()
                    : throw new BoardRefusedException($"{at}.ask", $"The question of column '{name}' is a text.");
            }
            List<string>? reads = null;
            if (column.TryGetProperty("reads", out var readsValue))
            {
                var said = $"Column '{name}' lists the columns it reads, in 'reads'.";
                if (readsValue.ValueKind != JsonValueKind.Array)
                    throw new BoardRefusedException($"{at}.reads", said);
                reads = [.. readsValue.EnumerateArray().Select(read => read.ValueKind == JsonValueKind.String ? read.GetString()!
                    : throw new BoardRefusedException($"{at}.reads", said))];
            }
            entered.Add(new EnteredColumn(name, kind, choices, startsAs, ask, reads));
        }
        return entered;
    }

    // A declaration's computed columns, each of the right form; what their names and formulas say is read after.
    private static List<(string Name, string Formula)> ReadComputed(string input, JsonElement declaration, string path)
    {
        var computed = new List<(string Name, string Formula)>();
        if (!declaration.TryGetProperty("computed", out var list))
            return computed;
        if (list.ValueKind != JsonValueKind.Array)
            throw new BoardRefusedException(path, $"Input '{input}' declares its computed columns as a list.");
        foreach (var column in list.EnumerateArray())
        {
            var at = $"{path}[{computed.Count}]";
            if (column.ValueKind != JsonValueKind.Object)
                throw new BoardRefusedException(at, $"A computed column of input '{input}' is not an object.");
            foreach (var member in column.EnumerateObject())
            {
                if (Array.IndexOf(ComputedKeys, member.Name) < 0)
                    throw new BoardRefusedException($"{at}.{member.Name}",
                        $"A computed column of input '{input}' has no member '{member.Name}'{(member.Name == "type" ? "; its kind follows from its formula" : "")}.");
            }
            if (!column.TryGetProperty("name", out var nameValue) || nameValue.ValueKind != JsonValueKind.String || nameValue.GetString() is not { Length: > 0 } name)
                throw new BoardRefusedException($"{at}.name", $"A computed column of input '{input}' has no name.");
            if (!column.TryGetProperty("formula", out var formulaValue) || formulaValue.ValueKind != JsonValueKind.String)
                throw new BoardRefusedException($"{at}.formula", $"Column '{name}' is written as a formula, beginning with '='.");
            computed.Add((name, formulaValue.GetString()!));
        }
        return computed;
    }

    /// <summary>The declaration as a Board writes it, which <see cref="Read"/> reads back to the same input:
    /// <c>columns</c>, <c>key</c> and <c>entered</c> where the user fills any in, and <c>computed</c> where the input
    /// computes any, each formula as it was written.</summary>
    public string WriteDeclaration()
    {
        var buffer = new System.Buffers.ArrayBufferWriter<byte>();
        using (var json = new Utf8JsonWriter(buffer))
        {
            json.WriteStartObject();
            json.WriteStartArray("columns");
            foreach (var column in Columns)
            {
                json.WriteStartObject();
                json.WriteString("name", column.Name);
                json.WriteString("type", NameOf(column.Kind));
                json.WriteEndObject();
            }
            json.WriteEndArray();
            if (Entered.Count > 0)
            {
                json.WriteStartArray("key");
                foreach (var column in Key)
                    json.WriteStringValue(column);
                json.WriteEndArray();
                json.WriteStartArray("entered");
                foreach (var column in Entered)
                {
                    json.WriteStartObject();
                    json.WriteString("name", column.Name);
                    json.WriteString("type", NameOf(column.Kind));
                    if (column.Choices is { } choices)
                    {
                        json.WriteStartArray("choices");
                        foreach (var choice in choices)
                            json.WriteStringValue(choice);
                        json.WriteEndArray();
                    }
                    if (column.StartsAs is { } startsAs)
                        json.WriteString("startsAs", startsAs);
                    if (column.Ask is { } ask)
                    {
                        json.WriteString("ask", ask);
                        json.WriteStartArray("reads");
                        foreach (var read in column.Reads)
                            json.WriteStringValue(read);
                        json.WriteEndArray();
                    }
                    json.WriteEndObject();
                }
                json.WriteEndArray();
            }
            if (computed.Length > 0)
            {
                json.WriteStartArray("computed");
                foreach (var column in computed)
                {
                    json.WriteStartObject();
                    json.WriteString("name", column.Name);
                    json.WriteString("formula", column.Formula);
                    json.WriteEndObject();
                }
                json.WriteEndArray();
            }
            json.WriteEndObject();
        }
        return System.Text.Encoding.UTF8.GetString(buffer.WrittenSpan);
    }

    /// <summary>
    /// Checks a source's shape against the declaration: every declared column is there, of the kind
    /// declared. A column the source has and the input does not declare is no mismatch; the views
    /// cannot name it.
    /// </summary>
    /// <exception cref="BoardRefusedException">A declared column is missing, or of another kind; the
    /// message names the input and the column.</exception>
    public void Check(DataShape shape)
    {
        ArgumentNullException.ThrowIfNull(shape);
        foreach (var declared in Columns)
        {
            if (!shape.TryGetColumn(declared.Name, out var held))
                throw new BoardRefusedException(Name, $"Input '{Name}' declares column '{declared.Name}', which its source does not have.");
            if (held.Kind != declared.Kind)
            {
                throw new BoardRefusedException(Name,
                    $"Input '{Name}', column '{declared.Name}': declared {NameOf(declared.Kind)}, and its source holds {NameOf(held.Kind)}.");
            }
        }
    }

    /// <summary>
    /// Asks <paramref name="source"/> its shape, before any row, and checks it against the declaration
    /// (<see cref="Check"/>). A source that says no shape is refused: its kinds are never inferred from
    /// rows, which a first page of Blanks, or <c>1</c> beside <c>1.5</c>, would get wrong.
    /// </summary>
    /// <returns>The shape the source answered.</returns>
    /// <exception cref="BoardRefusedException">The source says no shape, or one that does not match the
    /// declaration; the message names the input and the column.</exception>
    public async ValueTask<DataShape> CheckAsync(IShapedSource source, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(source);
        var shape = await source.ShapeAsync(cancellationToken).ConfigureAwait(false)
            ?? throw new BoardRefusedException(Name, $"Input '{Name}' is bound to a source that does not say its shape, and its kinds are not guessed from its rows.");
        Check(shape);
        return shape;
    }

    /// <summary>Binds <paramref name="snapshot"/> to this input: its shape checked, and the Snapshot
    /// itself returned, unchanged.</summary>
    /// <exception cref="BoardRefusedException">Its shape does not match the declaration.</exception>
    public Snapshot Bind(Snapshot snapshot)
    {
        ArgumentNullException.ThrowIfNull(snapshot);
        Check(DataShape.Of(snapshot));
        return snapshot;
    }

    /// <summary>
    /// <paramref name="snapshot"/>, bound to this input, with the Entered Columns after its own (ADR-0806): the same rows,
    /// version and Record Key, its columns shared, and each Entered Column holding what <paramref name="values"/> gives under
    /// its name, one value for each row, in the order of <see cref="Snapshot.Rows"/> and of the types
    /// <see cref="Snapshot.ValueAt"/> answers, <see langword="null"/> for a Blank.
    /// </summary>
    /// <exception cref="BoardRefusedException">The Snapshot's shape does not match the declaration, or it already holds a
    /// column the user fills in.</exception>
    /// <exception cref="ArgumentException">A column is given no values, another number of them than there are rows, or one of
    /// another kind.</exception>
    public Snapshot WithEntered(Snapshot snapshot, IReadOnlyDictionary<string, IReadOnlyList<object?>> values)
    {
        ArgumentNullException.ThrowIfNull(values);
        Bind(snapshot);
        if (Entered.Count == 0)
            return snapshot;
        var added = new List<(string Name, SnapshotKind Kind, Storage.ColumnData[] Slices, Storage.TextStore? Store, int Texts)>();
        foreach (var column in Entered)
        {
            if (snapshot.TryGetColumn(column.Name, out _))
                throw new BoardRefusedException(Name, $"The user fills in column '{column.Name}' of input '{Name}', which its source already holds; give it a name of its own.");
            if (!values.TryGetValue(column.Name, out var given) || given.Count != snapshot.RowCount)
                throw new ArgumentException($"Column '{column.Name}' is given one value for each of the {snapshot.RowCount} rows.", nameof(values));
            var (slices, store, texts) = column.Over(snapshot, given);
            added.Add((column.Name, column.Kind, slices, store, texts));
        }
        return snapshot.With(added);
    }

    /// <summary>
    /// <paramref name="snapshot"/>, bound to this input, with the Computed Columns after its own (ADR-0802): the
    /// same rows, version and Record Key, its columns shared, and each Computed Column computed over every row. A
    /// row with no answer is a Blank, and <see cref="ComputedSnapshot.Blanks"/> counts them by why.
    /// </summary>
    /// <exception cref="BoardRefusedException">The Snapshot's shape does not match the declaration, it already
    /// holds a column the input computes, or a row's answer is wider than a decimal, which the message
    /// names.</exception>
    public ComputedSnapshot WithComputed(Snapshot snapshot)
    {
        Bind(snapshot);
        foreach (var column in computed)
        {
            if (snapshot.TryGetColumn(column.Name, out _))
                throw new BoardRefusedException(Name, $"Input '{Name}' computes column '{column.Name}', which its source already holds; declare it in columns to show the source's.");
        }
        return ComputedColumn.Compute(snapshot, computed);
    }

    /// <summary>
    /// Data that arrived as JSON, a list of objects, made a Snapshot by the declared kinds: one column
    /// per declared column, in order. A member missing or <c>null</c> is a Blank; a member the input
    /// does not declare, a Computed Column's among them, is not read. A value that does not convert is refused by input, row and
    /// column, never dropped or read as zero: a <c>decimal</c> is a JSON number or its digits as a
    /// string, read exactly; a <c>double</c> a number, or <c>"NaN"</c>, <c>"Infinity"</c> or
    /// <c>"-Infinity"</c>; an <c>integer</c> a whole number, or its digits as a string; a
    /// <c>date</c> a string <c>yyyy-MM-dd</c>, or with a time <c>yyyy-MM-ddTHH:mm[:ss[.fffffff]]</c>,
    /// and never with an offset, whose clock value would be guessed; <c>text</c> a string, and a
    /// <c>boolean</c> <c>true</c> or <c>false</c>.
    /// </summary>
    /// <param name="json">The rows, a JSON array of objects.</param>
    /// <exception cref="BoardRefusedException">The JSON is not a list of objects, or a value does
    /// not convert; the path is <c>input[row].column</c>, the row counted from 0.</exception>
    public Snapshot FromJson(string json)
    {
        ArgumentNullException.ThrowIfNull(json);
        JsonDocument document;
        try
        {
            document = JsonDocument.Parse(json, new JsonDocumentOptions { AllowDuplicateProperties = false });
        }
        catch (JsonException e)
        {
            throw new BoardRefusedException(Name, $"The data of input '{Name}' is not JSON: {e.Message}");
        }
        using (document)
            return FromJson(document.RootElement);
    }

    /// <summary><see cref="FromJson(string)"/> for rows already parsed.</summary>
    /// <exception cref="BoardRefusedException">The rows are not a list of objects, or a value does
    /// not convert.</exception>
    public Snapshot FromJson(JsonElement rows)
    {
        if (rows.ValueKind != JsonValueKind.Array)
            throw new BoardRefusedException(Name, $"The data of input '{Name}' is not a list of rows.");
        var builder = new SnapshotColumnsBuilder();
        var appenders = Columns.Select(c => Appender(builder, c)).ToArray();
        var row = 0;
        foreach (var element in rows.EnumerateArray())
        {
            if (element.ValueKind != JsonValueKind.Object)
                throw new BoardRefusedException($"{Name}[{row}]", string.Create(CultureInfo.InvariantCulture, $"Input '{Name}', row {row + 1:N0}: is not an object."));
            for (var c = 0; c < Columns.Count; c++)
            {
                var column = Columns[c];
                if (!element.TryGetProperty(column.Name, out var value) || value.ValueKind == JsonValueKind.Null)
                {
                    builder.Columns[c].AppendBlank();
                    continue;
                }
                if (!appenders[c](value))
                {
                    throw new BoardRefusedException($"{Name}[{row}].{column.Name}", string.Create(CultureInfo.InvariantCulture,
                        $"Input '{Name}', row {row + 1:N0}, column '{column.Name}': {Shown(value)} is not {Article(column.Kind)}."));
                }
            }
            row++;
        }
        return builder.Build();
    }

    private static Func<JsonElement, bool> Appender(SnapshotColumnsBuilder builder, DataShapeColumn column)
    {
        const NumberStyles Digits = NumberStyles.AllowLeadingSign | NumberStyles.AllowDecimalPoint;
        var invariant = CultureInfo.InvariantCulture;
        switch (column.Kind)
        {
            case SnapshotKind.Text:
                var text = builder.Text(column.Name);
                return v =>
                {
                    if (v.ValueKind != JsonValueKind.String)
                        return false;
                    text.Append(v.GetString());
                    return true;
                };
            case SnapshotKind.Decimal:
                var money = builder.Decimal(column.Name);
                return v =>
                {
                    decimal number = 0;
                    var converts = v.ValueKind == JsonValueKind.Number ? v.TryGetDecimal(out number)
                        : v.ValueKind == JsonValueKind.String && decimal.TryParse(v.GetString(), Digits, invariant, out number);
                    // A decimal parse rounds digits past what a decimal holds, which would hand on money that
                    // was never written: such a value is refused, never rounded (spine rule 1).
                    converts = converts && Exact(v.ValueKind == JsonValueKind.Number ? v.GetRawText() : v.GetString()!, number);
                    if (converts)
                        money.Append(number);
                    return converts;
                };
            case SnapshotKind.Double:
                var real = builder.Double(column.Name);
                return v =>
                {
                    double? number = v.ValueKind switch
                    {
                        JsonValueKind.Number when v.TryGetDouble(out var n) && double.IsFinite(n) => n,
                        JsonValueKind.String => v.GetString() switch
                        {
                            "NaN" => double.NaN,
                            "Infinity" => double.PositiveInfinity,
                            "-Infinity" => double.NegativeInfinity,
                            _ => null,
                        },
                        _ => null,
                    };
                    if (number is { } value)
                        real.Append(value);
                    return number is not null;
                };
            case SnapshotKind.Integer:
                var whole = builder.Integer(column.Name);
                return v =>
                {
                    long number = 0;
                    var converts = v.ValueKind == JsonValueKind.Number ? v.TryGetInt64(out number)
                        : v.ValueKind == JsonValueKind.String && long.TryParse(v.GetString(), NumberStyles.AllowLeadingSign, invariant, out number);
                    if (converts)
                        whole.Append(number);
                    return converts;
                };
            case SnapshotKind.Date:
                var date = builder.Date(column.Name);
                return v =>
                {
                    if (v.ValueKind != JsonValueKind.String
                        || !DateReading.TryExact(v.GetString(), DateForms, invariant, DateTimeStyles.None, out var clock))
                        return false;
                    date.Append(clock);
                    return true;
                };
            case SnapshotKind.Boolean:
                var flag = builder.Boolean(column.Name);
                return v =>
                {
                    if (v.ValueKind is not (JsonValueKind.True or JsonValueKind.False))
                        return false;
                    flag.Append(v.GetBoolean());
                    return true;
                };
            default:
                throw new InvalidOperationException($"Unknown kind {column.Kind}.");
        }
    }

    // Whether the number written as raw (a JSON number, or the digits decimal.TryParse read) is exactly parsed.
    private static bool Exact(string raw, decimal parsed)
    {
        var match = System.Text.RegularExpressions.Regex.Match(raw, @"^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$", System.Text.RegularExpressions.RegexOptions.CultureInvariant);
        if (!match.Success || !int.TryParse(match.Groups[4].Success ? match.Groups[4].Value : "0", NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out var exponent))
            return false;
        var digits = match.Groups[2].Value + match.Groups[3].Value;
        var written = System.Numerics.BigInteger.Parse(digits.Length == 0 ? "0" : digits, CultureInfo.InvariantCulture);
        if (match.Groups[1].Value == "-")
            written = -written;
        var places = match.Groups[3].Value.Length - exponent;
        var bits = decimal.GetBits(parsed);
        var held = (new System.Numerics.BigInteger((uint)bits[2]) << 64) | (new System.Numerics.BigInteger((uint)bits[1]) << 32) | (uint)bits[0];
        if (bits[3] < 0)
            held = -held;
        var scale = (bits[3] >> 16) & 0xFF;
        // Both at the larger of the two scales, compared whole. A scale far past the other's, from an exponent, can
        // only match where both are zero, and is not raised to a power to find that out.
        if (Math.Abs(places - scale) > digits.Length + 30)
            return written.IsZero && held.IsZero;
        return places > scale
            ? held * System.Numerics.BigInteger.Pow(10, places - scale) == written
            : written * System.Numerics.BigInteger.Pow(10, scale - places) == held;
    }

    private static string Shown(JsonElement value)
    {
        var raw = value.GetRawText();
        return raw.Length <= 40 ? raw : string.Concat(raw.AsSpan(0, 37), "...");
    }

    private static string Article(SnapshotKind kind) => kind switch
    {
        SnapshotKind.Integer => "an integer",
        SnapshotKind.Text => "text",
        _ => "a " + NameOf(kind),
    };
}
