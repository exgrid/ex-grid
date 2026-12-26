namespace ExGrid.Data;

/// <summary>
/// The character a CSV's field is quoted with, as its Schema declares it (ADR-1001): a field that holds a
/// separator, a line break or a quote is written between two of them, and a quote in it twice.
/// </summary>
public enum CsvQuote
{
    /// <summary>A double quote, <c>"</c>, as RFC 4180 and Excel write it.</summary>
    Double,

    /// <summary>A single quote, <c>'</c>.</summary>
    Single,

    /// <summary>None: the file quotes nothing, and a quote in it is a character like any other, as in the
    /// tab-separated files many databases export.</summary>
    None,
}
