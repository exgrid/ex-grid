using System.Diagnostics.CodeAnalysis;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using ExSheet.Engine.Formulas;

namespace ExSheet.Engine;

/// <summary>
/// An Excel number format code, such as <c>#,##0.00</c>, <c>0%</c> or <c>yyyy-mm-dd</c> (ADR-0046).
/// The code is written in Excel's stored, invariant form — <c>,</c> groups thousands and <c>.</c>
/// marks decimals — and shown with the Sheet's culture's separators and month and day names.
/// </summary>
/// <remarks>
/// The subset read: up to four sections (positive; negative; zero; text), where a text section
/// (<c>@</c>) may also end a format of two or three, as in <c>0;[Red]@</c>; the digit placeholders
/// <c>0 # ?</c>, the decimal point, thousands separators and scaling commas, <c>%</c>, scientific
/// <c>E+00</c> (in thousands' powers with <c>##0.0E+0</c>), <c>@</c>, quoted text, <c>\</c> escapes, <c>_</c>
/// spacing, and the date and time codes <c>y m d h s</c> with <c>AM/PM</c> and <c>A/P</c>. A
/// colour named at the start of a section (<c>[Red]</c>, <c>[Blue]</c>, …) is kept in the code,
/// so the format goes back to Excel intact, and formatting a Value answers it with the text when
/// that section shows the Value, to be painted over the Font colour
/// (<see cref="NumberFormatColour"/>, ADR-0071). A numbered colour (<c>[Color10]</c>, in any case
/// and any section) is refused, as Excel refused it (FMT-075..077, ADR-0047 third run). Beside those it
/// reads what the files of a working day hold (ADR-0830): <c>*</c> fill, conditions, a currency or a
/// locale in brackets, elapsed time, fractions of a second and of a number, <c>General</c> among text,
/// and the Japanese eras. A code outside the subset — another calendar or other digits, a locale whose
/// names the engine lacks, unquoted letters — is refused rather than shown some other way.
/// </remarks>
public sealed partial class NumberFormat : IEquatable<NumberFormat>
{
    private readonly Section[] _sections;

    private NumberFormat(string code, Section[] sections, bool isUnread = false)
    {
        IsUnread = isUnread;
        Code = code;
        _sections = sections;
    }

    /// <summary>Excel's <c>General</c>: at most 15 significant digits, the culture's decimal separator.</summary>
    public static NumberFormat General { get; } = new("General", []);

    /// <summary>
    /// A code the engine does not read, kept as an <c>.xlsx</c> file spells it (ADR-0835): a Value takes General in its place,
    /// and the cell is marked. Of a built-in format whose code the file does not spell out, <c>Number Format 44</c> names its id.
    /// </summary>
    /// <exception cref="ArgumentException">The engine reads the code.</exception>
    public static NumberFormat Unread(string code) =>
        TryParse(code, out _, out _) ? throw new ArgumentException($"The engine reads the Number Format '{code}'.", nameof(code)) : new(code, [], isUnread: true);

    /// <summary>Whether the code is one the engine does not read, kept as a file spells it (<see cref="Unread"/>; ADR-0835).</summary>
    public bool IsUnread { get; }

    /// <summary>The code as given, such as <c>#,##0.00</c>.</summary>
    public string Code { get; }

    /// <summary>Whether this is <c>General</c>.</summary>
    public bool IsGeneral => _sections.Length == 0 && !IsUnread;

    /// <summary>Whether a number shows as a date or time: its first section holds date or time codes.</summary>
    public bool IsDate => _sections.Length > 0 && _sections[0].Kind == SectionKind.Date;

    /// <summary>Whether a number shows as a date with no time of day: date codes and no hour, second or AM/PM.</summary>
    internal bool IsDateOnly => IsDate && !_sections[0].HasTime;

    /// <summary>Whether a number shows as a percentage: its first section holds <c>%</c>.</summary>
    public bool IsPercent => _sections.Length > 0 && _sections[0].Percent > 0;

    /// <summary>Reads a format code.</summary>
    /// <exception cref="FormatException">The code is outside the subset ExSheet shows as Excel does.</exception>
    public static NumberFormat Parse(string code) =>
        TryParse(code, out var format, out var reason) ? format : throw new FormatException($"The number format '{code}' is not supported: {reason}");

    /// <summary>Reads a format code, saying why when it cannot.</summary>
    public static bool TryParse(string code, [NotNullWhen(true)] out NumberFormat? format, [NotNullWhen(false)] out string? reason)
    {
        ArgumentNullException.ThrowIfNull(code);
        format = null;
        if (code.Equals("General", StringComparison.OrdinalIgnoreCase))
        {
            format = General;
            reason = null;
            return true;
        }
        code = UpperCaseAmPm(code);
        var parts = SplitSections(code, out reason);
        if (parts is null) return Refuse(out reason, reason);
        if (parts.Count > 4)
        {
            reason = "a format has at most four sections.";
            return false;
        }
        var sections = new Section[parts.Count];
        for (var i = 0; i < parts.Count; i++)
        {
            var section = Section.Parse(parts[i], out reason);
            if (section is null) return Refuse(out reason, reason);
            if (section.Kind == SectionKind.Text && i < parts.Count - 1)
            {
                reason = "@ belongs in the last section.";
                return false;
            }
            if (i == 3 && section.Kind is not (SectionKind.Text or SectionKind.Literal or SectionKind.General))
            {
                reason = "the fourth section is for text.";
                return false;
            }
            sections[i] = section;
        }
        reason = ConditionsRefused(sections);
        if (reason is not null) return false;
        format = new NumberFormat(code, sections);
        reason = null;
        return true;
    }

    /// <summary>Whether a number shows in Excel's General form: the format is General, or holds only a text section (<c>@</c>).</summary>
    internal bool ShowsNumbersAsGeneral => NumberSections == 0;

    /// <summary>Whether the width a number is shown in changes its text: General alone, and General among a section's text.</summary>
    internal bool FitsNumbers => ShowsNumbersAsGeneral || _sections.Any(section => section.Kind == SectionKind.General);

    /// <summary>
    /// How many sections show numbers. A text section (<c>@</c>) that ends a format of fewer than
    /// four shows none, so <c>0;[Red]@</c> shows every number by its first section, as a format
    /// of one section does (case 3b of the eleventh Windows run, ADR-0071).
    /// </summary>
    private int NumberSections => _sections.Length is > 0 and < 4 && _sections[^1].Kind == SectionKind.Text ? _sections.Length - 1 : _sections.Length;

    /// <summary>The section that shows text: the fourth, or a text section that ends a shorter format; <see langword="null"/> when there is none.</summary>
    private Section? TextSection => _sections.Length == 4 ? _sections[3] : _sections.Length > 0 && _sections[^1].Kind == SectionKind.Text ? _sections[^1] : null;

    /// <summary>
    /// A Value as this format shows it in a column <paramref name="characters"/> wide, each
    /// character charged one digit width (ADR-0047): a number in General is fitted to the width
    /// as Excel's General fits it, and any other number whose text is longer than the width
    /// cannot be shown (<c>####</c>, ADR-0016). Text, booleans and Error Values are never fitted.
    /// The colour is the section's, as <see cref="Format(Value, CultureInfo, int?)"/> answers it, and a
    /// number that cannot be shown keeps it; General fitted to the width uses no section and has none.
    /// </summary>
    internal FormattedValue FormatIn(Value value, CultureInfo culture, int characters)
    {
        culture = HeldCulture.Of(culture);
        if (value.Kind != ValueKind.Number) return Format(value, culture);
        if (ShowsNumbersAsGeneral)
        {
            return NumberText.General(value.Number, characters, culture) is { } fitted ? new(fitted, false, null) : new("", true, null);
        }
        var shown = Format(value, culture, characters);
        return shown.CannotShow || shown.Text.Length > characters ? new("", true, shown.Colour) : shown;
    }

    /// <summary>
    /// Excel's built-in short date, <c>m/d/yyyy</c> in the invariant codes: what a typed date
    /// records under every culture, as Excel was observed to record it (en-US, en-GB, de-DE and
    /// ja-JP alike). It is not the pattern it spells: it shows a date in the Sheet culture's own
    /// short-date pattern (<c>2026/09/26</c> under ja-JP, <c>26.09.2026</c> under de-DE), as
    /// Excel's built-in format 14 shows in the system's pattern.
    /// </summary>
    internal static NumberFormat ShortDate { get; } = Parse(ShortDateCode);

    /// <summary>Excel's built-in short date with a time (<c>m/d/yyyy h:mm</c>, format 22), which shows the culture's short date and then the time.</summary>
    internal static NumberFormat ShortDateTime { get; } = Parse(ShortDateTimeCode);

    private const string ShortDateCode = "m/d/yyyy";
    private const string ShortDateTimeCode = "m/d/yyyy h:mm";

    private static readonly Dictionary<(string Culture, bool Time), NumberFormat> ShortDates = [];

    /// <summary>Excel's built-in day and month name (<c>d-mmm</c>, format 16), which a date typed without its year records.</summary>
    private const string DayMonthCode = "d-mmm";

    /// <summary>
    /// The built-in <c>d-mmm</c> as it shows under de-DE: <c>dd. mmm</c>, as Excel was observed to
    /// show <c>26-Okt</c> and <c>5-Okt</c> typed there, <c>26. Okt</c> and <c>05. Okt</c>
    /// (TYPED-040, TYPED-050; ADR-0047 second and third runs), German Excel's <c>TT. MMM</c>.
    /// </summary>
    private static readonly NumberFormat GermanDayMonth = Parse("dd. mmm");

    /// <summary>
    /// The built-in <c>d-mmm</c> under a culture whose short date writes the day with two digits:
    /// <c>dd-mmm</c>, as Excel was observed to show <c>5-Oct</c> typed under en-GB,
    /// <c>05-Oct</c> (TYPED-051, ADR-0047 third run).
    /// </summary>
    private static readonly NumberFormat TwoDigitDayMonth = Parse("dd-mmm");

    /// <summary>
    /// The built-in <c>d-mmm</c> in the culture's own form (ADR-0047, third run): German Excel's
    /// under de-DE, the day with two digits where the culture's short date writes it so (en-GB),
    /// and as it is spelled otherwise (observed under en-US); <see langword="null"/> for any other
    /// format, or where the culture's form is the code itself.
    /// </summary>
    private NumberFormat? DayMonthIn(CultureInfo culture)
    {
        if (!string.Equals(Code, DayMonthCode, StringComparison.OrdinalIgnoreCase)) return null;
        if (culture.Name == "de-DE") return GermanDayMonth;
        return culture.DateTimeFormat.ShortDatePattern.Contains("dd", StringComparison.Ordinal) ? TwoDigitDayMonth : null;
    }

    /// <summary>
    /// The pattern the built-in short date (and short date with time, and <c>d-mmm</c>) shows in under
    /// <paramref name="culture"/>; <see langword="null"/> for any other format, or where the
    /// culture's pattern is the code itself.
    /// </summary>
    private NumberFormat? ShortDateIn(CultureInfo culture)
    {
        if (DayMonthIn(culture) is { } dayMonth) return dayMonth;
        var time = string.Equals(Code, ShortDateTimeCode, StringComparison.OrdinalIgnoreCase);
        if (!time && !string.Equals(Code, ShortDateCode, StringComparison.OrdinalIgnoreCase)) return null;
        lock (ShortDates)
        {
            if (!ShortDates.TryGetValue((culture.Name, time), out var local))
            {
                var code = ConstantParser.DateCode(culture) + (time ? " h:mm" : "");
                local = string.Equals(code, Code, StringComparison.Ordinal) || !TryParse(code, out var parsed, out _) ? this : parsed;
                ShortDates[(culture.Name, time)] = local;
            }
            return ReferenceEquals(local, this) || string.Equals(local.Code, Code, StringComparison.Ordinal) ? null : local;
        }
    }

    /// <summary>
    /// Excel's built-in date with the month's name (<c>d-mmm-yy</c>, format 15): what Ctrl+#
    /// records under every culture, and what a date typed with a month name and a year records.
    /// </summary>
    private const string DayMonthYearCode = "d-mmm-yy";

    /// <summary>Excel's built-in hour and minute (<c>h:mm</c>, format 20): what Ctrl+Shift+@ records where the culture's own time is 24-hour.</summary>
    private const string HourMinuteCode = "h:mm";

    private static readonly Dictionary<(string Culture, string Code), NumberFormat> DatesAndTimes = [];

    /// <summary>
    /// The built-ins 15 and 20 in <paramref name="culture"/>'s own form, as the twelfth Windows run
    /// read them (ADR-0071, case 19); <see langword="null"/> for any other format, or where the
    /// culture's form is the code itself. Like the built-in short date and currency, each is
    /// recorded in its invariant code and is not the pattern it spells.
    /// <list type="bullet">
    /// <item><c>d-mmm-yy</c> writes the day with two digits where the culture's short date does, as
    /// the built-in <c>d-mmm</c> does: <c>05-Jan-26</c> under en-GB, <c>5-Jan-26</c> under en-US,
    /// and <c>05-1-26</c> under ja-JP, where <c>mmm</c> is the month's number
    /// (<see cref="AbbreviatedMonthNamesOf"/>).</item>
    /// <item><c>h:mm</c> writes the hour with two digits where the culture's short time does:
    /// <c>09:05</c> under en-GB, <c>9:05</c> under en-US and ja-JP.</item>
    /// </list>
    /// </summary>
    private NumberFormat? DateOrTimeIn(CultureInfo culture)
    {
        string code;
        if (string.Equals(Code, DayMonthYearCode, StringComparison.OrdinalIgnoreCase))
        {
            var day = culture.DateTimeFormat.ShortDatePattern.Contains("dd", StringComparison.Ordinal) ? "dd" : "d";
            code = $"{day}-mmm-yy";
        }
        else if (string.Equals(Code, HourMinuteCode, StringComparison.OrdinalIgnoreCase))
        {
            var time = culture.DateTimeFormat.ShortTimePattern;
            code = time.Contains("HH", StringComparison.Ordinal) || time.Contains("hh", StringComparison.Ordinal) ? "hh:mm" : HourMinuteCode;
        }
        else
        {
            return null;
        }
        if (string.Equals(code, Code, StringComparison.Ordinal)) return null;
        lock (DatesAndTimes)
        {
            if (!DatesAndTimes.TryGetValue((culture.Name, code), out var local))
            {
                local = Parse(code);
                DatesAndTimes[(culture.Name, code)] = local;
            }
            return local;
        }
    }

    /// <summary>
    /// Excel's built-in currency format under <paramref name="culture"/>: what Ctrl+Shift+$
    /// records (ADR-0071; the eleventh Windows run, cases 18 and 20). It is format 8,
    /// <c>$#,##0.00_);[Red]($#,##0.00)</c> in the invariant codes, or format 6,
    /// <c>$#,##0_);[Red]($#,##0)</c>, where the culture's currency has no decimals, as Excel chose
    /// under ja-JP. Like the built-in short date, it is recorded in those codes and is not the
    /// pattern they spell: it shows in the culture's own currency, <c>£1,234.50</c> under en-GB
    /// and <c>¥1,235</c> under ja-JP, its negative section red.
    /// </summary>
    public static NumberFormat BuiltInCurrency(CultureInfo culture)
    {
        ArgumentNullException.ThrowIfNull(culture);
        culture = HeldCulture.Of(culture);
        return culture.NumberFormat.CurrencyDecimalDigits == 0 ? WholeCurrency : Currency;
    }

    private const string CurrencyCode = "$#,##0.00_);[Red]($#,##0.00)";
    private const string WholeCurrencyCode = "$#,##0_);[Red]($#,##0)";
    private static readonly NumberFormat Currency = Parse(CurrencyCode);
    private static readonly NumberFormat WholeCurrency = Parse(WholeCurrencyCode);
    private static readonly Dictionary<(string Culture, bool Decimals), NumberFormat> Currencies = [];

    /// <summary>
    /// The built-in currency format (<see cref="BuiltInCurrency"/>) in <paramref name="culture"/>'s
    /// own form; <see langword="null"/> for any other format, or where the culture's form is the
    /// code itself (en-US).
    /// </summary>
    private NumberFormat? CurrencyIn(CultureInfo culture)
    {
        var decimals = string.Equals(Code, CurrencyCode, StringComparison.OrdinalIgnoreCase);
        if (!decimals && !string.Equals(Code, WholeCurrencyCode, StringComparison.OrdinalIgnoreCase)) return null;
        lock (Currencies)
        {
            if (!Currencies.TryGetValue((culture.Name, decimals), out var local))
            {
                var code = LocalCurrencyCode(culture, decimals);
                local = string.Equals(code, Code, StringComparison.Ordinal) || !TryParse(code, out var parsed, out _) ? this : parsed;
                Currencies[(culture.Name, decimals)] = local;
            }
            return ReferenceEquals(local, this) || string.Equals(local.Code, Code, StringComparison.Ordinal) ? null : local;
        }
    }

    /// <summary>
    /// The built-ins shown in the Sheet culture's own form (<see cref="LocalIn"/>): the short date
    /// and the short date with a time (14 and 22), the day and month (16), the day, month and year
    /// (15), the hour and minute (20), and the currency (6 and 8).
    /// </summary>
    private static readonly NumberFormat[] LocalisedBuiltIns =
        [ShortDate, ShortDateTime, Parse(DayMonthCode), Parse(DayMonthYearCode), Parse(HourMinuteCode), Currency, WholeCurrency];

    /// <summary>
    /// The form this format shows in under <paramref name="culture"/> where it is a built-in shown in
    /// the culture's own form; <see langword="null"/> for any other format, or where the culture's
    /// form is the code itself.
    /// </summary>
    private NumberFormat? LocalIn(CultureInfo culture) => ShortDateIn(culture) ?? DateOrTimeIn(culture) ?? CurrencyIn(culture);

    /// <summary>
    /// The code as Format Cells' Custom box spells it under <paramref name="culture"/>, as Excel's
    /// local code does (ADR-0071; the fourteenth Windows run, case 11). A built-in shown in the
    /// culture's own form is spelled in that form: the built-in <c>d-mmm-yy</c> is
    /// <c>dd-mmm-yy</c> under ja-JP and en-GB. A code of its own that spells such a built-in's code
    /// (<see cref="TryParseLocal"/>) is spelled as it was typed, and any other code as it is.
    /// <see cref="TryParseLocal"/> reads the spelling back as this format under the same culture.
    /// The one exception is a code of its own under a culture that spells the built-in the same way,
    /// where the two show alike: typed again, it is the built-in, as the rule reads it.
    /// </summary>
    public string LocalCode(CultureInfo culture)
    {
        ArgumentNullException.ThrowIfNull(culture);
        culture = HeldCulture.Of(culture);
        return LocalIn(culture)?.Code ?? BuiltInSpelled(Code) ?? Code;
    }

    /// <summary>
    /// Reads a code typed into Format Cells' Custom box under <paramref name="culture"/> (ADR-0071;
    /// the fourteenth Windows run, case 11). A code is a built-in only when it spells that
    /// built-in's code under the culture (<see cref="LocalCode"/>), in any case. Under ja-JP,
    /// <c>dd-mmm-yy</c> is the built-in <c>d-mmm-yy</c> and shows <c>05-1-26</c>, and
    /// <c>d-mmm-yy</c> is a code of its own and shows <c>5-1-26</c>, as Excel showed them. Under
    /// en-US the two spellings are one, and <c>d-mmm-yy</c> is the built-in.
    /// </summary>
    /// <remarks>
    /// A code of its own that spells a built-in's invariant code is recorded with its separators
    /// escaped, <c>d\-mmm\-yy</c>: the same code to Excel, shown as it is spelled under every
    /// culture, and no built-in's, so a Sheet Document keeps it apart from the built-in. Any other
    /// code is read as <see cref="TryParse"/> reads it.
    /// </remarks>
    public static bool TryParseLocal(string code, CultureInfo culture, [NotNullWhen(true)] out NumberFormat? format, [NotNullWhen(false)] out string? reason)
    {
        ArgumentNullException.ThrowIfNull(culture);
        culture = HeldCulture.Of(culture);
        if (!TryParse(code, out format, out reason)) return false;
        foreach (var builtIn in LocalisedBuiltIns)
        {
            if (string.Equals(format.Code, builtIn.LocalCode(culture), StringComparison.OrdinalIgnoreCase))
            {
                format = builtIn;
                return true;
            }
        }
        // The engine would show it as the built-in it spells, in the culture's own form.
        if (format.LocalIn(culture) is not null) format = Parse(OwnSpelling(format.Code));
        return true;
    }

    /// <summary>
    /// This format as a Sheet Document opened under <paramref name="culture"/> holds it (ADR-0071, ticket
    /// 103): a code of its own that spells a localised built-in's code as the culture spells that
    /// built-in (<see cref="TryParseLocal"/>) is the built-in, as Excel recorded <c>d\-mmm\-yy</c> as
    /// built-in 15 as soon as a book was opened under en-US (Windows run 18a, format-cells 9); any other
    /// format is itself. Under ja-JP, where 15 is spelled <c>dd-mmm-yy</c>, <c>d\-mmm\-yy</c> stays a code
    /// of its own. Only 15 under en-US was observed; the other localised built-ins and cultures follow it
    /// by generalisation.
    /// </summary>
    internal NumberFormat OpenedIn(CultureInfo culture) =>
        BuiltInSpelled(Code) is { } unescaped
        && TryParseLocal(unescaped, culture, out var read, out _)
        && LocalisedBuiltIns.Contains(read)
            ? read
            : this;

    /// <summary>
    /// Reads a code as <c>TEXT</c> reads it (ADR-0120): the invariant spelling under every culture,
    /// and as written — a code that spells a built-in shown in the culture's own form
    /// (<see cref="LocalIn"/>) is a code of its own, so <c>m/d/yyyy</c> shows <c>9/26/2026</c> under
    /// ja-JP, where the built-in shows <c>2026/09/26</c>. <see langword="false"/> where
    /// <see cref="TryParse"/> refuses the code.
    /// </summary>
    internal static bool TryParseAsWritten(string code, [NotNullWhen(true)] out NumberFormat? format) => TryParseAsWritten(code, out format, out _);

    /// <summary>
    /// Reads a code a file stores as a format of its own, as <c>TEXT</c> reads a code (ADR-0120, ADR-0330): the invariant
    /// spelling, as written. A code that spells a built-in shown in the culture's own form is a code of its own, recorded with
    /// its separators escaped, so <c>m/d/yyyy</c> stored as an <c>.xlsx</c>'s own format shows <c>9/26/2026</c> under every
    /// culture, as Excel shows it, where the built-in short date shows the culture's pattern. Says why when it cannot read
    /// the code, as <see cref="TryParse"/> does.
    /// </summary>
    public static bool TryParseAsWritten(string code, [NotNullWhen(true)] out NumberFormat? format, [NotNullWhen(false)] out string? reason)
    {
        if (!TryParse(code, out format, out reason)) return false;
        var written = format.Code;
        if (LocalisedBuiltIns.Any(builtIn => string.Equals(builtIn.Code, written, StringComparison.OrdinalIgnoreCase))) format = Parse(OwnSpelling(written));
        return true;
    }

    /// <summary>
    /// A built-in's invariant code as a code of its own: each separator escaped, so that it shows
    /// as it is spelled and is no built-in's. A built-in's code holds no quote or backslash.
    /// </summary>
    private static string OwnSpelling(string builtIn)
    {
        var spelled = new StringBuilder(builtIn.Length * 2);
        foreach (var c in builtIn)
        {
            if (c is '-' or '/' or ':' or '$') spelled.Append('\\');
            spelled.Append(c);
        }
        return spelled.ToString();
    }

    /// <summary>The built-in's code a code of its own spells (<see cref="OwnSpelling"/>), or <see langword="null"/> when it is not one.</summary>
    private static string? BuiltInSpelled(string code)
    {
        if (!code.Contains('\\')) return null;
        var unescaped = code.Replace("\\", "", StringComparison.Ordinal);
        return string.Equals(OwnSpelling(unescaped), code, StringComparison.Ordinal)
            && LocalisedBuiltIns.Any(builtIn => string.Equals(builtIn.Code, unescaped, StringComparison.OrdinalIgnoreCase))
            ? unescaped
            : null;
    }

    /// <summary>
    /// The abbreviated month names Excel shows under <paramref name="culture"/>, which <c>mmm</c>
    /// shows: the culture's own, with the two differences found between the ICU data .NET reads and
    /// Windows' regional settings, which Excel reads. Windows' are taken everywhere, so a Sheet's
    /// text does not differ by the machine it ran on.
    /// <list type="bullet">
    /// <item>ICU on Linux (Ubuntu 24.04's) abbreviates September as <c>Sept</c> under en-GB and its
    /// kin, where Windows and macOS write <c>Sep</c> (the twelfth Windows run, case 19).</item>
    /// <item>ICU abbreviates a Japanese month as its full name, <c>1月</c>, on every platform, where
    /// Windows writes the month's number alone, <c>1</c>. So under ja-JP <c>mmm</c> shows the month as
    /// a number with no leading zero, in every code, and <c>mmmm</c> shows <c>1月</c> (the fourteenth
    /// Windows run, cases 10 and 11).</item>
    /// </list>
    /// </summary>
    internal static string[] AbbreviatedMonthNamesOf(CultureInfo culture)
    {
        ArgumentNullException.ThrowIfNull(culture);
        culture = HeldCulture.Of(culture);
        var names = (string[])culture.DateTimeFormat.AbbreviatedMonthNames.Clone();
        var japanese = culture.TwoLetterISOLanguageName == "ja";
        for (var i = 0; i < names.Length; i++)
        {
            var number = (i + 1).ToString(CultureInfo.InvariantCulture);
            if (names[i] == "Sept") names[i] = "Sep";
            else if (japanese && names[i] == number + "月") names[i] = number;
        }
        return names;
    }

    /// <summary>
    /// The currency symbol Excel shows under <paramref name="culture"/>: the culture's own, with
    /// the one difference the runs found between the data .NET reads and Windows' regional
    /// settings. Windows' ja-JP symbol, which Excel shows (the eleventh Windows run, case 20), is
    /// the yen sign U+00A5. The ICU data .NET reads on Linux (Ubuntu 24.04's) gives the full-width
    /// U+FFE5, and macOS's gives U+00A5, so a Sheet's text would differ by the machine it ran on.
    /// Windows' sign is taken everywhere.
    /// </summary>
    public static string CurrencySymbolOf(CultureInfo culture)
    {
        ArgumentNullException.ThrowIfNull(culture);
        culture = HeldCulture.Of(culture);
        return culture.NumberFormat.CurrencySymbol.Replace('\uFFE5', '\u00A5');
    }

    /// <summary>
    /// The built-in currency format as Excel spells it under <paramref name="culture"/>, built from
    /// the culture's currency symbol and where it puts the symbol and the sign, as Windows' regional
    /// settings give Excel the same three: <c>£#,##0.00;[Red]-£#,##0.00</c> under en-GB and
    /// <c>¥#,##0;[Red]-¥#,##0</c> under ja-JP, as the eleventh Windows run read them (case 20). A
    /// negative amount in parentheses pads the positive one by a parenthesis, as the invariant code
    /// does. A symbol holding anything but currency signs is quoted, so its letters are not read as
    /// codes.
    /// </summary>
    private static string LocalCurrencyCode(CultureInfo culture, bool decimals)
    {
        var info = culture.NumberFormat;
        var currencySymbol = CurrencySymbolOf(culture);
        var symbol = currencySymbol.All(c => char.GetUnicodeCategory(c) == UnicodeCategory.CurrencySymbol)
            ? currencySymbol
            : "\"" + currencySymbol.Replace("\"", "", StringComparison.Ordinal) + "\"";
        var n = decimals ? "#,##0.00" : "#,##0";
        // Windows' regional default for en-US writes a negative amount in parentheses, and Excel
        // follows it (case 20: $#,##0.00_);[Red]($#,##0.00)). .NET's ICU data writes it with a
        // minus. Elsewhere .NET's data is read, and it agreed with Excel under en-GB and ja-JP.
        var negativePattern = culture.Name == "en-US" ? 0 : info.CurrencyNegativePattern;
        var negative = negativePattern switch
        {
            0 => $"({symbol}{n})",
            2 => $"{symbol}-{n}",
            3 => $"{symbol}{n}-",
            4 => $"({n}{symbol})",
            5 => $"-{n}{symbol}",
            6 => $"{n}-{symbol}",
            7 => $"{n}{symbol}-",
            8 => $"-{n} {symbol}",
            9 => $"-{symbol} {n}",
            10 => $"{n} {symbol}-",
            11 => $"{symbol} {n}-",
            12 => $"{symbol} -{n}",
            13 => $"{n}- {symbol}",
            14 => $"({symbol} {n})",
            15 => $"({n} {symbol})",
            16 => $"{symbol}- {n}",
            _ => $"-{symbol}{n}",
        };
        var positive = info.CurrencyPositivePattern switch
        {
            0 => $"{symbol}{n}",
            1 => $"{n}{symbol}",
            2 => $"{symbol} {n}",
            _ => $"{n} {symbol}",
        };
        if (negative.EndsWith(')')) positive += "_)";
        return $"{positive};[Red]{negative}";
    }

    /// <summary>
    /// A Value as this format shows it under <paramref name="culture"/>, and the colour the
    /// section that showed it names (ADR-0071, SH-40), or <see langword="null"/> where it names
    /// none or no section showed the Value: General, booleans and Error Values, which show as
    /// themselves, and text in a format with no text section. <paramref name="characters"/> is the width
    /// General is fitted to where a section holds it among text; in full without one.
    /// </summary>
    internal FormattedValue Format(Value value, CultureInfo culture, int? characters = null)
    {
        culture = HeldCulture.Of(culture);
        if (value.Kind == ValueKind.Number && (SystemIn(culture) ?? LocalIn(culture)) is { } local) return local.Format(value, culture);
        switch (value.Kind)
        {
            case ValueKind.Boolean:
            case ValueKind.Error:
                return new(value.ToString(), false, null);
            case ValueKind.Text:
                var textSection = TextSection;
                if (textSection is null) return new(value.Text, false, null);
                var (own, _, ownFill) = textSection.FormatText(value.Text);
                return new(own, false, textSection.Colour, ownFill);
        }

        var number = value.Number;
        if (ShowsNumbersAsGeneral)
        {
            return new(NumberText.General(number, culture), false, null);
        }
        // No section is for this number, and Excel fills the cell with #.
        if (SectionFor(number) is not var (chosen, negative)) return new("", true, null);
        var (text, cannotShow, fill) = chosen.FormatNumber(Math.Abs(number), number < 0 && !negative, culture, characters);
        return new(text, cannotShow, chosen.Colour, fill);
    }

    /// <summary>
    /// The section that shows a number, and whether it shows negative numbers alone, which it then writes
    /// without the minus sign: the second of two or more, and one whose condition is for the negative
    /// numbers (ADR-0830). <see langword="null"/> where no section is for the number.
    /// </summary>
    private (Section Section, bool Negative)? SectionFor(double number)
    {
        var count = NumberSections;
        var first = _sections[0];
        if (first.Condition is not { } one)
        {
            if (number < 0 && count >= 2) return (_sections[1], true);
            return (number == 0 && count >= 3 ? _sections[2] : first, false);
        }
        if (one.Holds(number)) return (first, one.IsNegativeAlone);
        if (count < 2) return null;
        // A second section with no condition is for every number the first is not for.
        if (_sections[1].Condition is not { } two) return (_sections[1], one.LeavesNegativeAlone);
        if (two.Holds(number)) return (_sections[1], two.IsNegativeAlone);
        if (count < 3) return null;
        // The rest are the negative numbers alone where the two before leave no other: [>0]…;[=0]…;….
        Condition[] rest = [one, two];
        var none = rest.Any(c => c.LeavesNegativeAlone) || (rest.Any(c => c is { Operator: ">", Operand: 0 }) && rest.Any(c => c is { Operator: "=", Operand: 0 }));
        return (_sections[2], none);
    }

    /// <summary>
    /// Why a format's conditions cannot be read, or <see langword="null"/>. They stand on the first section, or
    /// on the first two; the section after them takes the rest. Which numbers a middle section with no condition
    /// is for beside one that has one is not known, so three sections take two.
    /// </summary>
    private static string? ConditionsRefused(Section[] sections)
    {
        var numbers = sections.Length == 4 || sections[^1].Kind == SectionKind.Text ? sections[..^1] : sections;
        if (sections.Length > numbers.Length && sections[^1].Condition is not null) return "the section for text takes no condition.";
        var system = numbers.Any(section => section.System is not null);
        if (!numbers.Any(section => section.Condition is not null))
        {
            return numbers.Length > 1 && system ? "the system's long date or time stands alone in its format." : null;
        }
        if (numbers[0].Condition is null || (numbers.Length == 3 && (numbers[2].Condition is not null || numbers[1].Condition is null)))
        {
            return "conditions stand on the first section, or on the first two of three.";
        }
        return system ? "the system's long date or time stands alone in its format." : null;
    }

    private static readonly Dictionary<(string Culture, string System), NumberFormat> Systems = [];

    /// <summary>The system's own long date or time in the culture's form, where the format asks for it (<c>[$-F800]</c>, <c>[$-F400]</c>), or <see langword="null"/>.</summary>
    private NumberFormat? SystemIn(CultureInfo culture)
    {
        if (_sections.Length == 0 || _sections[0].System is not { } system) return null;
        lock (Systems)
        {
            if (!Systems.TryGetValue((culture.Name, system), out var shown))
            {
                shown = Parse(NumberFormatLocale.SystemCode(system, culture));
                Systems[(culture.Name, system)] = shown;
            }
            return shown;
        }
    }

    /// <summary>Two formats are equal when their codes are (ordinal).</summary>
    public bool Equals(NumberFormat? other) => other is not null && string.Equals(Code, other.Code, StringComparison.Ordinal);

    /// <inheritdoc />
    public override bool Equals(object? obj) => Equals(obj as NumberFormat);

    /// <inheritdoc />
    public override int GetHashCode() => StringComparer.Ordinal.GetHashCode(Code);

    /// <summary>The code.</summary>
    public override string ToString() => Code;

    private static bool Refuse(out string reason, string? why)
    {
        reason = why ?? "the code cannot be read.";
        return false;
    }

    /// <summary>
    /// <c>AM/PM</c> written in any case is <c>AM/PM</c>: Excel rewrites <c>h:mm am/pm</c> to
    /// <c>h:mm AM/PM</c> and shows <c>6:00 PM</c> (FMT-065). Quoted and escaped text is left alone.
    /// </summary>
    private static string UpperCaseAmPm(string code)
    {
        StringBuilder? rewritten = null;
        for (var i = 0; i < code.Length; i++)
        {
            switch (code[i])
            {
                case '"':
                    var close = code.IndexOf('"', i + 1);
                    if (close < 0) return rewritten?.ToString() ?? code;
                    i = close;
                    continue;
                case '[':
                    var end = code.IndexOf(']', i + 1);
                    if (end < 0) return rewritten?.ToString() ?? code;
                    i = end;
                    continue;
                case '\\':
                case '_':
                case '*':
                    i++;
                    continue;
            }
            if (string.Compare(code, i, "AM/PM", 0, 5, StringComparison.OrdinalIgnoreCase) != 0) continue;
            if (string.CompareOrdinal(code, i, "AM/PM", 0, 5) != 0)
            {
                rewritten ??= new StringBuilder(code);
                rewritten.Remove(i, 5).Insert(i, "AM/PM");
            }
            i += 4;
        }
        return rewritten?.ToString() ?? code;
    }

    private static List<string>? SplitSections(string code, out string? reason)
    {
        reason = null;
        var parts = new List<string>();
        var start = 0;
        for (var i = 0; i < code.Length; i++)
        {
            switch (code[i])
            {
                case '"':
                    var close = code.IndexOf('"', i + 1);
                    if (close < 0)
                    {
                        reason = "a quotation is not closed.";
                        return null;
                    }
                    i = close;
                    break;
                case '[':
                    var end = code.IndexOf(']', i + 1);
                    if (end < 0)
                    {
                        reason = "a bracket is not closed.";
                        return null;
                    }
                    i = end;
                    break;
                case '\\':
                case '_':
                case '*':
                    i++;
                    break;
                case ';':
                    parts.Add(code[start..i]);
                    start = i + 1;
                    break;
            }
        }
        parts.Add(code[start..]);
        return parts;
    }

    /// <summary>The numbers a section is for, as <c>[&gt;=1000]</c> writes them: a comparison with one number (ADR-0830).</summary>
    private sealed record Condition(string Operator, double Operand)
    {
        /// <summary>
        /// Whether it is for the negative numbers, <c>[&lt;0]</c>, which its section then writes without the minus
        /// sign, as the second of two sections does. One for some of them, such as <c>[&lt;-25]</c>, keeps the sign:
        /// what Excel shows there is not settled, and a sign lost would be a wrong number.
        /// </summary>
        public bool IsNegativeAlone => Operator == "<" && Operand == 0;

        /// <summary>Whether what it leaves over is the negative numbers: every one but <c>[&gt;=0]</c>'s.</summary>
        public bool LeavesNegativeAlone => Operator == ">=" && Operand == 0;

        /// <summary>Whether it holds for a number.</summary>
        public bool Holds(double number) => Operator switch
        {
            "<" => number < Operand,
            "<=" => number <= Operand,
            "=" => number == Operand,
            "<>" => number != Operand,
            ">=" => number >= Operand,
            _ => number > Operand,
        };
    }

    /// <summary>
    /// The two parts of a fraction section: the digits kept for each, and the denominator the code writes out, or
    /// <see langword="null"/> where the number chooses it.
    /// </summary>
    private sealed record FractionShape(bool Mixed, int NumeratorDigits, int DenominatorDigits, bool Pads, int? Fixed);

    private enum SectionKind
    {
        Number,
        Fraction,
        General,
        Date,
        Text,
        Literal,
    }

    private enum PartKind
    {
        Literal,
        Digit,
        DecimalPoint,
        Comma,
        Percent,
        Exponent,
        DateCode,
        Elapsed,
        SecondFraction,
        AmPm,
        TextValue,
        General,
        Fill,
        Fraction,
    }

    private sealed record Part(PartKind Kind, string Text, char Code = '\0', int Count = 0);

    private sealed partial class Section
    {
        private readonly List<Part> _parts;

        private Section(List<Part> parts, SectionKind kind)
        {
            _parts = parts;
            Kind = kind;
        }

        public SectionKind Kind { get; }

        public int Percent { get; private set; }

        /// <summary>The colour named at the start of the section, or <see langword="null"/>.</summary>
        public NumberFormatColour? Colour { get; private set; }

        /// <summary>The numbers the section is for, or <see langword="null"/> where it names none.</summary>
        public Condition? Condition { get; private set; }

        /// <summary>The system's own long date or time, where the section's locale asks for it (<c>[$-F800]</c>, <c>[$-F400]</c>).</summary>
        public string? System => _locale?.System;

        private NumberFormatLocale? _locale;
        private FractionShape? _fraction;

        /// <summary>Whether a date section shows a time of day.</summary>
        public bool HasTime => _parts.Any(p => p.Kind is PartKind.AmPm or PartKind.Elapsed || (p.Kind == PartKind.DateCode && p.Code is 'h' or 's'));

        private int _scale;
        private bool _thousands;
        private int _integerPlaceholders;
        private int _fractionPlaceholders;
        private int _exponentPlaceholders;
        private bool _twelveHour;

        public static Section? Parse(string text, out string? reason)
        {
            reason = null;
            var parts = new List<Part>();
            NumberFormatColour? colour = null;
            Condition? condition = null;
            NumberFormatLocale? locale = null;
            for (var i = 0; i < text.Length; i++)
            {
                var c = text[i];
                switch (c)
                {
                    case '"':
                        var close = text.IndexOf('"', i + 1);
                        parts.Add(new Part(PartKind.Literal, text[(i + 1)..close]));
                        i = close;
                        continue;
                    case '\\':
                        if (i + 1 >= text.Length)
                        {
                            reason = "\\ escapes nothing.";
                            return null;
                        }
                        parts.Add(new Part(PartKind.Literal, text[i + 1].ToString()));
                        i++;
                        continue;
                    case '_':
                        // Excel pads by the width of the next character; a space stands in for it.
                        if (i + 1 >= text.Length)
                        {
                            reason = "_ pads by nothing.";
                            return null;
                        }
                        parts.Add(new Part(PartKind.Literal, " "));
                        i++;
                        continue;
                    case '*':
                        if (i + 1 >= text.Length || parts.Any(p => p.Kind == PartKind.Fill))
                        {
                            reason = i + 1 >= text.Length ? "* repeats nothing." : "* fills the column once in a section.";
                            return null;
                        }
                        parts.Add(new Part(PartKind.Fill, text[i + 1].ToString()));
                        i++;
                        continue;
                    case '[':
                        var bracketEnd = text.IndexOf(']', i + 1);
                        if (bracketEnd > i && text[(i + 1)..bracketEnd].StartsWith("Color", StringComparison.OrdinalIgnoreCase))
                        {
                            reason = "a numbered colour ([Color n]) is refused, as Excel refuses it; name one of the eight colours instead.";
                            return null;
                        }
                        if (bracketEnd > i && NumberFormatColours.Named(text[(i + 1)..bracketEnd]) is { } named)
                        {
                            // The section's colour (ADR-0071). Excel reads one at the start of a
                            // section; anywhere else it is refused.
                            if (parts.Count > 0 || colour is not null)
                            {
                                reason = "a colour is read only once, at the start of its section.";
                                return null;
                            }
                            colour = named;
                            i = bracketEnd;
                            continue;
                        }
                        reason = ReadBracket(text[(i + 1)..bracketEnd], parts, ref condition, ref locale);
                        if (reason is not null) return null;
                        i = bracketEnd;
                        continue;
                    case '@':
                        parts.Add(new Part(PartKind.TextValue, "@"));
                        continue;
                    case '0' or '#' or '?':
                        parts.Add(new Part(PartKind.Digit, c.ToString(), c));
                        continue;
                    case '.':
                        parts.Add(new Part(PartKind.DecimalPoint, "."));
                        continue;
                    case ',':
                        parts.Add(new Part(PartKind.Comma, ","));
                        continue;
                    case '%':
                        parts.Add(new Part(PartKind.Percent, "%"));
                        continue;
                }

                if ((c is 'E' or 'e') && i + 1 < text.Length && text[i + 1] is '+' or '-')
                {
                    parts.Add(new Part(PartKind.Exponent, text.Substring(i, 2), text[i + 1]));
                    i++;
                    continue;
                }
                if (string.Compare(text, i, "General", 0, 7, StringComparison.OrdinalIgnoreCase) == 0)
                {
                    parts.Add(new Part(PartKind.General, text.Substring(i, 7)));
                    i += 6;
                    continue;
                }
                if (string.Compare(text, i, "AM/PM", 0, 5, StringComparison.OrdinalIgnoreCase) == 0)
                {
                    parts.Add(new Part(PartKind.AmPm, text.Substring(i, 5)));
                    i += 4;
                    continue;
                }
                if (string.Compare(text, i, "A/P", 0, 3, StringComparison.OrdinalIgnoreCase) == 0)
                {
                    parts.Add(new Part(PartKind.AmPm, text.Substring(i, 3)));
                    i += 2;
                    continue;
                }
                var lower = char.ToLowerInvariant(c);
                if (lower is 'y' or 'm' or 'd' or 'h' or 's' or 'g' or 'e' or 'a')
                {
                    var run = 1;
                    while (i + run < text.Length && char.ToLowerInvariant(text[i + run]) == lower) run++;
                    reason = (lower, run) switch
                    {
                        ('g', > 3) => "an era is one to three g.",
                        ('e', > 2) => "an era's year is e or ee.",
                        ('a', not (3 or 4)) => $"'{c}' is not a format code; quote text that should show as it is.",
                        _ => null,
                    };
                    if (reason is not null) return null;
                    parts.Add(new Part(PartKind.DateCode, text.Substring(i, run), lower, run));
                    i += run - 1;
                    continue;
                }
                if (char.IsAsciiLetter(c))
                {
                    reason = $"'{c}' is not a format code; quote text that should show as it is.";
                    return null;
                }
                parts.Add(new Part(PartKind.Literal, c.ToString(), Bare));
            }
            var section = Classify(parts, locale, out reason);
            if (section is null) return null;
            section.Colour = colour;
            section.Condition = condition;
            section._locale = locale;
            return section;
        }

        /// <summary>A literal character that stands bare in the code, neither quoted nor escaped: a <c>/</c> that is a fraction's, a digit that is its denominator's.</summary>
        private const char Bare = '!';

        private static bool IsBareDigit(Part part) => part is { Kind: PartKind.Literal, Code: Bare, Text: [>= '0' and <= '9'] };

        /// <summary>The comparisons a condition is written with, each before any that begins it.</summary>
        private static readonly string[] Comparisons = ["<=", "<>", "<", ">=", ">", "="];

        [GeneratedRegex(@"^-?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$", RegexOptions.CultureInvariant)]
        private static partial Regex OperandPattern();

        /// <summary>Reads a section's bracket that names no colour into the section, or says why it cannot be read (ADR-0830).</summary>
        private static string? ReadBracket(string inside, List<Part> parts, ref Condition? condition, ref NumberFormatLocale? locale)
        {
            if (inside.Length is 1 or 2 && char.ToLowerInvariant(inside[0]) is 'h' or 'm' or 's' && char.ToLowerInvariant(inside[0]) == char.ToLowerInvariant(inside[^1]))
            {
                if (parts.Any(p => p.Kind == PartKind.Elapsed)) return "elapsed time is counted once in a section.";
                parts.Add(new Part(PartKind.Elapsed, "", char.ToLowerInvariant(inside[0]), inside.Length));
                return null;
            }
            if (Array.Find(Comparisons, c => inside.StartsWith(c, StringComparison.Ordinal)) is { } comparison)
            {
                var operand = inside[comparison.Length..].Trim();
                if (!OperandPattern().IsMatch(operand)) return $"the condition [{inside}] compares with no number.";
                if (parts.Count > 0 || condition is not null) return "a condition is read only once, at the start of its section.";
                condition = new Condition(comparison, double.Parse(operand, NumberStyles.Float, CultureInfo.InvariantCulture));
                return null;
            }
            if (!inside.StartsWith('$')) return $"[{inside}] is not one of the brackets the engine reads.";
            // A currency's own text may hold a dash only where no locale follows: [$-409], [$€-407], [$INR].
            var noSymbol = inside.StartsWith("$-", StringComparison.Ordinal);
            var dash = noSymbol ? 1 : inside.LastIndexOf('-');
            if (dash >= 0)
            {
                var named = inside[(dash + 1)..];
                if (NumberFormatLocale.Named(named) is not { } read) return $"the locale '{named}' is not one the engine reads.";
                // A section shows its names in one language: a currency's locale beside the same one again changes nothing.
                if (locale is not null && (locale.Names?.Name != read.Names?.Name || locale.System != read.System)) return "a section names one locale.";
                locale = read;
            }
            var symbol = dash < 0 ? inside[1..] : inside[1..dash];
            if (symbol.Length > 0) parts.Add(new Part(PartKind.Literal, symbol));
            return null;
        }

        /// <summary>A date section, or why its codes cannot be shown: digits that are no fraction of a second, a locale whose dates the engine does not write.</summary>
        private static Section? DateSection(List<Part> given, NumberFormatLocale? locale, out string? reason)
        {
            reason = null;
            var parts = new List<Part>();
            for (var i = 0; i < given.Count; i++)
            {
                if (given[i].Kind == PartKind.DecimalPoint && i + 1 < given.Count && given[i + 1].Kind == PartKind.Digit)
                {
                    var count = given.Skip(i + 1).TakeWhile(p => p is { Kind: PartKind.Digit, Code: '0' }).Count();
                    if (count is 0 or > 3 || parts.Count == 0 || parts[^1] is not { Kind: PartKind.DateCode or PartKind.Elapsed, Code: 's' })
                    {
                        reason = "a fraction of a second is .0, .00 or .000 right after the seconds.";
                        return null;
                    }
                    parts.Add(new Part(PartKind.SecondFraction, "", '\0', count));
                    i += count;
                    continue;
                }
                parts.Add(given[i]);
            }
            if (parts.Any(p => p.Kind is PartKind.Digit or PartKind.Exponent or PartKind.Percent)) reason = "a date or time format holds no digits of a number.";
            else if (parts.Any(p => p is { Kind: PartKind.DateCode, Code: 'g' }) && !parts.Any(p => p is { Kind: PartKind.DateCode, Code: 'e' })) reason = "an era (g) is shown with its year (e).";
            else if (locale is { System: null, Names: null }
                && (!locale.IsGregorian || parts.Any(p => p.Kind == PartKind.AmPm || p is { Kind: PartKind.DateCode, Code: 'g' or 'e' or 'a' } or { Kind: PartKind.DateCode, Code: 'm' or 'd', Count: > 2 })))
            {
                reason = "the engine holds no dates of the locale the format names.";
            }
            else if (locale?.Names is { } names && parts.Any(p => p.Kind == PartKind.AmPm) && names.TwoLetterISOLanguageName is not ("en" or "ja"))
            {
                reason = "what AM/PM shows in the locale the format names is not known.";
            }
            if (reason is not null) return null;
            return new Section(Literalise(parts, PartKind.Comma, PartKind.DecimalPoint), SectionKind.Date) { _twelveHour = parts.Any(p => p.Kind == PartKind.AmPm) };
        }

        /// <summary>A fraction section, or why it cannot be read; <paramref name="slash"/> is the place of its <c>/</c>.</summary>
        private static Section? FractionSection(List<Part> parts, int slash, out string? reason)
        {
            reason = null;
            if (parts.Any(p => p.Kind is PartKind.Comma or PartKind.DecimalPoint or PartKind.Percent or PartKind.Exponent))
            {
                reason = "a fraction holds no decimal point, separator, percent sign or exponent.";
                return null;
            }
            var from = slash;
            while (from > 0 && parts[from - 1].Kind == PartKind.Digit) from--;
            var over = parts[from..slash];
            var under = parts.Skip(slash + 1).TakeWhile(p => p.Kind == PartKind.Digit || IsBareDigit(p)).ToList();
            var written = string.Concat(under.Select(p => p.Text));
            int? denominator = written.Length is > 0 and <= 5 && written[0] is >= '1' and <= '9' && written.All(char.IsAsciiDigit)
                ? int.Parse(written, NumberStyles.None, CultureInfo.InvariantCulture)
                : null;
            static bool IsPlaceholder(Part p) => p.Kind == PartKind.Digit && p.Code != '0';
            if (over.Count == 0 || !over.TrueForAll(IsPlaceholder) || (denominator is null && (under.Count is 0 or > 7 || !under.TrueForAll(IsPlaceholder))))
            {
                reason = "a fraction is written with # or ? on both sides of its /, up to seven below it, or with its denominator, as in # ?/? and # ??/16.";
                return null;
            }
            var after = parts[(slash + 1 + under.Count)..];
            if (after.Exists(p => p.Kind == PartKind.Digit))
            {
                reason = "a fraction ends its number.";
                return null;
            }
            var before = parts[..from];
            var placeholders = before.Count(p => p.Kind == PartKind.Digit);
            return new Section([.. before, new Part(PartKind.Fraction, ""), .. after], SectionKind.Fraction)
            {
                _integerPlaceholders = placeholders,
                _fraction = new FractionShape(placeholders > 0, over.Count, under.Count, over.Exists(p => p.Code == '?'), denominator),
            };
        }

        private static Section? Classify(List<Part> parts, NumberFormatLocale? locale, out string? reason)
        {
            reason = null;
            var hasDate = parts.Any(p => p.Kind is PartKind.DateCode or PartKind.AmPm or PartKind.Elapsed);
            if (parts.Any(p => p.Kind == PartKind.General))
            {
                if (parts.Any(p => p.Kind is not (PartKind.General or PartKind.Literal or PartKind.Fill)) || parts.Count(p => p.Kind == PartKind.General) > 1)
                {
                    reason = "General shares its section only with text.";
                    return null;
                }
                return new Section(parts, SectionKind.General);
            }
            var hasDigits = parts.Any(p => p.Kind == PartKind.Digit);
            var hasText = parts.Any(p => p.Kind == PartKind.TextValue);
            if (hasText && (hasDate || hasDigits))
            {
                reason = "@ cannot share a section with number or date codes.";
                return null;
            }
            if (hasText) return new Section(Literalise(parts, PartKind.Comma, PartKind.DecimalPoint, PartKind.Percent), SectionKind.Text);

            if (hasDate) return DateSection(parts, locale, out reason);
            if (locale?.System is not null)
            {
                reason = "the system's long date or time stands in for date codes, and the section holds none.";
                return null;
            }

            if (!hasDigits)
            {
                return new Section(Literalise(parts, PartKind.Comma, PartKind.DecimalPoint), SectionKind.Literal)
                {
                    Percent = parts.Count(p => p.Kind == PartKind.Percent),
                };
            }

            static bool IsDigit(Part p) => p.Kind == PartKind.Digit || IsBareDigit(p);
            for (var i = 1; i < parts.Count - 1; i++)
            {
                if (parts[i] is { Kind: PartKind.Literal, Code: Bare, Text: "/" } && parts.Take(i).Any(IsDigit) && parts.Skip(i + 1).Any(IsDigit)) return FractionSection(parts, i, out reason);
            }

            // A number section: decide what each comma and point means.
            var result = new List<Part>();
            var number = new Section(result, SectionKind.Number);
            var seenPoint = false;
            var seenExponent = false;
            var lastDigit = parts.FindLastIndex(p => p.Kind == PartKind.Digit);
            for (var i = 0; i < parts.Count; i++)
            {
                var part = parts[i];
                switch (part.Kind)
                {
                    case PartKind.Digit:
                        if (seenExponent) number._exponentPlaceholders++;
                        else if (seenPoint) number._fractionPlaceholders++;
                        else number._integerPlaceholders++;
                        result.Add(part);
                        break;
                    case PartKind.DecimalPoint:
                        if (seenPoint || seenExponent)
                        {
                            reason = "a number format has one decimal point.";
                            return null;
                        }
                        seenPoint = true;
                        result.Add(part);
                        break;
                    case PartKind.Comma:
                        var before = i > 0 && parts[i - 1].Kind is PartKind.Digit or PartKind.Comma;
                        var digitAfterInInteger = parts.Skip(i + 1).TakeWhile(p => p.Kind is not (PartKind.DecimalPoint or PartKind.Exponent)).Any(p => p.Kind == PartKind.Digit);
                        if (!seenPoint && !seenExponent && before && digitAfterInInteger)
                        {
                            number._thousands = true;
                        }
                        else if (!seenExponent && before && !digitAfterInInteger && (!seenPoint || i > lastDigit))
                        {
                            number._scale++;
                        }
                        else
                        {
                            result.Add(new Part(PartKind.Literal, ","));
                        }
                        break;
                    case PartKind.Percent:
                        number.Percent++;
                        result.Add(part);
                        break;
                    case PartKind.Exponent:
                        if (seenExponent || number._integerPlaceholders == 0
                            || parts.Take(i).Where(p => p.Kind == PartKind.Digit).Take(number._integerPlaceholders - 1).Any(p => p.Code != '#'))
                        {
                            reason = "scientific notation is written with one digit before its point, as in 0.00E+00, or with # before it, as in ##0.0E+0.";
                            return null;
                        }
                        seenExponent = true;
                        result.Add(part);
                        break;
                    default:
                        result.Add(part);
                        break;
                }
            }
            if (seenExponent && number._exponentPlaceholders == 0)
            {
                reason = "the exponent needs a digit placeholder.";
                return null;
            }
            return number;
        }

        private static List<Part> Literalise(List<Part> parts, params PartKind[] kinds) =>
            [.. parts.Select(p => Array.IndexOf(kinds, p.Kind) >= 0 ? new Part(PartKind.Literal, p.Text) : p)];

        /// <summary>What a number that cannot be shown gives.</summary>
        private static readonly (string Text, bool CannotShow, NumberFormatFill? Fill) NotShown = ("", true, null);

        public (string Text, bool CannotShow, NumberFormatFill? Fill) FormatText(string text) =>
            Around("", part => part.Kind is PartKind.TextValue or PartKind.General ? text : part.Text);

        /// <summary>
        /// The number as the section shows it. <paramref name="characters"/> is the width General takes where the
        /// section holds it, and General in full without one.
        /// </summary>
        public (string Text, bool CannotShow, NumberFormatFill? Fill) FormatNumber(double magnitude, bool minus, CultureInfo culture, int? characters) => Kind switch
        {
            SectionKind.Date => FormatDate(magnitude, minus, culture),
            SectionKind.Literal => Around(minus ? "-" : "", part => part.Text),
            SectionKind.General => FormatGeneral(magnitude, minus, culture, characters),
            SectionKind.Fraction => FormatFraction(magnitude, minus),
            _ => FormatDigits(magnitude, minus, culture),
        };

        /// <summary><paramref name="lead"/>, then each part as <paramref name="shown"/> writes it, with the place the section's <c>*</c> fills.</summary>
        private (string Text, bool CannotShow, NumberFormatFill? Fill) Around(string lead, Func<Part, string> shown)
        {
            var output = new StringBuilder(lead);
            NumberFormatFill? fill = null;
            foreach (var part in _parts)
            {
                if (part.Kind == PartKind.Fill) fill = new NumberFormatFill(output.Length, part.Text[0]);
                else output.Append(shown(part));
            }
            return (output.ToString(), false, fill);
        }

        /// <summary>General with the section's own text about it: fitted to what that text leaves of <paramref name="characters"/>, in full without them.</summary>
        private (string Text, bool CannotShow, NumberFormatFill? Fill) FormatGeneral(double magnitude, bool minus, CultureInfo culture, int? characters)
        {
            var lead = minus ? "-" : "";
            var besides = Around(lead, part => part.Kind == PartKind.General ? "" : part.Text).Text.Length;
            var general = characters is { } width ? NumberText.General(magnitude, width - besides, culture) : NumberText.General(magnitude, culture);
            return general is null ? NotShown : Around(lead, part => part.Kind == PartKind.General ? general : part.Text);
        }

        /// <summary>The number as a fraction (ADR-0830): the whole number, and the fraction or as many spaces where there is none.</summary>
        private (string Text, bool CannotShow, NumberFormatFill? Fill) FormatFraction(double magnitude, bool minus)
        {
            var shape = _fraction!;
            var (whole, numerator, denominator) = shape.Fixed is { } given
                ? (Math.Floor(magnitude), Math.Round((magnitude - Math.Floor(magnitude)) * given, MidpointRounding.AwayFromZero), given)
                : NumberFormatFraction.Of(magnitude, PortableMath.PowWhole(10, shape.DenominatorDigits) - 1);
            if (numerator == denominator && shape.Fixed is not null)
            {
                whole++;
                numerator = 0;
            }
            if (!shape.Mixed)
            {
                numerator += whole * denominator;
                whole = 0;
            }
            // Past 2^53 a double no longer holds each whole number, and the digits would be made up.
            if (whole > MostWhole || numerator > MostWhole) return NotShown;
            var none = shape.Mixed && numerator == 0;
            var lead = minus && (whole > 0 || numerator > 0) ? "-" : "";
            static string Digits(double number) => ((long)number).ToString(CultureInfo.InvariantCulture);
            var over = none ? "" : Digits(numerator);
            var under = none ? "" : Digits(denominator);
            var fraction = shape.Pads
                ? over.PadLeft(shape.NumeratorDigits) + (none ? " " : "/") + under.PadRight(shape.DenominatorDigits)
                : none ? "" : over + "/" + under;
            var wholeDigits = whole == 0 && !none ? "" : Digits(whole);
            var wholeAt = _integerPlaceholders;
            return Around(lead, part =>
            {
                if (part.Kind == PartKind.Fraction) return fraction;
                if (part.Kind != PartKind.Digit) return part.Text;
                // The placeholders of the whole number take its digits right-aligned; those past them go with the first.
                var from = wholeDigits.Length - wholeAt;
                var digits = wholeAt == _integerPlaceholders ? wholeDigits[..Math.Max(0, from + 1)] : from < 0 ? "" : wholeDigits[from].ToString();
                wholeAt--;
                return digits.Length > 0 ? digits : part.Code == '0' ? "0" : part.Code == '?' ? " " : "";
            });
        }

        private const double MostWhole = 9_007_199_254_740_991;

        /// <summary>
        /// The number in this section's digits, or not shown where its percent signs scale it past the largest double,
        /// which no digits can show: the cell cannot show it and TEXT is <c>#VALUE!</c>, as for a date out of range.
        /// </summary>
        private (string Text, bool CannotShow, NumberFormatFill? Fill) FormatDigits(double magnitude, bool minus, CultureInfo culture)
        {
            // One power for both, so percent signs and thousands commas that cancel never overflow or underflow on the way.
            var shift = 2 * Percent - 3 * _scale;
            var value = shift >= 0 ? magnitude * PortableMath.PowWhole(10, shift) : magnitude / PortableMath.PowWhole(10, -shift);
            if (!double.IsFinite(value)) return NotShown;
            string integerDigits;
            string fractionDigits;
            var exponent = 0;
            if (_exponentPlaceholders > 0)
            {
                (integerDigits, fractionDigits, exponent) = Scientific(value, _fractionPlaceholders, _integerPlaceholders);
            }
            else
            {
                var rounded = FunctionLibrary.RoundHalfAwayFromZero(value, _fractionPlaceholders);
                (integerDigits, fractionDigits) = Digits(rounded, _fractionPlaceholders);
                // A negative number that rounds to zero shows no minus sign: -0.001 in 0.00 is
                // 0.00, as Excel was observed to show it (FMT-063).
                if (rounded == 0) minus = false;
            }

            var format = culture.NumberFormat;
            var output = new StringBuilder();
            if (minus) output.Append('-');

            // The integer placeholders take the digits right-aligned; extra digits go with the first.
            var integerOutput = new string[_integerPlaceholders];
            var digitIndex = integerDigits.Length;
            var integerParts = new List<Part>();
            foreach (var part in _parts)
            {
                if (part.Kind is PartKind.DecimalPoint or PartKind.Exponent) break;
                if (part.Kind == PartKind.Digit) integerParts.Add(part);
            }
            for (var k = integerParts.Count - 1; k >= 0; k--)
            {
                digitIndex--;
                string rendered;
                if (digitIndex >= 0)
                {
                    rendered = k == 0 ? integerDigits[..(digitIndex + 1)] : integerDigits[digitIndex].ToString();
                }
                else
                {
                    rendered = integerParts[k].Code switch
                    {
                        '0' => "0",
                        '?' => " ",
                        _ => "",
                    };
                }
                integerOutput[k] = rendered;
            }
            if (_thousands)
            {
                var joined = Group(string.Concat(integerOutput), format);
                for (var k = 0; k < integerOutput.Length; k++) integerOutput[k] = k == 0 ? joined : "";
            }

            // The fraction placeholders take the digits left-aligned; trailing zeros under # vanish, under ? become spaces.
            var fractionOutput = new string[_fractionPlaceholders];
            var fractionParts = new List<Part>();
            var afterPoint = false;
            foreach (var part in _parts)
            {
                if (part.Kind == PartKind.Exponent) break;
                if (part.Kind == PartKind.DecimalPoint) afterPoint = true;
                else if (afterPoint && part.Kind == PartKind.Digit) fractionParts.Add(part);
            }
            var significant = true;
            for (var k = fractionParts.Count - 1; k >= 0; k--)
            {
                var digit = fractionDigits[k];
                if (significant && digit == '0' && fractionParts[k].Code != '0')
                {
                    fractionOutput[k] = fractionParts[k].Code == '?' ? " " : "";
                    continue;
                }
                significant = false;
                fractionOutput[k] = digit.ToString();
            }

            var integerAt = 0;
            var fractionAt = 0;
            var exponentAt = 0;
            var exponentDigits = Math.Abs(exponent).ToString(CultureInfo.InvariantCulture).PadLeft(_exponentPlaceholders, '0');
            var inExponent = false;
            NumberFormatFill? fill = null;
            afterPoint = false;
            foreach (var part in _parts)
            {
                switch (part.Kind)
                {
                    case PartKind.Fill:
                        fill = new NumberFormatFill(output.Length, part.Text[0]);
                        break;
                    case PartKind.Digit when inExponent:
                        // All exponent digits come out at the first exponent placeholder.
                        if (exponentAt++ == 0) output.Append(exponentDigits);
                        break;
                    case PartKind.Digit when afterPoint:
                        output.Append(fractionOutput[fractionAt++]);
                        break;
                    case PartKind.Digit:
                        output.Append(integerOutput[integerAt++]);
                        break;
                    case PartKind.DecimalPoint:
                        afterPoint = true;
                        // With no placeholder before the point, the whole number stands there all the same: 3.14 in .00 is 3.14.
                        if (_integerPlaceholders == 0) output.Append(integerDigits);
                        output.Append(format.NumberDecimalSeparator);
                        break;
                    case PartKind.Exponent:
                        inExponent = true;
                        output.Append(part.Text[0]);
                        if (exponent < 0) output.Append('-');
                        else if (part.Code == '+') output.Append('+');
                        break;
                    default:
                        output.Append(part.Text);
                        break;
                }
            }
            return (output.ToString(), false, fill);
        }

        private static string Group(string integer, NumberFormatInfo format)
        {
            var digits = integer.TrimStart(' ');
            var padding = integer[..(integer.Length - digits.Length)];
            if (digits.Length == 0) return integer;
            var sizes = format.NumberGroupSizes;
            var separator = format.NumberGroupSeparator;
            var groups = new List<string>();
            var end = digits.Length;
            var sizeIndex = 0;
            while (end > 0)
            {
                var size = sizes.Length == 0 ? 3 : sizes[Math.Min(sizeIndex, sizes.Length - 1)];
                if (size <= 0)
                {
                    groups.Add(digits[..end]);
                    break;
                }
                var start = Math.Max(0, end - size);
                groups.Add(digits[start..end]);
                end = start;
                sizeIndex++;
            }
            groups.Reverse();
            return padding + string.Join(separator, groups);
        }

        /// <summary>The integer and fraction digits of a value already rounded, from its 15 significant digits; zero's integer part is empty.</summary>
        private static (string Integer, string Fraction) Digits(double value, int fractionDigits)
        {
            if (value == 0) return ("", new string('0', fractionDigits));
            var (mantissa, exponent) = Arithmetic.FifteenDigits(value);
            string integer;
            string fraction;
            if (exponent >= 0)
            {
                integer = exponent + 1 >= 15 ? mantissa + new string('0', exponent + 1 - 15) : mantissa[..(exponent + 1)];
                fraction = exponent + 1 >= 15 ? "" : mantissa[(exponent + 1)..];
            }
            else
            {
                integer = "";
                fraction = new string('0', -exponent - 1) + mantissa;
            }
            fraction = fraction.Length >= fractionDigits ? fraction[..fractionDigits] : fraction.PadRight(fractionDigits, '0');
            return (integer, fraction);
        }

        /// <summary>
        /// The integer digits, the fraction digits rounded half away from zero, and the exponent, which is a multiple
        /// of the integer placeholders: any with one, and thousands' with the three of <c>##0.0E+0</c> (ADR-0830).
        /// </summary>
        private static (string Integer, string Fraction, int Exponent) Scientific(double value, int fractionDigits, int placeholders)
        {
            if (value == 0) return ("0", new string('0', fractionDigits), 0);
            var (mantissa, exponent) = Arithmetic.FifteenDigits(value);
            // The integer digits past the first, at the exponent the digits have.
            int Past() => ((exponent % placeholders) + placeholders) % placeholders;
            var keep = Math.Min(1 + Past() + fractionDigits, 15);
            var digits = mantissa[..keep].ToCharArray();
            if (keep < 15 && mantissa[keep] >= '5')
            {
                var i = keep - 1;
                while (i >= 0)
                {
                    if (digits[i] == '9')
                    {
                        digits[i] = '0';
                        i--;
                        continue;
                    }
                    digits[i]++;
                    break;
                }
                if (i < 0)
                {
                    digits = ['1', .. digits[..^1]];
                    exponent++;
                }
            }
            var more = Past();
            var all = new string(digits).PadRight(1 + more + fractionDigits, '0')[..(1 + more + fractionDigits)];
            return (all[..(1 + more)], all[(1 + more)..], exponent - more);
        }

        private (string Text, bool CannotShow, NumberFormatFill? Fill) FormatDate(double magnitude, bool minus, CultureInfo given)
        {
            if (minus || magnitude >= DateSerial.Maximum + 1) return NotShown;
            // A section that names no language shows the Sheet's; one whose names the engine lacks was refused as the code was read.
            var culture = _locale?.Names ?? given;
            var japanese = culture.TwoLetterISOLanguageName == "ja";
            // An era and a day named in Japanese belong to Japanese: under another culture what Excel shows is not known.
            if (!japanese && _parts.Any(p => p is { Kind: PartKind.DateCode, Code: 'g' or 'a' })) return NotShown;
            // To the second, or to the fraction of one the section shows: a time is shown rounded to its last digit.
            var places = _parts.Where(p => p.Kind == PartKind.SecondFraction).Select(p => p.Count).DefaultIfEmpty(0).Max();
            var units = (long)PortableMath.PowWhole(10, places);
            var totalUnits = (long)Math.Round(magnitude * 86_400 * units, MidpointRounding.AwayFromZero);
            var totalSeconds = totalUnits / units;
            var serial = (int)(totalSeconds / 86_400);
            if (serial > DateSerial.Maximum) return NotShown;
            var secondOfDay = (int)(totalSeconds % 86_400);
            var (year, month, day) = DateSerial.ToDate(serial);
            var hour = secondOfDay / 3600;
            var minute = secondOfDay / 60 % 60;
            var second = secondOfDay % 60;
            var names = culture.DateTimeFormat;

            var output = new StringBuilder();
            NumberFormatFill? fill = null;
            for (var i = 0; i < _parts.Count; i++)
            {
                var part = _parts[i];
                switch (part.Kind)
                {
                    case PartKind.Fill:
                        fill = new NumberFormatFill(output.Length, part.Text[0]);
                        break;
                    case PartKind.Elapsed:
                        var elapsed = totalSeconds / (part.Code switch { 'h' => 3600, 'm' => 60, _ => 1 });
                        output.Append(elapsed.ToString(CultureInfo.InvariantCulture).PadLeft(part.Count, '0'));
                        break;
                    case PartKind.SecondFraction:
                        output.Append(culture.NumberFormat.NumberDecimalSeparator).Append((totalUnits % units).ToString(CultureInfo.InvariantCulture).PadLeft(places, '0').AsSpan(0, part.Count));
                        break;
                    case PartKind.DateCode:
                        switch (part.Code)
                        {
                            case 'y':
                                output.Append(part.Count <= 2 ? (year % 100).ToString("00", CultureInfo.InvariantCulture) : year.ToString("0000", CultureInfo.InvariantCulture));
                                break;
                            case 'm' when IsMinute(i):
                                output.Append(part.Count == 1 ? minute.ToString(CultureInfo.InvariantCulture) : minute.ToString("00", CultureInfo.InvariantCulture));
                                break;
                            case 'm':
                                output.Append(part.Count switch
                                {
                                    1 => month.ToString(CultureInfo.InvariantCulture),
                                    2 => month.ToString("00", CultureInfo.InvariantCulture),
                                    3 => AbbreviatedMonthNamesOf(culture)[month - 1],
                                    4 => names.MonthNames[month - 1],
                                    _ => names.MonthNames[month - 1][..1],
                                });
                                break;
                            case 'd':
                                output.Append(part.Count switch
                                {
                                    1 => day.ToString(CultureInfo.InvariantCulture),
                                    2 => day.ToString("00", CultureInfo.InvariantCulture),
                                    3 => names.AbbreviatedDayNames[DateSerial.DayOfWeek(serial)],
                                    _ => names.DayNames[DateSerial.DayOfWeek(serial)],
                                });
                                break;
                            case 'h':
                                var shown = _twelveHour ? (hour % 12 == 0 ? 12 : hour % 12) : hour;
                                output.Append(part.Count == 1 ? shown.ToString(CultureInfo.InvariantCulture) : shown.ToString("00", CultureInfo.InvariantCulture));
                                break;
                            case 'g':
                                output.Append(NumberFormatLocale.EraOf(serial, year).Names[part.Count - 1]);
                                break;
                            case 'e':
                                // The year of the era in Japanese, and the year itself in any other language, as Excel shows it.
                                var yearShown = japanese ? NumberFormatLocale.EraOf(serial, year).Year : year;
                                output.Append(japanese && yearShown == 1 && _locale is { WritesFirstYear: true } ? "元"
                                    : yearShown.ToString(part.Count == 1 ? "0" : "00", CultureInfo.InvariantCulture));
                                break;
                            case 'a':
                                output.Append((part.Count == 3 ? names.AbbreviatedDayNames : names.DayNames)[DateSerial.DayOfWeek(serial)]);
                                break;
                            default:
                                output.Append(part.Count == 1 ? second.ToString(CultureInfo.InvariantCulture) : second.ToString("00", CultureInfo.InvariantCulture));
                                break;
                        }
                        break;
                    case PartKind.AmPm:
                        var afternoon = hour >= 12;
                        output.Append(_locale?.Names is not null && japanese && part.Text.Length == 5 ? (afternoon ? "午後" : "午前") : part.Text.Length == 5
                            ? (afternoon ? part.Text[3..5] : part.Text[..2])
                            : (afternoon ? part.Text[2..3] : part.Text[..1]));
                        break;
                    default:
                        output.Append(part.Text);
                        break;
                }
            }
            return (output.ToString(), false, fill);
        }

        /// <summary>An <c>m</c> is minutes right after an hour code or right before a seconds code, as in Excel.</summary>
        private bool IsMinute(int index)
        {
            for (var i = index - 1; i >= 0; i--)
            {
                if (_parts[i].Kind is not (PartKind.DateCode or PartKind.Elapsed)) continue;
                if (_parts[i].Code == 'h') return true;
                break;
            }
            for (var i = index + 1; i < _parts.Count; i++)
            {
                if (_parts[i].Kind is not (PartKind.DateCode or PartKind.Elapsed)) continue;
                return _parts[i].Code == 's';
            }
            return false;
        }
    }
}
