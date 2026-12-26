using System.Globalization;
using System.Numerics;

namespace ExGrid.Exports;

/// <summary>What a value of a row is in a file (ADR-1004).</summary>
internal enum ExportKind
{
    Blank,
    Text,

    /// <summary>In invariant digits; not <see cref="ExportValue.Flag"/> for NaN and the infinities, which no spreadsheet has
    /// a number for.</summary>
    Number,

    /// <summary>What <see cref="ExportValue.Flag"/> says.</summary>
    Boolean,
    Date,
}

/// <summary>
/// The one reading of a row's value that the CSV and the <c>.xlsx</c> writers share (ADR-1004), compiled into each package
/// that writes one. The Script Core's writers read a value the same way (<c>packages/shared/src/export-value.ts</c>), held by
/// the shared cases under <c>tests/cases/export</c>. A value is read by what it is, never by what its column declares: the
/// file says what the row holds.
/// </summary>
internal readonly record struct ExportValue(ExportKind Kind, string Text = "", bool Flag = false, ExportDate Date = default)
{
    public static ExportValue Of(object? value) => value switch
    {
        null or DBNull => new(ExportKind.Blank),
        string text => new(ExportKind.Text, text),
        bool flag => new(ExportKind.Boolean, Flag: flag),
        decimal number => new(ExportKind.Number, number.ToString(CultureInfo.InvariantCulture), Flag: true),
        // Adding zero makes a negative zero the zero it reads as.
        double number => new(ExportKind.Number, (number + 0.0).ToString("R", CultureInfo.InvariantCulture), Flag: double.IsFinite(number)),
        float number => new(ExportKind.Number, (number + 0.0f).ToString("R", CultureInfo.InvariantCulture), Flag: float.IsFinite(number)),
        Half number => new(ExportKind.Number, number.ToString("R", CultureInfo.InvariantCulture), Flag: Half.IsFinite(number)),
        sbyte or byte or short or ushort or int or uint or long or ulong or Int128 or UInt128 or BigInteger
            => new(ExportKind.Number, ((IFormattable)value).ToString(null, CultureInfo.InvariantCulture), Flag: true),
        DateOnly day => new(ExportKind.Date, Date: new(day.ToDateTime(TimeOnly.MinValue), Timed: false, Offset: null)),
        DateTime clock => new(ExportKind.Date, Date: new(clock, Timed: true, Offset: null)),
        DateTimeOffset moment => new(ExportKind.Date, Date: new(moment.DateTime, Timed: true, moment.Offset)),
        TimeOnly time => new(ExportKind.Text, time.ToString("HH:mm:ss.FFFFFFF", CultureInfo.InvariantCulture)),
        IFormattable other => new(ExportKind.Text, other.ToString(null, CultureInfo.InvariantCulture)),
        _ => new(ExportKind.Text, value.ToString() ?? ""),
    };

    /// <summary>Whether a file carries <paramref name="text"/>: no half of a surrogate pair without the other, which UTF-8 has
    /// no bytes for.</summary>
    public static bool IsWhole(string text)
    {
        var at = text.AsSpan().IndexOfAnyInRange('\uD800', '\uDFFF');
        if (at < 0)
            return true;
        for (var i = at; i < text.Length; i++)
        {
            if (!char.IsSurrogate(text[i]))
                continue;
            if (i + 1 >= text.Length || !char.IsSurrogatePair(text[i], text[i + 1]))
                return false;
            i++;
        }
        return true;
    }
}

/// <summary>A day, and a time of it where the value has one, as the clock of its own offset shows it.</summary>
internal readonly record struct ExportDate(DateTime Clock, bool Timed, TimeSpan? Offset)
{
    /// <summary><c>+09:00</c>, or empty where the value carries no offset.</summary>
    public string OffsetText => Offset is { } offset
        ? (offset < TimeSpan.Zero ? "-" : "+") + offset.ToString(@"hh\:mm", CultureInfo.InvariantCulture)
        : "";

    /// <summary>The date's text: <c>2026-09-30</c>, <c>2026-09-30 12:00:00</c>, <c>2026-09-30 12:00:00.5+09:00</c>. The day and
    /// the time stand a space apart, as the grid shows them, which spreadsheets and databases read as one moment.</summary>
    public string Text => Clock.ToString(Timed ? "yyyy-MM-dd HH:mm:ss.FFFFFFF" : "yyyy-MM-dd", CultureInfo.InvariantCulture) + OffsetText;
}
