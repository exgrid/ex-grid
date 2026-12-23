using System.Globalization;

namespace ExGrid.Data.Xlsx;

/// <summary>
/// A worksheet's AutoFilter as read (<see cref="XlsxSheetReader.AutoFilter"/>): its range as the file writes it, the AutoFilter
/// where that range is a header row and a row below it, and the names of what else the file holds, which the model has no
/// place for, each once in the file's order: a filter by <c>top10</c>, <c>colorFilter</c>, <c>dynamicFilter</c> or
/// <c>iconFilter</c>; <c>dateGroupItem</c> (dates listed by year, month or day); <c>customFilters</c> of an operator the file
/// layer does not know, or of more than two conditions; <c>hiddenButton</c> (a column whose button is hidden);
/// <c>filterColumn</c> (a column outside the range, or named twice); <c>sortState</c>, and any other element. A column
/// filtered by one of those holds no filter in <see cref="Filter"/>.
/// </summary>
/// <param name="Reference">The <c>ref</c> the file writes; null where it writes none.</param>
/// <param name="Filter">The AutoFilter, or null where <paramref name="Reference"/> is not a header row and a row below it.</param>
/// <param name="NotRead">What the file holds that <paramref name="Filter"/> does not, by element name.</param>
public sealed record XlsxAutoFilterRead(string? Reference, XlsxAutoFilter? Filter, IReadOnlyList<string> NotRead);

/// <summary>An element read whole: its name, its attributes by local name, its child elements.</summary>
internal sealed record WholeElement(string Name, IReadOnlyDictionary<string, string> Attributes, IReadOnlyList<WholeElement> Children);

/// <summary>
/// A worksheet's <c>&lt;autoFilter&gt;</c> read whole (ECMA-376 Part 1, §18.3.1.2), as the TypeScript file layer's
/// auto-filter-read.ts reads it: the value lists and Custom AutoFilters the model holds, and the names of what else the file
/// holds, for the reader of the file to say. Nothing here judges which rows a filter keeps.
/// </summary>
internal static class AutoFilterRead
{
    private static readonly (string Name, XlsxFilterOperator Operator)[] Operators =
    [
        ("equal", XlsxFilterOperator.Equal), ("notEqual", XlsxFilterOperator.NotEqual),
        ("greaterThan", XlsxFilterOperator.GreaterThan), ("greaterThanOrEqual", XlsxFilterOperator.GreaterThanOrEqual),
        ("lessThan", XlsxFilterOperator.LessThan), ("lessThanOrEqual", XlsxFilterOperator.LessThanOrEqual),
    ];

    /// <summary>What <c>&lt;autoFilter&gt;</c> says: its range, its filters the model holds, and what else it holds, each named once.</summary>
    public static XlsxAutoFilterRead Of(WholeElement element)
    {
        var notRead = new List<string>();
        void Add(string name)
        {
            if (!notRead.Contains(name)) notRead.Add(name);
        }
        var reference = element.Attributes.GetValueOrDefault("ref");
        var range = reference is null ? null : RangeOf(reference);
        var columns = new List<XlsxFilterColumn>();
        foreach (var child in element.Children)
        {
            if (child.Name != "filterColumn")
            {
                Add(child.Name);
                continue;
            }
            var id = child.Attributes.GetValueOrDefault("colId");
            int? column = id is not null && id.Length > 0 && id.All(char.IsAsciiDigit) && int.TryParse(id, NumberStyles.None, CultureInfo.InvariantCulture, out var parsed) ? parsed : null;
            if (XlsxReader.Bool(child.Attributes.GetValueOrDefault("hiddenButton")) || child.Attributes.GetValueOrDefault("showButton") is "0" or "false")
                Add("hiddenButton");
            if (column is not { } at || (range is { } r && at > r.LastColumn - r.FirstColumn) || columns.Any(c => c.Column == at))
            {
                Add("filterColumn");
                continue;
            }
            foreach (var held in child.Children)
            {
                var read = held.Name switch
                {
                    "filters" => ValueList(held, at, Add),
                    "customFilters" => CustomFilters(held, at, Add),
                    _ => NotHeld(held.Name, Add),
                };
                if (read is not null && !columns.Any(c => c.Column == at)) columns.Add(read);
            }
        }
        return new XlsxAutoFilterRead(reference, range is null ? null : range with { Columns = columns }, notRead);
    }

    private static XlsxFilterColumn? NotHeld(string name, Action<string> add)
    {
        add(name);
        return null;
    }

    /// <summary>The range of a <c>ref</c> that is a header row and a row below it, or null.</summary>
    private static XlsxAutoFilter? RangeOf(string reference)
    {
        var parts = reference.Split(':');
        if (parts.Length != 2 || !XlsxCellReference.TryParse(parts[0], out var firstRow, out var firstColumn)
            || !XlsxCellReference.TryParse(parts[1], out var lastRow, out var lastColumn)
            || lastRow <= firstRow || lastColumn < firstColumn || lastRow >= XlsxCellReference.MaxRows || lastColumn >= XlsxCellReference.MaxColumns)
            return null;
        return new XlsxAutoFilter(firstRow, firstColumn, lastRow, lastColumn, []);
    }

    /// <summary><c>&lt;filters&gt;</c>: the values listed and whether blanks are kept; dates grouped by year, month or day are not held.</summary>
    private static XlsxFilterColumn? ValueList(WholeElement element, int column, Action<string> add)
    {
        var values = new List<string>();
        var held = true;
        foreach (var child in element.Children)
        {
            if (child.Name == "filter")
            {
                if (child.Attributes.GetValueOrDefault("val") is { } value) values.Add(XString.Decode(value));
            }
            else
            {
                add(child.Name);
                held = false;
            }
        }
        return held ? new XlsxValueFilter(column, values, XlsxReader.Bool(element.Attributes.GetValueOrDefault("blank"))) : null;
    }

    /// <summary><c>&lt;customFilters&gt;</c>: one condition or two, by an operator the model holds; anything else is not held.</summary>
    private static XlsxFilterColumn? CustomFilters(WholeElement element, int column, Action<string> add)
    {
        var conditions = new List<XlsxCustomFilter>();
        foreach (var child in element.Children)
        {
            // Equal is the operator a file names by naming none (ST_FilterOperator's default).
            var name = child.Attributes.GetValueOrDefault("operator");
            var known = name is null ? XlsxFilterOperator.Equal : Operators.Where(o => o.Name == name).Select(o => (XlsxFilterOperator?)o.Operator).FirstOrDefault();
            var value = child.Attributes.GetValueOrDefault("val");
            if (child.Name != "customFilter" || known is not { } op || value is null)
            {
                add("customFilters");
                return null;
            }
            conditions.Add(new XlsxCustomFilter(op, XString.Decode(value)));
        }
        if (conditions.Count is < 1 or > 2)
        {
            add("customFilters");
            return null;
        }
        return new XlsxCustomFilters(column, conditions, XlsxReader.Bool(element.Attributes.GetValueOrDefault("and")));
    }
}
