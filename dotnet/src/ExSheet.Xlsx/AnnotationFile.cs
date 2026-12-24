using System.Globalization;
using System.Text.RegularExpressions;
using ExGrid.Data.Xlsx;
using ExSheet.Engine;

namespace ExSheet.Xlsx;

/// <summary>
/// A Sheet's Annotations across a file (ADR-0776 section 6), as @ex-grid/sheet-xlsx's annotation-file.ts carries them: its Notes and
/// its Comment Threads, both ways. What has no place in a Sheet is left out and said, and never refuses the file: it changes no Value.
/// </summary>
internal static partial class AnnotationFile
{
    /// <summary>The name of an author whose name nobody gave, as Excel writes one for a file with its names taken out.</summary>
    private const string Nobody = "Author";

    /// <summary>The provider Excel writes for somebody who was not signed in.</summary>
    private const string NotSignedIn = "None";

    private const string Second = "yyyy-MM-dd'T'HH:mm:ss";

    /// <summary>
    /// The Annotations read from a file, one a cell at most, and what of them the Open Report says (<see cref="NotCarried.Detail"/>),
    /// each once.
    /// </summary>
    internal sealed record FileAnnotations(IReadOnlyList<AnnotatedCell> Annotations, IReadOnlyList<string> NotCarried);

    /// <summary>
    /// The Sheet's Annotations from what the file layer read. Of two on one cell, which Excel does not write, a thread is kept before
    /// a Note and then the first; the other is said as one that could not be read.
    /// </summary>
    /// <param name="read">What the file layer read.</param>
    internal static FileAnnotations FromFile(XlsxCommentsRead read)
    {
        var notCarried = new List<string>();
        var annotations = new List<AnnotatedCell>();
        var taken = new HashSet<CellAddress>();
        void Say(string detail)
        {
            if (!notCarried.Contains(detail)) notCarried.Add(detail);
        }
        void Place(int row, int column, CellAnnotation? annotation)
        {
            var address = new CellAddress(row, column);
            if (annotation is null || !taken.Add(address)) Say("unread");
            else annotations.Add(new AnnotatedCell(address, annotation));
        }
        if (read.NotRead.Count > 0) Say("unread");
        foreach (var thread in read.Threads)
        {
            CellComment?[] comments = [.. thread.Comments.Select(comment => CommentOf(comment, Say))];
            if (comments.Contains(null)) Say("unread");
            // The replies to a Comment that could not be read answer nothing.
            Place(thread.Row, thread.Column, comments[0] is null ? null : new CommentThread(comments.OfType<CellComment>(), thread.IsResolved));
        }
        foreach (var note in read.Notes)
        {
            if (note.IsRich) Say("look");
            if (note.IsOpen) Say("shown");
            Place(note.Row, note.Column, note.Text.Length > CellAnnotation.TextLimit ? null : new CellNote(note.Text, note.Author));
        }
        return new(annotations, notCarried);
    }

    /// <summary>A Comment of the file's, or null for one with no moment there is, or a text longer than Excel's.</summary>
    private static CellComment? CommentOf(XlsxComment comment, Action<string> say)
    {
        if (comment.Posted is null || MomentOf(comment.Posted) is not { } moment || comment.Text.Length > CellAnnotation.TextLimit) return null;
        if (comment.HasMentions) say("mention");
        if (comment.Author is not { Name.Length: > 0 }) say("author");
        return new CellComment(comment.Author is { } author ? AuthorOf(author) : new CommentAuthor(Nobody), moment, comment.Text, comment.Id);
    }

    /// <summary>Who a person of the file's is. Somebody who was not signed in is written with their name as the user id: a name and no account.</summary>
    private static CommentAuthor AuthorOf(XlsxPerson person)
    {
        var shown = person.Name.Length == 0 ? Nobody : person.Name;
        return person.ProviderId == NotSignedIn && person.UserId == person.Name ? new CommentAuthor(shown) : new CommentAuthor(shown, person.UserId, person.ProviderId);
    }

    /// <summary>The moment a file writes, in UTC and with no zone; null where there is none.</summary>
    private static DateTimeOffset? MomentOf(string posted)
    {
        var match = Moment().Match(posted);
        if (!match.Success) return null;
        var (second, fraction) = (match.Groups[1].Value, match.Groups[2].Value);
        var format = fraction.Length == 0 ? Second : Second + "." + new string('f', fraction.Length - 1);
        return DateReading.TryExact(second + fraction, format, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out DateTimeOffset read) ? read : null;
    }

    /// <summary>The ids a file's comments have been given, of which no two may be one.</summary>
    internal sealed class IdsGiven
    {
        private readonly HashSet<string> given = new(StringComparer.OrdinalIgnoreCase);

        /// <summary>
        /// <paramref name="id"/> where a file can hold it and no comment has it yet; otherwise null, and the file layer makes one. A
        /// Sheet copied has the ids of the one it was copied from.
        /// </summary>
        internal string? Take(string? id) => id is not null && Braced().IsMatch(id) && given.Add(id) ? id : null;
    }

    /// <summary>Adds the Sheet's Annotations to its worksheet (ADR-0776 section 6).</summary>
    /// <param name="annotations">The Annotations.</param>
    /// <param name="sheet">The Sheet's name, for a refusal.</param>
    /// <param name="ids">The ids given so far in the workbook.</param>
    /// <param name="added">The worksheet.</param>
    internal static void Write(IReadOnlyList<AnnotatedCell> annotations, string sheet, IdsGiven ids, XlsxSheetWriter added)
    {
        foreach (var cell in annotations)
        {
            var ((row, column), annotation) = ((cell.Address.Row, cell.Address.Column), cell.Annotation);
            void Check(string what, IEnumerable<string?> texts)
            {
                if (texts.Any(text => text is not null && !XlsxWorkbookWriter.Carries(text, inName: false)))
                {
                    throw new XlsxSaveException(XlsxSaveRefusal.Text,
                        $"The cell's {what} holds half of a surrogate pair, which a file cannot carry.", sheet, cell.Address.ToString());
                }
            }
            switch (annotation)
            {
                case CellNote note:
                    Check("note", [note.Author, note.Text]);
                    added.AddNote(new XlsxNote(row, column, note.Author, note.Text));
                    break;
                case CommentThread thread:
                    Check("thread of comments", thread.Comments.SelectMany(c => new[] { c.Author.Name, c.Author.UserId, c.Author.ProviderId, c.Text }));
                    added.AddCommentThread(new XlsxCommentThread(row, column,
                        [.. thread.Comments.Select(c => new XlsxComment(PersonOf(c.Author), PostedInFile(c.Posted), c.Text) { Id = ids.Take(c.Id) })])
                    { IsResolved = thread.IsResolved });
                    break;
                default:
                    throw new InvalidOperationException($"Internal: {annotation} is no Annotation a file is written with.");
            }
        }
    }

    /// <summary>An author as the file lists one: with no account as Excel writes somebody who was not signed in.</summary>
    private static XlsxPerson PersonOf(CommentAuthor author)
    {
        var shown = author.Name.Length == 0 ? Nobody : author.Name;
        return author is { UserId: null, ProviderId: null } ? new XlsxPerson(shown, shown, NotSignedIn) : new XlsxPerson(shown, author.UserId, author.ProviderId);
    }

    /// <summary>A moment as Excel writes one: no zone, and hundredths of a second at least.</summary>
    private static string PostedInFile(DateTimeOffset posted)
    {
        var moment = posted.ToUniversalTime().ToString(Second + ".fffffff", CultureInfo.InvariantCulture);
        return moment.TrimEnd('0').PadRight(moment.Length - 5, '0');
    }

    /// <summary>A moment as a file may write it: with a fraction of a second or none, and Excel's no zone or UTC's.</summary>
    [GeneratedRegex(@"^((?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2})(\.[0-9]{1,7})?Z?\z", RegexOptions.CultureInvariant)]
    private static partial Regex Moment();

    /// <summary>A GUID in braces, as a file writes a comment's id.</summary>
    [GeneratedRegex(@"^\{[0-9A-Fa-f]{8}(?:-[0-9A-Fa-f]{4}){3}-[0-9A-Fa-f]{12}\}\z", RegexOptions.CultureInvariant)]
    private static partial Regex Braced();
}
