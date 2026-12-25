using System.Globalization;
using System.Text;

namespace ExPivot.Engine;

/// <summary>The paper a report is cut to.</summary>
public enum PivotPaper
{
    /// <summary>A4, 210 by 297 mm.</summary>
    A4 = 0,

    /// <summary>A3, 297 by 420 mm.</summary>
    A3,

    /// <summary>US Letter, 8.5 by 11 inches.</summary>
    Letter,

    /// <summary>US Legal, 8.5 by 14 inches.</summary>
    Legal,
}

/// <summary>Which way the paper lies.</summary>
public enum PivotPaperOrientation
{
    /// <summary>The longer side across.</summary>
    Landscape = 0,

    /// <summary>The shorter side across.</summary>
    Portrait,
}

/// <summary>How a report's document is written (<see cref="PivotReportTable.ToHtml"/>).</summary>
public sealed record PivotHtmlOptions
{
    /// <summary>The document's title, which stands above the report too; none when null.</summary>
    public string? Title { get; init; }

    /// <summary>The paper the report is cut to: its value columns in as many tables as the paper's width needs, each on a page
    /// of its own with the label columns repeated. One table of every column when null.</summary>
    public PivotPaper? Paper { get; init; }

    /// <summary>Which way the paper lies. Read only with a <see cref="Paper"/>.</summary>
    public PivotPaperOrientation Orientation { get; init; }

    /// <summary>CSS added after the document's own.</summary>
    public string Css { get; init; } = "";
}

public sealed partial class PivotReportTable
{
    // Tenths of a point: the page's margin, a character at 9pt, a cell's padding, an indent. The character is wider than a
    // bold digit of the system fonts, 0.73 of the size. In a wider font still, the browser widens the column to its figure,
    // so two figures never touch.
    private const int PageMargin = 280;
    private const int CharacterWidth = 66;
    private const int CellPadding = 100;
    private const int IndentStep = 100;

    private const string BaseCss = "body{margin:0;font:9pt system-ui,sans-serif;color:#000;background:#fff}"
        + "h1{font-size:13pt;margin:0 0 8pt}"
        + "table{border-collapse:collapse;font-variant-numeric:tabular-nums}"
        + "th,td{padding:2pt 4pt;text-align:left;vertical-align:top;overflow-wrap:anywhere}"
        + ".ex-filters{margin-bottom:8pt}"
        + ".ex-filters th{font-weight:normal;color:#555}"
        + ".ex-report thead{display:table-header-group}"
        + ".ex-report thead tr:last-child>*{border-bottom:1pt solid #000}"
        + ".ex-report thead th[colspan]{border-bottom:.5pt solid #888}"
        + ".ex-report tr{break-inside:avoid}"
        + ".ex-report tbody th{font-weight:normal}"
        + ".ex-report tbody td{border-bottom:.5pt solid #ddd}"
        + ".ex-report tbody th{border-bottom:.5pt solid #ddd}"
        + ".ex-report .ex-value{text-align:right;white-space:nowrap}"
        + ".ex-report tbody .ex-group>*,.ex-report tbody .ex-total>*{font-weight:bold}"
        + ".ex-report tbody .ex-total>*{border-top:.5pt solid #888}"
        + ".ex-report+.ex-report{break-before:page;margin-top:12pt}";

    /// <summary>
    /// The report as an HTML document of its own (ADR-0886): what a browser prints and saves as a PDF, and what a server hands
    /// to a renderer. UTF-8, no script, and nothing asked of the network. With a <see cref="PivotHtmlOptions.Paper"/> no table
    /// is wider than the page, since a browser cuts off a wider one and says nothing.
    /// </summary>
    /// <param name="options">The title, the paper and further CSS.</param>
    /// <exception cref="ArgumentException">The CSS holds <c>&lt;/style</c>, which would end the document's stylesheet.</exception>
    public string ToHtml(PivotHtmlOptions? options = null)
    {
        options ??= new PivotHtmlOptions();
        if (options.Css.Contains("</style", StringComparison.OrdinalIgnoreCase))
            throw new ArgumentException("The CSS holds '</style', which would end the document's stylesheet.", nameof(options));
        var html = new StringBuilder("<!DOCTYPE html>\n<html");
        if (CultureName.Length > 0)
            html.Append(" lang=\"").Append(Escaped(CultureName)).Append('"');
        var title = options.Title is { } given ? Escaped(given) : null;
        html.Append("><head><meta charset=\"utf-8\"><title>").Append(title).Append("</title><style>").Append(BaseCss);
        var deepest = Rows.SelectMany(row => row.Labels).Select(cell => cell.Indent).DefaultIfEmpty(0).Max();
        for (var level = 1; level <= deepest; level++)
            html.Append(CultureInfo.InvariantCulture, $".ex-indent-{level}{{padding-left:{4 + level * 10}pt}}");
        IReadOnlyList<Page> pages = [new Page(0, ValueHeaders.Count, null)];
        if (options.Paper is { } paper)
        {
            // The sides in points, the shorter first, and the paper's name in CSS.
            var (name, shorter, longer) = paper switch
            {
                PivotPaper.A4 => ("A4", 595, 842),
                PivotPaper.A3 => ("A3", 842, 1191),
                PivotPaper.Letter => ("letter", 612, 792),
                PivotPaper.Legal => ("legal", 612, 1008),
                _ => throw new ArgumentOutOfRangeException(nameof(options), paper, "Not a paper a report is cut to."),
            };
            var portrait = options.Orientation == PivotPaperOrientation.Portrait;
            html.Append("@page{size:").Append(name).Append(portrait ? " portrait" : " landscape")
                .Append(";margin:28pt;@bottom-right{content:counter(page) \" / \" counter(pages);font:8pt system-ui,sans-serif}}");
            pages = PagesOf((portrait ? shorter : longer) * 10 - 2 * PageMargin);
        }
        html.Append(options.Css).Append("</style></head><body>");
        if (title is not null)
            html.Append("<h1>").Append(title).Append("</h1>");
        if (Filters.Count > 0)
        {
            html.Append("<table class=\"ex-filters\">");
            foreach (var filter in Filters)
                html.Append("<tr><th scope=\"row\">").Append(Escaped(filter.Caption)).Append("</th><td>").Append(Escaped(filter.Shows)).Append("</td></tr>");
            html.Append("</table>");
        }
        foreach (var page in pages)
            WriteTable(html, page);
        return html.Append("</body></html>\n").ToString();
    }

    // The value columns of one table, from From up to To, and every column's width, the label columns' first.
    private sealed record Page(int From, int To, int[]? Widths);

    // The value columns dealt into tables of at most `usable` tenths of a point: at least one each, however wide.
    private List<Page> PagesOf(int usable)
    {
        static int Natural(int width) => width * CharacterWidth + CellPadding;
        var labels = LabelHeaders.Select((header, column) => Natural(Rows
            .Select(row => TextWidth(row.Labels[column].Text) + (row.Labels[column].Indent * IndentStep + CharacterWidth - 1) / CharacterWidth)
            .Append(TextWidth(header)).Max())).ToArray();
        // The labels take half the page at most, and wrap in it.
        var half = usable / 2;
        if (labels.Sum() > half)
            labels = [.. labels.Select(width => Math.Min(width, half / labels.Length))];
        var room = usable - labels.Sum();
        var widths = ValueHeaders.Select((header, column) => Rows.Select(row => TextWidth(row.Values[column].Text)).Append(TextWidth(header)).Max()).ToArray();
        foreach (var header in HeaderTiers.SelectMany(tier => tier))
        {
            var share = (TextWidth(header.Label) + header.ColumnCount - 1) / header.ColumnCount;
            for (var i = header.FirstColumn; i < header.FirstColumn + header.ColumnCount; i++)
                widths[i] = Math.Max(widths[i], share);
        }
        var values = widths.Select(width => Math.Min(Natural(width), room)).ToArray();
        var pages = new List<Page>();
        var from = 0;
        do
        {
            var to = from;
            var used = 0;
            while (to < values.Length && (to == from || used + values[to] <= room))
                used += values[to++];
            pages.Add(new Page(from, to, [.. labels, .. values[from..to]]));
            from = to;
        }
        while (from < values.Length);
        return pages;
    }

    // The report's table with one page's value columns.
    private void WriteTable(StringBuilder html, Page page)
    {
        var (from, to, widths) = page;
        html.Append("<table class=\"ex-report\"");
        if (widths is not null)
        {
            // Tenths of a point as whole CSS pixels, rounded down, so that a page's columns together stay within it.
            var px = widths.Select(width => width * 2 / 15).ToArray();
            html.Append(CultureInfo.InvariantCulture, $" width=\"{px.Sum()}\"><colgroup>");
            foreach (var width in px)
                html.Append(CultureInfo.InvariantCulture, $"<col width=\"{width}\">");
            html.Append("</colgroup>");
        }
        else
        {
            html.Append('>');
        }
        html.Append("<thead>");
        // The value columns a header of a tier above still covers, by how many more rows.
        var covered = new int[to];
        foreach (var tier in HeaderTiers)
        {
            html.Append("<tr>");
            Blank(html, LabelHeaders.Count);
            PivotTableHeader? HeaderAt(int column) => tier.FirstOrDefault(header => header.FirstColumn <= column && column < header.FirstColumn + header.ColumnCount);
            var column = from;
            while (column < to)
            {
                if (covered[column] > 0)
                {
                    column++;
                    continue;
                }
                var end = column;
                if (HeaderAt(column) is { } header)
                {
                    // A header cut by the page's edge stands again over its columns on the next.
                    end = Math.Min(to, header.FirstColumn + header.ColumnCount);
                    html.Append(CultureInfo.InvariantCulture, $"<th scope=\"colgroup\" colspan=\"{end - column}\"");
                    if (header.RowCount > 1)
                        html.Append(CultureInfo.InvariantCulture, $" rowspan=\"{header.RowCount}\"");
                    html.Append('>').Append(Escaped(header.Label)).Append("</th>");
                    for (var i = column; i < end; i++)
                        covered[i] = header.RowCount;
                }
                else
                {
                    while (end < to && covered[end] == 0 && HeaderAt(end) is null)
                        end++;
                    Blank(html, end - column);
                }
                column = end;
            }
            html.Append("</tr>");
            for (var i = from; i < to; i++)
                covered[i] = Math.Max(0, covered[i] - 1);
        }
        html.Append("<tr>");
        foreach (var header in LabelHeaders)
            html.Append("<th scope=\"col\">").Append(Escaped(header)).Append("</th>");
        for (var i = from; i < to; i++)
            html.Append("<th scope=\"col\" class=\"ex-value\">").Append(Escaped(ValueHeaders[i])).Append("</th>");
        html.Append("</tr></thead><tbody>");
        foreach (var row in Rows)
        {
            html.Append(row.Role switch { PivotRowRole.Item => "<tr>", PivotRowRole.Group => "<tr class=\"ex-group\">", _ => "<tr class=\"ex-total\">" });
            foreach (var cell in row.Labels)
            {
                if (cell.Text.Length == 0)
                {
                    html.Append("<td></td>");
                    continue;
                }
                html.Append("<th scope=\"row\"");
                if (cell.Indent > 0)
                    html.Append(CultureInfo.InvariantCulture, $" class=\"ex-indent-{cell.Indent}\"");
                html.Append('>').Append(Escaped(cell.Text)).Append("</th>");
            }
            for (var i = from; i < to; i++)
                html.Append("<td class=\"ex-value\">").Append(Escaped(row.Values[i].Text)).Append("</td>");
            html.Append("</tr>");
        }
        html.Append("</tbody></table>");
    }

    private static void Blank(StringBuilder html, int columns)
    {
        if (columns == 1)
            html.Append("<td></td>");
        else if (columns > 1)
            html.Append(CultureInfo.InvariantCulture, $"<td colspan=\"{columns}\"></td>");
    }

    private static string Escaped(string text) => text.Replace("&", "&amp;").Replace("<", "&lt;").Replace(">", "&gt;").Replace("\"", "&quot;");

    // How wide a text is in characters: a UTF-16 unit counts one, a wide East Asian character and a character outside the
    // Basic Multilingual Plane two, as the .xlsx writers count it (ADR-0640 section 4).
    private static int TextWidth(string text)
    {
        var width = 0;
        for (var i = 0; i < text.Length; i++)
        {
            var c = text[i];
            if (c is >= '\uD800' and <= '\uDBFF')
            {
                width += 2;
                i++;
            }
            else if (c is (>= '\u1100' and <= '\u115F') or (>= '\u2E80' and <= '\uA4CF') or (>= '\uAC00' and <= '\uD7A3') or (>= '\uF900' and <= '\uFAFF')
                or (>= '\uFE30' and <= '\uFE4F') or (>= '\uFF00' and <= '\uFF60') or (>= '\uFFE0' and <= '\uFFE6'))
            {
                width += 2;
            }
            else
            {
                width++;
            }
        }
        return width;
    }
}
