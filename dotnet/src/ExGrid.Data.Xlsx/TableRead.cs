namespace ExGrid.Data.Xlsx;

/// <summary>A table part read (ECMA-376 Part 1, §18.5.1.2), as the TypeScript file layer's table-read.ts reads it.</summary>
internal static class TableRead
{
    /// <summary>What <c>&lt;table&gt;</c> says, or its refusal as malformed where it names no table, no range or a column with no name.</summary>
    public static XlsxTableRead Of(WholeElement element, string part, string sheet)
    {
        string? Attribute(string name) => element.Attributes.GetValueOrDefault(name);
        WholeElement? Child(string name) => element.Children.FirstOrDefault(c => c.Name == name);
        XlsxException Malformed(string message) => new(XlsxRefusal.Malformed, message, part, sheet);
        if (element.Name != "table" || Attribute("displayName") is not { } name || Attribute("ref") is not { } reference)
            throw Malformed("A table part names no table, or no cells of one.");
        var colon = reference.IndexOf(':', StringComparison.Ordinal);
        if (!XlsxCellReference.TryParse(colon < 0 ? reference : reference[..colon], out var firstRow, out var firstColumn)
            || !XlsxCellReference.TryParse(colon < 0 ? reference : reference[(colon + 1)..], out var lastRow, out var lastColumn)
            || lastRow < firstRow || lastColumn < firstColumn)
        {
            throw Malformed($"'{reference}' is not the range of a table.");
        }
        var columns = new List<string>();
        foreach (var column in Child("tableColumns")?.Children ?? [])
        {
            if (column.Name != "tableColumn") continue;
            columns.Add(XString.Decode(column.Attributes.GetValueOrDefault("name") ?? throw Malformed($"A column of the table '{name}' has no name.")));
        }
        bool Rows(string? count, bool absent) => count is null ? absent : XlsxReader.Int(count, part, sheet) != 0;
        XlsxTableStyle? style = null;
        if (Child("tableStyleInfo") is { } look)
        {
            bool Shows(string what) => XlsxReader.Bool(look.Attributes.GetValueOrDefault(what));
            style = new XlsxTableStyle(look.Attributes.GetValueOrDefault("name"), Shows("showFirstColumn"), Shows("showLastColumn"), Shows("showRowStripes"), Shows("showColumnStripes"));
        }
        return new XlsxTableRead(
            XString.Decode(name), firstRow, firstColumn, lastRow, lastColumn, columns,
            Rows(Attribute("headerRowCount"), true), Rows(Attribute("totalsRowCount"), false),
            style, Child("autoFilter") is { } filter ? AutoFilterRead.Of(filter) : null);
    }
}
