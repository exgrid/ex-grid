using System.Globalization;
using System.Text;
using ExChart.Engine;
using ExGrid;
using ExGrid.Columns;
using ExGrid.Data;
using ExGrid.Rows;
using ExSheet.Engine;
using static ExBoard.Words;

namespace ExBoard;

/// <summary>
/// What of a Board is cut, or lies out of sight, as it is drawn (ADR-0892): what <c>draw_board</c>'s answer tells the AI, which cannot
/// look at the screen. The Script Core's <c>board-sight.ts</c>, held to the same words by the shared cases. By arithmetic alone, over the
/// widths of letters the grid is given: nothing is drawn and nothing is measured.
/// </summary>
internal static class BoardSight
{
    // A Board draws its views at the grid's own Density, compact: a row, a header, a Formula Bar and the Sheet Tabs are each as tall.
    private const int RowPx = 28;

    // What a scrollbar takes (ADR-0029). A Sheet always has both, being as large as Excel's.
    private const int ScrollbarPx = 12;

    // The gap between views, as the Script Core's boardGap.
    private const int Gap = 12;

    // The widest, in characters, a Sheet's column is made to show what its cells hold.
    private const int WidestFitted = 60;

    // The tallest row an AI is told to ask for, so that a long sheet is scrolled and not drawn a page high.
    private const int TallestTold = 1000;

    private static readonly CellTextMetrics Metrics = GridMetrics.Resolve(GridDensity.Compact).CellMetrics;

    /// <summary>What is cut or out of sight, a line a view, or nothing where all is seen. <paramref name="width"/> is the Board's in
    /// pixels; without it nothing is said of what depends on it.</summary>
    public static string Say(BoundBoard bound, double? width)
    {
        var lines = new StringBuilder();
        foreach (var row in bound.Board.Layout)
        {
            var shares = row.Cells.Sum(cell => cell.Width);
            foreach (var cell in row.Cells)
            {
                int? px = width is { } whole ? (int)Math.Max(120, Math.Floor((whole - Gap * (row.Cells.Count - 1)) * cell.Width / shares)) : null;
                var view = bound.Views.First(one => one.View.Id == cell.View);
                IReadOnlyList<string> said = view switch
                {
                    BoundSheetView sheet => SheetSight(sheet, px, row.Height),
                    BoundGridView grid => GridSight(grid),
                    BoundChartView chart when px is { } wide => ChartSight(chart, wide, row.Height),
                    _ => [],
                };
                if (said.Count > 0)
                    lines.Append(CultureInfo.InvariantCulture, $"\n- {(view.View.Title.Length == 0 ? view.View.Id : $"{view.View.Id} (\"{OneLine(view.View.Title)}\")")}: {string.Join(' ', said)}");
            }
        }
        return lines.Length == 0 ? "" : $"\nCut or out of sight, as it is drawn:{lines}";
    }

    // ---- A sheet ----

    private static List<string> SheetSight(BoundSheetView view, int? px, double height)
    {
        var workbook = view.Computed;
        var written = Workbook.Open(view.Written);
        var several = workbook.Sheets.Count > 1;
        var lines = new List<string>();
        foreach (var sheet in workbook.Sheets)
        {
            var cells = sheet.ValueAddresses.Where(address => !IsHiddenRow(sheet, address.Row) && !sheet.HiddenColumns.Has(address.Column)).ToList();
            if (cells.Count == 0)
                continue;
            lines.AddRange(NarrowColumns(sheet, written.Find(sheet.Name), cells).Concat(OutOfSight(sheet, cells, px, height, several))
                .Select(text => several ? $"On {sheet.Name}, {text}" : $"{char.ToUpperInvariant(text[0])}{text[1..]}"));
        }
        return lines;
    }

    // A row the user hid, or an AutoFilter leaves out.
    private static bool IsHiddenRow(Sheet sheet, int row) => sheet.HiddenRows.Has(row) || sheet.FilteredRows.Has(row);

    // The columns whose width the Board gave, narrower than what their cells show.
    private static IEnumerable<string> NarrowColumns(Sheet sheet, Sheet? written, List<CellAddress> cells)
    {
        var narrow = new SortedDictionary<int, (double Width, List<CellAddress> Hashes, List<CellAddress> Cut, double Needed)>();
        foreach (var address in cells)
        {
            // One the user made narrow is as they want it.
            if (sheet.GetColumnWidth(address.Column)?.Width is not { } width || written?.GetColumnWidth(address.Column)?.Width != width)
                continue;
            var text = sheet.GetDisplay(address, WidestFitted).Text;
            var charged = sheet.GetFont(address).Bold ? Metrics.Bold : Metrics;
            var room = width * Metrics.DigitWidthPx;
            if (charged.TextWidthPx(text) <= room)
                continue;
            var isNumber = sheet.GetValue(address) is { Kind: ValueKind.Number };
            // General writes a number shorter where its column is narrow, and shows #### only where not even that fits.
            if (isNumber && sheet.GetNumberFormat(address).IsGeneral && FitsShorter(sheet, address, width, room, charged))
                continue;
            var found = narrow.TryGetValue(address.Column, out var had) ? had : (Width: width, Hashes: [], Cut: [], Needed: 0);
            (isNumber ? found.Hashes : found.Cut).Add(address);
            found.Needed = Math.Max(found.Needed, Math.Min(WidestFitted, Math.Ceiling(charged.TextWidthPx(text) / Metrics.DigitWidthPx)));
            narrow[address.Column] = found;
        }
        return narrow.Select(column =>
        {
            var (width, hashes, cut, needed) = column.Value;
            List<string> what = [];
            if (hashes.Count > 0)
                what.Add($"shows #### in {CellsSaid(hashes)}");
            if (cut.Count > 0)
                what.Add($"cuts the text of {CellsSaid(cut)}");
            return string.Create(CultureInfo.InvariantCulture, $"column {CellAddress.ColumnName(column.Key)}, {width} wide, {string.Join(" and ", what)}: {needed} shows {(hashes.Count + cut.Count == 1 ? "it" : "them")} whole.");
        });
    }

    private static bool FitsShorter(Sheet sheet, CellAddress address, double width, double room, CellTextMetrics metrics)
    {
        for (var characters = (int)Math.Floor(width + 1e-9) + 1; characters > 0; characters--)
        {
            var display = sheet.GetDisplay(address, characters);
            if (!display.CannotShow && metrics.TextWidthPx(display.Text) <= room)
                return true;
        }
        return false;
    }

    // The rows and columns in use that are reached only by scrolling.
    private static IEnumerable<string> OutOfSight(Sheet sheet, List<CellAddress> cells, int? px, double height, bool tabs)
    {
        var last = cells.Max(address => address.Row);
        var above = (tabs ? 3 : 2) * RowPx + ScrollbarPx;
        var rows = Enumerable.Range(0, last + 1).Where(row => !IsHiddenRow(sheet, row)).ToList();
        var seen = Math.Max(0, (int)Math.Floor((height - above) / RowPx));
        if (rows.Count > seen)
        {
            var first = rows[seen];
            var needed = rows.Count * RowPx + above;
            yield return string.Create(CultureInfo.InvariantCulture,
                $"{(first == last ? $"row {first + 1:N0} is" : $"rows {first + 1:N0} to {last + 1:N0} are")} reached only by scrolling{(needed <= TallestTold ? $": a height of {needed} shows all {rows.Count:N0}" : "")}.");
        }
        if (px is not { } wide)
            yield break;
        var widths = ColumnWidths(sheet, cells);
        var right = Metrics.For(ColumnType.Text).EstimatePx(Sheet.RowCount.ToString(CultureInfo.InvariantCulture)) + ScrollbarPx;
        int? from = null;
        var to = 0;
        for (var column = 0; column < widths.Length; column++)
        {
            if (sheet.HiddenColumns.Has(column))
                continue;
            right += widths[column];
            if (right <= wide)
                continue;
            from ??= column;
            to = column;
        }
        if (from is not { } past)
            yield break;
        var columns = past == to ? $"column {CellAddress.ColumnName(past)} lies" : $"columns {CellAddress.ColumnName(past)} to {CellAddress.ColumnName(to)} lie";
        yield return string.Create(CultureInfo.InvariantCulture, $"{columns} past its right edge, wholly or in part: it is {wide:N0} pixels wide and needs {Math.Ceiling(right):N0}.");
    }

    // Each column's width in pixels as the Board draws it, from A to the last in use: one given no width is as wide as what it shows.
    private static double[] ColumnWidths(Sheet sheet, List<CellAddress> cells)
    {
        static double PxOf(double characters) => characters * Metrics.DigitWidthPx + 2 * Metrics.CellHorizontalPaddingPx;
        var widths = new double[cells.Max(address => address.Column) + 1];
        for (var column = 0; column < widths.Length; column++)
            widths[column] = sheet.GetColumnWidth(column) is { } given ? PxOf(given.Width) : Math.Ceiling(PxOf(Sheet.DefaultColumnWidth));
        foreach (var address in cells)
        {
            if (sheet.GetColumnWidth(address.Column) is not null)
                continue;
            var charged = sheet.GetFont(address).Bold ? Metrics.Bold : Metrics;
            var needed = Math.Ceiling(charged.TextWidthPx(sheet.GetDisplay(address, WidestFitted).Text) + 2 * Metrics.CellHorizontalPaddingPx);
            widths[address.Column] = Math.Max(widths[address.Column], Math.Min(needed, PxOf(WidestFitted)));
        }
        return widths;
    }

    // Cells by address, a run down a column as a range.
    private static string CellsSaid(List<CellAddress> cells)
    {
        var runs = new List<CellRange>();
        foreach (var address in cells.OrderBy(address => address.Row))
        {
            if (runs.Count > 0 && runs[^1].Last.Row == address.Row - 1)
                runs[^1] = new CellRange(runs[^1].First, address);
            else
                runs.Add(new CellRange(address, address));
        }
        return Told(runs, run => run.ToString());
    }

    // ---- A grid ----

    // The columns whose width the Board gave, too narrow for the numbers and the dates in them. Text that is cut shows an ellipsis and
    // is read whole under the pointer, and a column given no width is fitted.
    private static List<string> GridSight(BoundGridView view)
    {
        if (view.Grid is null)
            return [];
        var said = new List<string>();
        foreach (var column in view.Columns)
        {
            var width = column.Width.Width;
            if (width.IsAuto || column.Type is not (ColumnType.Number or ColumnType.Date)
                || view.Spec.ViewState.Columns.FirstOrDefault(state => state.Column == column.Name)?.Width != width)
                continue;
            var required = WidestTexts(view.Source.Window, column).Select(text => Math.Ceiling(Metrics.EstimatePx(text))).DefaultIfEmpty(0).Max();
            if (required > width.FixedPx)
                said.Add(string.Create(CultureInfo.InvariantCulture, $"Column {Label(column.Name)}, {width.FixedPx} wide, shows #### where a value does not fit: {required} shows them whole."));
        }
        return said;
    }

    // The texts among which a column's widest is: of its rows the least and the greatest value's, and every figure's.
    private static List<string> WidestTexts(IReadOnlyList<ShapedRow> rows, GridColumn<ShapedRow> column)
    {
        var format = column.Format ?? throw new InvalidOperationException($"Internal: column '{column.Name}' writes no value.");
        var texts = new List<string>();
        (double Value, object Held)? least = null, greatest = null;
        foreach (var row in rows)
        {
            if (column.Value(row) is not { } held)
                continue;
            if (row.Kind != RowKind.Detail)
            {
                texts.Add(format(held));
                continue;
            }
            var number = held is DateTime date ? date.Ticks : Convert.ToDouble(held, CultureInfo.InvariantCulture);
            if (least is not { } low || number < low.Value)
                least = (number, held);
            if (greatest is not { } high || number > high.Value)
                greatest = (number, held);
        }
        if (least is { } first && greatest is { } last)
            texts.AddRange([format(first.Held), format(last.Held)]);
        return texts;
    }

    // ---- A chart ----

    // The names of a chart's categories that are not written under it, beside it where they run down, around it where they stand around a middle, or on it where they stand on a map, for want of room.
    private static List<string> ChartSight(BoundChartView view, int px, double height)
    {
        // A surface's axes are written as far as they have room for, as its picture is turned (ADR-0965).
        if (view.Thinned || view.Refusal is not null || view.View is BoardChartView { IsSurface: true })
            return [];
        var definition = view.Reading.Definition;
        // Circles, columns read together, parts of a whole and flows stand at no names along an axis, and stages, names that edges join and dials say themselves which have no room.
        // The rows of tasks have their names beside them, whatever runs along the axis (ADR-0962).
        if ((definition.Axis.Values != AxisValues.Labels && definition.Tasks is null) || definition.Round is not null || definition.Profiles is not null || definition.Parts is not null || definition.Flows is not null || definition.Stages is not null || definition.Nodes is not null || definition.Gauge is not null)
            return [];
        try
        {
            var scene = ChartScene.Build(definition, new ChartMetrics(px, height), new ChartView(view.HiddenSeries, null, null, null));
            // A name that is not on the map at all is told with the chart itself.
            var own = scene.Tasks is { } tasks ? tasks.Names.Select(n => n.Text is not null).ToList() : scene.Map?.Names.Select(n => n.Text is not null).ToList();
            var names = own?.Count ?? definition.Axis.Labels.Count;
            var written = own is not null ? own.Count(isWritten => isWritten) : scene.Polar is { } polar ? names - polar.Unnamed : scene.XTicks.Count(tick => tick.Label is not null);
            var (wide, high) = (string.Create(CultureInfo.InvariantCulture, $"{px:N0} pixels wide"), string.Create(CultureInfo.InvariantCulture, $"{Math.Round(height):N0} pixels high"));
            var (where, room) = own is not null || scene.Polar is not null ? (scene.Tasks is not null ? "beside" : scene.Map is null ? "around" : "on", $"{wide} and {high}") : definition.Axis.Down ? ("beside", high) : ("under", wide);
            return written >= names ? []
                : [string.Create(CultureInfo.InvariantCulture, $"{written:N0} of its {names:N0} names are written {where} it: there is no room for the others at {room}.")];
        }
        catch (ChartRefusedException)
        {
            // The answer's figures say that such a chart is not drawn, and why (ADR-0761).
            return [];
        }
    }
}
