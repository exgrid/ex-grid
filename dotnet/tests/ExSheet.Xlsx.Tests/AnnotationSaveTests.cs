using ExSheet.Engine;
using Xunit;

namespace ExSheet.Xlsx.Tests;

/// <summary>
/// What of an Annotation refuses a save and no shared case can write down: half of a surrogate pair, which JSON text cannot hold.
/// The rest is held by <c>tests/cases/sheet-xlsx/annotations.json</c>.
/// </summary>
public class AnnotationSaveTests
{
    [Fact] // ADR-0776 §6 (SH-175): a Note or a Comment with half of a surrogate pair refuses the save, at its cell
    public async Task ADR0776_half_of_a_surrogate_pair_refuses_the_save()
    {
        static CommentThread Thread(string text, CommentAuthor author) => new([new CellComment(author, DateTimeOffset.UnixEpoch, text)]);
        (CellAnnotation Annotation, string What)[] refused =
        [
            (new CellNote("\ud83d"), "note"),
            (new CellNote("x", "\udc00"), "note"),
            (Thread("a\udc00b", new CommentAuthor("Ken")), "thread of comments"),
            (Thread("x", new CommentAuthor("Ken", "\ud83d", "AD")), "thread of comments"),
        ];
        foreach (var (annotation, what) in refused)
        {
            var workbook = new Workbook(Book.EnUs, ["Trades"]);
            workbook.Do("Trades", SheetEdit.Annotate(CellAddress.Parse("B2"), annotation));

            var thrown = await Assert.ThrowsAsync<XlsxSaveException>(() => Saved.WriteAsync(workbook));

            Assert.Equal((XlsxSaveRefusal.Text, "Trades", "B2"), (thrown.Reason, thrown.Sheet, thrown.Cell));
            Assert.Contains($"The cell's {what} holds half of a surrogate pair", thrown.Message, StringComparison.Ordinal);
        }
    }
}
