namespace ExGrid.Data;

/// <summary>
/// The character that separates the fields of a CSV's record, as its Schema declares it (ADR-0064).
/// Only these are read: the three Excel writes, in every locale it writes them, and the pipe that systems
/// other than Excel export with.
/// </summary>
public enum CsvSeparator
{
    /// <summary>A comma, <c>,</c>.</summary>
    Comma,

    /// <summary>A tab.</summary>
    Tab,

    /// <summary>A semicolon, <c>;</c>, which Excel writes where the comma is the decimal point.</summary>
    Semicolon,

    /// <summary>A pipe, <c>|</c>, which many trading and banking systems export with. In Shift-JIS the second
    /// byte of some characters is a pipe's, as <c>ポ</c>'s is; it is read as part of its character.</summary>
    Pipe,
}
