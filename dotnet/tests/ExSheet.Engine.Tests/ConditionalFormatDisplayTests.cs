using System.Globalization;
using Xunit;

namespace ExSheet.Engine.Tests;

/// <summary>
/// What a cell under a Conditional Format says elsewhere than on its Sheet (ADR-0770 section 3, ADR-0800). The Script Core's
/// conditional-format-display.test.ts asks the same.
/// </summary>
public class ConditionalFormatDisplayTests
{
    [Fact] // ADR-0770: another culture's words, and still the number format the rule shows
    public void A_cell_is_said_in_the_number_format_its_Conditional_Formats_show()
    {
        var workbook = new Workbook(CultureInfo.GetCultureInfo("de-DE"));
        var a1 = CellAddress.Parse("A1");
        workbook.Do("Sheet1", SheetEdit.Enter(a1, "0,125"));
        workbook.Do("Sheet1", SheetEdit.SetConditionalFormats(
            [new ConditionalFormat([CellRange.Parse("A1")], new FormulaCondition("=A1<1"), new ConditionalLook { NumberFormat = NumberFormat.Parse("0.0%") })]));

        Assert.Equal("12,5%", workbook.Shown.GetDisplay(a1).Text);
        Assert.Equal("12.5%", workbook.Shown.GetDisplayIn(a1, CultureInfo.InvariantCulture).Text);
    }
}
