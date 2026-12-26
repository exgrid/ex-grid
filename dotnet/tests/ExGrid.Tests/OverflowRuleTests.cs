using ExGrid.Columns;
using Xunit;

namespace ExGrid.Tests;

/// <summary>
/// Which types become <c>####</c> (ADR-0016) is a shared case (<c>tests/cases/columns/overflow-types.json</c>); what
/// stays here is a type nobody defined, which only C# can pass. What becomes of a value is the Script Core's.
/// </summary>
public class OverflowRuleTests
{
    [Fact] // ADR-0016: the Number/Date-vs-Text/Boolean split refuses a type it does not know
    public void An_undefined_column_type_is_refused()
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => OverflowRules.HashesWhenOverflowing((ColumnType)9));
    }
}
