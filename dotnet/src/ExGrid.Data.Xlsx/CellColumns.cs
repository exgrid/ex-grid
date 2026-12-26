using System.Globalization;
using System.Text.RegularExpressions;

namespace ExGrid.Data.Xlsx;

/// <summary>What the cells of a worksheet are read by: the workbook's date system and which of its cell formats show a date.</summary>
internal sealed class CellReading(XlsxReader workbook)
{
    private readonly Dictionary<int, (bool Date, bool Plain)> formats = [];

    /// <summary>Whether the workbook counts its dates from 1904.</summary>
    public bool Date1904 { get; } = workbook.Date1904;

    /// <summary>Whether the cell's number format shows its number as a date.</summary>
    public bool ShowsDate(in XlsxCell cell) => Format(cell.StyleIndex).Date;

    /// <summary>Whether the cell's number format shows <paramref name="number"/> as the number itself: <c>General</c> and
    /// <c>@</c>, and <c>0</c> of a whole one.</summary>
    public bool ShowsItself(in XlsxCell cell, double number)
        => Format(cell.StyleIndex) is { Plain: true } && (Id(cell.StyleIndex) is not 1 || Math.Truncate(number) == number);

    private int Id(int style) => workbook.Styles.CellFormats[style].NumberFormatId;

    private (bool Date, bool Plain) Format(int style)
    {
        if (formats.TryGetValue(style, out var known))
            return known;
        var id = Id(style);
        var code = workbook.Styles.NumberFormats.GetValueOrDefault(id);
        // The built-in General (0), 0 (1) and @ (49), which a file may also write as a format of its own.
        var plain = code is null ? id is 0 or 1 or 49 : code.Equals("General", StringComparison.OrdinalIgnoreCase) || code == "@";
        return formats[style] = (DateFormats.ShowsDate(id, code), plain);
    }

    /// <summary>
    /// The Decimal a number is (ADR-0560): its fifteen significant digits, which are what Excel holds and shows, so
    /// <c>0.28999999999999998</c>, as Excel writes the double nearest 0.29, is 0.29. One written as whole digits alone is that
    /// whole number whatever their count: Excel itself writes no more than fifteen before it turns to an exponent, so more of
    /// them are another writer's, and meant. False where it is beyond a Decimal, or so near zero that it would read as 0.
    /// </summary>
    /// <param name="written">The number as the file writes it.</param>
    /// <param name="number">The double it is.</param>
    /// <param name="value">The Decimal.</param>
    public static bool TryDecimal(string written, double number, out decimal value)
    {
        value = 0;
        // 2^96 is the first whole number past a Decimal.
        if (Math.Abs(number) >= Math.ScaleB(1, 96))
            return false;
        if (!written.AsSpan(written.StartsWith('-') ? 1 : 0).ContainsAnyExceptInRange('0', '9')
            && decimal.TryParse(written, NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out value))
        {
            return true;
        }
        value = DecimalReading.Of(number);
        return value != 0 || number == 0;
    }

    /// <summary>A number's text, invariant, as <see cref="TryDecimal"/> reads it; null where no Decimal holds it.</summary>
    public static string? NumberText(string written, double number)
        => TryDecimal(written, number, out var value) ? value.ToString(CultureInfo.InvariantCulture) : null;
}

/// <summary>
/// One declared column being read (ADR-1002): it turns each cell into a value of its kind and appends it, or says why it is not
/// one. Nothing is turned from one kind into another.
/// </summary>
internal abstract class CellColumn(CellReading reading, IReadOnlyList<string> blanks)
{
    private const int Shown = 60;

    protected CellReading Reading { get; } = reading;

    /// <summary>The column of a declared kind, appending to the Snapshot being built.</summary>
    public static CellColumn Of(XlsxSchemaColumn column, IReadOnlyList<string> blanks, SnapshotColumnsBuilder builder, CellReading reading)
        => column.Kind switch
        {
            SnapshotKind.Text => new TextCells(builder.Text(column.Name, column.Caption), reading, blanks),
            SnapshotKind.Decimal => new DecimalCells(builder.Decimal(column.Name, column.Caption), reading, blanks),
            SnapshotKind.Double => new DoubleCells(builder.Double(column.Name, column.Caption), reading, blanks),
            SnapshotKind.Integer => new IntegerCells(builder.Integer(column.Name, column.Caption), reading, blanks),
            SnapshotKind.Date => new DateCells(builder.Date(column.Name, column.Caption), reading, blanks),
            SnapshotKind.Boolean => new BooleanCells(builder.Boolean(column.Name, column.Caption), reading, blanks),
            _ => throw new InvalidOperationException($"{column.Kind} is not a kind."),
        };

    /// <summary>Appends the cell's value; the reason it is not one of the column's kind, or null.</summary>
    public string? Append(in XlsxCell cell)
    {
        var text = TextOf(cell);
        if (text is not null)
        {
            if (text.Length == 0 || blanks.Contains(text, StringComparer.Ordinal))
            {
                AppendBlank();
                return null;
            }
            return AppendText(text);
        }
        if (cell.Value is not { } value)
        {
            if (cell.Formula is not null)
                return "its Formula has no saved Value; open the workbook in Excel and save it";
            AppendBlank();
            return null;
        }
        switch (cell.Type)
        {
            case XlsxCellType.Number:
                if (!double.TryParse(value, NumberStyles.Float, CultureInfo.InvariantCulture, out var number) || !double.IsFinite(number))
                    return $"{Quoted(value)} is not a number";
                return AppendNumber(cell, value, number);
            case XlsxCellType.Boolean:
                return value switch
                {
                    "1" or "true" => AppendBoolean(true),
                    "0" or "false" => AppendBoolean(false),
                    _ => $"{Quoted(value)} is not a boolean",
                };
            case XlsxCellType.Error:
                if (!blanks.Contains(value, StringComparer.Ordinal))
                    return $"{value} is an Error Value, which none of its blank texts names";
                AppendBlank();
                return null;
            default:
                return AppendIsoDate(value);
        }
    }

    /// <summary>Appends a Blank, for a cell the row does not have.</summary>
    public abstract void AppendBlank();

    protected abstract string? AppendText(string text);

    protected abstract string? AppendNumber(in XlsxCell cell, string written, double number);

    protected abstract string? AppendBoolean(bool value);

    protected abstract string? AppendIsoDate(string written);

    /// <summary>A text cell's text, empty for one that holds none, and null for a cell that is not text.</summary>
    public static string? TextOf(in XlsxCell cell) => cell.Type switch
    {
        XlsxCellType.SharedString or XlsxCellType.InlineString => cell.Text ?? "",
        XlsxCellType.FormulaString => cell.Value ?? "",
        _ => null,
    };

    /// <summary>A text in single quotes, as a refusal shows it, a long one cut short.</summary>
    protected static string Quoted(string text) => text.Length <= Shown ? $"'{text}'" : $"'{text[..(Shown - 1)]}…'";

    protected static string Named(string written, double number) => CellReading.NumberText(written, number) ?? written;

    protected static string Spelled(bool value) => value ? "TRUE" : "FALSE";
}

internal sealed class TextCells(TextColumnBuilder column, CellReading reading, IReadOnlyList<string> blanks) : CellColumn(reading, blanks)
{
    public override void AppendBlank() => column.AppendBlank();

    protected override string? AppendText(string text)
    {
        column.Append(text);
        return null;
    }

    protected override string? AppendNumber(in XlsxCell cell, string written, double number)
    {
        if (Reading.ShowsDate(cell))
            return $"{Named(written, number)} is a date by its number format, not text";
        if (CellReading.NumberText(written, number) is not { } text)
            return $"{written} is a number no text of fifteen digits holds";
        if (!Reading.ShowsItself(cell, number))
            return $"{text} is a number, and its number format does not show it as '{text}'";
        column.Append(text);
        return null;
    }

    protected override string? AppendBoolean(bool value) => AppendText(Spelled(value));

    protected override string? AppendIsoDate(string written) => $"{Quoted(written)} is a date, not text";
}

/// <summary>What the three kinds of number share: a cell that is not a number is refused, a date among them.</summary>
internal abstract class NumberCells(CellReading reading, IReadOnlyList<string> blanks) : CellColumn(reading, blanks)
{
    protected sealed override string? AppendText(string text) => $"{Quoted(text)} is text, not a number";

    protected sealed override string? AppendNumber(in XlsxCell cell, string written, double number)
        => Reading.ShowsDate(cell) ? $"{Named(written, number)} is a date by its number format, not a number" : Append(written, number);

    protected sealed override string? AppendBoolean(bool value) => $"{Spelled(value)} is not a number";

    protected sealed override string? AppendIsoDate(string written) => $"{Quoted(written)} is a date, not a number";

    protected abstract string? Append(string written, double number);
}

internal sealed class DecimalCells(DecimalColumnBuilder column, CellReading reading, IReadOnlyList<string> blanks) : NumberCells(reading, blanks)
{
    public override void AppendBlank() => column.AppendBlank();

    protected override string? Append(string written, double number)
    {
        if (!CellReading.TryDecimal(written, number, out var value))
            return $"{written} is a number no Decimal holds";
        column.Append(value);
        return null;
    }
}

internal sealed class DoubleCells(DoubleColumnBuilder column, CellReading reading, IReadOnlyList<string> blanks) : NumberCells(reading, blanks)
{
    public override void AppendBlank() => column.AppendBlank();

    protected override string? Append(string written, double number)
    {
        column.Append(number);
        return null;
    }
}

internal sealed class IntegerCells(IntegerColumnBuilder column, CellReading reading, IReadOnlyList<string> blanks) : NumberCells(reading, blanks)
{
    public override void AppendBlank() => column.AppendBlank();

    protected override string? Append(string written, double number)
    {
        if (!CellReading.TryDecimal(written, number, out var value))
            return $"{written} is a number no Integer holds";
        if (decimal.Truncate(value) != value)
            return $"{Named(written, number)} is not an integer";
        if (value is < long.MinValue or > long.MaxValue)
            return $"{written} is a number no Integer holds";
        column.Append((long)value);
        return null;
    }
}

internal sealed partial class DateCells(DateColumnBuilder column, CellReading reading, IReadOnlyList<string> blanks) : CellColumn(reading, blanks)
{
    private const double DayMilliseconds = 86_400_000;

    // The days a serial of 1900's system counts from 1 January 0001 to the day before its serial 1; from serial 61 on it is one
    // day more than the days there were, for the 29 February 1900 the system counts and no calendar has.
    private const long DaysBefore1900 = 693_594;

    /// <summary>The serial of 1 January 10000, the first day a Date does not hold.</summary>
    private const long PastTheLastDay = 2_958_466;

    private static readonly string[] Formats = ["yyyy-MM-dd", "yyyy-MM-ddTHH:mm:ss.FFFFFFF"];

    // [0-9], never \d: ISO 8601 writes no other script's digits.
    [GeneratedRegex(@"^[0-9]{4}-[0-9]{2}-[0-9]{2}(?:T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{1,7})?(?<offset>Z|[+-][0-9]{2}(?::?[0-9]{2})?)?)?\z", RegexOptions.CultureInvariant)]
    private static partial Regex Shape();

    public override void AppendBlank() => column.AppendBlank();

    protected override string? AppendText(string text) => $"{Quoted(text)} is text, not a date";

    protected override string? AppendNumber(in XlsxCell cell, string written, double number)
    {
        if (!Reading.ShowsDate(cell))
            return $"{Named(written, number)} is a number, and its number format does not show it as a date";
        if (number < 0 || number >= PastTheLastDay)
            return $"{Named(written, number)} counts no day of Excel's calendar";
        var day = Math.Floor(number);
        // To the millisecond, as Excel shows a time at its finest: a serial's fifteen digits hold no more of it.
        var time = (long)Math.Round((number - day) * DayMilliseconds, MidpointRounding.AwayFromZero);
        var serial = (long)day + (Reading.Date1904 ? DateFormats.Days1904 : 0);
        if (time == (long)DayMilliseconds)
        {
            serial++;
            time = 0;
        }
        if (serial == 0)
            return $"{Named(written, number)} is a time of day with no date";
        if (serial == 60)
            return "60 is 29 February 1900 in Excel's calendar, a day there never was";
        if (serial >= PastTheLastDay)
            return $"{Named(written, number)} counts no day of Excel's calendar";
        column.AppendTicks((DaysBefore1900 + serial - (serial > 60 ? 1 : 0)) * TimeSpan.TicksPerDay + time * TimeSpan.TicksPerMillisecond);
        return null;
    }

    protected override string? AppendBoolean(bool value) => $"{Spelled(value)} is not a date";

    protected override string? AppendIsoDate(string written)
    {
        // A cell has no time zone: an offset is the writer's own, and the clock beside it the one its reader saw.
        var shape = Shape().Match(written);
        if (shape.Success && DateReading.TryExact(written.AsSpan(0, written.Length - shape.Groups["offset"].Length), Formats, CultureInfo.InvariantCulture, DateTimeStyles.None, out DateTime date))
        {
            column.AppendTicks(date.Ticks);
            return null;
        }
        return $"{Quoted(written)} is not a date written as ISO 8601 writes one";
    }
}

internal sealed class BooleanCells(BooleanColumnBuilder column, CellReading reading, IReadOnlyList<string> blanks) : CellColumn(reading, blanks)
{
    public override void AppendBlank() => column.AppendBlank();

    protected override string? AppendText(string text) => $"{Quoted(text)} is text, not a boolean";

    protected override string? AppendNumber(in XlsxCell cell, string written, double number)
        => $"{Named(written, number)} is {(Reading.ShowsDate(cell) ? "a date by its number format" : "a number")}, not a boolean";

    protected override string? AppendBoolean(bool value)
    {
        column.Append(value);
        return null;
    }

    protected override string? AppendIsoDate(string written) => $"{Quoted(written)} is a date, not a boolean";
}
