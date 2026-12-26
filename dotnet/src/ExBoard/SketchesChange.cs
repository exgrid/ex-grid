using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using ExChart.Engine;
using ExGrid.Data;
using static ExBoard.Words;

namespace ExBoard;

/// <summary>What the user did to what is drawn on a Board's chart (ADR-0966): their own Sketches, the Board's as they changed them, and the identities of the Board's they
/// took off. One the Board writes is known by its place in the spec's list, <c>s1</c> being the first, and the user's by the numbers a chart gives them, so neither has the
/// other's identity. The Script Core's <c>chart-sketches.ts</c>.</summary>
/// <param name="Sketches">The Board's they changed, in its order, then their own, in the order drawn.</param>
/// <param name="Removed">The identities of the Board's they took off, in its order.</param>
internal sealed record SketchesChange(IReadOnlyList<Sketch> Sketches, IReadOnlyList<string> Removed)
{
    public static SketchesChange None { get; } = new([], []);

    public bool IsNone => Sketches.Count == 0 && Removed.Count == 0;

    /// <summary>A change with the Board's Sketches in its order, each once, before the user's own.</summary>
    public static SketchesChange Ordered(IEnumerable<Sketch> sketches, IEnumerable<string> removed) => new(
        Array.AsReadOnly([.. sketches.OrderBy(sketch => PlaceOf(sketch.Id) ?? int.MaxValue)]),
        Array.AsReadOnly([.. removed.Distinct(StringComparer.Ordinal).OrderBy(id => PlaceOf(id) ?? int.MaxValue)]));

    // The place in the Board's list of the Sketch the identity names, from 1; null for one of the user's own.
    private static int? PlaceOf(string id) => id.Length is > 1 and < 11 && id[0] == 's' && id[1] != '0' && id.AsSpan(1).ContainsAnyExceptInRange('0', '9') is false
        ? int.Parse(id.AsSpan(1), CultureInfo.InvariantCulture) : null;

    private static string IdAt(int place) => string.Create(CultureInfo.InvariantCulture, $"s{place}");

    private static bool IsOwn(Sketch sketch) => PlaceOf(sketch.Id) is null;

    /// <summary>The Sketches a Chart Spec writes, each as its text; null for a spec that says nothing of drawing.</summary>
    public static IReadOnlyList<string>? Written(string spec) =>
        JsonNode.Parse(spec) is JsonObject root && root["sketches"] is JsonArray list ? [.. list.Select(sketch => sketch?.ToJsonString() ?? "null")] : null;

    /// <summary>What is drawn on the chart: of the <paramref name="length"/> the Board writes, <paramref name="written"/> holds those the data has a place for. One of the
    /// user's own that is one of the Board's to the letter is drawn once.</summary>
    public ChartSketches Over(int length, ChartSketches written)
    {
        var boards = new List<Sketch>();
        for (var place = 1; place <= length; place++)
        {
            var id = IdAt(place);
            if (!Removed.Contains(id) && (Sketches.FirstOrDefault(s => s.Id == id) ?? written.Items.FirstOrDefault(s => s.Id == id)) is { } sketch)
                boards.Add(sketch);
        }
        return new ChartSketches(boards.Concat(Sketches.Where(sketch => IsOwn(sketch) && !boards.Any(other => other == sketch with { Id = other.Id }))).ToEquatableList());
    }

    /// <summary>What the user has done when the chart they drew on, which showed <paramref name="shown"/> under this, hands over <paramref name="raised"/>.</summary>
    public SketchesChange Raised(int length, ChartSketches written, ChartSketches shown, ChartSketches raised)
    {
        var changed = new List<Sketch>();
        // One the data has no place for was not shown, so that the chart hands none over is no word of the user's.
        var removed = Removed.Where(id => raised.Items.All(sketch => sketch.Id != id)).ToList();
        for (var place = 1; place <= length; place++)
        {
            var id = IdAt(place);
            if (raised.Items.FirstOrDefault(s => s.Id == id) is not { } sketch)
            {
                if (shown.Items.Any(s => s.Id == id))
                    removed.Add(id);
            }
            else if (written.Items.FirstOrDefault(s => s.Id == id) != sketch)
            {
                changed.Add(sketch);
            }
        }
        return Ordered([.. changed, .. raised.Items.Where(IsOwn)], removed);
    }

    /// <summary>This change, made on a Board that writes the Sketches <paramref name="was"/>, laid on one that writes <paramref name="now"/> (ADR-0722): a Sketch both write is
    /// known by where it stands now, and what the user changed of one the Board writes otherwise, or no longer, is dropped and counted. The user's own stay.</summary>
    public (SketchesChange Change, int Dropped) Since(IReadOnlyList<string> was, IReadOnlyList<string> now)
    {
        var places = new Dictionary<string, string>(StringComparer.Ordinal);
        var taken = new bool[now.Count];
        for (var i = 0; i < was.Count; i++)
        {
            for (var k = 0; k < now.Count; k++)
            {
                if (taken[k] || now[k] != was[i])
                    continue;
                taken[k] = true;
                places[IdAt(i + 1)] = IdAt(k + 1);
                break;
            }
        }
        var kept = Sketches.Where(sketch => IsOwn(sketch) || places.ContainsKey(sketch.Id)).ToList();
        // One the user took off and the Board writes no longer is gone, as they had it.
        return (Ordered(kept.Select(sketch => IsOwn(sketch) ? sketch : sketch with { Id = places[sketch.Id] }), Removed.Where(places.ContainsKey).Select(id => places[id])), Sketches.Count - kept.Count);
    }

    /// <summary>This change without what it says of Sketches past the <paramref name="length"/> the Board writes, and how many of those the user had changed.</summary>
    public (SketchesChange Change, int Dropped) Within(int length)
    {
        bool Held(string id) => (PlaceOf(id) ?? 0) <= length;
        var sketches = Sketches.Where(sketch => Held(sketch.Id)).ToList();
        return (Ordered(sketches, Removed.Where(Held)), Sketches.Count - sketches.Count);
    }

    /// <summary>What the Board says of Sketches of its own that the user had changed and it writes otherwise now, or no longer.</summary>
    public static string SayDropped(int dropped) =>
        $"the Board writes {(dropped == 1 ? "one of its drawings" : $"{Count(dropped, "drawing")} of its own")} otherwise now, or no longer, so how the user had changed {(dropped == 1 ? "it" : "them")} is dropped.";

    /// <summary>What the user did to what is drawn, among what the Board keeps of theirs (ADR-0722): the figures name each.</summary>
    public IEnumerable<string> Say()
    {
        var own = Sketches.Count(IsOwn);
        if (own > 0)
            yield return $"with {Count(own, "drawing")} by the user (named last)";
        if (Sketches.Count > own)
            yield return $"with {Count(Sketches.Count - own, "drawing")} of the Board's changed";
        if (Removed.Count > 0)
            yield return $"with {Count(Removed.Count, "drawing")} of the Board's taken off";
    }

    private static readonly string[] SketchKeys = ["id", "kind", "panel", "axis", "from", "to", "text", "tone"];
    private static readonly string[] EndKeys = ["at", "name", "value"];

    /// <summary>The Sketches a Diff holds at <paramref name="path"/>.</summary>
    public static IReadOnlyList<Sketch> Read(JsonNode? node, string path)
    {
        const string What = "A chart's 'sketches' are what the user drew on it, as the chart hands them over";
        if (node is null)
            return [];
        if (node is not JsonArray list)
            throw new BoardRefusedException(path, $"{What}: a list.");
        for (var i = 0; i < list.Count; i++)
        {
            if (list[i] is not JsonObject sketch)
                continue;
            Members(sketch, SketchKeys, string.Create(CultureInfo.InvariantCulture, $"{path}[{i}]"), "A drawing on a chart");
            foreach (var key in new[] { "from", "to" })
            {
                if (sketch[key] is JsonObject end)
                    Members(end, EndKeys, string.Create(CultureInfo.InvariantCulture, $"{path}[{i}].{key}"), "An end of a drawing");
            }
        }
        ChartSketches? read;
        try
        {
            read = ChartSketches.FromJson(node.ToJsonString());
        }
        catch (JsonException)
        {
            read = null;
        }
        if (read is null || read.Items.Any(sketch => !Stands(sketch)) || read.Items.DistinctBy(sketch => sketch.Id, StringComparer.Ordinal).Count() < read.Items.Count)
            throw new BoardRefusedException(path, $"{What}: each with an id of its own, a kind, its ends, and a text where it is a note.");
        return read.Items;
    }

    // Whether a Sketch is one a chart draws, as its Script Core asks (ADR-0942).
    private static bool Stands(Sketch sketch)
    {
        bool At(SketchEnd end) => (end.At is not null || end.Name is not null) == (sketch.Kind != SketchKind.Level) && end.Value is null == (sketch.Kind == SketchKind.Upright);
        return sketch.Id != "" && sketch.To is null == (sketch.Kind is SketchKind.Level or SketchKind.Upright or SketchKind.Note) && At(sketch.From) && (sketch.To is null || At(sketch.To))
            && (sketch.Kind != SketchKind.Note || !string.IsNullOrWhiteSpace(sketch.Text));
    }

    private static void Members(JsonObject node, string[] known, string path, string what)
    {
        foreach (var (name, _) in node)
        {
            if (!known.Contains(name))
                throw new BoardRefusedException($"{path}.{name}", $"{what} has no member '{name}'.");
        }
    }
}
