using System.Text.Json;

namespace ExSheet.Engine;

/// <summary>
/// A Sheet's Annotations as JSON (ADR-0776): what a Sheet Document records from version 18, and what an edit and a copied block
/// carry to the browser, one form for all three. Each is its cell, <c>"at"</c>, and either <c>"note"</c>, its <c>"author"</c>
/// where it has one and its <c>"text"</c>, or <c>"thread"</c>, <c>"resolved"</c> where it is and its <c>"comments"</c>.
/// </summary>
internal static class AnnotationJson
{
    /// <summary>Writes <paramref name="cells"/> as the array <paramref name="name"/> of the object being written.</summary>
    public static void Write(Utf8JsonWriter json, string name, IEnumerable<AnnotatedCell> cells)
    {
        json.WriteStartArray(name);
        foreach (var cell in cells) Write(json, cell);
        json.WriteEndArray();
    }

    /// <summary>Writes one Annotation and its cell as a value.</summary>
    public static void Write(Utf8JsonWriter json, AnnotatedCell cell)
    {
        json.WriteStartObject();
        json.WriteString("at", cell.Address.ToString());
        if (cell.Annotation is CommentThread thread)
        {
            json.WriteStartObject("thread");
            if (thread.IsResolved) json.WriteBoolean("resolved", true);
            json.WriteStartArray("comments");
            foreach (var comment in thread.Comments) Write(json, comment);
            json.WriteEndArray();
        }
        else
        {
            var note = (CellNote)cell.Annotation;
            json.WriteStartObject("note");
            if (note.Author.Length > 0) json.WriteString("author", note.Author);
            json.WriteString("text", note.Text);
        }
        json.WriteEndObject();
        json.WriteEndObject();
    }

    private static void Write(Utf8JsonWriter json, CellComment comment)
    {
        json.WriteStartObject();
        json.WriteStartObject("author");
        json.WriteString("name", comment.Author.Name);
        if (comment.Author.UserId is { } userId) json.WriteString("userId", userId);
        if (comment.Author.ProviderId is { } providerId) json.WriteString("providerId", providerId);
        json.WriteEndObject();
        json.WriteString("posted", CellComment.MomentText(comment.Posted));
        json.WriteString("text", comment.Text);
        if (comment.Id is { } id) json.WriteString("id", id);
        json.WriteEndObject();
    }

    /// <summary>Reads what <see cref="Write(Utf8JsonWriter, string, IEnumerable{AnnotatedCell})"/> writes.</summary>
    /// <exception cref="SheetDocumentException">Anything it does not, two on one cell included.</exception>
    public static IReadOnlyList<AnnotatedCell> Read(JsonElement array)
    {
        if (array.ValueKind != JsonValueKind.Array) throw new SheetDocumentException("The Annotations are not an array.");
        List<AnnotatedCell> cells = [.. array.EnumerateArray().Select(ReadCell)];
        HashSet<CellAddress> seen = [];
        foreach (var cell in cells)
        {
            if (!seen.Add(cell.Address)) throw new SheetDocumentException($"The cell {cell.Address} has two Annotations.");
        }
        return cells;
    }

    private static AnnotatedCell ReadCell(JsonElement element)
    {
        var parts = new JsonParts(element, "an Annotation");
        var at = parts.Text("at");
        if (!CellAddress.TryParse(at, out var address)) throw new SheetDocumentException($"'{at}' is not a cell an Annotation stands on.");
        var note = parts.Optional("note");
        var annotation = note is { } written ? ReadNote(new JsonParts(written, "a Note")) : ReadThread(new JsonParts(parts.Required("thread"), "a Comment Thread"));
        parts.End();
        return new AnnotatedCell(address, annotation);
    }

    private static CellAnnotation ReadNote(JsonParts parts)
    {
        var author = parts.TextIfGiven("author");
        var text = parts.Text("text");
        parts.End();
        return JsonParts.Made(() => new CellNote(text, author ?? ""));
    }

    private static CellAnnotation ReadThread(JsonParts parts)
    {
        var resolved = parts.Flag("resolved", usual: false);
        List<CellComment> comments = [.. parts.Items("comments").Select(ReadComment)];
        parts.End();
        return JsonParts.Made(() => new CommentThread(comments, resolved));
    }

    private static CellComment ReadComment(JsonElement element)
    {
        var parts = new JsonParts(element, "a Comment");
        var author = ReadAuthor(new JsonParts(parts.Required("author"), "the author of a Comment"));
        var written = parts.Text("posted");
        var posted = CellComment.MomentOf(written) ?? throw new SheetDocumentException($"'{written}' is not a moment in UTC, as 2026-12-24T10:30:00Z.");
        var text = parts.Text("text");
        var id = parts.TextIfGiven("id");
        parts.End();
        return JsonParts.Made(() => new CellComment(author, posted, text, id));
    }

    private static CommentAuthor ReadAuthor(JsonParts parts)
    {
        var author = new CommentAuthor(parts.Text("name"), parts.TextIfGiven("userId"), parts.TextIfGiven("providerId"));
        parts.End();
        return author;
    }
}
