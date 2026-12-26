using System.Globalization;
using Xunit;

namespace ExSheet.Engine.Tests;

/// <summary>What is an Annotation and what is not (ADR-0776), where a shared case cannot say it. The Script Core's are annotation.test.ts.</summary>
public class AnnotationTests
{
    private static readonly CellAddress At = CellAddress.Parse("B2");

    private static readonly CommentAuthor Lee = new("Lee");

    private static readonly DateTimeOffset Posted = new(2026, 12, 24, 10, 30, 0, TimeSpan.Zero);

    [Fact] // ADR-0776 / SH-170: a moment is kept in UTC, wherever it was written
    public void A_moment_is_kept_in_utc()
    {
        var there = new CellComment(Lee, new DateTimeOffset(2026, 12, 24, 19, 30, 0, TimeSpan.FromHours(9)), "a");
        Assert.Equal(TimeSpan.Zero, there.Posted.Offset);
        Assert.Equal(new CellComment(Lee, Posted, "a"), there);
    }

    [Fact] // ADR-0776 / SH-170: a text past what a cell holds and a thread of no Comment are refused by name
    public void What_is_no_annotation_is_refused()
    {
        Assert.Equal(CellAnnotation.TextLimit, new CellNote(new string('x', CellAnnotation.TextLimit)).Text.Length);
        Assert.Contains("A Note holds at most 32767 characters, not 32768.", Assert.Throws<ArgumentException>(() => new CellNote(new string('x', CellAnnotation.TextLimit + 1))).Message);
        Assert.Contains("A Comment holds at most", Assert.Throws<ArgumentException>(() => new CellComment(Lee, Posted, new string('x', CellAnnotation.TextLimit + 1))).Message);
        Assert.Contains("A Comment Thread has a Comment at least.", Assert.Throws<ArgumentException>(() => new CommentThread([])).Message);
    }

    [Fact] // ADR-0776 / SH-170: two threads that say the same are the same, and one resolved is another
    public void Threads_that_say_the_same_are_the_same()
    {
        var thread = new CommentThread([new CellComment(Lee, Posted, "a"), new CellComment(Lee, Posted, "b")]);
        var again = new CommentThread([new CellComment(Lee, Posted, "a"), new CellComment(Lee, Posted, "b")]);
        Assert.Equal(thread, again);
        Assert.Equal(thread.GetHashCode(), again.GetHashCode());
        Assert.NotEqual(thread, new CommentThread(thread.Comments, isResolved: true));
        Assert.NotEqual<CellAnnotation>(thread, new CellNote("a", "Lee"));
    }

    [Fact] // ADR-0776 / SH-170: the Sheet answers a cell's Annotation, and none for the cell beside
    public void A_sheet_answers_what_is_said_about_a_cell()
    {
        var workbook = new Workbook(CultureInfo.GetCultureInfo("en-US"));
        workbook.Do("Sheet1", SheetEdit.Annotate(At, new CellNote("one\r\ntwo", "Kim")));
        Assert.Equal(new CellNote("one\ntwo", "Kim"), workbook.Sheets[0].AnnotationAt(At));
        Assert.Null(workbook.Sheets[0].AnnotationAt(CellAddress.Parse("B3")));
        Assert.Equal([new AnnotatedCell(At, new CellNote("one\ntwo", "Kim"))], workbook.Sheets[0].Annotations);
    }
}
