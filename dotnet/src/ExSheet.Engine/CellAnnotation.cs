using System.Globalization;
using ExGrid.Readings;

namespace ExSheet.Engine;

/// <summary>What is said about a cell (CONTEXT.md; ADR-0776): a <see cref="CellNote"/> or a <see cref="CommentThread"/>, one a cell at most. Immutable.</summary>
public abstract record CellAnnotation
{
    /// <summary>The most characters a Note's or a Comment's text holds: what a cell's text may.</summary>
    public const int TextLimit = 32767;

    private protected CellAnnotation()
    {
    }

    /// <summary>A text as an Annotation holds it: with one way to end a line, as a cell's text has (ADR-0046).</summary>
    internal static string CheckedText(string text, string what, string name)
    {
        ArgumentNullException.ThrowIfNull(text, name);
        if (text.Length > TextLimit) throw new ArgumentException($"{what} holds at most {TextLimit} characters, not {text.Length}.", name);
        return text.Replace("\r\n", "\n", StringComparison.Ordinal).Replace('\r', '\n');
    }
}

/// <summary>A Note (CONTEXT.md; ADR-0776): a text of one voice about a cell. Immutable.</summary>
public sealed record CellNote : CellAnnotation
{
    /// <summary>Makes one.</summary>
    /// <param name="text">Its text, plain, with its lines.</param>
    /// <param name="author">The name of who wrote it; empty for none.</param>
    /// <exception cref="ArgumentException"><paramref name="text"/> is longer than <see cref="CellAnnotation.TextLimit"/>.</exception>
    public CellNote(string text, string author = "")
    {
        ArgumentNullException.ThrowIfNull(author);
        Text = CheckedText(text, "A Note", nameof(text));
        Author = author;
    }

    /// <summary>Its text, plain, a line ended by <c>\n</c>.</summary>
    public string Text { get; }

    /// <summary>The name of who wrote it; empty for none.</summary>
    public string Author { get; }
}

/// <summary>A Comment Thread (CONTEXT.md; ADR-0776): a Comment, its replies, and whether it is resolved. Immutable.</summary>
public sealed record CommentThread : CellAnnotation
{
    /// <summary>Makes one.</summary>
    /// <param name="comments">Its Comments: the first, then its replies in their order.</param>
    /// <param name="isResolved">Whether it is resolved.</param>
    /// <exception cref="ArgumentException">There is no Comment in <paramref name="comments"/>.</exception>
    public CommentThread(IEnumerable<CellComment> comments, bool isResolved = false)
    {
        ArgumentNullException.ThrowIfNull(comments);
        Comments = [.. comments];
        if (Comments.Count == 0) throw new ArgumentException("A Comment Thread has a Comment at least.", nameof(comments));
        foreach (var comment in Comments) ArgumentNullException.ThrowIfNull(comment, nameof(comments));
        IsResolved = isResolved;
    }

    /// <summary>Its Comments: the first, then its replies in their order. Never empty.</summary>
    public IReadOnlyList<CellComment> Comments { get; }

    /// <summary>Whether it is resolved.</summary>
    public bool IsResolved { get; }

    /// <summary>Whether <paramref name="other"/> says the same, by the same people at the same moments.</summary>
    public bool Equals(CommentThread? other) => other is not null && IsResolved == other.IsResolved && Comments.SequenceEqual(other.Comments);

    /// <inheritdoc/>
    public override int GetHashCode() => HashCode.Combine(IsResolved, Comments.Count, Comments[0]);
}

/// <summary>One post of a <see cref="CommentThread"/> (CONTEXT.md; ADR-0776). Immutable.</summary>
public sealed record CellComment
{
    private const string Second = "yyyy-MM-dd'T'HH:mm:ss";

    /// <summary>Makes one.</summary>
    /// <param name="author">Who posted it.</param>
    /// <param name="posted">When it was posted: kept in UTC.</param>
    /// <param name="text">Its text, plain, with its lines.</param>
    /// <param name="id">The file's or the Consumer's own id for it; the engine copies it and reads nothing from it.</param>
    /// <exception cref="ArgumentException"><paramref name="text"/> is longer than <see cref="CellAnnotation.TextLimit"/>.</exception>
    public CellComment(CommentAuthor author, DateTimeOffset posted, string text, string? id = null)
    {
        ArgumentNullException.ThrowIfNull(author);
        Author = author;
        Posted = posted.ToUniversalTime();
        Text = CellAnnotation.CheckedText(text, "A Comment", nameof(text));
        Id = id;
    }

    /// <summary>Who posted it.</summary>
    public CommentAuthor Author { get; }

    /// <summary>When it was posted, in UTC.</summary>
    public DateTimeOffset Posted { get; }

    /// <summary>Its text, plain, a line ended by <c>\n</c>.</summary>
    public string Text { get; }

    /// <summary>The file's or the Consumer's own id for it, or <see langword="null"/>.</summary>
    public string? Id { get; }

    /// <summary>A moment as a document records it: in UTC, its fraction without the zeros at its end.</summary>
    internal static string MomentText(DateTimeOffset posted) => posted.ToUniversalTime().ToString(Second + ".FFFFFFF'Z'", CultureInfo.InvariantCulture);

    /// <summary>The moment a document records as <paramref name="text"/>, or <see langword="null"/> where it is none in that form.</summary>
    internal static DateTimeOffset? MomentOf(string text)
    {
        // The digits are asked for by hand: a fraction of none after its point is no moment, which F reads as one.
        var fraction = text.Length - "2026-12-24T10:30:00Z".Length;
        if (fraction is < 0 or 1 or > 8 || text[^1] != 'Z') return null;
        var format = fraction == 0 ? Second + "'Z'" : Second + "." + new string('f', fraction - 1) + "'Z'";
        return DateReading.TryExact(text, format, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out DateTimeOffset read) ? read : null;
    }
}

/// <summary>Who wrote a Comment (ADR-0776): a name, and the account behind it where a file or the Consumer has one. Immutable.</summary>
public sealed record CommentAuthor
{
    /// <summary>Makes one.</summary>
    /// <param name="name">The name shown.</param>
    /// <param name="userId">The account's id with its provider.</param>
    /// <param name="providerId">Who gave the account, as a file names it: <c>AD</c>, <c>Windows Live</c>, <c>None</c>.</param>
    public CommentAuthor(string name, string? userId = null, string? providerId = null)
    {
        ArgumentNullException.ThrowIfNull(name);
        (Name, UserId, ProviderId) = (name, userId, providerId);
    }

    /// <summary>The name shown.</summary>
    public string Name { get; }

    /// <summary>The account's id with its provider, or <see langword="null"/>.</summary>
    public string? UserId { get; }

    /// <summary>Who gave the account, as a file names it, or <see langword="null"/>.</summary>
    public string? ProviderId { get; }
}

/// <summary>An Annotation and the cell it stands on (ADR-0776). Immutable.</summary>
public sealed record AnnotatedCell
{
    /// <summary>Makes one.</summary>
    /// <param name="address">The cell.</param>
    /// <param name="annotation">What is said about it.</param>
    public AnnotatedCell(CellAddress address, CellAnnotation annotation)
    {
        ArgumentNullException.ThrowIfNull(annotation);
        (Address, Annotation) = (address, annotation);
    }

    /// <summary>The cell.</summary>
    public CellAddress Address { get; }

    /// <summary>What is said about it.</summary>
    public CellAnnotation Annotation { get; }
}
