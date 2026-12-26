namespace ExPivot.Engine;

/// <summary>
/// What ExPivot asks a Pivot Source to aggregate (ADR-0066): the row fields and the column
/// fields, in order; the report filter's fields; the Hidden Items of every placed field; for
/// each field in Values, the parts asked for; the most leaves the answer may have; and, of a source
/// that answers Level Aggregates, which groups the report shows (<see cref="Levels"/>). A
/// serialisable value (<see cref="PivotJson"/>), so it crosses to a server unchanged
/// (ADR-0002), and immutable. Two questions are equal when they ask the same thing.
/// </summary>
public sealed class PivotQuery : IEquatable<PivotQuery>
{
    /// <summary>The default cap on leaves (ADR-0066). Provisional: the Definition of Done's
    /// observational targets record the measurement that settles it.</summary>
    public const int DefaultMaxLeaves = 200_000;

    /// <summary>
    /// Asks one question. Refuses by name a question that could not be answered as asked: a
    /// field placed twice among Filters, Rows and Columns, a field asked for twice in Values,
    /// parts this version does not know, and a cap below one leaf.
    /// </summary>
    /// <param name="rows">The row fields, outermost first, each with its Hidden Items.</param>
    /// <param name="columns">The column fields, outermost first, each with its Hidden Items.</param>
    /// <param name="filters">The report filter's fields, each with its Hidden Items.</param>
    /// <param name="values">Each field in Values once, with the parts its Value Fields read.</param>
    /// <param name="maxLeaves">The most leaves the answer may have; a source that would need more
    /// refuses (ADR-0066).</param>
    public PivotQuery(
        IReadOnlyList<PivotQueryField>? rows = null,
        IReadOnlyList<PivotQueryField>? columns = null,
        IReadOnlyList<PivotQueryField>? filters = null,
        IReadOnlyList<PivotQueryValue>? values = null,
        int maxLeaves = DefaultMaxLeaves)
    {
        Rows = Copy(rows, nameof(rows));
        Columns = Copy(columns, nameof(columns));
        Filters = Copy(filters, nameof(filters));
        Values = Copy(values, nameof(values));
        ArgumentOutOfRangeException.ThrowIfLessThan(maxLeaves, 1);
        MaxLeaves = maxLeaves;

        var placed = new HashSet<string>(StringComparer.Ordinal);
        foreach (var field in Rows.Concat(Columns).Concat(Filters))
        {
            if (!placed.Add(field.Field))
                throw new ArgumentException($"The question places '{field.Field}' twice among Filters, Rows and Columns; a field stands in one of them at most (ADR-0061).");
        }
        if (Filters.Any(filter => filter.HiddenPaths.Count > 0))
            throw new ArgumentException("A field in Filters has no axis, and hides no Item path (ADR-0641).", nameof(filters));
        CheckPaths(Rows, "row");
        CheckPaths(Columns, "column");
        var asked = new HashSet<string>(StringComparer.Ordinal);
        foreach (var value in Values)
        {
            if (!asked.Add(value.Field))
                throw new ArgumentException($"The question asks for '{value.Field}' twice in Values; ask once, with the parts of every Value Field of it (ADR-0066).");
        }
    }

    /// <summary>The row fields, outermost first, each with its Hidden Items.</summary>
    public IReadOnlyList<PivotQueryField> Rows { get; }

    /// <summary>The column fields, outermost first, each with its Hidden Items.</summary>
    public IReadOnlyList<PivotQueryField> Columns { get; }

    /// <summary>The report filter's fields, each with its Hidden Items. They make no leaves; a
    /// record carrying one of their Hidden Items is left out.</summary>
    public IReadOnlyList<PivotQueryField> Filters { get; }

    /// <summary>Each field in Values once, with the parts asked for.</summary>
    public IReadOnlyList<PivotQueryValue> Values { get; }

    /// <summary>The most leaves the answer may have.</summary>
    public int MaxLeaves { get; }

    /// <summary>
    /// Which groups the report shows, for a source that answers Level Aggregates (ADR-0370 section
    /// 3): one rule a row field and one a column field. A source may then answer, when the leaves
    /// would pass <see cref="MaxLeaves"/>, with the cells of the groups shown instead
    /// (<see cref="PivotAnswer.IsLevels"/>). Null, the default, asks for the leaves alone. Refuses
    /// rules that are not one a field.
    /// </summary>
    public PivotLevels? Levels
    {
        get => _levels;
        init
        {
            if (value is not null && (value.Rows.Count != Rows.Count || value.Columns.Count != Columns.Count))
            {
                throw new ArgumentException(
                    $"The question's levels give {value.Rows.Count} row and {value.Columns.Count} column rules, and it places {Rows.Count} row and {Columns.Count} column fields; a field has one rule (ADR-0370 section 3).",
                    nameof(Levels));
            }
            if (value is not null)
                CheckOrders(value);
            _levels = value;
        }
    }

    private readonly PivotLevels? _levels;

    /// <summary>
    /// The Field Groups among the fields placed (ADR-0783): each names the field it groups and the name it is placed under.
    /// The source sorts its records into them, and answers with the groups as Items; one that does not says so
    /// (<see cref="PivotSourceFeatures.GroupsFields"/>), and a question carrying them is not asked of it. A field in
    /// <see cref="Values"/> is the source's own, whatever is grouped. Refuses a group of a name the question does not place.
    /// </summary>
    public IReadOnlyList<PivotFieldGroup> Groups
    {
        get => _groups;
        init
        {
            ArgumentNullException.ThrowIfNull(value, nameof(Groups));
            var groups = PivotFieldGroups.Checked(value, nameof(Groups));
            foreach (var group in groups)
            {
                if (!Places(group.Name))
                    throw new ArgumentException($"The question groups '{group.Field}' as '{group.Name}', and places no field of that name (ADR-0783).", nameof(Groups));
            }
            _groups = groups;
        }
    }

    private readonly IReadOnlyList<PivotFieldGroup> _groups = [];

    // A row field's order names a field in Values whose parts its Aggregation reads; a column
    // field's names none, since only row sets are windowed; a window's parent names an Item of each
    // row field above the set.
    private void CheckOrders(PivotLevels levels)
    {
        if (levels.Columns.Any(rule => rule.Order is not null))
            throw new ArgumentException("A column field's rule says no order; only row sets are answered as windows (ADR-0370 section 3).", nameof(Levels));
        foreach (var rule in levels.Rows)
        {
            if (rule.Order is not { } order)
                continue;
            if (order.Value >= Values.Count)
                throw new ArgumentOutOfRangeException(nameof(Levels), $"An order reads value {order.Value}, and the question asks for {Values.Count} values.");
            var needed = PartsOf(order.Aggregation);
            if ((Values[order.Value].Parts & needed) != needed)
                throw new ArgumentException($"An order reads the {PivotLayoutJson.Name(order.Aggregation)} of '{Values[order.Value].Field}', and the question asks for none of its parts (ADR-0370 section 3).", nameof(Levels));
        }
        foreach (var start in levels.Window?.Starts ?? [])
        {
            if (start.Rows.Count >= levels.Rows.Count)
                throw new ArgumentOutOfRangeException(nameof(Levels), $"A window's parent names {start.Rows.Count} Items, and the question places {levels.Rows.Count} row fields; its children are a row field's Items (ADR-0370 section 3).");
        }
    }

    /// <summary>Every placed field — the rows, the columns, then the report filter's.</summary>
    public IEnumerable<PivotQueryField> Placed => Rows.Concat(Columns).Concat(Filters);

    /// <summary>
    /// The question a Pivot Layout asks (ADR-0066): its rows and columns with their Hidden Items,
    /// the report filter fields that hide Items, with those Items, and each field in Values once,
    /// with the parts of all of its Value Fields' Aggregations (<see cref="PartsOf"/>). Everything
    /// else in a layout only lays the answer out. A field in Filters that hides nothing changes no
    /// leaf, so it does not travel: placing it, or moving it while it hides nothing, asks nothing
    /// new (ADR-0066, refined while building it).
    /// </summary>
    public static PivotQuery For(PivotLayout layout, int maxLeaves = DefaultMaxLeaves)
    {
        ArgumentNullException.ThrowIfNull(layout);
        var values = new List<PivotQueryValue>();
        var index = new Dictionary<string, int>(StringComparer.Ordinal);
        foreach (var value in layout.Values)
        {
            ArgumentNullException.ThrowIfNull(value, nameof(layout));
            foreach (var (field, aggregation) in PivotCalculatedFields.ReadsOf(layout, value))
            {
                var parts = PartsOf(aggregation);
                if (index.TryGetValue(field, out var at))
                {
                    values[at] = new PivotQueryValue(field, values[at].Parts | parts);
                }
                else
                {
                    index[field] = values.Count;
                    values.Add(new PivotQueryValue(field, parts));
                }
            }
        }
        Placements(layout.Filters);
        var filters = Hiding(layout.Filters);
        return new PivotQuery(
            Placements(layout.Rows), Placements(layout.Columns), Placements(filters), values, maxLeaves)
        {
            Groups = [.. layout.Rows.Concat(layout.Columns).Concat(filters).Select(p => layout.Groups.Named(p.Field)).OfType<PivotFieldGroup>()],
        };
    }

    /// <summary>
    /// The question <see cref="For"/> asks, with the groups the layout shows (<see cref="Levels"/>,
    /// ADR-0370 section 3): what ExPivot asks a source that answers Level Aggregates.
    /// </summary>
    public static PivotQuery ForLevels(PivotLayout layout, int maxLeaves = DefaultMaxLeaves)
    {
        var query = For(layout, maxLeaves);
        return new PivotQuery(query.Rows, query.Columns, query.Filters, query.Values, query.MaxLeaves)
        {
            Levels = PivotLevels.Of(layout),
            Groups = query.Groups,
        };
    }

    /// <summary>
    /// The parts an Aggregation reads besides the counts (ADR-0066): Sum and Average the sum;
    /// Max and Min the extremes; Product the product; StdDev, StdDevp, Var and Varp the running
    /// variance; Distinct Count the Tally of Items and Median the Tally of numbers (ADR-0880); Count and
    /// Count Numbers nothing more.
    /// </summary>
    public static PivotParts PartsOf(PivotAggregation aggregation) => aggregation switch
    {
        PivotAggregation.Sum or PivotAggregation.Average => PivotParts.Sum,
        PivotAggregation.Max or PivotAggregation.Min => PivotParts.Extremes,
        PivotAggregation.Product => PivotParts.Product,
        PivotAggregation.StdDev or PivotAggregation.StdDevp or PivotAggregation.Var or PivotAggregation.Varp => PivotParts.Variance,
        PivotAggregation.DistinctCount => PivotParts.ItemTally,
        PivotAggregation.Median => PivotParts.NumberTally,
        PivotAggregation.Count or PivotAggregation.CountNumbers => PivotParts.Counts,
        _ => throw new ArgumentOutOfRangeException(nameof(aggregation), aggregation, "Unknown PivotAggregation."),
    };

    /// <summary>Whether <paramref name="field"/> stands among the question's Filters, Rows and
    /// Columns.</summary>
    public bool Places(string field) => Placed.Any(placed => placed.Field == field);

    /// <inheritdoc />
    public bool Equals(PivotQuery? other)
        => other is not null
            && (ReferenceEquals(this, other)
                || (MaxLeaves == other.MaxLeaves
                    && Equals(Levels, other.Levels)
                    && Rows.SequenceEqual(other.Rows)
                    && Columns.SequenceEqual(other.Columns)
                    && Filters.SequenceEqual(other.Filters)
                    && Placed.All(field => PivotFieldGroups.Same(field.Field, Groups, other.Groups))
                    && Values.SequenceEqual(other.Values)));

    /// <inheritdoc />
    public override bool Equals(object? obj) => Equals(obj as PivotQuery);

    /// <inheritdoc />
    public override int GetHashCode()
    {
        var hash = new HashCode();
        hash.Add(MaxLeaves);
        hash.Add(Levels);
        foreach (var field in Placed)
            hash.Add(field);
        foreach (var value in Values)
            hash.Add(value);
        return hash.ToHashCode();
    }

    /// <summary>The fields and parts, for messages and logs.</summary>
    public override string ToString()
        => $"Rows [{string.Join(", ", Rows)}] Columns [{string.Join(", ", Columns)}] Filters [{string.Join(", ", Filters)}] "
            + $"Values [{string.Join(", ", Values)}] MaxLeaves {MaxLeaves}"
            + (Groups.Count == 0 ? "" : $" Groups [{string.Join(", ", Groups)}]")
            + (Levels is null ? "" : $" Levels {Levels}");

    // Each path a field hides names one Item of each field of its axis down to it (ADR-0641).
    private static void CheckPaths(IReadOnlyList<PivotQueryField> axis, string name)
    {
        for (var level = 0; level < axis.Count; level++)
        {
            foreach (var path in axis[level].HiddenPaths)
            {
                if (path.Count != level + 1)
                {
                    throw new ArgumentException($"A hidden path of '{axis[level].Field}' names {path.Count} Items, and the field is {name} field {level + 1} from the outermost; "
                        + "a path names one Item of each field down to it (ADR-0641).");
                }
            }
        }
    }

    // Asked as it stands, a Label or Value Filter would be answered unfiltered: the engine judges it first (ADR-0641).
    private static PivotQueryField[] Placements(IReadOnlyList<PivotFieldPlacement> placements)
        => placements.Select(p => p.LabelFilter is not null
            ? throw new ArgumentException($"'{p.Field}' carries a Label Filter, which a question cannot say; the engine judges its Items first, and asks "
                + "with those that fail hidden (ADR-0641).")
            : p.DateFilter is not null
            ? throw new ArgumentException($"'{p.Field}' carries a Date Filter, which a question cannot say; the engine judges its Items first, and asks "
                + "with those that fail hidden (ADR-0641).")
            : p.ValueFilter is not null
            ? throw new ArgumentException($"'{p.Field}' carries a Value Filter, which a question cannot say; the engine judges its Items first, and asks "
                + "with those that fail hidden (ADR-0641).")
            : new PivotQueryField(p.Field, p.HiddenItems, p.HiddenPaths)).ToArray();

    /// <summary>The report filter fields that hide Items — the only ones a question carries.</summary>
    internal static PivotFieldPlacement[] Hiding(IReadOnlyList<PivotFieldPlacement> filters)
        => filters.Where(p => p.HiddenItems.Count > 0).ToArray();

    internal static T[] Copy<T>(IReadOnlyList<T>? list, string name) where T : class
    {
        if (list is null)
            return [];
        var copy = list.ToArray();
        foreach (var item in copy)
        {
            if (item is null)
                throw new ArgumentNullException(name, $"'{name}' holds a null entry.");
        }
        return copy;
    }
}

/// <summary>
/// A placed field as a question carries it (ADR-0066): its name and its Hidden Items, written as
/// keys (ADR-0060). Equal when the names are and the Hidden Items are the same set.
/// </summary>
public sealed class PivotQueryField : IEquatable<PivotQueryField>
{
    /// <summary>Carries one placed field.</summary>
    /// <param name="field">The Pivot Field's name.</param>
    /// <param name="hiddenItems">Its Hidden Items; none when left out.</param>
    public PivotQueryField(string field, IReadOnlyList<PivotItemKey>? hiddenItems = null)
        : this(field, hiddenItems, [])
    {
    }

    /// <summary>Carries one placed field with the Item paths it hides (ADR-0641).</summary>
    /// <param name="field">The Pivot Field's name.</param>
    /// <param name="hiddenItems">Its Hidden Items; none when null.</param>
    /// <param name="hiddenPaths">The Item paths whose records are left out, each the Items of the
    /// field's axis from the outermost down to this field's; a path given twice is kept once.</param>
    public PivotQueryField(string field, IReadOnlyList<PivotItemKey>? hiddenItems, IReadOnlyList<IReadOnlyList<PivotItemKey>> hiddenPaths)
    {
        ArgumentException.ThrowIfNullOrEmpty(field);
        ArgumentNullException.ThrowIfNull(hiddenPaths);
        Field = field;
        HiddenItems = PivotQuery.Copy(hiddenItems, nameof(hiddenItems));
        var seen = new HashSet<IReadOnlyList<PivotItemKey>>(PathComparer.Instance);
        var kept = new List<IReadOnlyList<PivotItemKey>>();
        foreach (var path in hiddenPaths)
        {
            var copy = PivotQuery.Copy(path ?? throw new ArgumentException("A hidden path is null.", nameof(hiddenPaths)), nameof(hiddenPaths));
            if (seen.Add(copy))
                kept.Add(copy);
        }
        HiddenPaths = kept.ToArray();
    }

    /// <summary>The Pivot Field's name.</summary>
    public string Field { get; }

    /// <summary>The Items whose records are left out of the answer, totals included.</summary>
    public IReadOnlyList<PivotItemKey> HiddenItems { get; }

    /// <summary>
    /// The Item paths whose records are left out (ADR-0641): each the Items of this field's axis
    /// from the outermost down to this field's, so <c>[Europe, Spain]</c> for Country under Region
    /// leaves out Spain's records in Europe and no other. Empty for none, and on a field in
    /// Filters, which has no axis. What a Value Filter on a field that is not the outermost of its
    /// axis hides; a source that cannot leave paths out says so
    /// (<see cref="PivotSourceFeatures.ExcludesPaths"/>), and a question carrying them is not asked
    /// of it.
    /// </summary>
    public IReadOnlyList<IReadOnlyList<PivotItemKey>> HiddenPaths { get; }

    /// <inheritdoc />
    public bool Equals(PivotQueryField? other)
        => other is not null && Field == other.Field && SameKeys(HiddenItems, other.HiddenItems) && SamePaths(HiddenPaths, other.HiddenPaths);

    /// <inheritdoc />
    public override bool Equals(object? obj) => Equals(obj as PivotQueryField);

    /// <inheritdoc />
    public override int GetHashCode() => HashCode.Combine(Field, HiddenItems.Distinct().Count());

    /// <summary><c>Region</c>, or <c>Region (hides Text:West)</c>.</summary>
    public override string ToString()
        => (HiddenItems.Count == 0 ? Field : $"{Field} (hides {string.Join(", ", HiddenItems)})")
            + (HiddenPaths.Count == 0 ? "" : $" (hides paths {string.Join(", ", HiddenPaths.Select(path => string.Join(" > ", path)))})");

    internal static bool SameKeys(IReadOnlyList<PivotItemKey> one, IReadOnlyList<PivotItemKey> other)
        => ReferenceEquals(one, other)
            || (one.Count == 0 && other.Count == 0)
            || one.ToHashSet().SetEquals(other);

    /// <summary>Whether two lists of Item paths hide the same paths, in any order.</summary>
    internal static bool SamePaths(IReadOnlyList<IReadOnlyList<PivotItemKey>> one, IReadOnlyList<IReadOnlyList<PivotItemKey>> other)
        => ReferenceEquals(one, other)
            || (one.Count == 0 && other.Count == 0)
            || one.ToHashSet(PathComparer.Instance).SetEquals(other);
}

/// <summary>Item paths compared Item by Item.</summary>
internal sealed class PathComparer : IEqualityComparer<IReadOnlyList<PivotItemKey>>
{
    public static PathComparer Instance { get; } = new();

    public bool Equals(IReadOnlyList<PivotItemKey>? x, IReadOnlyList<PivotItemKey>? y)
        => ReferenceEquals(x, y) || (x is not null && y is not null && x.SequenceEqual(y));

    public int GetHashCode(IReadOnlyList<PivotItemKey> path)
    {
        var hash = new HashCode();
        foreach (var key in path)
            hash.Add(key);
        return hash.ToHashCode();
    }
}

/// <summary>
/// Which groups a report shows, as a question for Level Aggregates carries them (ADR-0370 section
/// 3): for each row field and each column field, whether its Items are collapsed and the Items
/// toggled from that, as the layout says them (<see cref="PivotFieldPlacement.Collapsed"/>). A group
/// is shown when every Item above it is expanded, and the grand total always is; a cell is a shown
/// row group crossed with a shown column group. A server can turn them into <c>GROUPING SETS</c>
/// without knowing the report. Immutable; equal when every rule is.
/// </summary>
public sealed class PivotLevels : IEquatable<PivotLevels>
{
    /// <summary>Carries one rule a row field and one a column field.</summary>
    /// <param name="rows">The row fields' rules, outermost first.</param>
    /// <param name="columns">The column fields' rules, outermost first.</param>
    /// <param name="window">The window of the sets ordered by a value; none, and every set is
    /// answered whole.</param>
    public PivotLevels(IReadOnlyList<PivotLevelRule>? rows = null, IReadOnlyList<PivotLevelRule>? columns = null, PivotLevelWindow? window = null)
    {
        Rows = PivotQuery.Copy(rows, nameof(rows));
        Columns = PivotQuery.Copy(columns, nameof(columns));
        Window = window;
    }

    /// <summary>The groups a layout's report reads: each row and column field's collapse state, except
    /// that a Base Field whose Items a Value Field compares, some of them expanded, has them all
    /// expanded, since a cell under one is read against the cells under the others (ADR-0780).</summary>
    public static PivotLevels Of(PivotLayout layout)
    {
        ArgumentNullException.ThrowIfNull(layout);
        var compared = layout.Values.Where(value => value.ShowValuesAs != PivotShowValuesAs.PercentOfParentTotal)
            .Select(value => value.TakenBaseField).ToHashSet();
        PivotLevelRule Rule(PivotFieldPlacement placement) => placement.ToggledItems.Count > 0 && compared.Contains(placement.Field)
            ? PivotLevelRule.Expanded : PivotLevelRule.Of(placement);
        return new PivotLevels(layout.Rows.Select(Rule).ToArray(), layout.Columns.Select(Rule).ToArray());
    }

    /// <summary>The row fields' rules, outermost first.</summary>
    public IReadOnlyList<PivotLevelRule> Rows { get; }

    /// <summary>The column fields' rules, outermost first.</summary>
    public IReadOnlyList<PivotLevelRule> Columns { get; }

    /// <summary>The window of the sets ordered by a value, or null: every set answered whole.</summary>
    public PivotLevelWindow? Window { get; }

    /// <inheritdoc />
    public bool Equals(PivotLevels? other)
        => other is not null
            && (ReferenceEquals(this, other)
                || (Rows.SequenceEqual(other.Rows) && Columns.SequenceEqual(other.Columns) && Equals(Window, other.Window)));

    /// <inheritdoc />
    public override bool Equals(object? obj) => Equals(obj as PivotLevels);

    /// <inheritdoc />
    public override int GetHashCode()
    {
        var hash = new HashCode();
        foreach (var rule in Rows.Concat(Columns))
            hash.Add(rule);
        hash.Add(Window);
        return hash.ToHashCode();
    }

    /// <summary><c>[expanded, collapsed] × [expanded]</c>, and the window's limit.</summary>
    public override string ToString()
        => $"[{string.Join(", ", Rows)}] × [{string.Join(", ", Columns)}]" + (Window is null ? "" : $" {Window}");
}

/// <summary>
/// How a row field's Items are ordered among their siblings (ADR-0370 section 3): by a field in
/// Values under an Aggregation, read at the grand total of the columns, as the report sorts them. A
/// sibling whose value is not a number follows every number, in either direction. What a window of
/// a sibling set is cut from.
/// </summary>
public sealed class PivotLevelOrder : IEquatable<PivotLevelOrder>
{
    /// <summary>Carries one order.</summary>
    /// <param name="value">The field in Values, by its place in the question's
    /// <see cref="PivotQuery.Values"/>.</param>
    /// <param name="aggregation">The Aggregation read of it.</param>
    /// <param name="descending">Whether the largest comes first.</param>
    public PivotLevelOrder(int value, PivotAggregation aggregation, bool descending)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(value);
        if (!Enum.IsDefined(aggregation))
            throw new ArgumentOutOfRangeException(nameof(aggregation), aggregation, "Unknown PivotAggregation.");
        Value = value;
        Aggregation = aggregation;
        Descending = descending;
    }

    /// <summary>The field in Values, by its place.</summary>
    public int Value { get; }

    /// <summary>The Aggregation read of it.</summary>
    public PivotAggregation Aggregation { get; }

    /// <summary>Whether the largest comes first.</summary>
    public bool Descending { get; }

    /// <inheritdoc />
    public bool Equals(PivotLevelOrder? other)
        => other is not null && Value == other.Value && Aggregation == other.Aggregation && Descending == other.Descending;

    /// <inheritdoc />
    public override bool Equals(object? obj) => Equals(obj as PivotLevelOrder);

    /// <inheritdoc />
    public override int GetHashCode() => HashCode.Combine(Value, Aggregation, Descending);

    /// <summary><c>by Sum of value 0, descending</c>.</summary>
    public override string ToString() => $"by {Aggregation} of value {Value}, {(Descending ? "descending" : "ascending")}";
}

/// <summary>Where one parent's window starts (ADR-0370 section 3): the parent row group, by its
/// Items, and the sibling it starts at. Equal when the Items and the place are.</summary>
public sealed class PivotWindowStart : IEquatable<PivotWindowStart>
{
    /// <summary>Carries one start.</summary>
    /// <param name="rows">The parent's Items, outermost first: none for the grand total.</param>
    /// <param name="start">The place among the siblings, from 0, of the first one asked for.</param>
    public PivotWindowStart(IReadOnlyList<PivotItemKey> rows, int start)
    {
        ArgumentNullException.ThrowIfNull(rows);
        if (start < 0)
            throw new ArgumentOutOfRangeException(nameof(start), $"A window starts at a sibling's place from 0, not {start}.");
        Rows = PivotQuery.Copy(rows, nameof(rows));
        Start = start;
    }

    /// <summary>The parent's Items, outermost first.</summary>
    public IReadOnlyList<PivotItemKey> Rows { get; }

    /// <summary>The place among the siblings of the first one asked for.</summary>
    public int Start { get; }

    /// <inheritdoc />
    public bool Equals(PivotWindowStart? other) => other is not null && Start == other.Start && Rows.SequenceEqual(other.Rows);

    /// <inheritdoc />
    public override bool Equals(object? obj) => Equals(obj as PivotWindowStart);

    /// <inheritdoc />
    public override int GetHashCode() => HashCode.Combine(Start, Rows.Count);
}

/// <summary>
/// The window of a question's levels (ADR-0370 section 3): a sibling set ordered by a value with
/// more than <see cref="Limit"/> siblings is answered as a window of them, starting where
/// <see cref="Starts"/> says for its parent, or at the first, and no further than the limit from the
/// end; with what lies on either side merged. Equal when the limits are and each parent starts at
/// the same place.
/// </summary>
public sealed class PivotLevelWindow : IEquatable<PivotLevelWindow>
{
    /// <summary>Carries a window.</summary>
    /// <param name="limit">The most siblings a set ordered by a value is answered with whole.</param>
    /// <param name="starts">Where the windows start, one a parent at most; none when left out.</param>
    public PivotLevelWindow(int limit, IReadOnlyList<PivotWindowStart>? starts = null)
    {
        if (limit < 1)
            throw new ArgumentOutOfRangeException(nameof(limit), $"A window holds at least one sibling, not {limit}.");
        Limit = limit;
        Starts = PivotQuery.Copy(starts, nameof(starts));
        var parents = new HashSet<ParentKey>();
        foreach (var start in Starts)
        {
            if (!parents.Add(new ParentKey(start.Rows)))
                throw new ArgumentException("The window starts twice under one parent (ADR-0370 section 3).", nameof(starts));
        }
    }

    /// <summary>The most siblings a set ordered by a value is answered with whole.</summary>
    public int Limit { get; }

    /// <summary>Where the windows start.</summary>
    public IReadOnlyList<PivotWindowStart> Starts { get; }

    /// <summary>Where the window under a parent starts: at the first sibling when no start names
    /// it.</summary>
    internal int StartUnder(IReadOnlyList<PivotItemKey> parent)
    {
        var key = new ParentKey(parent);
        foreach (var start in Starts)
        {
            if (new ParentKey(start.Rows).Equals(key))
                return start.Start;
        }
        return 0;
    }

    /// <inheritdoc />
    public bool Equals(PivotLevelWindow? other)
        => other is not null
            && Limit == other.Limit
            && Starts.Count == other.Starts.Count
            && Starts.All(start => other.StartUnder(start.Rows) == start.Start && other.Starts.Any(theirs => new ParentKey(theirs.Rows).Equals(new ParentKey(start.Rows))));

    /// <inheritdoc />
    public override bool Equals(object? obj) => Equals(obj as PivotLevelWindow);

    /// <inheritdoc />
    public override int GetHashCode() => HashCode.Combine(Limit, Starts.Count);

    /// <summary><c>window of 50</c>.</summary>
    public override string ToString()
        => $"window of {Limit}" + (Starts.Count == 0 ? "" : $" from {string.Join(", ", Starts.Select(s => $"{s.Start} under [{string.Join(", ", s.Rows)}]"))}");

    private readonly struct ParentKey(IReadOnlyList<PivotItemKey> rows) : IEquatable<ParentKey>
    {
        private readonly IReadOnlyList<PivotItemKey> _rows = rows;

        public bool Equals(ParentKey other) => _rows.SequenceEqual(other._rows);

        public override bool Equals(object? obj) => obj is ParentKey other && Equals(other);

        public override int GetHashCode()
        {
            var hash = new HashCode();
            foreach (var item in _rows)
                hash.Add(item);
            return hash.ToHashCode();
        }
    }
}

/// <summary>
/// One field's rule of <see cref="PivotLevels"/> (ADR-0370 section 3): whether its Items are
/// collapsed, and the Items whose state is the other. Item <c>x</c> is expanded when
/// <see cref="Collapsed"/> is not <c>x ∈ </c><see cref="ToggledItems"/>; the Items of the innermost
/// field have nothing below them, and their rule changes nothing. Equal when the state is and the
/// toggled Items are the same set.
/// </summary>
public sealed class PivotLevelRule : IEquatable<PivotLevelRule>
{
    private readonly HashSet<PivotItemKey> _toggled;

    /// <summary>Carries one field's rule.</summary>
    /// <param name="collapsed">Whether its Items are collapsed, but for the toggled ones.</param>
    /// <param name="toggledItems">The Items whose state is the other; none when left out.</param>
    /// <param name="order">How a row field's Items are ordered by a value, for a question with a
    /// window; none for a field ordered by label, and for a column field.</param>
    public PivotLevelRule(bool collapsed = false, IReadOnlyList<PivotItemKey>? toggledItems = null, PivotLevelOrder? order = null)
    {
        Collapsed = collapsed;
        ToggledItems = PivotQuery.Copy(toggledItems, nameof(toggledItems));
        _toggled = [.. ToggledItems];
        Order = order;
    }

    /// <summary>Every Item expanded: the rule of a field nothing is collapsed in.</summary>
    public static PivotLevelRule Expanded { get; } = new();

    /// <summary>A placed field's rule, as the layout says it.</summary>
    public static PivotLevelRule Of(PivotFieldPlacement placement)
    {
        ArgumentNullException.ThrowIfNull(placement);
        return !placement.Collapsed && placement.ToggledItems.Count == 0
            ? Expanded
            : new PivotLevelRule(placement.Collapsed, placement.ToggledItems);
    }

    /// <summary>Whether its Items are collapsed, but for the toggled ones.</summary>
    public bool Collapsed { get; }

    /// <summary>The Items whose state is the other of <see cref="Collapsed"/>.</summary>
    public IReadOnlyList<PivotItemKey> ToggledItems { get; }

    /// <summary>How the Items are ordered by a value, or null: by label.</summary>
    public PivotLevelOrder? Order { get; }

    /// <summary>Whether the groups below <paramref name="item"/> are shown.</summary>
    public bool IsExpanded(PivotItemKey item) => Collapsed == _toggled.Contains(item);

    /// <inheritdoc />
    public bool Equals(PivotLevelRule? other)
        => other is not null && Collapsed == other.Collapsed && _toggled.SetEquals(other._toggled) && Equals(Order, other.Order);

    /// <inheritdoc />
    public override bool Equals(object? obj) => Equals(obj as PivotLevelRule);

    /// <inheritdoc />
    public override int GetHashCode() => HashCode.Combine(Collapsed, _toggled.Count);

    /// <summary><c>expanded</c>, or <c>collapsed (but Text:East)</c>.</summary>
    public override string ToString()
        => (Collapsed ? "collapsed" : "expanded") + (ToggledItems.Count == 0 ? "" : $" (but {string.Join(", ", ToggledItems)})")
            + (Order is null ? "" : $", ordered {Order}");
}

/// <summary>A field in Values as a question carries it (ADR-0066): its name and the parts asked
/// for; the counts always travel.</summary>
public sealed record PivotQueryValue
{
    private const PivotParts Known = PivotParts.Sum | PivotParts.Extremes | PivotParts.Product | PivotParts.Variance
        | PivotParts.ItemTally | PivotParts.NumberTally;

    /// <summary>Asks for one field's parts.</summary>
    /// <param name="field">The Pivot Field's name.</param>
    /// <param name="parts">The parts asked for besides the counts.</param>
    public PivotQueryValue(string field, PivotParts parts = PivotParts.Counts)
    {
        ArgumentException.ThrowIfNullOrEmpty(field);
        if ((parts & ~Known) != 0)
            throw new ArgumentOutOfRangeException(nameof(parts), parts, $"Parts this version does not know are asked for '{field}'.");
        Field = field;
        Parts = parts;
    }

    /// <summary>The Pivot Field's name.</summary>
    public string Field { get; }

    /// <summary>The parts asked for besides the counts.</summary>
    public PivotParts Parts { get; }

    /// <summary><c>Amount: Sum, Extremes</c>.</summary>
    public override string ToString() => $"{Field}: {Parts}";
}

/// <summary>One Item of one field: a step of a cell's path (ADR-0066).</summary>
/// <param name="Field">The Pivot Field's name.</param>
/// <param name="Item">The Item, written as a key (ADR-0060).</param>
public sealed record PivotFieldItem(string Field, PivotItemKey Item)
{
    /// <summary>The Pivot Field's name.</summary>
    public string Field { get; } = !string.IsNullOrEmpty(Field) ? Field : throw new ArgumentException("A field is named.", nameof(Field));

    /// <summary>The Item.</summary>
    public PivotItemKey Item { get; } = Item ?? throw new ArgumentNullException(nameof(Item));

    /// <summary><c>Region=Text:East</c>.</summary>
    public override string ToString() => $"{Field}={Item}";
}

/// <summary>
/// What ExPivot asks a Pivot Source for a field's Items (ADR-0066): the field's Items over all the
/// data — not narrowed by other fields' Hidden Items — as Filter… and the report filter band list
/// them, under the Source Version the report was computed from. Immutable and serialisable.
/// </summary>
public sealed record PivotItemsQuery
{
    /// <summary>The most Items a page holds unless asked otherwise: what Filter… lists at once.</summary>
    public const int DefaultMax = 10_000;

    /// <summary>Asks for one field's Items.</summary>
    /// <param name="field">The Pivot Field's name.</param>
    /// <param name="sourceVersion">The Source Version the report was computed from; a source that
    /// can no longer answer under it refuses.</param>
    /// <param name="search">Only the Items whose invariant text contains this, ignoring case; null
    /// or empty for every Item.</param>
    /// <param name="max">The most Items the page holds; <see cref="PivotItemPage.Total"/> says how
    /// many there are.</param>
    public PivotItemsQuery(string field, string sourceVersion, string? search = null, int max = DefaultMax)
    {
        ArgumentException.ThrowIfNullOrEmpty(field);
        ArgumentNullException.ThrowIfNull(sourceVersion);
        ArgumentOutOfRangeException.ThrowIfNegative(max);
        Field = field;
        SourceVersion = sourceVersion;
        Search = string.IsNullOrEmpty(search) ? null : search;
        Max = max;
    }

    /// <summary>The Pivot Field's name.</summary>
    public string Field { get; }

    /// <summary>The Source Version the Items are asked under.</summary>
    public string SourceVersion { get; }

    /// <summary>What an Item's invariant text must contain, ignoring case; null for every Item.</summary>
    public string? Search { get; }

    /// <summary>The most Items the page holds.</summary>
    public int Max { get; }

    /// <summary>The Field Group whose groups are listed as Items, where the field is one: <see cref="Field"/> is then its
    /// name (ADR-0783). Null for the source's own field.</summary>
    public PivotFieldGroup? Group
    {
        get => _group;
        init => _group = value is null || value.Name == Field ? value
            : throw new ArgumentException($"The Items of '{Field}' are asked for with the group '{value.Name}' (ADR-0783).", nameof(Group));
    }

    private readonly PivotFieldGroup? _group;
}

/// <summary>
/// What ExPivot asks a Pivot Source for the records behind one cell — Show Details (ADR-0063/0066):
/// the Items along the cell's row path and column path, each shorter than the fields for a
/// subtotal and empty for a grand total; the Hidden Items of every placed field; a range of the
/// records, in the data's order; and the Source Version the report was computed from. Immutable
/// and serialisable.
/// </summary>
public sealed class PivotDetailsQuery : IEquatable<PivotDetailsQuery>
{
    /// <summary>Asks for one page of the records behind a cell.</summary>
    /// <param name="sourceVersion">The Source Version the report was computed from; a source that
    /// can no longer answer under it refuses.</param>
    /// <param name="rowItems">The row path's Items, outermost first.</param>
    /// <param name="columnItems">The column path's Items, outermost first.</param>
    /// <param name="hiddenItems">Every placed field that hides Items, with those Items.</param>
    /// <param name="start">The first record wanted, counted among the records behind the cell.</param>
    /// <param name="count">How many records are wanted from <paramref name="start"/>.</param>
    public PivotDetailsQuery(
        string sourceVersion,
        IReadOnlyList<PivotFieldItem>? rowItems = null,
        IReadOnlyList<PivotFieldItem>? columnItems = null,
        IReadOnlyList<PivotQueryField>? hiddenItems = null,
        int start = 0,
        int count = int.MaxValue)
    {
        ArgumentNullException.ThrowIfNull(sourceVersion);
        ArgumentOutOfRangeException.ThrowIfNegative(start);
        ArgumentOutOfRangeException.ThrowIfNegative(count);
        SourceVersion = sourceVersion;
        RowItems = PivotQuery.Copy(rowItems, nameof(rowItems));
        ColumnItems = PivotQuery.Copy(columnItems, nameof(columnItems));
        HiddenItems = PivotQuery.Copy(hiddenItems, nameof(hiddenItems));
        Start = start;
        Count = count;
        var named = new HashSet<string>(StringComparer.Ordinal);
        foreach (var step in RowItems.Concat(ColumnItems))
        {
            if (!named.Add(step.Field))
                throw new ArgumentException($"The cell's path names '{step.Field}' twice.");
        }
        var hiding = new HashSet<string>(StringComparer.Ordinal);
        foreach (var field in HiddenItems)
        {
            if (!hiding.Add(field.Field))
                throw new ArgumentException($"The question gives the Hidden Items of '{field.Field}' twice.");
            if (field.HiddenPaths.Count > 0)
                throw new ArgumentException($"A question for records gives the paths it hides in 'hiddenPaths', not with '{field.Field}'.");
        }
    }

    /// <summary>The Item paths the report's Value Filters hide below the outermost field of an axis
    /// (ADR-0641), each its fields' Items from the outermost down: a record carrying every Item of
    /// one is left out. Empty for none.</summary>
    public IReadOnlyList<IReadOnlyList<PivotFieldItem>> HiddenPaths
    {
        get => _hiddenPaths;
        init
        {
            ArgumentNullException.ThrowIfNull(value, nameof(HiddenPaths));
            var paths = new IReadOnlyList<PivotFieldItem>[value.Count];
            for (var i = 0; i < paths.Length; i++)
            {
                var path = PivotQuery.Copy(value[i] ?? throw new ArgumentException("A hidden path is null.", nameof(HiddenPaths)), nameof(HiddenPaths));
                if (path.Length == 0)
                    throw new ArgumentException("A hidden path names at least one Item.", nameof(HiddenPaths));
                var fields = new HashSet<string>(StringComparer.Ordinal);
                foreach (var step in path)
                {
                    if (!fields.Add(step.Field))
                        throw new ArgumentException($"A hidden path names '{step.Field}' twice.", nameof(HiddenPaths));
                }
                paths[i] = path;
            }
            _hiddenPaths = paths;
        }
    }

    private readonly IReadOnlyList<IReadOnlyList<PivotFieldItem>> _hiddenPaths = [];

    /// <summary>The Field Groups among the fields named, whose groups their Items are (ADR-0783). Empty for none.</summary>
    public IReadOnlyList<PivotFieldGroup> Groups
    {
        get => _groups;
        init => _groups = value is null ? throw new ArgumentNullException(nameof(Groups)) : PivotFieldGroups.Checked(value, nameof(Groups));
    }

    private readonly IReadOnlyList<PivotFieldGroup> _groups = [];

    /// <summary>The Source Version the records are asked under.</summary>
    public string SourceVersion { get; }

    /// <summary>The row path's Items, outermost first.</summary>
    public IReadOnlyList<PivotFieldItem> RowItems { get; }

    /// <summary>The column path's Items, outermost first.</summary>
    public IReadOnlyList<PivotFieldItem> ColumnItems { get; }

    /// <summary>Every placed field that hides Items, with those Items.</summary>
    public IReadOnlyList<PivotQueryField> HiddenItems { get; }

    /// <summary>The first record wanted.</summary>
    public int Start { get; }

    /// <summary>How many records are wanted.</summary>
    public int Count { get; }

    /// <inheritdoc />
    public bool Equals(PivotDetailsQuery? other)
        => other is not null
            && (ReferenceEquals(this, other)
                || (SourceVersion == other.SourceVersion && Start == other.Start && Count == other.Count
                    && RowItems.SequenceEqual(other.RowItems)
                    && ColumnItems.SequenceEqual(other.ColumnItems)
                    && HiddenItems.SequenceEqual(other.HiddenItems)
                    && Groups.SequenceEqual(other.Groups)
                    && HiddenPaths.Count == other.HiddenPaths.Count
                    && HiddenPaths.Zip(other.HiddenPaths).All(pair => pair.First.SequenceEqual(pair.Second))));

    /// <inheritdoc />
    public override bool Equals(object? obj) => Equals(obj as PivotDetailsQuery);

    /// <inheritdoc />
    public override int GetHashCode()
        => HashCode.Combine(SourceVersion, Start, Count, RowItems.Count, ColumnItems.Count, HiddenItems.Count);
}

/// <summary>
/// What a cell of a Pivot Report stands for (ADR-0340, Q5): the Items its row's path names and, for a
/// value cell, the Items its column's path names. A cell on a subtotal names only the fields above it,
/// so it stands for every Item below; a grand total names none.
/// </summary>
/// <param name="Row">The Items its row's path names, outermost first.</param>
/// <param name="Column">The Items its column's path names, outermost first; none for a label cell.</param>
public sealed record PivotCellItems(IReadOnlyList<PivotFieldItem> Row, IReadOnlyList<PivotFieldItem> Column)
{
    /// <summary>The Items its row's path names, held as a copy no one can change.</summary>
    public IReadOnlyList<PivotFieldItem> Row { get; } = Array.AsReadOnly((Row ?? throw new ArgumentNullException(nameof(Row))).ToArray());

    /// <summary>The Items its column's path names, held as a copy no one can change.</summary>
    public IReadOnlyList<PivotFieldItem> Column { get; } = Array.AsReadOnly((Column ?? throw new ArgumentNullException(nameof(Column))).ToArray());

    /// <summary>Every Item it names, its row's first.</summary>
    public IEnumerable<PivotFieldItem> Items => Row.Concat(Column);
}
