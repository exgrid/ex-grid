namespace ExChart.Engine;

/// <summary>
/// The positions of the labels axis a Chart Spec draws, in the order they were met: each a label with the names of the groups it stands in
/// (ADR-0251, ADR-0755). A path is the names of a position's groups, outermost first, and its label.
/// </summary>
internal sealed class LabelPositions
{
    private readonly List<string[]> _paths = [];
    private readonly Dictionary<string, int> _at = new(StringComparer.Ordinal);

    // The positions a name says: said whole, and by the label alone.
    private readonly Dictionary<string, List<int>> _whole = new(StringComparer.Ordinal);
    private readonly Dictionary<string, List<int>> _alone = new(StringComparer.Ordinal);

    /// <summary>Each position's label.</summary>
    public string[] Labels => [.. _paths.Select(path => path[^1])];

    /// <summary>The names of each position's groups.</summary>
    public string[][] Groups => [.. _paths.Select(path => path[..^1])];

    /// <summary>The position of <paramref name="path"/>, one of its own from the first time it is met.</summary>
    public int At(string[] path)
    {
        if (_at.TryGetValue(Key(path), out var met)) return met;
        var at = _paths.Count;
        _paths.Add(path);
        _at[Key(path)] = at;
        Add(_whole, NameOf(at), at);
        Add(_alone, path[^1], at);
        return at;
    }

    /// <summary>The positions <paramref name="order"/> names, in that order, each at its place in it (ADR-0904).</summary>
    public LabelPositions Arranged(IEnumerable<int> order)
    {
        var arranged = new LabelPositions();
        foreach (var at in order)
            arranged.At(_paths[at]);
        return arranged;
    }

    /// <summary>Whether <paramref name="path"/> was met.</summary>
    public bool Has(string[] path) => _at.ContainsKey(Key(path));

    /// <summary>Where <paramref name="path"/> stands, or null where it was never met.</summary>
    public int? Find(string[] path) => _at.TryGetValue(Key(path), out var at) ? at : null;

    /// <summary>The position <paramref name="at"/> named alone: <c>North America / Canada</c>.</summary>
    public string NameOf(int at) => string.Join(" / ", _paths[at]);

    /// <summary>The positions <paramref name="name"/> says: those it names whole, or else those whose label it is.</summary>
    public IReadOnlyList<int> Named(string name) => _whole.GetValueOrDefault(name) ?? _alone.GetValueOrDefault(name) ?? [];

    /// <summary>
    /// <paramref name="paths"/>, each group's together: the groups, and the positions in none, in the order the paths first show each, and so
    /// within every group.
    /// </summary>
    public static IEnumerable<string[]> Gathered(IEnumerable<string[]> paths, int level = 0)
    {
        var groups = new Dictionary<string, List<string[]>>(StringComparer.Ordinal);
        // What stands at this level: a group's paths, or one position's.
        var places = new List<(bool InGroup, List<string[]> Paths)>();
        foreach (var path in paths)
        {
            var inGroup = path.Length > level + 1;
            if (inGroup && groups.TryGetValue(path[level], out var group))
            {
                group.Add(path);
                continue;
            }
            List<string[]> own = [path];
            places.Add((inGroup, own));
            if (inGroup) groups[path[level]] = own;
        }
        return places.SelectMany(place => place.InGroup ? Gathered(place.Paths, level + 1) : place.Paths);
    }

    // Two paths of the same names have the same key and no others do, whatever the names hold.
    private static string Key(string[] path) => string.Concat(path.Select(name => $"{name.Length}:{name}"));

    private static void Add(Dictionary<string, List<int>> names, string name, int at)
    {
        if (names.TryGetValue(name, out var said)) said.Add(at);
        else names[name] = [at];
    }
}
