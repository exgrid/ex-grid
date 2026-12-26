using System.Globalization;
using System.Text.RegularExpressions;

namespace ExSheet.Xlsx;

/// <summary>
/// A date cell's ISO 8601 text (<c>t="d"</c>, ECMA-376 Part 1, §18.18.11) as the 1900 date system's serial (ADR-0330 §4),
/// read invariantly: never by the server's culture, its time zone or today's date. A date with a time is its day's serial
/// and the time's fraction of a day; a time alone is its fraction (a serial below 1, as Excel holds a time of day). A
/// cell of Excel's has no time zone, so a written offset (<c>Z</c>, <c>+09:00</c>) is the writer's own, and the clock time
/// written beside it is the one its reader saw: that clock time is carried, and the offset converts nothing.
/// </summary>
internal static partial class IsoDate
{
    // [0-9], never \d: \d matches every script's digits, which ISO 8601 does not write.
    [GeneratedRegex(@"^(?:(?<y>[0-9]{4})-(?<mo>[0-9]{2})-(?<d>[0-9]{2}))?(?:(?(y)T)(?<h>[0-9]{2}):(?<mi>[0-9]{2})(?::(?<s>[0-9]{2})(?<f>\.[0-9]+)?)?)?(?<z>Z|[+-][0-9]{2}(?::?[0-9]{2})?)?\z", RegexOptions.CultureInvariant)]
    private static partial Regex Shape();

    /// <summary>The serial of <paramref name="text"/>, or null when it is not an ISO 8601 date or time, or lies outside 1900 to 9999.</summary>
    public static double? Serial(string text)
    {
        var match = Shape().Match(text);
        if (!match.Success) return null;
        var hasDate = match.Groups["y"].Success;
        var hasTime = match.Groups["h"].Success;
        if (!hasDate && !hasTime) return null;

        double time = 0;
        if (hasTime)
        {
            var hours = Int(match.Groups["h"]);
            var minutes = Int(match.Groups["mi"]);
            var seconds = match.Groups["s"].Success ? Int(match.Groups["s"]) : 0;
            var fraction = match.Groups["f"].Success ? double.Parse("0" + match.Groups["f"].Value, CultureInfo.InvariantCulture) : 0;
            if (hours > 23 || minutes > 59 || seconds > 59) return null;
            time = (hours * 3600 + minutes * 60 + seconds + fraction) / 86400;
        }
        if (!hasDate) return time;

        // The engine's own count of the 1900 date system, its 29 February 1900 (60) included.
        return ExSheet.Engine.DateSerial.FromDate(Int(match.Groups["y"]), Int(match.Groups["mo"]), Int(match.Groups["d"])) is { } serial ? serial + time : null;
    }

    /// <summary>A day's milliseconds.</summary>
    private const long Day = 86_400_000;

    /// <summary>
    /// The date a serial of the 1900 date system is, as a CSV holds it (ADR-1003): <c>2026-09-30</c>, with its time of day
    /// where it has one, to the second or the millisecond (<c>2026-09-30 18:00:00</c>); null for a serial that is no day. The
    /// 29 February 1900 that Excel counts is written, as it is read.
    /// </summary>
    public static string? DayText(double serial)
    {
        // The last day Excel shows is 31 December 9999.
        if (serial is not (>= 0 and < 2_958_467)) return null;
        var milliseconds = (long)Math.Floor((serial * Day) + 0.5);
        var whole = milliseconds / Day;
        if (whole is < 1 or > 2_958_465) return null;
        // From 1 March 1900 on, a serial counts a day that never was.
        var date = whole == 60 ? "1900-02-29" : new DateTime(1899, 12, whole > 60 ? 30 : 31).AddDays(whole).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        var rest = milliseconds - (whole * Day);
        return rest == 0 ? date : $"{date} {Clock(rest)}";
    }

    /// <summary>The time of day a serial below 1 is, to the second (<c>18:00:00</c>); null for any other, and for one between
    /// two seconds, which no time read from a file is.</summary>
    public static string? TimeOfDayText(double serial)
    {
        if (serial is not (>= 0 and < 1)) return null;
        var milliseconds = (long)Math.Floor((serial * Day) + 0.5);
        return milliseconds >= Day || milliseconds % 1000 != 0 ? null : Clock(milliseconds);
    }

    private static string Clock(long milliseconds)
        => DateTime.UnixEpoch.AddMilliseconds(milliseconds).ToString(milliseconds % 1000 == 0 ? "HH:mm:ss" : "HH:mm:ss.fff", CultureInfo.InvariantCulture);

    private static int Int(Group group) => int.Parse(group.Value, NumberStyles.None, CultureInfo.InvariantCulture);
}
