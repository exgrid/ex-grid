using System.Globalization;
using System.Text.Json;
using Xunit;

namespace ExGrid.Tests.Cases;

/// <summary>What each period is on a day (<c>tests/cases/query/filter-periods.json</c>, ADR-0854), run against
/// <see cref="FilterPeriods"/>.</summary>
public class FilterPeriodCaseTests
{
    public static TheoryData<string, string> Cases() => SharedCases.Of("query", "filterPeriods");

    [Theory, MemberData(nameof(Cases))] // ADR-0854: each period's days, as the Script Core has them
    public void FilterPeriodCase(string file, string name)
    {
        var (_, entry) = SharedCases.Find("query", file, name);
        var today = Day(entry.GetProperty("today"));
        var weekStart = (DayOfWeek)entry.GetProperty("weekStart").GetInt32();
        foreach (var wanted in entry.GetProperty("days").EnumerateObject())
        {
            var period = Enum.Parse<FilterPeriod>(wanted.Name, ignoreCase: true);
            if (wanted.Value.ValueKind == JsonValueKind.Null)
                Assert.Throws<ArgumentOutOfRangeException>(() => FilterPeriods.Days(period, today, weekStart));
            else
                Assert.Equal((Day(wanted.Value[0]), Day(wanted.Value[1])), FilterPeriods.Days(period, today, weekStart));
        }
    }

    private static DateOnly Day(JsonElement text) => DateOnly.ParseExact(text.GetString()!, "yyyy-MM-dd", CultureInfo.InvariantCulture);
}
