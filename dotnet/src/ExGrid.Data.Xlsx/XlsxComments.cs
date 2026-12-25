namespace ExGrid.Data.Xlsx;

/// <summary>
/// A Note on a cell: Excel's name for the comment every version of it reads (ECMA-376 Part 1, §18.7.3), as
/// <see cref="XlsxReader.ReadComments"/> gives it and <see cref="XlsxSheetWriter.AddNote"/> writes it.
/// </summary>
/// <param name="Row">The cell's row, from zero.</param>
/// <param name="Column">The cell's column, from zero.</param>
/// <param name="Author">Who wrote it, as the file names them; empty for nobody. Excel begins the text with the same name, which is part
/// of the text.</param>
/// <param name="Text">Its text, the runs it is written in joined.</param>
public sealed record XlsxNote(int Row, int Column, string Author, string Text)
{
    /// <summary>Whether its box stays open over the sheet, where Excel opens another while the pointer rests on its cell.</summary>
    public bool IsOpen { get; init; }

    /// <summary>
    /// Whether its text, as read, has a look that is not carried: a slant, an underline, a line through it, a colour, a raised or
    /// lowered character, or bold past the author's name at its head. A font and a size alone are not a look. Nothing to the writer,
    /// which writes every text as Excel writes a new Note's.
    /// </summary>
    public bool IsRich { get; init; }
}

/// <summary>Somebody the workbook's list of persons names, who wrote a threaded comment.</summary>
/// <param name="Name">The name shown.</param>
/// <param name="UserId">The user id of the account behind it, as its provider writes one; null for none.</param>
/// <param name="ProviderId">Who gave the account: <c>AD</c> for Microsoft Entra ID, <c>None</c> for somebody not signed in; null for none.</param>
public sealed record XlsxPerson(string Name, string? UserId = null, string? ProviderId = null);

/// <summary>One comment of a thread.</summary>
/// <param name="Author">Who wrote it. As read, null where the workbook lists nobody by the id the comment names; the writer needs one.</param>
/// <param name="Posted">The moment it was posted, in UTC and with no zone, as <c>2026-12-24T10:30:00.00</c>. As read it is the file's own
/// text, null where it has none; the writer needs one of that form.</param>
/// <param name="Text">Its text.</param>
public sealed record XlsxComment(XlsxPerson? Author, string? Posted, string Text)
{
    /// <summary>Its id: a GUID in braces that no other comment of the workbook has. For null the writer makes one from the comment's place,
    /// the same for the same workbook.</summary>
    public string? Id { get; init; }

    /// <summary>Whether, as read, it names somebody by an <c>@</c>, whose name is in its text; nothing to the writer.</summary>
    public bool HasMentions { get; init; }
}

/// <summary>
/// A thread of comments on a cell ([MS-XLSX] 2.6.204, <c>CT_ThreadedComment</c>), as <see cref="XlsxReader.ReadComments"/> gives it and
/// <see cref="XlsxSheetWriter.AddCommentThread"/> writes it.
/// </summary>
/// <param name="Row">The cell's row, from zero.</param>
/// <param name="Column">The cell's column, from zero.</param>
/// <param name="Comments">Its comments, one at least: the first, and the replies to it in their order.</param>
public sealed record XlsxCommentThread(int Row, int Column, IReadOnlyList<XlsxComment> Comments)
{
    /// <summary>Whether it is marked as resolved.</summary>
    public bool IsResolved { get; init; }
}

/// <summary>
/// What a worksheet's file says about its cells (<see cref="XlsxReader.ReadComments"/>): its Notes and its threads, each in the file's
/// order, and the names of what could not be read.
/// </summary>
/// <param name="Notes">The Notes. The comment Excel leaves beside a thread for versions that know none is not one of them, where its
/// thread was read.</param>
/// <param name="Threads">The threads.</param>
/// <param name="NotRead">What the file holds that could not be read, each once: <c>comment</c> (one that names no cell, or answers one that
/// is not there), or the part that is not well-formed: <c>relationships</c>, <c>comments</c>, <c>drawing</c>, <c>threadedComments</c> or
/// <c>persons</c>.</param>
public sealed record XlsxCommentsRead(IReadOnlyList<XlsxNote> Notes, IReadOnlyList<XlsxCommentThread> Threads, IReadOnlyList<string> NotRead);
