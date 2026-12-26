using System.Collections.Frozen;
using System.Globalization;
using System.Text.RegularExpressions;
using System.Xml;

namespace ExGrid.Data.Xlsx;

/// <summary>
/// A worksheet's Notes and threads read from the parts it names, as the TypeScript file layer's comments-read.ts reads them. None of
/// it refuses the file: what cannot be read is named.
/// </summary>
internal sealed partial class CommentsRead
{
    /// <summary>What the author of the comment Excel leaves beside a thread begins with: the thread's id follows it.</summary>
    internal const string StandInAuthor = "tc=";

    private static readonly char[] blanks = [' ', '\t', '\r', '\n'];

    private readonly Package package;
    private readonly List<string> notRead = [];

    private CommentsRead(Package package) => this.package = package;

    /// <summary>What the worksheet in <paramref name="sheetPart"/> says about its cells.</summary>
    /// <param name="package">The package.</param>
    /// <param name="sheetPart">The worksheet's part.</param>
    /// <param name="workbookPart">The workbook's part, which names the list of persons.</param>
    public static XlsxCommentsRead Of(Package package, string sheetPart, string workbookPart)
    {
        var reading = new CommentsRead(package);
        var related = reading.Related(sheetPart);
        var threadParts = reading.Roots(related, Names.ThreadedCommentType, "threadedComments");
        var persons = threadParts.Count == 0 ? []
            : Persons(reading.Roots(reading.Related(workbookPart), Names.PersonType, "persons"));
        var (threads, ids) = reading.Threads(threadParts, persons);
        var open = OpenNotes(reading.Roots(related, Names.VmlDrawingType, "drawing"));
        var notes = reading.Roots(related, Names.CommentsType, "comments").SelectMany(root => reading.Notes(root, open, ids)).ToArray();
        return new XlsxCommentsRead(notes, threads, [.. reading.notRead]);
    }

    private void Skip(string name)
    {
        if (!notRead.Contains(name))
            notRead.Add(name);
    }

    /// <summary>What <paramref name="read"/> gives, or <paramref name="otherwise"/>, <paramref name="name"/> kept, where the part is not
    /// one that can be read. A part past a limit still refuses.</summary>
    private T Tried<T>(string name, T otherwise, Func<T> read)
    {
        try
        {
            return read();
        }
        catch (Exception e) when (e is XmlException || (e is XlsxException refused && refused.Reason != XlsxRefusal.TooLarge))
        {
            Skip(name);
            return otherwise;
        }
    }

    private XlsxReader.Relationship[] Related(string source) =>
        Tried<XlsxReader.Relationship[]>("relationships", [], () => [.. XlsxReader.Relationships(package, source).Values]);

    /// <summary>The roots of the parts of <paramref name="type"/> that <paramref name="related"/> names, each read whole.</summary>
    private List<WholeElement> Roots(XlsxReader.Relationship[] related, string type, string name)
    {
        var found = new List<WholeElement>();
        foreach (var target in related.Where(each => each.Type == type).Select(each => each.Target))
        {
            var root = Tried<WholeElement?>(name, null, () =>
            {
                using var xml = package.OpenXml(target);
                if (xml is null)
                    return null;
                xml.MoveToContent();
                return WholeElement.Read(xml);
            });
            if (root is null)
                Skip(name);
            else
                found.Add(root);
        }
        return found;
    }

    /// <summary>The persons the lists name, by their ids.</summary>
    private static Dictionary<string, XlsxPerson> Persons(List<WholeElement> lists)
    {
        var persons = new Dictionary<string, XlsxPerson>(StringComparer.OrdinalIgnoreCase);
        foreach (var person in lists.SelectMany(list => list.Children).Where(child => child.Name == "person"))
        {
            string? Said(string name) => person.Attributes.TryGetValue(name, out var written) ? XString.Decode(written) : null;
            if (person.Attributes.TryGetValue("id", out var id) && Said("displayName") is { } shown)
                persons.TryAdd(id, new XlsxPerson(shown, Said("userId"), Said("providerId")));
        }
        return persons;
    }

    /// <summary>The threads of the parts, and the ids of their first comments, by which a comment beside one is told.</summary>
    private (XlsxCommentThread[] Threads, FrozenSet<string> Ids) Threads(List<WholeElement> parts, Dictionary<string, XlsxPerson> persons)
    {
        var written = parts.SelectMany(part => part.Children).Where(child => child.Name == "threadedComment").ToList();
        var threads = new List<(int Row, int Column, List<XlsxComment> Comments, bool IsResolved)>();
        var byId = new Dictionary<string, List<XlsxComment>>(StringComparer.OrdinalIgnoreCase);
        // The first comment of each before any reply, which a file may write ahead of the one it answers.
        foreach (var element in written.Where(element => !element.Attributes.ContainsKey("parentId")))
        {
            if (PlaceOf(element) is not var (row, column))
            {
                Skip("comment");
                continue;
            }
            var comments = new List<XlsxComment> { CommentOf(element, persons) };
            if (element.Attributes.TryGetValue("id", out var id))
                byId.TryAdd(id, comments);
            threads.Add((row, column, comments, XlsxReader.Bool(element.Attributes.GetValueOrDefault("done"))));
        }
        foreach (var element in written)
        {
            if (!element.Attributes.TryGetValue("parentId", out var parent))
                continue;
            if (byId.TryGetValue(parent, out var thread))
                thread.Add(CommentOf(element, persons));
            else
                Skip("comment");
        }
        return ([.. threads.Select(thread => new XlsxCommentThread(thread.Row, thread.Column, [.. thread.Comments]) { IsResolved = thread.IsResolved })],
            byId.Keys.ToFrozenSet(StringComparer.OrdinalIgnoreCase));
    }

    private static XlsxComment CommentOf(WholeElement element, Dictionary<string, XlsxPerson> persons)
    {
        var author = element.Attributes.TryGetValue("personId", out var person) ? persons.GetValueOrDefault(person) : null;
        var text = element.Children.FirstOrDefault(child => child.Name == "text");
        return new XlsxComment(author, element.Attributes.GetValueOrDefault("dT"), text is null ? "" : XString.Decode(text.Text))
        {
            Id = element.Attributes.GetValueOrDefault("id"),
            HasMentions = element.Children.Any(child => child.Name == "mentions" && child.Children.Count > 0),
        };
    }

    /// <summary>The cell an element is on, by its <c>ref</c>; null where that is no cell of a sheet.</summary>
    private static (int Row, int Column)? PlaceOf(WholeElement element) =>
        element.Attributes.TryGetValue("ref", out var reference) && XlsxCellReference.TryParse(reference, out var row, out var column) ? (row, column) : null;

    /// <summary>The Notes of a comments part: every comment but those that stand beside a thread of <paramref name="threads"/>.</summary>
    private IEnumerable<XlsxNote> Notes(WholeElement root, HashSet<(string Row, string Column)> open, FrozenSet<string> threads)
    {
        IEnumerable<WholeElement> Under(string name) => root.Children.Where(child => child.Name == name).SelectMany(child => child.Children);
        var authors = Under("authors").Where(author => author.Name == "author").Select(author => XString.Decode(author.Text)).ToList();
        foreach (var comment in Under("commentList").Where(comment => comment.Name == "comment"))
        {
            var author = comment.Attributes.TryGetValue("authorId", out var index)
                && int.TryParse(index, NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out var at) && at >= 0 && at < authors.Count ? authors[at] : "";
            if (author.StartsWith(StandInAuthor, StringComparison.Ordinal) && threads.Contains(author[StandInAuthor.Length..]))
                continue;
            if (PlaceOf(comment) is not var (row, column))
            {
                Skip("comment");
                continue;
            }
            var runs = comment.Children.FirstOrDefault(child => child.Name == "text") is { } body ? Runs(body) : [];
            var text = string.Concat(runs.Select(run => run.Text));
            yield return new XlsxNote(row, column, author, text)
            {
                IsOpen = open.Contains((row.ToString(CultureInfo.InvariantCulture), column.ToString(CultureInfo.InvariantCulture))),
                IsRich = HasLook(runs, text),
            };
        }
    }

    /// <summary>The runs of a Note's text (<c>CT_Rst</c>), each with what it is written with; a phonetic guide is left out.</summary>
    private static List<(string Text, WholeElement[] Look)> Runs(WholeElement body)
    {
        var runs = new List<(string Text, WholeElement[] Look)>();
        foreach (var child in body.Children)
        {
            if (child.Name == "t")
                runs.Add((XString.Decode(child.Text), []));
            else if (child.Name == "r")
                runs.Add((string.Concat(child.Children.Where(t => t.Name == "t").Select(t => XString.Decode(t.Text))),
                    [.. child.Children.Where(each => each.Name == "rPr").SelectMany(each => each.Children)]));
        }
        return runs;
    }

    /// <summary>Whether a Note's text has a look beyond the one Excel gives a new Note: its author's name in bold on the first line.</summary>
    private static bool HasLook(List<(string Text, WholeElement[] Look)> runs, string text)
    {
        var end = text.IndexOf('\n', StringComparison.Ordinal);
        var line = end < 0 ? text : text[..end];
        var heading = line.TrimEnd(' ', '\t', '\r') is [.., ':' or '：'] ? line.Length : 0;
        var start = 0;
        foreach (var (run, look) in runs)
        {
            var from = start;
            start += run.Length;
            if (run.AsSpan().Trim(blanks).IsEmpty)
                continue;
            bool Set(string name) => look.Any(property => property.Name == name && !IsOff(property));
            if (Set("i") || Set("strike") || Set("u") || Set("vertAlign") || look.Any(property => property.Name == "color" && IsColour(property)))
                return true;
            if (Set("b") && !run.AsSpan(Math.Clamp(heading - from, 0, run.Length)).Trim(blanks).IsEmpty)
                return true;
        }
        return false;
    }

    /// <summary>Whether a property of a run is written as not set: <c>&lt;b val="0"/&gt;</c>, <c>&lt;u val="none"/&gt;</c>, <c>&lt;vertAlign val="baseline"/&gt;</c>.</summary>
    private static bool IsOff(WholeElement property) => property.Attributes.GetValueOrDefault("val") is "0" or "false" or "none" or "baseline";

    /// <summary>Whether a run's colour is one its writer chose, and not the one a Note's text has: the system's (81, 64), the theme's
    /// first dark one, or black.</summary>
    private static bool IsColour(WholeElement property)
    {
        if (property.Attributes.TryGetValue("rgb", out var rgb))
            return !Black().IsMatch(rgb);
        if (property.Attributes.TryGetValue("indexed", out var indexed))
            return indexed is not ("81" or "64" or "8" or "0");
        return property.Attributes.TryGetValue("theme", out var theme) && theme != "1";
    }

    [GeneratedRegex("^(?:[0-9A-Fa-f]{2})?0{6}\\z", RegexOptions.CultureInvariant)]
    private static partial Regex Black();

    /// <summary>The cells whose Notes the worksheet's drawings keep open: a Note's shape says its cell, and that it is visible.</summary>
    private static HashSet<(string Row, string Column)> OpenNotes(List<WholeElement> drawings)
    {
        var open = new HashSet<(string Row, string Column)>();
        void Visit(WholeElement element)
        {
            if (element.Name != "ClientData")
            {
                foreach (var child in element.Children)
                    Visit(child);
                return;
            }
            string? Said(string name) => element.Children.FirstOrDefault(child => child.Name == name)?.Text.Trim(blanks);
            if (element.Attributes.GetValueOrDefault("ObjectType") != "Note" || Said("Visible") is not { } visible
                || visible.Equals("false", StringComparison.OrdinalIgnoreCase) || visible.Equals("f", StringComparison.OrdinalIgnoreCase))
                return;
            if (Said("Row") is { } row && Said("Column") is { } column)
                open.Add((row, column));
        }
        foreach (var drawing in drawings)
            Visit(drawing);
        return open;
    }
}
