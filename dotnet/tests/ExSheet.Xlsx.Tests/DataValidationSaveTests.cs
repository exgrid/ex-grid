using ExSheet.Engine;
using Xunit;

namespace ExSheet.Xlsx.Tests;

/// <summary>
/// What of a Data Validation refuses a save and no shared case can write down: half of a surrogate pair, which JSON text cannot
/// hold. The rest is held by <c>tests/cases/sheet-xlsx/data-validation.json</c>.
/// </summary>
public class DataValidationSaveTests
{
    [Fact] // ADR-0773 §8 (SH-169): a message or a list's item with half of a surrogate pair refuses the save, at the corner of its cells
    public async Task ADR0773_half_of_a_surrogate_pair_refuses_the_save()
    {
        CellRange[] ranges = [CellRange.Parse("B2:B3"), CellRange.Parse("C1")];
        DataValidation[] refused =
        [
            new(ranges, new AnyValueRule()) { InputMessage = new ValidationMessage("", "\ud83d") },
            new(ranges, new CustomRule("=TRUE")) { ErrorAlert = new ValidationAlert(ValidationAlertStyle.Stop, "\udc00") },
            new(ranges, new ListRule(["a", "\udc00b"])),
        ];
        foreach (var validation in refused)
        {
            var workbook = new Workbook(Book.EnUs, ["Trades"]);
            workbook.Do("Trades", SheetEdit.SetDataValidations([validation]));

            var thrown = await Assert.ThrowsAsync<XlsxSaveException>(() => Saved.WriteAsync(workbook));

            Assert.Equal((XlsxSaveRefusal.Text, "Trades", "B1"), (thrown.Reason, thrown.Sheet, thrown.Cell));
            Assert.Contains("The cell's Data Validation holds half of a surrogate pair", thrown.Message, StringComparison.Ordinal);
        }
    }
}
