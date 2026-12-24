using System.Globalization;
using System.Xml;

namespace ExGrid.Data.Xlsx;

/// <summary>
/// A worksheet's <c>&lt;mergeCells&gt;</c> (ECMA-376 Part 1, §18.3.1.55) read whole and written, as the TypeScript file
/// layer's merged-cells.ts does (ADR-0877 section 7). Nothing here judges what a merge hides.
/// </summary>
internal static class MergedCellsPart
{
    /// <summary>The Merged Cells <c>&lt;mergeCells&gt;</c> lists, in the file's order, and the references that name no range of the
    /// sheet's cells; a reference of one cell merges nothing and is left out.</summary>
    public static (IReadOnlyList<XlsxMergedCell> Cells, IReadOnlyList<string> NotRead) Read(WholeElement element)
    {
        var cells = new List<XlsxMergedCell>();
        var notRead = new List<string>();
        foreach (var child in element.Children)
        {
            if (child.Name != "mergeCell")
                continue;
            var reference = child.Attributes.GetValueOrDefault("ref");
            if (reference is null || CellOf(reference) is not { } cell)
                notRead.Add(reference is null ? "" : reference);
            else if (cell.LastRow > cell.FirstRow || cell.LastColumn > cell.FirstColumn)
                cells.Add(cell);
        }
        return (cells, notRead);
    }

    /// <summary>The range a <c>ref</c> names, its first corner at the top left, or null.</summary>
    private static XlsxMergedCell? CellOf(string reference)
    {
        var corners = reference.Split(':');
        if (corners.Length > 2 || !XlsxCellReference.TryParse(corners[0], out var firstRow, out var firstColumn)
            || !XlsxCellReference.TryParse(corners[^1], out var lastRow, out var lastColumn)
            || lastRow < firstRow || lastColumn < firstColumn || lastRow >= XlsxCellReference.MaxRows || lastColumn >= XlsxCellReference.MaxColumns)
            return null;
        return new XlsxMergedCell(firstRow, firstColumn, lastRow, lastColumn);
    }

    /// <summary>Refuses a Merged Cell that is one cell or reaches outside the sheet, and two that share a cell, which Excel repairs a
    /// file for.</summary>
    public static void Check(IReadOnlyList<XlsxMergedCell> cells, string parameter)
    {
        foreach (var cell in cells)
        {
            if (cell.FirstRow < 0 || cell.FirstColumn < 0 || cell.LastRow >= XlsxCellReference.MaxRows || cell.LastColumn >= XlsxCellReference.MaxColumns
                || cell.LastRow < cell.FirstRow || cell.LastColumn < cell.FirstColumn
                || (cell.LastRow == cell.FirstRow && cell.LastColumn == cell.FirstColumn))
            {
                throw new ArgumentException(string.Create(CultureInfo.InvariantCulture,
                    $"A Merged Cell of rows {cell.FirstRow} to {cell.LastRow} and columns {cell.FirstColumn} to {cell.LastColumn} is not two cells or more inside the sheet."), parameter);
            }
        }
        // From the top row down, the last merge met over each column. Those kept share no column, so they stand in the order of
        // their columns, and one whose rows are over goes when the next comes into its columns.
        var open = new List<XlsxMergedCell>();
        foreach (var cell in cells.OrderBy(each => each.FirstRow).ThenBy(each => each.FirstColumn))
        {
            var start = 0;
            for (var end = open.Count; start < end;)
            {
                var middle = (start + end) / 2;
                if (open[middle].LastColumn < cell.FirstColumn)
                    start = middle + 1;
                else
                    end = middle;
            }
            var after = start;
            for (; after < open.Count && open[after].FirstColumn <= cell.LastColumn; after++)
            {
                if (open[after].LastRow >= cell.FirstRow)
                    throw new ArgumentException($"The Merged Cells {open[after].Reference} and {cell.Reference} share a cell.", parameter);
            }
            open.RemoveRange(start, after - start);
            open.Insert(start, cell);
        }
    }

    /// <summary><c>&lt;mergeCells&gt;</c> as Excel writes it: how many there are, and each one's range.</summary>
    public static void Write(XmlWriter xml, IReadOnlyList<XlsxMergedCell> cells)
    {
        xml.WriteStartElement("mergeCells");
        xml.WriteAttributeString("count", cells.Count.ToString(CultureInfo.InvariantCulture));
        foreach (var cell in cells)
        {
            xml.WriteStartElement("mergeCell");
            xml.WriteAttributeString("ref", cell.Reference);
            xml.WriteEndElement();
        }
        xml.WriteEndElement();
    }
}
