using Xunit;

namespace ExGrid.Tests;

/// <summary>The one-axis size (ADR-0028): a declared number, or Stretch — and no way to
/// write both at once.</summary>
public class ViewportSizeTests
{
    [Fact] // ADR-0028: ViewportHeight="480" keeps compiling unchanged
    public void A_number_converts_implicitly()
    {
        ViewportSize size = 480;

        Assert.False(size.IsStretch);
        Assert.Equal(480, size.Px);
    }

    [Fact] // ADR-0028: under Stretch the report is the size; there is no declared one to read
    public void Stretch_has_no_declared_pixels()
    {
        Assert.True(ViewportSize.Stretch.IsStretch);
        Assert.Throws<InvalidOperationException>(() => ViewportSize.Stretch.Px);
    }

    [Fact] // ADR-1021: a height as tall as the rows is told from a declared one, and has no declared pixels to read
    public void Rows_has_no_declared_pixels_and_says_who_takes_it()
    {
        Assert.True(ViewportSize.Rows.IsRows);
        Assert.False(ViewportSize.Stretch.IsRows);
        Assert.False(((ViewportSize)600).IsRows);
        Assert.Equal(ViewportSize.RowsUpTo(600), ViewportSize.Rows);
        Assert.NotEqual((ViewportSize)600, ViewportSize.Rows);
        Assert.Contains("ExGrid's ViewportHeight alone", Assert.Throws<InvalidOperationException>(() => ViewportSize.Rows.Px).Message);
        Assert.Throws<ArgumentOutOfRangeException>(() => ViewportSize.RowsUpTo(0));
        Assert.Throws<ArgumentOutOfRangeException>(() => ViewportSize.RowsUpTo(double.PositiveInfinity));
    }

    [Fact] // Value semantics: two declarations of the same size are the same size
    public void Sizes_compare_by_value()
    {
        Assert.Equal((ViewportSize)480, (ViewportSize)480);
        Assert.NotEqual((ViewportSize)480, ViewportSize.Stretch);
        Assert.Equal(ViewportSize.Stretch, ViewportSize.Stretch);
    }
}
