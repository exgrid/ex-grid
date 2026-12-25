using System.Text;
using System.Text.RegularExpressions;

namespace ExPivot.Engine;

/// <summary>What a value cell of a report's CSV holds.</summary>
public enum PivotCsvValues
{
    /// <summary>The number in full, in invariant digits.</summary>
    Number = 0,

    /// <summary>The text the report shows.</summary>
    Text,
}

/// <summary>How a report's CSV is written (<see cref="PivotReportTable.ToCsv"/>).</summary>
public sealed record PivotCsvOptions
{
    /// <summary>What a value cell holds; <see cref="PivotCsvValues.Number"/> unless set.</summary>
    public PivotCsvValues Values { get; init; }

    /// <summary>Whether the report filters stand above the report, a row each and an empty row after them.</summary>
    public bool Filters { get; init; } = true;

    /// <summary>What separates the fields: a comma, a semicolon or a tab. An Excel under a culture with a decimal comma opens
    /// semicolons.</summary>
    public char Delimiter { get; init; } = ',';

    /// <summary>Puts a single quote (<c>'</c>) before every field a spreadsheet would read as a formula: one that begins with
    /// <c>=</c>, <c>+</c>, <c>-</c> or <c>@</c>, their full-width forms, a tab, a carriage return or a line feed, and is not a
    /// number in invariant digits, so <c>-5</c> is written as it is (ADR-0591). Off unless asked: it changes the text the file
    /// carries, and a file read back by a program keeps the quote.</summary>
    public bool SanitizeFormulas { get; init; }
}

public sealed partial class PivotReportTable
{
    /// <summary>
    /// The report as CSV (ADR-0886), laid out as the <c>.xlsx</c> sheet lays it out: the report filters and an empty row, the
    /// header's tiers, the leaf headers, the rows. A byte-order mark first, so Excel reads it as UTF-8, and rows ended by CR LF.
    /// </summary>
    /// <param name="options">What is written, and how.</param>
    /// <exception cref="ArgumentOutOfRangeException">The delimiter is not a comma, a semicolon or a tab.</exception>
    public string ToCsv(PivotCsvOptions? options = null)
    {
        options ??= new PivotCsvOptions();
        var delimiter = options.Delimiter;
        if (delimiter is not (',' or ';' or '\t'))
            throw new ArgumentOutOfRangeException(nameof(options), delimiter, $"'{delimiter}' is not a comma, a semicolon or a tab, which are what separates a report's fields.");
        var csv = new StringBuilder("\uFEFF");
        void Line(IEnumerable<string> fields)
        {
            csv.AppendJoin(delimiter, fields.Select(Field));
            csv.Append("\r\n");
        }
        string Field(string text)
        {
            var safe = options.SanitizeFormulas && text.Length > 0 && "=+-@\uFF1D\uFF0B\uFF0D\uFF20\t\r\n".Contains(text[0]) && !PlainNumber().IsMatch(text) ? "'" + text : text;
            return safe.Contains(delimiter) || safe.AsSpan().IndexOfAny("\"\r\n") >= 0 ? "\"" + safe.Replace("\"", "\"\"") + "\"" : safe;
        }

        if (options.Filters && Filters.Count > 0)
        {
            foreach (var filter in Filters)
                Line([filter.Caption, filter.Shows]);
            csv.Append("\r\n");
        }
        foreach (var tier in HeaderTiers)
        {
            var cells = new string[LabelHeaders.Count + ValueHeaders.Count];
            Array.Fill(cells, "");
            // A header stands in the first cell of its span, as in the .xlsx.
            foreach (var header in tier)
                cells[LabelHeaders.Count + header.FirstColumn] = header.Label;
            Line(cells);
        }
        Line([.. LabelHeaders, .. ValueHeaders]);
        foreach (var row in Rows)
            Line([.. row.Labels.Select(cell => cell.Text), .. row.Values.Select(cell => options.Values == PivotCsvValues.Text ? cell.Text : cell.Raw)]);
        return csv.ToString();
    }

    // What is a value whatever its sign (ADR-0591), as ExChart's CSV reads one.
    [GeneratedRegex(@"^[+-]?(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[eE][+-]?[0-9]+)?\z", RegexOptions.CultureInvariant)]
    private static partial Regex PlainNumber();
}
