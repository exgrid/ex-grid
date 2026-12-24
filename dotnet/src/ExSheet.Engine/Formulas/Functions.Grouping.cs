namespace ExSheet.Engine.Formulas;

/// <summary>The functions that group a table and total each group (the Script Core's <c>grouping.ts</c>; ADR-0846): GROUPBY and PIVOTBY.</summary>
internal static partial class FunctionLibrary
{
    /// <summary>
    /// The rows a grouping counts: of its fields (the row fields, and for <c>PIVOTBY</c> the column fields after them) and
    /// values, those under the header the filter keeps. <c>Headers</c> is <c>field_headers</c>, 0 to 3, or 1 where the first
    /// row was found to be one.
    /// </summary>
    private sealed record GroupSource(ValueArray[] Fields, ValueArray Values, int Headers, List<int> Lines);

    /// <summary>The rows that hold one label in each field.</summary>
    private sealed class Group(Value[] labels, List<int> lines)
    {
        public Value[] Labels { get; } = labels;

        public List<int> Lines { get; } = lines;
    }

    /// <summary>How deep an axis totals: 0 none, 1 a grand total, 2 one of each group of the first field too; and whether they come first.</summary>
    private readonly record struct Totals(int Depth, bool First);

    private static readonly Value EmptyLabel = Value.FromText("");

    /// <summary>An argument that is a whole number, or <see langword="null"/> where it is left out. Refused: a fraction.</summary>
    private static bool TryWhole(FunctionCall call, int index, out double? whole, out Operand failure)
    {
        whole = null;
        failure = default;
        if (!call.Has(index)) return true;
        if (!TryNumber(call, index, out var number, out failure)) return false;
        whole = number;
        if (Math.Floor(number) == number) return true;
        failure = call.Evaluator.Refuse();
        return false;
    }

    /// <summary>
    /// The first arguments and the filter. <c>#VALUE!</c>: columns of different heights, and a filter that is no column as high.
    /// Refused: headers to be made up, whose names no page gives; values of which one column looks headed and another does not;
    /// no row left; a label that is blank or an Error Value.
    /// </summary>
    private static bool TryGroupSource(FunctionCall call, int fieldCount, int valuesAt, int headersAt, int filterAt, out GroupSource source, out Operand failure)
    {
        source = null!;
        failure = default;
        var fields = new ValueArray[fieldCount];
        for (var i = 0; i < fieldCount; i++)
        {
            if (!call.Has(i))
            {
                failure = call.Evaluator.Refuse();
                return false;
            }
            if (!TryArray(call, i, out fields[i], out failure)) return false;
        }
        if (!TryArray(call, valuesAt, out var values, out failure)) return false;
        if (fields.Any(f => f.Rows != values.Rows))
        {
            failure = Operand.Of(ErrorValue.Value);
            return false;
        }
        if (!TryHeaders(call, headersAt, values, out var headers, out failure)
            || !TryLines(call, filterAt, values.Rows, headers % 2, out var lines, out failure))
            return false;
        foreach (var field in fields)
        {
            for (var c = 0; c < field.Columns; c++)
            {
                if (lines.TrueForAll(line => field[line, c] is { IsError: false })) continue;
                failure = call.Evaluator.Refuse();
                return false;
            }
        }
        source = new GroupSource(fields, values, headers, lines);
        return true;
    }

    /// <summary><c>field_headers</c>; left out, 1 where the first value is text and the second a number, as the page says, and otherwise 0.</summary>
    private static bool TryHeaders(FunctionCall call, int index, ValueArray values, out int headers, out Operand failure)
    {
        headers = 0;
        if (!TryWhole(call, index, out var given, out failure)) return false;
        if (given is 0 or 1 or 3)
        {
            headers = (int)given.Value;
            return true;
        }
        var headed = 0;
        for (var c = 0; c < values.Columns && values.Rows > 1; c++)
        {
            if (values[0, c] is { Kind: ValueKind.Text } && values[1, c] is { Kind: ValueKind.Number }) headed++;
        }
        headers = headed == 0 ? 0 : 1;
        if (given is null && (headed == 0 || headed == values.Columns)) return true;
        failure = call.Evaluator.Refuse();
        return false;
    }

    /// <summary>The rows from <paramref name="from"/> that the filter keeps, each read as <c>FILTER</c> reads it.</summary>
    private static bool TryLines(FunctionCall call, int index, int rows, int from, out List<int> lines, out Operand failure)
    {
        lines = [];
        failure = default;
        ValueArray? filter = null;
        if (call.Has(index))
        {
            if (!TryArray(call, index, out filter, out failure)) return false;
            if (filter.Columns != 1 || filter.Rows != rows)
            {
                failure = Operand.Of(ErrorValue.Value);
                return false;
            }
        }
        for (var r = from; r < rows; r++)
        {
            if (filter is null)
            {
                lines.Add(r);
                continue;
            }
            switch (filter[r, 0])
            {
                case null:
                    break;
                case { IsError: true } error:
                    failure = Operand.Of(error);
                    return false;
                case { Kind: ValueKind.Text }:
                    failure = Operand.Of(ErrorValue.Value);
                    return false;
                case { Kind: ValueKind.Boolean } flag:
                    if (flag.Boolean) lines.Add(r);
                    break;
                case { } number:
                    if (number.Number != 0) lines.Add(r);
                    break;
            }
        }
        if (lines.Count > 0) return true;
        failure = call.Evaluator.Refuse();
        return false;
    }

    /// <summary>
    /// A total depth. Two fields or more and none given are refused: Microsoft's page says it then totals each group where it
    /// can, and accounts of Excel show the grand total alone. <c>#VALUE!</c>: groups to total with one field. Refused: with three
    /// or more, or with fields that stand side by side.
    /// </summary>
    private static bool TryTotals(FunctionCall call, int index, int fields, bool beside, out Totals totals, out Operand failure)
    {
        totals = new Totals(1, false);
        if (!TryWhole(call, index, out var given, out failure)) return false;
        if (given is not { } number)
        {
            if (fields == 1 || beside) return true;
            failure = call.Evaluator.Refuse();
            return false;
        }
        var depth = Math.Abs(number);
        if (depth == 2 && fields == 1)
        {
            failure = Operand.Of(ErrorValue.Value);
            return false;
        }
        if (depth > 2 || (depth == 2 && (fields > 2 || beside)))
        {
            failure = call.Evaluator.Refuse();
            return false;
        }
        totals = new Totals((int)depth, number < 0);
        return true;
    }

    /// <summary>The columns a sort order names, from 1, negative descending; none where it is left out. Refused: a column that is not there, or named twice.</summary>
    private static bool TrySorts(FunctionCall call, int index, int columns, out List<int> sorts, out Operand failure)
    {
        sorts = [];
        failure = default;
        if (!call.Has(index)) return true;
        if (!TryArray(call, index, out var given, out failure)) return false;
        var refused = given is { Rows: > 1, Columns: > 1 };
        foreach (var value in refused ? [] : given.All())
        {
            if (value is { IsError: true } error)
            {
                failure = Operand.Of(error);
                return false;
            }
            var column = value is { Kind: ValueKind.Number } number ? number.Number : 0;
            refused = Math.Floor(column) != column || Math.Abs(column) < 1 || Math.Abs(column) > columns || sorts.Exists(s => Math.Abs(s) == Math.Abs(column));
            if (refused) break;
            sorts.Add((int)column);
        }
        if (!refused) return true;
        failure = call.Evaluator.Refuse();
        return false;
    }

    /// <summary>The groups of <paramref name="lines"/>, by every column of <paramref name="field"/>, ascending, each group's rows in the table's order. Refused: two labels that differ in their letters' case alone.</summary>
    private static bool TryGroups(FunctionCall call, ValueArray field, List<int> lines, out List<Group> groups, out Operand failure)
    {
        groups = [];
        failure = default;
        var labels = lines.ConvertAll(line => Enumerable.Range(0, field.Columns).Select(c => field[line, c]!.Value).ToArray());
        var keys = Enumerable.Range(0, field.Columns).Select(c => (labels.ConvertAll(l => (Value?)l[c]), false)).ToList();
        var settled = TryOrderLines(keys, lines.Count, out var order);
        foreach (var at in settled ? order : [])
        {
            var own = labels[at];
            if (groups is not [.., var last] || !last.Labels.Zip(own).All(pair => SameItem(pair.First, pair.Second)))
            {
                groups.Add(new Group(own, [lines[at]]));
                continue;
            }
            settled = !last.Labels.Zip(own).Any(pair => pair.First.Kind == ValueKind.Text && !string.Equals(pair.First.Text, pair.Second.Text, StringComparison.Ordinal));
            if (!settled) break;
            last.Lines.Add(lines[at]);
        }
        if (settled) return true;
        failure = call.Evaluator.Refuse();
        return false;
    }

    /// <summary>
    /// The groups in the order <paramref name="sorts"/> asks. A field's number gives that field its direction, the fields before it
    /// deciding first; <paramref name="beside"/>, the fields named decide first. A column after the fields orders by
    /// <paramref name="valueOf"/> it, groups that tie by their labels. Refused: that with two fields or more, where it is not
    /// said whether the groups of the first are ordered too.
    /// </summary>
    private static bool TryOrdered(FunctionCall call, List<Group> groups, List<int> sorts, bool beside, Func<Group, int, Value?> valueOf, out List<Group> ordered, out Operand failure)
    {
        ordered = [];
        failure = default;
        var fields = groups[0].Labels.Length;
        (List<Value?> Keys, bool Descending) ByField(int field) => (groups.ConvertAll(g => (Value?)g.Labels[field - 1]), sorts.Contains(-field));
        var all = Enumerable.Range(1, fields).ToList();
        List<(List<Value?> Keys, bool Descending)> keys;
        if (sorts.Find(s => Math.Abs(s) > fields) is var byValue && byValue != 0)
        {
            if (sorts.Count > 1 || (fields > 1 && !beside))
            {
                failure = call.Evaluator.Refuse();
                return false;
            }
            keys = [(groups.ConvertAll(g => valueOf(g, Math.Abs(byValue) - fields - 1)), byValue < 0), .. all.Select(ByField)];
        }
        else if (beside)
        {
            var named = sorts.ConvertAll(Math.Abs);
            keys = [.. named.Concat(all.Except(named)).Select(ByField)];
        }
        else
        {
            keys = [.. all.Select(ByField)];
        }
        if (!TryOrderLines(keys, groups.Count, out var order))
        {
            failure = call.Evaluator.Refuse();
            return false;
        }
        ordered = [.. order.Select(i => groups[i])];
        return true;
    }

    /// <summary>The groups with the totals asked for among them: a group of the first field's under its name and a blank, all of them under Total or Grand Total.</summary>
    private static List<Group> WithTotals(List<Group> groups, Totals totals, List<int> lines)
    {
        var rows = new List<Group>();
        for (var i = 0; i < groups.Count;)
        {
            var label = groups[i].Labels[0];
            var end = i + 1;
            while (end < groups.Count && SameItem(groups[end].Labels[0], label)) end++;
            var own = groups.GetRange(i, end - i);
            if (totals.Depth == 2) own.Insert(totals.First ? 0 : own.Count, new Group([label, EmptyLabel], [.. own.SelectMany(g => g.Lines).Order()]));
            rows.AddRange(own);
            i = end;
        }
        if (totals.Depth == 0) return rows;
        var labels = Enumerable.Repeat(EmptyLabel, groups[0].Labels.Length).ToArray();
        labels[0] = Value.FromText(totals.Depth == 1 ? "Total" : "Grand Total");
        rows.Insert(totals.First ? 0 : rows.Count, new Group(labels, lines));
        return rows;
    }

    /// <summary>The function that totals a group: given its Values, and where it takes two, those they are a part of too.</summary>
    private static bool TryAggregate(FunctionCall call, Node node, out Lambda lambda, out Operand failure) =>
        call.Evaluator.TryFunction(node, FunctionNamed(node) is { } named ? named.MinimumArguments : 1, out lambda, out failure);

    private static FunctionDefinition? FunctionNamed(Node node) => node is NameNode { Binding: null } name ? Lambda.NamedFunction(name.Name) : null;

    /// <summary>
    /// The functions <c>GROUPBY</c> totals with, each with its column of Values: one over every column, or those <c>HSTACK</c>
    /// gives, side by side under <paramref name="names"/>. Refused: a <c>LAMBDA</c> among several, whose name over its column is
    /// not said, and several over several columns, or under the headers of the table, whose layout is not.
    /// </summary>
    private static bool TryAggregates(FunctionCall call, GroupSource source, out List<(Lambda Lambda, int Column)> totalled, out Value?[]? names, out Operand failure)
    {
        totalled = [];
        names = null;
        var given = call.Argument(2);
        if (given is not FunctionNode { Function.Name: "HSTACK" } stack)
        {
            if (!TryAggregate(call, given, out var single, out failure)) return false;
            for (var column = 0; column < source.Values.Columns; column++) totalled.Add((single, column));
            return true;
        }
        var labels = new List<Value?>();
        foreach (var node in stack.Arguments)
        {
            if (FunctionNamed(node) is not { } named)
            {
                failure = call.Evaluator.Refuse();
                return false;
            }
            if (!TryAggregate(call, node, out var lambda, out failure)) return false;
            totalled.Add((lambda, 0));
            labels.Add(Value.FromText(named.Name));
        }
        names = [.. labels];
        failure = default;
        if (source.Values.Columns == 1 && source.Headers != 3) return true;
        failure = call.Evaluator.Refuse();
        return false;
    }

    /// <summary>What <paramref name="lambda"/> answers for the Values of <paramref name="column"/> in <paramref name="lines"/>, a part of those in <paramref name="among"/>: one Value.</summary>
    private static Value? Aggregated(FunctionCall call, Lambda lambda, ValueArray values, int column, List<int> lines, List<int> among)
    {
        Operand Part(List<int> of)
        {
            var array = new ValueArray(of.Count, 1);
            for (var i = 0; i < of.Count; i++) array[i, 0] = values[of[i], column];
            return (array.IsSingle ? Operand.AsArray(array[0, 0]) : Operand.Of(array)).WithKeptBlank();
        }
        return call.Evaluator.ScalarOf(lambda.Node.Parameters.Count < 2
            ? call.Evaluator.Apply(lambda, Part(lines))
            : call.Evaluator.Apply(lambda, Part(lines), Part(among)));
    }

    /// <summary>The array laid out, or what refused the Formula while it was computed.</summary>
    private static Operand LaidOut(List<Value?[]> rows)
    {
        var result = new ValueArray(rows.Count, rows[0].Length);
        for (var r = 0; r < result.Rows; r++)
        {
            for (var c = 0; c < result.Columns; c++)
            {
                if (rows[r][c] is { IsRefused: true } refused) return Operand.Of(refused);
                result[r, c] = rows[r][c];
            }
        }
        return Operand.Of(result);
    }

    /// <summary>GROUPBY: a row for each group of <c>row_fields</c>, its labels and what the function answers for its Values, in each column of them.</summary>
    private static Operand GroupBy(FunctionCall call)
    {
        if (!TryGroupSource(call, 1, 1, 3, 6, out var source, out var failure)) return failure;
        var (values, lines, field) = (source.Values, source.Lines, source.Fields[0]);
        if (!TryAggregates(call, source, out var totalled, out var names, out failure) || !TryWhole(call, 7, out var relationship, out failure)) return failure;
        if (relationship is not (null or 0 or 1)) return call.Evaluator.Refuse();
        var beside = relationship == 1 && field.Columns > 1;
        if (!TryTotals(call, 4, field.Columns, beside, out var totals, out failure)
            || !TrySorts(call, 5, field.Columns + totalled.Count, out var sorts, out failure)
            || !TryGroups(call, field, lines, out var groups, out failure))
            return failure;
        if (((groups.Count * 2L) + 2) * (field.Columns + totalled.Count) > ValueArray.MostCells) return Operand.Of(ErrorValue.Num);

        var answers = new Dictionary<Group, Value?[]>();
        Value?[] AnswersOf(Group group)
        {
            if (answers.TryGetValue(group, out var own)) return own;
            return answers[group] = [.. totalled.Select(t => Aggregated(call, t.Lambda, values, t.Column, group.Lines, lines))];
        }
        if (!TryOrdered(call, groups, sorts, beside, (group, column) => AnswersOf(group)[column], out var ordered, out failure)) return failure;
        var rows = WithTotals(ordered, totals, lines).ConvertAll(group => (Value?[])[.. group.Labels, .. AnswersOf(group)]);
        if (names is not null) return LaidOut([[.. Enumerable.Repeat<Value?>(EmptyLabel, field.Columns), .. names], .. rows]);
        if (source.Headers != 3) return LaidOut(rows);
        Value?[] header = [.. new[] { field, values }.SelectMany(array => Enumerable.Range(0, array.Columns).Select(c => array[0, c]))];
        return header.Contains(null) ? call.Evaluator.Refuse() : LaidOut([header, .. rows]);
    }

    /// <summary>PIVOTBY: a row for each group of <c>row_fields</c> and a column for each of <c>col_fields</c>, and at each crossing what the function answers for the Values of both.</summary>
    private static Operand PivotBy(FunctionCall call)
    {
        if (!TryGroupSource(call, 2, 2, 4, 9, out var source, out var failure)) return failure;
        var (values, lines, rowField, columnField) = (source.Values, source.Lines, source.Fields[0], source.Fields[1]);
        // How several column fields, several columns of values and the headers stand above the columns is not said.
        if (columnField.Columns > 1 || values.Columns > 1 || source.Headers == 3) return call.Evaluator.Refuse();
        if (!TryAggregate(call, call.Argument(3), out var lambda, out failure)
            || !TryTotals(call, 5, rowField.Columns, false, out var rowTotals, out failure)
            || !TrySorts(call, 6, rowField.Columns + 1, out var rowSorts, out failure)
            || !TryTotals(call, 7, 1, false, out var columnTotals, out failure)
            || !TrySorts(call, 8, 2, out var columnSorts, out failure)
            || !TryWhole(call, 10, out var relative, out failure))
            return failure;
        if (relative is < 0 or > 4 || (lambda.Node.Parameters.Count > 1 && relative > 2)) return call.Evaluator.Refuse();

        if (!TryGroups(call, rowField, lines, out var rowGroups, out failure) || !TryGroups(call, columnField, lines, out var columnGroups, out failure)) return failure;
        if (((rowGroups.Count * 2L) + 2) * (rowField.Columns + columnGroups.Count + 1) > ValueArray.MostCells) return Operand.Of(ErrorValue.Num);

        Value? AnswerOf(List<int> row, List<int> column, List<int> both) => both.Count == 0
            ? EmptyLabel
            : Aggregated(call, lambda, values, 0, both, relative switch { 1 => row, 2 => lines, _ => column });
        if (!TryOrdered(call, rowGroups, rowSorts, false, (group, _) => AnswerOf(group.Lines, lines, group.Lines), out var rowsInOrder, out failure)
            || !TryOrdered(call, columnGroups, columnSorts, false, (group, _) => AnswerOf(lines, group.Lines, group.Lines), out var columnsInOrder, out failure))
            return failure;
        var columns = WithTotals(columnsInOrder, columnTotals, lines);

        // Which columns each row of the table is counted in.
        var columnsOf = lines.ToDictionary(line => line, _ => new List<int>());
        for (var c = 0; c < columns.Count; c++)
        {
            foreach (var line in columns[c].Lines) columnsOf[line].Add(c);
        }
        var laid = new List<Value?[]> { (Value?[])[.. Enumerable.Repeat<Value?>(EmptyLabel, rowField.Columns), .. columns.Select(c => (Value?)c.Labels[0])] };
        foreach (var row in WithTotals(rowsInOrder, rowTotals, lines))
        {
            var both = columns.ConvertAll(_ => new List<int>());
            foreach (var line in row.Lines)
            {
                foreach (var c in columnsOf[line]) both[c].Add(line);
            }
            laid.Add([.. row.Labels, .. columns.Select((column, c) => AnswerOf(row.Lines, column.Lines, both[c]))]);
        }
        return LaidOut(laid);
    }
}
