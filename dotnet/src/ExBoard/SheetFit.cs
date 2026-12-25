using ExGrid;
using ExSheet.Engine;

namespace ExBoard;

/// <summary>
/// The widths a sheet's columns take where nothing draws it (ADR-0891): the arithmetic by which ExSheet fits a Board's sheet on
/// the screen, over the same measured widths of the letters, but for full-width ones. The Script Core's <c>sheet-fit.ts</c>.
/// </summary>
internal static class SheetFit
{
    /// <summary>The widest, in characters, a column is made to show what its cells hold, as on the screen.</summary>
    private const int WidestFitted = 60;

    /// <summary>What a full-width character of Chinese, Japanese or Korean text takes in Excel's own font, in digits: 14.7 pixels
    /// beside a digit of 7. Beside the grid's wider digits it takes less, and a column fitted so would cut it in the file.</summary>
    private const double FullWidth = 2.1;

    /// <summary>What a Formula ExSheet refuses to calculate is given room for: Excel calculates it as the file opens, and what it
    /// comes to is not known here.</summary>
    private const string Unknown = "-000,000,000.00";

    /// <summary>Widens each column of <paramref name="workbook"/> that no one gave a width and that is narrower than what its
    /// cells show.</summary>
    public static void FitColumns(Workbook workbook)
    {
        var metrics = GridMetrics.Resolve(GridDensity.Standard).CellMetrics;
        foreach (var sheet in workbook.Sheets)
        {
            var needed = new SortedDictionary<int, double>();
            foreach (var address in sheet.ValueAddresses)
            {
                if (sheet.GetColumnWidth(address.Column) is not null)
                    continue;
                var text = sheet.GetValue(address) is { IsRefused: true } ? Unknown : sheet.GetDisplay(address, WidestFitted).Text;
                var narrow = string.Concat(text.Where(character => character < '\u1100'));
                var px = Math.Ceiling((sheet.GetFont(address).Bold ? metrics.Bold : metrics).TextWidthPx(narrow)
                    + FullWidth * metrics.DigitWidthPx * (text.Length - narrow.Length));
                needed[address.Column] = Math.Max(px, needed.GetValueOrDefault(address.Column));
            }
            foreach (var (column, px) in needed)
            {
                var characters = Math.Min(px / metrics.DigitWidthPx, WidestFitted);
                if (characters > Sheet.DefaultColumnWidth)
                    workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.WholeColumns(column, column), characters));
            }
        }
    }
}
