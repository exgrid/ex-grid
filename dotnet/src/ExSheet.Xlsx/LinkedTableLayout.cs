using System.Globalization;
using ExGrid.Data.Xlsx;
using ExSheet.Engine;

namespace ExSheet.Xlsx;

/// <summary>
/// How a Linked Table's worksheet shows its columns (ADR-0891): the style of each one's numbers, by the Number Format the caller
/// names for it, and each one's width, so that a figure is shown whole and never as <c>####</c> or as <c>1.23E+09</c>.
/// </summary>
/// <param name="Styles">The index of the cell format each column's numbers are written with.</param>
/// <param name="Columns">The columns wider than the default, each with its width.</param>
internal sealed record LinkedTableLayout(IReadOnlyList<int> Styles, IReadOnlyList<XlsxColumn> Columns)
{
    /// <summary>The widest a column is made for what it holds, in characters: text past it is cut, and read in the formula bar.</summary>
    private const int Widest = 60;

    /// <summary>What the button Excel's filter puts in a header takes, in characters.</summary>
    private const int FilterButton = 3;

    public static LinkedTableLayout Of(LinkedTable table, IReadOnlyList<IReadOnlyList<Value?>> columns, Func<string, string, NumberFormat?>? formatOf, StyleTable styles, CultureInfo culture)
    {
        var indices = new int[columns.Count];
        var wide = new List<XlsxColumn>();
        // The engine says how a number is shown, from a cell of a Sheet of its own.
        var scratch = new Workbook(culture, ["Scratch"]);
        for (var c = 0; c < columns.Count; c++)
        {
            var format = formatOf?.Invoke(table.Name, table.Columns[c]) ?? NumberFormat.General;
            indices[c] = styles.Index(CellFormat.Default with { NumberFormat = format });
            var characters = CharactersIn(table.Columns[c]) + FilterButton;
            // The widest of a format's numbers is its least or its greatest, so the rows between are not written out twice; one more
            // character keeps it off the column to its left.
            var (least, most) = (double.PositiveInfinity, double.NegativeInfinity);
            foreach (var value in columns[c])
            {
                if (value is not { } held) continue;
                if (held.Kind == ValueKind.Number) (least, most) = (Math.Min(least, held.Number), Math.Max(most, held.Number));
                else characters = Math.Max(characters, CharactersIn(held.ToString()));
            }
            if (least <= most)
                characters = Math.Max(characters, 1 + Math.Max(Shown(scratch, least, format), Shown(scratch, most, format)));
            if (characters > Sheet.DefaultColumnWidth)
                wide.Add(new XlsxColumn(c, c, ColumnWidthUnit.ToFile(Math.Min(characters, Widest))));
        }
        return new LinkedTableLayout(indices, wide);
    }

    private static double Shown(Workbook scratch, double number, NumberFormat format)
    {
        var at = new CellAddress(0, 0);
        scratch.Do("Scratch", SheetEdit.SetEntries([new(at, Entry.FromValue(Value.FromNumber(number)))]));
        scratch.Do("Scratch", SheetEdit.SetNumberFormat(new CellRange(at), format));
        return CharactersIn(scratch.Sheets[0].GetDisplay(at, Widest).Text);
    }

    // A full-width character of Chinese, Japanese or Korean text is a little over two digits wide in Excel's font.
    private static double CharactersIn(string text) => text.Sum(character => character >= '\u1100' ? 2.1 : 1);
}
