using System.Runtime.InteropServices;

namespace ExPivot.Engine;

/// <summary>
/// What the engine holds of a Pivot Source's answer to one question (ADR-0060/0066): the tree of
/// row Items and the tree of column Items its leaves form, and every cell where they cross — each
/// leaf as the source answered it, and every subtotal and grand total merged from the leaves'
/// parts, never from the totals below it. It lays nothing out. Collapse, order, the form, the
/// totals, Show Values As, formats and captions are laid out from it again without asking the
/// source (<see cref="PivotEngine.Report"/>); <see cref="Holds"/> says whether a layout can be.
/// </summary>
internal sealed class PivotCube
{
    private readonly Dictionary<long, int> _cells;
    private readonly PartColumns[] _values;
    internal ComputationCells? ComputedCells { get; private init; }

    /// <summary>The cells as a computation's first version holds them: this cube's own, shared,
    /// which nothing writes once the cube is made (ADR-0153).</summary>
    internal ComputationCells ShareCells() => ComputedCells ?? ComputationCells.Of(_cells, _values);

    internal ComputationAxis? ComputedRows { get; private init; }
    internal ComputationAxis? ComputedColumns { get; private init; }
    internal IReadOnlyList<AxisNode> ChildrenOf(AxisNode node, bool rows)
        => (rows ? _filledRows : _filledColumns)?.ChildrenOf(node.Id) ?? (rows ? ComputedRows : ComputedColumns)?.ChildrenOf(node.Id) ?? node.Children;
    internal AxisNode NodeOf(AxisNode node, bool rows)
        => (rows ? _filledRows : _filledColumns)?.Holds(node.Id) == true ? node : (rows ? ComputedRows : ComputedColumns)?.Node(node.Id) ?? node;
    internal AxisNode RowNode(int id) => _filledRows?.Holds(id) == true ? _filledRows.Node(id) : ComputedRows?.Node(id) ?? RowNodes[id];

    // The Items with no data a report shows beside the answer's (ADR-0885), and the cube without them.
    private FilledAxis? _filledRows;
    private FilledAxis? _filledColumns;

    /// <summary>The cube as its answer made it, for one whose trees hold Items with no data too
    /// (ADR-0885); null for that cube itself.</summary>
    internal PivotCube? Unfilled { get; private init; }

    /// <summary>This cube with Items with no data in its trees (ADR-0885).</summary>
    internal PivotCube Filled(FilledAxis rows, FilledAxis columns)
        => new(Query, SourceVersion, IncludedRecordCount, Meta, RowRoot, ColumnRoot, RowNodes, ColumnNodes, Sources, _cells, _values)
        {
            WholeNumbers = WholeNumbers,
            ComputedCells = ComputedCells,
            ComputedRows = ComputedRows,
            ComputedColumns = ComputedColumns,
            RecordsIdentity = RecordsIdentity,
            FieldsIdentity = FieldsIdentity,
            AllItems = AllItems,
            Unfilled = this,
            _filledRows = rows,
            _filledColumns = columns,
        };

    /// <summary>How many ids an axis's nodes take, from 0, without the Items with no data.</summary>
    internal int NodeCount(bool rows) => (rows ? ComputedRows : ComputedColumns)?.Size ?? (rows ? RowNodes : ColumnNodes).Length;

    /// <summary>Whether an outer Item has nothing to lay out under it: one with no data over a field that
    /// shows only Items with data (ADR-0885).</summary>
    internal bool IsBare(AxisNode node, bool rows) => (rows ? _filledRows : _filledColumns)?.IsBare(node) == true;

    /// <summary>The nodes the answer's trees were made of, by id: the root first. A computation's
    /// trees start as these, and nothing writes them (ADR-0153).</summary>
    internal AxisNode[] RowNodes { get; }

    /// <inheritdoc cref="RowNodes"/>
    internal AxisNode[] ColumnNodes { get; }

    internal PivotCube WithCells(string sourceVersion, long included, ComputationCells cells,
        ComputationAxis? rows = null, ComputationAxis? columns = null)
        => new(Query, sourceVersion, included, Meta, RowRoot, ColumnRoot, RowNodes, ColumnNodes, Sources, _cells, _values)
            { WholeNumbers = WholeNumbers, ComputedCells = cells, ComputedRows = rows, ComputedColumns = columns };

    /// <summary>The nodes a cube made for each leaf of its answer, in the answer's order: what a
    /// computation that keeps the cube up to date starts from (ADR-0153).</summary>
    internal sealed class LeafNodes
    {
        public AxisNode[] Rows { get; set; } = [];
        public AxisNode[] Columns { get; set; } = [];
    }

    private PivotCube(
        PivotQuery query,
        string sourceVersion,
        long includedRecordCount,
        IReadOnlyDictionary<string, FieldMeta> meta,
        AxisNode rowRoot,
        AxisNode columnRoot,
        AxisNode[] rowNodes,
        AxisNode[] columnNodes,
        string[] sources,
        Dictionary<long, int> cells,
        PartColumns[] values)
    {
        Query = query;
        SourceVersion = sourceVersion;
        IncludedRecordCount = includedRecordCount;
        Meta = meta;
        RowRoot = rowRoot;
        ColumnRoot = columnRoot;
        RowNodes = rowNodes;
        ColumnNodes = columnNodes;
        Sources = sources;
        _cells = cells;
        _values = values;
    }

    /// <summary>The question the answer was given to.</summary>
    public PivotQuery Query { get; }

    /// <summary>The Source Version of the answer: a field's Items and a cell's records are asked
    /// for under it.</summary>
    public string SourceVersion { get; }

    /// <summary>How many records no Hidden Item left out — the grand total's records.</summary>
    public long IncludedRecordCount { get; }

    /// <summary>The fields in Values, each with the parts the answer carries — what an Aggregation
    /// can be read from without asking again.</summary>
    public IReadOnlyDictionary<string, PivotParts> Parts
        => Sources.Select((name, v) => (name, v)).ToDictionary(p => p.name, p => _values[p.v].Parts, StringComparer.Ordinal);

    /// <summary>The records a cube built by <see cref="PivotEngine.Aggregate{TRecord}"/> was built
    /// from, compared by instance; null otherwise.</summary>
    internal object? RecordsIdentity { get; private init; }

    /// <summary>The field declarations, likewise.</summary>
    internal object? FieldsIdentity { get; private init; }

    /// <summary>Every Item of a field over all the records, for a cube built from records in the
    /// process; null for one built from a source's answer, whose Items are asked of the source.</summary>
    internal AllItems? AllItems { get; private init; }

    /// <summary>The source's fields, none in its groups: a layout's are <see cref="MetaFor"/>.</summary>
    internal IReadOnlyDictionary<string, FieldMeta> Meta { get; }

    /// <summary>The groups the source found to hold whole numbers alone, by name (ADR-0783).</summary>
    internal IReadOnlySet<string> WholeNumbers { get; private init; } = new HashSet<string>();

    /// <summary>The metas of the fields <paramref name="layout"/> places: a grouped field's as its groups make it
    /// (ADR-0783).</summary>
    internal IReadOnlyDictionary<string, FieldMeta> MetaFor(PivotLayout layout) => FieldMeta.Under(Meta, layout.Groups, WholeNumbers.Contains);

    internal AxisNode RowRoot { get; }

    internal AxisNode ColumnRoot { get; }

    /// <summary>The fields in Values, in the order their parts are kept.</summary>
    internal string[] Sources { get; }

    /// <summary>Every cell's key, for the hash's own test.</summary>
    internal IEnumerable<long> CellKeys => _cells.Keys;

    /// <summary>The cell a key names, for layer 1, which holds the sliced cube to the synchronous
    /// one cell by cell.</summary>
    internal int CellOf(long key) => _cells[key];

    /// <summary>The parts of the field in Values <paramref name="source"/> at every cell, for
    /// layer 1.</summary>
    internal PartColumns ValuesOf(int source) => _values[source];

    /// <summary>
    /// The cube of an answer (ADR-0066). Refuses by name an answer to another question — other row
    /// or column fields, other fields in Values, fewer parts than asked, more leaves than allowed —
    /// and an answer with two leaves for one cell.
    /// </summary>
    internal static PivotCube Build(
        PivotQuery query,
        PivotAnswer answer,
        IReadOnlyDictionary<string, FieldMeta> meta,
        object? records = null,
        object? fields = null,
        AllItems? allItems = null)
        => Slicer.Run(BuildAsync(query, answer, meta, Slicer.Unsliced, records, fields, allItems));

    /// <summary>
    /// <see cref="Build"/> in slices (PV-40): the same steps — the trees, the leaves' cells, every
    /// total merged, every exact value written in one form — each over its leaves or cells a piece
    /// at a time, yielding whenever the slice is spent. The answer is only read.
    /// </summary>
    internal static async ValueTask<PivotCube> BuildAsync(
        PivotQuery query,
        PivotAnswer answer,
        IReadOnlyDictionary<string, FieldMeta> meta,
        Slicer slicer,
        object? records = null,
        object? fields = null,
        AllItems? allItems = null,
        LeafNodes? leafNodes = null)
    {
        if (answer.Mismatch(query) is { } mismatch)
            throw new InvalidOperationException($"The answer does not answer the question: {mismatch} (ADR-0066).");
        if (answer.IsLevels)
            throw new InvalidOperationException("The answer holds Level Aggregates, which this engine does not lay a report out from; the TypeScript engine does (ADR-0370 section 3).");
        foreach (var field in query.Placed.Select(f => query.Groups.Named(f.Field)?.Field ?? f.Field).Concat(query.Values.Select(v => v.Field)))
        {
            if (!meta.ContainsKey(field))
                throw new InvalidOperationException($"The question names '{field}', and no Pivot Field of that name is declared (ADR-0060).");
        }

        var leafCount = answer.LeafCount;
        var rowRoot = new AxisNode(0, -1, null, null);
        var columnRoot = new AxisNode(0, -1, null, null);
        var rowNodes = new List<AxisNode> { rowRoot };
        var columnNodes = new List<AxisNode> { columnRoot };
        var rowLeaves = await TreeAsync(answer.RowAxes, rowRoot, rowNodes, leafCount, slicer).ConfigureAwait(false);
        var columnLeaves = await TreeAsync(answer.ColumnAxes, columnRoot, columnNodes, leafCount, slicer).ConfigureAwait(false);
        if (leafNodes is not null)
        {
            leafNodes.Rows = rowLeaves;
            leafNodes.Columns = columnLeaves;
        }

        var sources = answer.ValueColumns.Select(v => v.Field).ToArray();
        var values = new PartColumns[answer.ValueColumns.Length];
        for (var v = 0; v < values.Length; v++)
        {
            var answered = answer.ValueColumns[v].Columns;
            var columns = values[v] = new PartColumns(answer.ValueColumns[v].Parts, Math.Max(16, leafCount * 2), answered.Figures);
            // A copy of memory: a piece of a few thousand cells is a moment's work.
            await slicer.ForAsync(leafCount, (from, to) => columns.CopyRange(answered, from, to), weight: 1).ConfigureAwait(false);
        }

        // The leaves are the first cells, as the source answered them.
        var cells = new Dictionary<long, int>(Math.Max(16, leafCount * 2), CellKey.Comparer);
        long included = 0;
        await slicer.ForAsync(leafCount, (from, to) =>
        {
            for (var leaf = from; leaf < to; leaf++)
            {
                if (!cells.TryAdd(CellKey.Of(rowLeaves[leaf].Id, columnLeaves[leaf].Id), leaf))
                    throw new InvalidOperationException($"The answer has two leaves for one cell (leaf {leaf}); a source answers each combination of Items once (ADR-0066).");
                included += answer.Records[leaf];
            }
        }, weight: 2).ConfigureAwait(false);

        // Every total from its leaves (ADR-0060): each leaf is merged into every cell whose row
        // and column are its own or their ancestors. An ancestor's cell is never a leaf's, so
        // nothing is counted twice, and the parts combine exactly. With no field in Values there
        // is nothing to read at a cell, and no total is made.
        var cellCount = leafCount;
        if (values.Length > 0)
        {
            // What one leaf costs: a cell looked up, and every field merged into it, for each pair
            // of its row and column or their ancestors.
            var pairs = ((answer.RowAxes.Length + 1) * (answer.ColumnAxes.Length + 1)) - 1;
            await slicer.ForAsync(leafCount, (from, to) =>
            {
                for (var leaf = from; leaf < to; leaf++)
                {
                    var rowLeaf = rowLeaves[leaf];
                    var columnLeaf = columnLeaves[leaf];
                    for (var row = rowLeaf; row is not null; row = row.Parent)
                    {
                        for (var column = columnLeaf; column is not null; column = column.Parent)
                        {
                            if (row == rowLeaf && column == columnLeaf)
                                continue;
                            ref var cell = ref CollectionsMarshal.GetValueRefOrAddDefault(cells, CellKey.Of(row.Id, column.Id), out var exists);
                            if (!exists)
                            {
                                cell = cellCount++;
                                foreach (var columns in values)
                                    columns.EnsureCapacity(cellCount);
                            }
                            var target = cell;
                            foreach (var columns in values)
                                columns.Merge(target, columns, leaf);
                        }
                    }
                }
            }, weight: Math.Max(1, pairs * (1 + values.Length))).ConfigureAwait(false);
        }

        // One form for each exact value (ADR-0064): a source may write a Decimal at any scale — a
        // database's money comes back as 75.60 — and decimal addition keeps the larger scale, so
        // 0.25 + 0.25 is 0.50. The report, and the raw form a copy carries, is then the same
        // whichever source answered (PV-22).
        foreach (var columns in values)
            await slicer.ForAsync(cellCount, columns.Canonicalize).ConfigureAwait(false);

        return new PivotCube(query, answer.SourceVersion, included, meta, rowRoot, columnRoot,
            [.. rowNodes], [.. columnNodes], sources, cells, values)
        {
            RecordsIdentity = records,
            FieldsIdentity = fields,
            AllItems = allItems,
            WholeNumbers = answer.RowAxes.Concat(answer.ColumnAxes).Where(axis => axis.WholeNumbers).Select(axis => axis.Field).ToHashSet(StringComparer.Ordinal),
        };
    }

    // One axis's tree from the leaves' Items, level by level, a piece of leaves at a time; the node
    // each leaf ends at.
    private static async ValueTask<AxisNode[]> TreeAsync(PivotAnswerAxis[] axes, AxisNode root, List<AxisNode> nodes, int leafCount, Slicer slicer)
    {
        var refs = new ItemRef[axes.Length][];
        for (var level = 0; level < axes.Length; level++)
        {
            var items = axes[level].ItemArray;
            var levelRefs = refs[level] = new ItemRef[items.Length];
            await slicer.ForAsync(items.Length, (from, to) =>
            {
                for (var i = from; i < to; i++)
                    levelRefs[i] = ItemRef.Of(items[i]);
            }, weight: 2).ConfigureAwait(false);
        }
        var leaves = new AxisNode[leafCount];
        await slicer.ForAsync(leafCount, (from, to) =>
        {
            for (var leaf = from; leaf < to; leaf++)
            {
                var node = root;
                for (var level = 0; level < axes.Length; level++)
                {
                    var item = axes[level].ItemOfLeaf[leaf];
                    node = node.Child(item, refs[level][item], nodes);
                }
                leaves[leaf] = node;
            }
        }, weight: Math.Max(1, axes.Length)).ConfigureAwait(false);
        return leaves;
    }

    /// <summary>
    /// Whether <paramref name="layout"/> can be laid out from this cube without asking again
    /// (ADR-0060/0066): the same row and column fields in the same order, the same report filter
    /// fields that hide Items, the same Hidden Items on each, and every Value Field reading a field
    /// in Values here whose parts its Aggregation reads — Sum and Average read one part, so a
    /// change between them asks nothing; Max reads another, so a change from Sum to Max asks
    /// again. A field in Filters that hides nothing changes no leaf, so placing it, or moving it
    /// while it hides nothing, needs no new answer (ADR-0066, refined). Everything else in a
    /// layout only lays the cube out.
    /// </summary>
    public bool Holds(PivotLayout layout)
    {
        ArgumentNullException.ThrowIfNull(layout);
        // The Items with no data are the report's, not the answer's (ADR-0885), and nothing here reads them.
        if (!layout.Rows.Concat(layout.Columns).Concat(PivotQuery.Hiding(layout.Filters)).All(p => PivotFieldGroups.Same(p.Field, layout.Groups, Query.Groups)))
            return false;
        if (!SameFields(layout.Rows, Query.Rows, ordered: true)
            || !SameFields(layout.Columns, Query.Columns, ordered: true)
            || !SameFields(PivotQuery.Hiding(layout.Filters), Query.Filters.Where(f => f.HiddenItems.Count > 0).ToArray(), ordered: false))
            return false;
        foreach (var value in layout.Values)
        {
            foreach (var (field, aggregation) in value.Reads)
            {
                var source = Array.IndexOf(Sources, field);
                if (source < 0 || !Enum.IsDefined(aggregation) || !_values[source].Answers(aggregation))
                    return false;
            }
        }
        return true;
    }

    private static bool SameFields(IReadOnlyList<PivotFieldPlacement> placements, IReadOnlyList<PivotQueryField> held, bool ordered)
    {
        if (placements.Count != held.Count)
            return false;
        for (var i = 0; i < placements.Count; i++)
        {
            var mine = placements[i];
            var theirs = ordered ? held[i] : held.FirstOrDefault(f => f.Field == mine.Field);
            // A filter not yet judged holds no cube: the engine asks with what it hides (ADR-0641).
            if (mine.IsJudged)
                return false;
            if (theirs is null || theirs.Field != mine.Field || !PivotQueryField.SameKeys(mine.HiddenItems, theirs.HiddenItems)
                || !PivotQueryField.SamePaths(mine.HiddenPaths, theirs.HiddenPaths))
                return false;
        }
        return true;
    }

    /// <summary>A Value Field's figure where two nodes cross: its Aggregation's answer, or its Custom
    /// Aggregation evaluated over the Aggregations it reads there (ADR-0888).</summary>
    internal AggregateValue Read(AxisNode row, AxisNode column, PivotValueField value)
        => value.CustomAggregation is { } custom
            ? custom.Expression.Evaluate(value.Field, (field, aggregation) => Read(row, column, Array.IndexOf(Sources, field), aggregation))
            : Read(row, column, Array.IndexOf(Sources, value.Field), value.Aggregation);

    /// <summary>An Aggregation of the field in Values <paramref name="source"/> where two nodes
    /// cross; empty where no included record carries both.</summary>
    internal AggregateValue Read(AxisNode row, AxisNode column, int source, PivotAggregation aggregation)
        => ComputedCells is { } computed ? computed.Read(row.Id, column.Id, source, aggregation)
            : _cells.TryGetValue(CellKey.Of(row.Id, column.Id), out var cell)
            ? _values[source].Read(cell, aggregation)
            : AggregateValue.Empty;
}

/// <summary>One node of an axis tree: the root, or an Item under its parent's.</summary>
internal sealed class AxisNode
{
    public AxisNode(int id, int level, AxisNode? parent, ItemRef? item)
    {
        Id = id;
        Level = level;
        Parent = parent;
        Item = item;
        KeyPath = item is null ? null : new PivotItemPath(parent!.KeyPath, item.PublicKey);
        PathHash = KeyPath?.Hash ?? 0;
    }

    /// <summary>The hash of this node's Items and its ancestors', as a report row's key compares
    /// them (<see cref="PivotRowKey"/>): made with the node from its parent's and its Item's, so a
    /// row's key hashes nothing and allocates nothing for its path. 0 for the root.</summary>
    public int PathHash { get; }

    internal PivotItemPath? KeyPath { get; }

    public int Id { get; }

    /// <summary>−1 for the root; the index of the node's field on its axis otherwise.</summary>
    public int Level { get; }

    public AxisNode? Parent { get; }

    /// <summary>The Item the node stands for; null for the root.</summary>
    public ItemRef? Item { get; }

    public List<AxisNode> Children { get; } = [];

    // The children by their Item's index among the next level's Items.
    private Dictionary<int, AxisNode>? _childIndex;

    /// <summary>The child for the next level's Item <paramref name="index"/>, made — and numbered
    /// after <paramref name="nodes"/> — when it is new.</summary>
    public AxisNode Child(int index, ItemRef item, List<AxisNode> nodes)
    {
        _childIndex ??= [];
        ref var child = ref CollectionsMarshal.GetValueRefOrAddDefault(_childIndex, index, out var exists);
        if (!exists)
        {
            child = new AxisNode(nodes.Count, Level + 1, this, item);
            nodes.Add(child);
            Children.Add(child);
        }
        return child!;
    }

    /// <summary>This node and every ancestor, root last.</summary>
    public IEnumerable<AxisNode> SelfAndAncestors()
    {
        for (var node = this; node is not null; node = node.Parent)
            yield return node;
    }
}

/// <summary>One Item of one field: its key, and the value that labels it — a text Item's first
/// spelling, a number, a date or a Boolean.</summary>
internal sealed class ItemRef
{
    public ItemRef(ItemKey key, object? firstValue, PivotItemKey? publicKey = null)
    {
        Key = key;
        FirstValue = firstValue;
        PublicKey = publicKey ?? key.ToPublic();
        KeyHash = PublicKey.GetHashCode();
    }

    /// <summary>The hash of <see cref="PublicKey"/>, computed once per Item: every node under the
    /// Item combines it into its <see cref="AxisNode.PathHash"/>.</summary>
    public int KeyHash { get; }

    public ItemKey Key { get; }

    public object? FirstValue { get; }

    public PivotItemKey PublicKey { get; }

    /// <summary>Whether <see cref="OrderKey"/> has been computed: a field's Order Key is called once
    /// per Item (ADR-0060).</summary>
    public bool HasOrderKey { get; private set; }

    /// <summary>What the field's Order Key gave the Item, or null for no key.</summary>
    public IComparable? OrderKey { get; private set; }

    public void SetOrderKey(IComparable? key)
    {
        OrderKey = key;
        HasOrderKey = true;
    }

    /// <summary>The Item an answer names: its key, and the value its key stands for.</summary>
    public static ItemRef Of(PivotItemKey key) => Of(ItemKey.FromPublic(key), key);

    /// <summary>The Item a key stands for, labelled by the value it stands for.</summary>
    public static ItemRef Of(ItemKey key, PivotItemKey? publicKey = null) => new(key, key.Kind switch
    {
        PivotItemKind.Text => key.Text,
        PivotItemKind.Number => key.Number,
        PivotItemKind.Date => new DateTime(key.Ticks),
        PivotItemKind.Boolean => key.Ticks == 1,
        _ => null,
    }, publicKey);
}

/// <summary>What the engine keeps of a declared field: how the Field List shows it, and how its
/// Items are labelled and ordered.</summary>
internal sealed class FieldMeta
{
    public FieldMeta(PivotField field, bool wholeNumbers = false)
    {
        Field = field;
        Grouping = field.Group?.Grouping;
        WholeNumbers = wholeNumbers;
        Info = field.Info;
        Format = field.Format;
        DatePart = field.DatePart;
        OrderKey = field.OrderKey;
        var index = new Dictionary<ItemKey, int>();
        for (var i = 0; i < field.ItemOrder.Count; i++)
            index.TryAdd(ItemKey.Of(field.ItemOrder[i]), i);
        DeclaredOrder = index;
    }

    /// <summary>The declaration, or the field a group makes of one.</summary>
    public PivotField Field { get; }

    /// <summary>The groups its Items are, where the layout groups it (ADR-0783), or null.</summary>
    public FieldGrouping? Grouping { get; }

    /// <summary>Whether the source found every number of a grouped field whole: its ranges are then <c>0-9</c> and not
    /// <c>0-10</c>.</summary>
    public bool WholeNumbers { get; }

    public PivotFieldInfo Info { get; }

    public string? Format { get; }

    public IReadOnlyDictionary<ItemKey, int> DeclaredOrder { get; }

    /// <summary>The part of a Date column the field is, or null (ADR-0060).</summary>
    public PivotDatePart? DatePart { get; }

    /// <summary>The field's Order Key, or null (ADR-0060).</summary>
    public Func<object, IComparable?>? OrderKey { get; }

    /// <summary>The metadata of every declared field, by name, refusing a name declared twice.</summary>
    public static IReadOnlyDictionary<string, FieldMeta> Of(IReadOnlyList<PivotField> fields)
        => PivotSource.Declared(fields).ToDictionary(pair => pair.Key, pair => new FieldMeta(pair.Value), StringComparer.Ordinal);

    /// <summary>The metas of the fields a layout with these groups places, by name (ADR-0783).</summary>
    /// <param name="metas">The source's fields'.</param>
    /// <param name="groups">The layout's groups.</param>
    /// <param name="wholeNumbers">Whether the source found every number of the group placed under a name whole.</param>
    public static IReadOnlyDictionary<string, FieldMeta> Under(IReadOnlyDictionary<string, FieldMeta> metas, IReadOnlyList<PivotFieldGroup> groups, Func<string, bool> wholeNumbers)
    {
        if (groups.Count == 0)
            return metas;
        var under = new Dictionary<string, FieldMeta>(metas, StringComparer.Ordinal);
        foreach (var group in groups)
        {
            if (metas.TryGetValue(group.Field, out var source))
                under[group.Name] = new FieldMeta(source.Field.In(group), wholeNumbers(group.Name));
        }
        return under;
    }
}

/// <summary>Every Item of a field a layout places, over all the data, and whether a grouped field's numbers are whole
/// (ADR-0783).</summary>
internal delegate FieldItems AllItems(string field, IReadOnlyList<PivotFieldGroup> groups);

/// <summary>Every Item of a field, with what its labels turn on, or why its values are in no groups (ADR-0783).</summary>
internal readonly record struct FieldItems(IReadOnlyList<ItemKey> Keys, bool WholeNumbers, PivotSourceRefusal? Refusal);
