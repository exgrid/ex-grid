using ExChart.Engine;

namespace ExChart.Engine.Tests;

// The definition's refusals and defaults are shared cases (tests/cases/chart/definition.json, ADR-0370);
// what stays here is C#'s own: a decimal, which the Script Core's values do not have.
public class ChartDefinitionTests
{
    [Fact] // ADR-0251: a value keeps the type and the digits it was handed in with
    public void A_decimal_value_keeps_its_digits_and_a_double_its_round_trip()
    {
        Assert.Equal("1234567.89", ChartValue.Of(1234567.89m).ToInvariantString());
        Assert.True(ChartValue.Of(1234567.89m).IsDecimal);
        Assert.Equal("0.1", ChartValue.Of(0.1).ToInvariantString());
        Assert.Equal(1234567.89, ChartValue.Of(1234567.89m).ToDouble());
        ChartValue whole = int.MaxValue;
        Assert.True(whole.IsDecimal);
        Assert.Equal("2147483647", whole.ToInvariantString());
    }

    [Fact] // ADR-0816: a position of a date is its day number, with the time of that day as its fraction, to the millisecond
    public void ADR0816_a_position_of_a_date_is_its_day_number_and_its_time()
    {
        Assert.Equal(739_777, ChartAxis.PositionOf(new DateOnly(2026, 6, 11)));
        Assert.Equal(739_777.5, ChartAxis.PositionOf(new DateTime(2026, 6, 11, 12, 0, 0)));
        Assert.Equal(ChartAxis.PositionOf(new DateTime(2026, 6, 11, 9, 30, 0, 250)), ChartAxis.PositionOf(new DateTime(2026, 6, 11, 9, 30, 0, 250).AddTicks(9_999)));
    }
}
