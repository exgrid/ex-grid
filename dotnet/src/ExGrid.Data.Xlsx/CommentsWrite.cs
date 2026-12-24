using System.Globalization;
using System.Text.RegularExpressions;
using System.Xml;

namespace ExGrid.Data.Xlsx;

/// <summary>What a worksheet says about its cells, in the order it was given, and where its columns and rows lie.</summary>
/// <param name="Sheet">The worksheet's index in the workbook.</param>
/// <param name="Placed">Its Notes (<see cref="XlsxNote"/>) and threads (<see cref="XlsxCommentThread"/>), checked.</param>
/// <param name="Columns">Its column widths.</param>
/// <param name="HiddenRows">Its hidden rows.</param>
internal sealed record SheetComments(int Sheet, IReadOnlyList<object> Placed, IReadOnlyList<XlsxColumn> Columns, IReadOnlyList<XlsxRowRun> HiddenRows)
{
    /// <summary>Whether it has a thread, and so a part of threaded comments.</summary>
    public bool HasThreads => Placed.Any(placed => placed is XlsxCommentThread);
}

/// <summary>
/// A worksheet's Notes and threads written into the parts Excel has for them, as the TypeScript file layer's comments-write.ts writes
/// them: the comments part and the drawing that gives each Note its box, the threaded comments part, and the workbook's list of persons.
/// </summary>
internal sealed partial class CommentsWrite
{
    /// <summary>A comment ready to be written: its id, and the id its author has in the list of persons.</summary>
    private readonly record struct Written(XlsxComment Comment, string Id, string Person);

    private readonly Dictionary<XlsxCommentThread, List<Written>> written = new(ReferenceEqualityComparer.Instance);
    private readonly List<(string Id, XlsxPerson Person)> persons = [];
    private readonly Dictionary<XlsxPerson, string> personIds = [];

    /// <summary>The ids of the workbook's comments and persons, those that were given kept and the rest made, alike for a workbook written
    /// twice.</summary>
    public CommentsWrite(IReadOnlyList<SheetComments> sheets)
    {
        var threads = sheets.SelectMany(sheet => sheet.Placed.OfType<XlsxCommentThread>().Select(thread => (sheet.Sheet, Thread: thread))).ToList();
        var taken = threads.SelectMany(each => each.Thread.Comments).Select(comment => comment.Id).OfType<string>().ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var (sheet, thread) in threads)
        {
            var next = 0;
            var comments = new List<Written>();
            foreach (var comment in thread.Comments)
            {
                var id = comment.Id;
                // A comment moved from here since the last save may keep the id made for it, so a taken one is passed over.
                while (id is null)
                {
                    var made = string.Create(CultureInfo.InvariantCulture,
                        $"{{{thread.Row + 1:X8}-{thread.Column + 1:X4}-4{(sheet + 1) % 0x1000:X3}-8000-{++next:X12}}}");
                    if (!taken.Contains(made))
                        id = made;
                }
                taken.Add(id);
                comments.Add(new Written(comment, id, PersonOf(comment.Author!)));
            }
            written.Add(thread, comments);
        }
    }

    private string PersonOf(XlsxPerson person)
    {
        if (!personIds.TryGetValue(person, out var id))
        {
            id = string.Create(CultureInfo.InvariantCulture, $"{{00000000-0000-4000-8000-{persons.Count + 1:X12}}}");
            personIds.Add(person, id);
            persons.Add((id, person));
        }
        return id;
    }

    // ---- what may be written -------------------------------------------------------------------

    /// <summary>The cell a Note or a thread is on.</summary>
    public static (int Row, int Column) PlaceOf(object placed) => placed switch
    {
        XlsxNote note => (note.Row, note.Column),
        XlsxCommentThread thread => (thread.Row, thread.Column),
        _ => throw new InvalidOperationException("Internal: what is on a cell is a Note or a thread."),
    };

    /// <summary>A GUID in braces, as Excel writes a comment's id.</summary>
    [GeneratedRegex(@"^\{[0-9A-Fa-f]{8}(?:-[0-9A-Fa-f]{4}){3}-[0-9A-Fa-f]{12}\}\z", RegexOptions.CultureInvariant)]
    private static partial Regex CommentId();

    /// <summary>A moment as Excel writes one, with no zone.</summary>
    [GeneratedRegex(@"^([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2}):([0-9]{2})(?:\.[0-9]{1,7})?\z", RegexOptions.CultureInvariant)]
    private static partial Regex Moment();

    /// <summary>Whether <paramref name="posted"/> is a moment as Excel writes one: a day and a second there are, with no zone.</summary>
    private static bool IsPosted(string posted)
    {
        if (Moment().Match(posted) is not { Success: true } match)
            return false;
        int Part(int group) => int.Parse(match.Groups[group].ValueSpan, NumberStyles.None, CultureInfo.InvariantCulture);
        return Part(1) >= 1 && Part(2) is >= 1 and <= 12 && Part(3) >= 1 && Part(3) <= DateTime.DaysInMonth(Part(1), Part(2))
            && Part(4) < 24 && Part(5) < 60 && Part(6) < 60;
    }

    private static string At(int row, int column, string what, string sheet)
    {
        if (row is < 0 or >= XlsxCellReference.MaxRows || column is < 0 or >= XlsxCellReference.MaxColumns)
        {
            throw new ArgumentException(string.Create(CultureInfo.InvariantCulture,
                $"A {what} of the sheet '{sheet}' is on the row {row} and the column {column}, which no sheet has."), what == "Note" ? "note" : "thread");
        }
        return XlsxCellReference.Format(row, column);
    }

    private static void CheckText(string? text, string what, string parameter)
    {
        ArgumentNullException.ThrowIfNull(text, parameter);
        if (!XString.Carries(text, encoded: true))
            throw new ArgumentException($"{what} holds a character XML cannot carry: half of a surrogate pair.", parameter);
    }

    /// <summary><paramref name="note"/>, checked for what the file could not carry.</summary>
    public static XlsxNote Checked(XlsxNote note, string sheet)
    {
        ArgumentNullException.ThrowIfNull(note);
        var at = $"The Note on {At(note.Row, note.Column, "Note", sheet)} of the sheet '{sheet}'";
        CheckText(note.Author, $"{at}: its author's name", nameof(note));
        CheckText(note.Text, $"{at}: its text", nameof(note));
        return note;
    }

    /// <summary>A copy of <paramref name="thread"/> that a list the caller changes afterwards cannot change, checked for what the file could
    /// not carry.</summary>
    public static XlsxCommentThread Checked(XlsxCommentThread thread, string sheet)
    {
        ArgumentNullException.ThrowIfNull(thread);
        ArgumentNullException.ThrowIfNull(thread.Comments, nameof(thread));
        var at = $"The comments on {At(thread.Row, thread.Column, "thread", sheet)} of the sheet '{sheet}'";
        if (thread.Comments.Count == 0)
            throw new ArgumentException($"{at}: a thread has one comment at least.", nameof(thread));
        var copy = thread with { Comments = [.. thread.Comments] };
        foreach (var comment in copy.Comments)
        {
            if (comment.Author is not { } author)
                throw new ArgumentException($"{at}: a comment has no author.", nameof(thread));
            CheckText(author.Name, $"{at}: an author's name", nameof(thread));
            if (author.Name.Length == 0)
                throw new ArgumentException($"{at}: a comment's author has no name.", nameof(thread));
            CheckText(author.UserId ?? "", $"{at}: an author's user id", nameof(thread));
            CheckText(author.ProviderId ?? "", $"{at}: an author's provider", nameof(thread));
            CheckText(comment.Text, $"{at}: a comment's text", nameof(thread));
            if (comment.Posted is null)
                throw new ArgumentException($"{at}: a comment has no moment.", nameof(thread));
            if (!IsPosted(comment.Posted))
                throw new ArgumentException($"{at}: '{comment.Posted}' is not a moment in UTC as a file writes one, as 2026-12-24T10:30:00.00.", nameof(thread));
            if (comment.Id is { } id && !CommentId().IsMatch(id))
                throw new ArgumentException($"{at}: '{id}' is not a GUID in braces, as a comment's id is.", nameof(thread));
        }
        return copy;
    }

    // ---- the parts -----------------------------------------------------------------------------

    /// <summary>The workbook's list of persons ([MS-XLSX] 2.6.205, <c>CT_PersonList</c>).</summary>
    public void WritePersons(XmlWriter w)
    {
        w.WriteStartElement("personList", Names.ThreadedComments);
        w.WriteAttributeString("xmlns", "x", null, Names.Main);
        foreach (var (id, person) in persons)
        {
            w.WriteStartElement("person");
            w.WriteAttributeString("displayName", XString.Encode(person.Name));
            w.WriteAttributeString("id", id);
            if (person.UserId is { } userId)
                w.WriteAttributeString("userId", XString.Encode(userId));
            if (person.ProviderId is { } providerId)
                w.WriteAttributeString("providerId", XString.Encode(providerId));
            w.WriteEndElement();
        }
        w.WriteEndElement();
    }

    /// <summary>A worksheet's threaded comments ([MS-XLSX] 2.6.203, <c>CT_ThreadedComments</c>).</summary>
    public void WriteThreads(XmlWriter w, SheetComments comments)
    {
        w.WriteStartElement("ThreadedComments", Names.ThreadedComments);
        w.WriteAttributeString("xmlns", "x", null, Names.Main);
        foreach (var thread in comments.Placed.OfType<XlsxCommentThread>())
        {
            var first = written[thread][0].Id;
            foreach (var (comment, id, person) in written[thread])
            {
                w.WriteStartElement("threadedComment");
                w.WriteAttributeString("ref", XlsxCellReference.Format(thread.Row, thread.Column));
                w.WriteAttributeString("dT", comment.Posted);
                w.WriteAttributeString("personId", person);
                w.WriteAttributeString("id", id);
                if (id != first)
                    w.WriteAttributeString("parentId", first);
                else if (thread.IsResolved)
                    w.WriteAttributeString("done", "1");
                w.WriteElementString("text", XString.Encode(comment.Text));
                w.WriteEndElement();
            }
        }
        w.WriteEndElement();
    }

    /// <summary>The characters Excel gives a comment's text.</summary>
    private const int LongestComment = 32_767;

    /// <summary>The comment a thread leaves for a version of Excel that knows none, in the words Excel leaves.</summary>
    private static string StandIn(List<Written> comments)
    {
        var said = string.Join('\n', comments.Select((each, i) => $"{(i == 0 ? "Comment" : "Reply")}:\n    {each.Comment.Text}"));
        var text = "[Threaded comment]\n\nYour version of Excel allows you to read this threaded comment; however, any edits to it will get removed if the file is "
            + $"opened in a newer version of Excel. Learn more: https://go.microsoft.com/fwlink/?linkid=870924\n\n{said}";
        if (text.Length <= LongestComment)
            return text;
        // The thread itself holds every word of it; only what an older Excel shows in its place ends here.
        return char.IsHighSurrogate(text[LongestComment - 1]) ? text[..(LongestComment - 1)] : text[..LongestComment];
    }

    /// <summary>What stands on a cell in the comments part: a Note as it is, or what a thread leaves there.</summary>
    private (string Author, string Text, string? Id, bool IsOpen) OnCell(object placed)
    {
        if (placed is XlsxNote note)
            return (note.Author, note.Text, null, note.IsOpen);
        var comments = written[(XlsxCommentThread)placed];
        return (CommentsRead.StandInAuthor + comments[0].Id, StandIn(comments), comments[0].Id, false);
    }

    /// <summary>A worksheet's comments part (ECMA-376 Part 1, §18.7.6).</summary>
    public void WriteComments(XmlWriter w, SheetComments comments)
    {
        var onCells = comments.Placed.Select(placed => (Place: PlaceOf(placed), On: OnCell(placed))).ToList();
        var authors = onCells.Select(each => each.On.Author).Distinct(StringComparer.Ordinal).ToList();
        var authorIds = authors.Index().ToDictionary(author => author.Item, author => author.Index, StringComparer.Ordinal);
        w.WriteStartElement("comments", Names.Main);
        if (comments.HasThreads)
        {
            w.WriteAttributeString("xmlns", "mc", null, Names.Compatibility);
            w.WriteAttributeString("mc", "Ignorable", Names.Compatibility, "xr");
            w.WriteAttributeString("xmlns", "xr", null, Names.Revision);
        }
        w.WriteStartElement("authors");
        foreach (var author in authors)
            w.WriteElementString("author", XString.Encode(author));
        w.WriteEndElement();
        w.WriteStartElement("commentList");
        foreach (var ((row, column), (author, text, id, _)) in onCells)
        {
            w.WriteStartElement("comment");
            w.WriteAttributeString("ref", XlsxCellReference.Format(row, column));
            w.WriteAttributeString("authorId", authorIds[author].ToString(CultureInfo.InvariantCulture));
            w.WriteAttributeString("shapeId", "0");
            if (id is not null)
                w.WriteAttributeString("xr", "uid", Names.Revision, id);
            w.WriteStartElement("text");
            if (id is not null)
            {
                XlsxWriter.WriteText(w, text);
            }
            else
            {
                // The author's name on the first line in bold, as Excel begins a Note.
                var heading = author.Length > 0 && text.StartsWith(author + ":", StringComparison.Ordinal)
                    && (text.Length == author.Length + 1 || text[author.Length + 1] == '\n') ? author.Length + 1 : 0;
                if (heading > 0)
                    WriteRun(w, text[..heading], bold: true);
                if (heading < text.Length || heading == 0)
                    WriteRun(w, text[heading..], bold: false);
            }
            w.WriteEndElement();
            w.WriteEndElement();
        }
        w.WriteEndElement();
        w.WriteEndElement();
    }

    /// <summary>A run of a Note's text in the font Excel gives a Note, which no style of the workbook says.</summary>
    private static void WriteRun(XmlWriter w, string text, bool bold)
    {
        w.WriteStartElement("r");
        w.WriteStartElement("rPr");
        if (bold)
            Empty(w, "b");
        Empty(w, "sz", ("val", "9"));
        Empty(w, "color", ("indexed", "81"));
        Empty(w, "rFont", ("val", "Tahoma"));
        Empty(w, "family", ("val", "2"));
        w.WriteEndElement();
        XlsxWriter.WriteText(w, text);
        w.WriteEndElement();
    }

    /// <summary>An element of attributes alone.</summary>
    private static void Empty(XmlWriter w, string name, params ReadOnlySpan<(string Name, string Value)> attributes)
    {
        w.WriteStartElement(name);
        foreach (var (key, value) in attributes)
            w.WriteAttributeString(key, value);
        w.WriteEndElement();
    }

    // ---- the boxes -----------------------------------------------------------------------------

    /// <summary>How wide a column with no width of its own is, and how high a row, in pixels, and how a Note's box lies beside its cell.</summary>
    private const int StandardColumn = 64, StandardRow = 20, BoxWidth = 144, BoxLeast = 79, BoxBeside = 15, BoxAbove = 10, BoxFirstRow = 2;

    /// <summary>The shapes a drawing's ids are counted in blocks of, each block a drawing's own.</summary>
    private const int ShapeBlock = 1024;

    /// <summary>The blocks of shape ids <paramref name="count"/> shapes take, the first id of a block being no shape's.</summary>
    public static int ShapeBlocks(int count) => count / ShapeBlock + 1;

    /// <summary>
    /// The drawing that gives each comment its box (VML, ECMA-376 Part 4, §19), as Excel writes it: beside its cell, in Excel's own colours,
    /// as high as its text needs, and hidden unless it is kept open.
    /// </summary>
    /// <param name="w">Where it is written.</param>
    /// <param name="comments">The worksheet's.</param>
    /// <param name="block">The first block of shape ids that is this drawing's, from one.</param>
    public void WriteDrawing(XmlWriter w, SheetComments comments, int block)
    {
        const string v = "urn:schemas-microsoft-com:vml", o = "urn:schemas-microsoft-com:office:office", x = "urn:schemas-microsoft-com:office:excel";
        var columns = new SheetAxis(XlsxCellReference.MaxColumns, StandardColumn, comments.Columns.OrderBy(column => column.First).Where(column => column.Hidden || column.Width is not null)
            .Select(column => (column.First, column.Last, column.Hidden ? 0 : (long)Math.Floor((256 * column.Width!.Value + 18) / 256 * 7))));
        var rows = new SheetAxis(XlsxCellReference.MaxRows, StandardRow, comments.HiddenRows.Select(run => (run.First, run.Last, 0L)));
        w.WriteStartElement("xml");
        w.WriteAttributeString("xmlns", "v", null, v);
        w.WriteAttributeString("xmlns", "o", null, o);
        w.WriteAttributeString("xmlns", "x", null, x);
        w.WriteStartElement("o", "shapelayout", o);
        w.WriteAttributeString("v", "ext", v, "edit");
        w.WriteStartElement("o", "idmap", o);
        w.WriteAttributeString("v", "ext", v, "edit");
        w.WriteAttributeString("data", string.Join(',', Enumerable.Range(block, ShapeBlocks(comments.Placed.Count)).Select(b => b.ToString(CultureInfo.InvariantCulture))));
        w.WriteEndElement();
        w.WriteEndElement();
        w.WriteStartElement("v", "shapetype", v);
        w.WriteAttributeString("id", "_x0000_t202");
        w.WriteAttributeString("coordsize", "21600,21600");
        w.WriteAttributeString("o", "spt", o, "202");
        w.WriteAttributeString("path", "m,l,21600r21600,l21600,xe");
        w.WriteStartElement("v", "stroke", v);
        w.WriteAttributeString("joinstyle", "miter");
        w.WriteEndElement();
        w.WriteStartElement("v", "path", v);
        w.WriteAttributeString("gradientshapeok", "t");
        w.WriteAttributeString("o", "connecttype", o, "rect");
        w.WriteEndElement();
        w.WriteEndElement();
        for (var i = 0; i < comments.Placed.Count; i++)
        {
            var (row, column) = PlaceOf(comments.Placed[i]);
            var (_, text, _, isOpen) = OnCell(comments.Placed[i]);
            var height = BoxHeight(text);
            // To the right of its cell and a little above, and inside the sheet where it would pass its last column or row.
            var left = Math.Max(0, Math.Min(columns.StartOf(column) + columns.SizeOf(column) + BoxBeside, columns.Length - BoxWidth));
            var top = Math.Max(0, Math.Min(Math.Max(rows.StartOf(row) - BoxAbove, BoxFirstRow), rows.Length - height));
            w.WriteStartElement("v", "shape", v);
            w.WriteAttributeString("id", string.Create(CultureInfo.InvariantCulture, $"_x0000_s{(long)block * ShapeBlock + i + 1}"));
            w.WriteAttributeString("type", "#_x0000_t202");
            w.WriteAttributeString("style", string.Create(CultureInfo.InvariantCulture,
                $"position:absolute;margin-left:{Points(left)};margin-top:{Points(top)};width:{Points(BoxWidth)};height:{Points(height)};z-index:{i + 1};visibility:{(isOpen ? "visible" : "hidden")}"));
            w.WriteAttributeString("fillcolor", "#ffffe1");
            w.WriteAttributeString("o", "insetmode", o, "auto");
            w.WriteStartElement("v", "fill", v);
            w.WriteAttributeString("color2", "#ffffe1");
            w.WriteEndElement();
            w.WriteStartElement("v", "shadow", v);
            w.WriteAttributeString("on", "t");
            w.WriteAttributeString("color", "black");
            w.WriteAttributeString("obscured", "t");
            w.WriteEndElement();
            w.WriteStartElement("v", "path", v);
            w.WriteAttributeString("o", "connecttype", o, "none");
            w.WriteEndElement();
            w.WriteStartElement("v", "textbox", v);
            w.WriteAttributeString("style", "mso-direction-alt:auto");
            w.WriteStartElement("div");
            w.WriteAttributeString("style", "text-align:left");
            w.WriteFullEndElement();
            w.WriteEndElement();
            w.WriteStartElement("x", "ClientData", x);
            w.WriteAttributeString("ObjectType", "Note");
            void Said(string name, string? value) => w.WriteElementString("x", name, x, value);
            Said("MoveWithCells", null);
            Said("SizeWithCells", null);
            Said("Anchor", string.Join(", ", new[] { columns.At(left), rows.At(top), columns.At(left + BoxWidth), rows.At(top + height) }
                .Select(corner => string.Create(CultureInfo.InvariantCulture, $"{corner.Index}, {corner.Offset}"))));
            Said("AutoFill", "False");
            Said("Row", row.ToString(CultureInfo.InvariantCulture));
            Said("Column", column.ToString(CultureInfo.InvariantCulture));
            if (isOpen)
                Said("Visible", null);
            w.WriteEndElement();
            w.WriteEndElement();
        }
        w.WriteEndElement();
    }

    /// <summary>A length in pixels as points, three quarters each.</summary>
    private static string Points(long pixels) => (pixels * 0.75).ToString(CultureInfo.InvariantCulture) + "pt";

    /// <summary>How high a Note's box is for its text: Excel's own for a new one, or as many lines as the text takes in the box's width, a
    /// character of East Asia's taken as wide as it is high. An estimate, which only a font could make exact.</summary>
    private static long BoxHeight(string text)
    {
        var lines = text.Split('\n').Sum(line => Math.Max(1, (line.EnumerateRunes().Sum(rune => rune.Value >= 0x1100 ? 12L : 7L) + BoxWidth - 13) / (BoxWidth - 12)));
        return Math.Max(BoxLeast, lines * 15 + 10);
    }
}
