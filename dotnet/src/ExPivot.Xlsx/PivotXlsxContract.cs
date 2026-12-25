using ExPivot.Engine;

namespace ExPivot.Xlsx;

/// <summary>How a report is written (ADR-0640). A property left as it is takes the default its comment names.</summary>
public sealed record PivotXlsxOptions
{
    /// <summary>
    /// The report's display settings: its culture, its words and its Order Key policies, as the application gives them to
    /// its component. The label geometry and the Change Highlight's duration are not used.
    /// <see cref="PivotReportSettings.From(PivotOptions)"/> of a new <see cref="PivotOptions"/> when left out.
    /// </summary>
    public PivotReportSettings? Settings { get; init; }

    /// <summary>The worksheet's name, as Excel names a sheet: 1 to 31 characters, none of <c>[ ] : * ? / \</c>.</summary>
    public string SheetName { get; init; } = "Pivot Report";

    /// <summary>The cap on the answer's leaves, as a report's request carries it (ADR-0066); the request's default when left out.</summary>
    public int? MaxLeaves { get; init; }
}

/// <summary>A Value Field whose number format Excel has no format code for (ADR-0640 §5): its cells are written as
/// numbers in General.</summary>
/// <param name="ValueField">The Value Field, by its place in the layout's Values.</param>
/// <param name="Caption">Its caption in the report.</param>
/// <param name="Format">The .NET format string that was not carried.</param>
public sealed record PivotXlsxNotCarried(int ValueField, string Caption, string Format);

/// <summary>A report written.</summary>
/// <param name="SourceVersion">The Source Version the report was computed from.</param>
/// <param name="RowCount">The report's rows, its filter and header rows not counted.</param>
/// <param name="ColumnCount">The sheet's columns: the label columns and the value columns.</param>
/// <param name="NotCarried">The Value Fields whose number format was not carried; empty when every one was.</param>
public sealed record PivotXlsxResult(string SourceVersion, int RowCount, int ColumnCount, IReadOnlyList<PivotXlsxNotCarried> NotCarried);

/// <summary>How a report is written as a PivotTable of Excel (ADR-0889). A property left as it is takes the default its
/// comment names.</summary>
public sealed record PivotTableXlsxOptions
{
    /// <summary>The report's display settings, as <see cref="PivotXlsxOptions.Settings"/>.</summary>
    public PivotReportSettings? Settings { get; init; }

    /// <summary>The name of the worksheet that holds the PivotTable, as Excel names a sheet.</summary>
    public string SheetName { get; init; } = "Pivot Report";

    /// <summary>The name of the worksheet that holds the records.</summary>
    public string DataSheetName { get; init; } = "Data";

    /// <summary>The cap on the answer's leaves, as a report's request carries it (ADR-0066); the request's default when left out.</summary>
    public int? MaxLeaves { get; init; }
}

/// <summary>What of a field a PivotTable of Excel does not carry (ADR-0889 §5). No figure depends on any.</summary>
public enum PivotTableXlsxLoss
{
    /// <summary>Its slicer, or its timeline. What it filters is carried.</summary>
    Slicer,

    /// <summary>The .NET format string of its Items' labels.</summary>
    Format,

    /// <summary>Its Items with no data, of a date part or a group: those no record at all carries.</summary>
    ItemsWithNoData,
}

/// <summary>A field whose look or slicer a PivotTable of Excel does not carry.</summary>
/// <param name="Field">The field's name in the layout.</param>
/// <param name="What">What of it is not carried.</param>
public sealed record PivotTableXlsxNotCarried(string Field, PivotTableXlsxLoss What);

/// <summary>A report written as a PivotTable of Excel.</summary>
/// <param name="SourceVersion">The Source Version the report was computed from.</param>
/// <param name="RowCount">The report's rows, its filter and header rows not counted.</param>
/// <param name="ColumnCount">The report sheet's columns.</param>
/// <param name="RecordCount">The records the data sheet holds.</param>
/// <param name="NotCarried">The Value Fields whose number format was not carried; empty when every one was.</param>
/// <param name="FieldsNotCarried">What of the fields was not carried; empty when everything was.</param>
public sealed record PivotTableXlsxResult(string SourceVersion, int RowCount, int ColumnCount, int RecordCount,
    IReadOnlyList<PivotXlsxNotCarried> NotCarried, IReadOnlyList<PivotTableXlsxNotCarried> FieldsNotCarried);

/// <summary>Why a report was not written, and nothing was (ADR-0640 §6).</summary>
public enum PivotXlsxRefusal
{
    /// <summary>The report source refused the report, or a report filter's Items: its caps, an Order Key that failed, a
    /// server that did not answer. <see cref="PivotXlsxException.SourceRefusal"/> holds its own refusal.</summary>
    Source,

    /// <summary>The report has more rows than a worksheet's 1,048,576, its filter and header rows counted.</summary>
    TooManyRows,

    /// <summary>The report has more columns than a worksheet's 16,384, its label columns counted.</summary>
    TooManyColumns,

    /// <summary>A label, a header or a caption is longer than the 32,767 characters a cell of Excel holds, or holds half
    /// of a surrogate pair, which a file cannot carry.</summary>
    Text,

    /// <summary>A PivotTable of Excel would not show what the report shows (ADR-0889 §4): an Aggregation Excel has not, Items
    /// Excel would take for one, a date before Excel's calendar. The message names it.</summary>
    PivotTable,
}

/// <summary>A report not written, refused by name (ADR-0640 §6, ADR-0889 §4). Nothing reached the stream.</summary>
public sealed class PivotXlsxException : Exception
{
    /// <summary>A refusal for <paramref name="reason"/>, saying <paramref name="message"/>, with the report source's own
    /// refusal where it gave one.</summary>
    public PivotXlsxException(PivotXlsxRefusal reason, string message, PivotReportRefusal? sourceRefusal = null)
        : base(message)
    {
        Reason = reason;
        SourceRefusal = sourceRefusal;
    }

    /// <summary>Why.</summary>
    public PivotXlsxRefusal Reason { get; }

    /// <summary>The report source's own refusal, when it refused.</summary>
    public PivotReportRefusal? SourceRefusal { get; }
}
