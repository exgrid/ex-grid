using System.Globalization;
using System.Text;

namespace ExPivot.Engine;

/// <summary>
/// Lays a cube out under a layout (ADR-0060): the value columns and their Header Group spans
/// from the column tree, the rows from the row tree in the layout's form, each in its Items'
/// order, with subtotals, grand totals, collapsed Items and Σ Values where the layout puts them.
/// <para>
/// Each tree is walked depth first, in its Items' order — each node entered, its children walked,
/// then left — and the walk can stop after any step and go on from there, so that a report is laid
/// out in slices (<see cref="BuildAsync"/>, PV-40) by the very steps that lay it out at once
/// (<see cref="Build"/>). A node's children are ordered a piece at a time too: thousands of
/// siblings are as long a piece of work as thousands of rows.
/// </para>
/// </summary>
internal sealed class ReportBuilder
{
    // What a step of the walk is worth, in the units the slicer counts: a node entered or left,
    // each row it emits, and each column, whose name is written from its Items.
    private const int RowUnits = 4;
    private const int ColumnUnits = 8;

    private readonly PivotCube _cube;
    private readonly PivotLayout _layout;
    private readonly PivotOptions _options;
    private readonly CultureInfo _culture;
    private readonly ItemLabels _labels;
    private readonly CellReader _reader;
    private readonly ValueFieldPlan[] _values;
    private readonly PivotFieldPlacement[] _rowPlacements;
    private readonly PivotFieldPlacement[] _columnPlacements;
    private readonly FieldMeta[] _rowMeta;
    private readonly FieldMeta[] _columnMeta;
    private readonly CollapseState[] _rowCollapse;
    private readonly CollapseState[] _columnCollapse;
    private readonly bool _valuesOnRows;
    private readonly bool _valuesOnColumns;

    // How many fields stand above the Value Fields' blocks on each axis, where Σ Values stands there above
    // its innermost field (ADR-0782); null where there are no blocks. A node of a level below it is laid out
    // once in each block, so the walks name a place by its node and its block: the Value Field, or −1 above
    // the blocks.
    private readonly int? _rowBlocksAt;
    private readonly int? _columnBlocksAt;
    private readonly int _labelColumnCount;
    private readonly AxisNode?[] _pending;

    // The rows this builder makes, and the report it hands them to, share one lineage: a report
    // answers the values of its own rows, and refuses another report's (PivotReport.ValueAt). An
    // update of a report continues its lineage, so the rows the versions share stay answerable.
    private readonly ReportLineage _lineage;

    public ReportBuilder(PivotCube cube, PivotLayout layout, PivotOptions options, ReportLineage? lineage = null)
    {
        _lineage = lineage ?? new ReportLineage();
        _cube = cube;
        _layout = layout;
        _options = options;
        _culture = options.Culture;
        _labels = new ItemLabels(options);
        _rowPlacements = [.. layout.Rows];
        _columnPlacements = [.. layout.Columns];
        var metas = cube.MetaFor(layout);
        _rowMeta = _rowPlacements.Select(p => metas[p.Field]).ToArray();
        _columnMeta = _columnPlacements.Select(p => metas[p.Field]).ToArray();
        _rowCollapse = _rowPlacements.Select(p => new CollapseState(p)).ToArray();
        _columnCollapse = _columnPlacements.Select(p => new CollapseState(p)).ToArray();

        var captions = ValueCaptions.Resolve(layout.Values, PivotCalculatedFields.With(cube.Meta.ToDictionary(p => p.Key, p => p.Value.Info), layout), options);
        _values = layout.Values
            .Select((value, i) => new ValueFieldPlan(
                value, PivotCalculatedFields.ComputedBy(layout, value), captions[i], value.ShowValuesAs, value.NumberFormat,
                value.TakenBaseField is { } field ? BasePlace.Of(layout, field) : null, value.TakenBaseItem))
            .ToArray();
        _reader = new CellReader(cube, _values, OrderedAtOnce);
        _valuesOnRows = _values.Length >= 2 && layout.ValuesAxis == PivotAxis.Rows;
        _valuesOnColumns = _values.Length >= 2 && layout.ValuesAxis == PivotAxis.Columns;
        _rowBlocksAt = layout.ValuesPlace(PivotAxis.Rows) is { } row && row < _rowPlacements.Length ? row : null;
        _columnBlocksAt = layout.ValuesPlace(PivotAxis.Columns) is { } column && column < _columnPlacements.Length ? column : null;
        _labelColumnCount = LabelColumnCount();
        _pending = new AxisNode?[_rowPlacements.Length + 1];
    }

    /// <summary>How many blocks a row node below Σ Values is laid out in, one a Value Field; 0 where
    /// Σ Values stands in Columns, or innermost, and each node is laid out once (ADR-0782).</summary>
    internal int RowBlocks => _rowBlocksAt is null ? 0 : ValueCount;

    /// <summary>The first level whose nodes stand in the blocks of <see cref="RowBlocks"/>, or null
    /// where there are none.</summary>
    internal int? RowBlocksAt => _rowBlocksAt;

    /// <summary>Whether what stands under a place of the rows is the blocks of its node, one a Value
    /// Field, and not its Items.</summary>
    internal bool HasRowBlocks(AxisNode node, int block) => Divides(node, block, rows: true);

    /// <summary>How deep a place of the rows stands, Σ Values counted as a level where it divides them
    /// into blocks (ADR-0782): a node's level, one more inside a block, and a block's own just below the
    /// node it is of.</summary>
    internal static int RowDepth(AxisNode node, int block) => block < 0 ? node.Level : node.Level + 1;

    // Whether what stands under a place is the blocks of its node: a node just above Σ Values, not yet in a
    // block.
    private bool Divides(AxisNode node, int block, bool rows)
        => block < 0 && node.Level + 1 == (rows ? _rowBlocksAt : _columnBlocksAt);

    // Whether a place is a Value Field's block itself: the node just above Σ Values, with the Value Field.
    private bool IsBlock(AxisNode node, int block, bool rows)
        => block >= 0 && node.Level + 1 == (rows ? _rowBlocksAt : _columnBlocksAt);

    // The level of the Items at a depth of the rows, Σ Values' depth being the level just above it: the node a
    // block is of.
    private int LevelAt(int depth) => _rowBlocksAt is null || depth < _rowBlocksAt ? depth : depth - 1;

    /// <summary>The cube it lays out.</summary>
    internal PivotCube Cube => _cube;

    /// <summary>The layout it lays the cube out under.</summary>
    internal PivotLayout Layout => _layout;

    private int RowLevels => _rowPlacements.Length;

    private int ColumnLevels => _columnPlacements.Length;

    private int ValueCount => _values.Length;

    private bool Empty => _layout.Rows.Count == 0 && _layout.Columns.Count == 0 && _layout.Values.Count == 0;

    private int LabelColumnCount()
    {
        if (Empty)
            return 0;
        if (_layout.Form == PivotReportForm.Compact)
            return RowLevels > 0 || _valuesOnRows ? 1 : 0;
        return RowLevels + (_valuesOnRows ? 1 : 0);
    }

    /// <summary>The report, laid out at once: the steps of <see cref="BuildAsync"/>, never
    /// yielding.</summary>
    public PivotReport Build() => Slicer.Run(BuildAsync(Slicer.Unsliced));

    /// <summary>The report, laid out in slices (PV-40): the value columns and their spans, then the
    /// rows, each tree walked a step at a time, and the rows handed to the report.</summary>
    public ValueTask<PivotReport> BuildAsync(Slicer slicer) => LayOutAsync(null, slicer);

    /// <summary>The report around <paramref name="rows"/>, which this builder made node by node
    /// (<see cref="RowsOf(AxisNode, int, int)"/>) for a computation's structure (ADR-0153): the value columns and their
    /// spans laid out as <see cref="BuildAsync"/> lays them out.</summary>
    internal ValueTask<PivotReport> BuildAroundAsync(IReadOnlyList<PivotReportRow> rows, Slicer slicer) => LayOutAsync(rows, slicer);

    private async ValueTask<PivotReport> LayOutAsync(IReadOnlyList<PivotReportRow>? laidOut, Slicer slicer)
    {
        var columns = new List<PivotReportColumn>();
        var spans = new List<PivotHeaderSpan>();
        var rows = new List<PivotReportRow>();
        if (!Empty)
        {
            await EmitColumnsAsync(columns, spans, slicer).ConfigureAwait(false);
            if (laidOut is null)
                await EmitRowsAsync(rows, slicer).ConfigureAwait(false);
        }
        var tiers = ColumnLevels == 0 ? 0 : _valuesOnColumns ? ColumnLevels : ColumnLevels - 1;
        var report = new PivotReport(_cube, _layout, _options, _reader, LabelColumns(), columns, spans, tiers, laidOut ?? rows, _lineage);
        return report;
    }

    private PivotReportRow NewRow(PivotRowRole role, AxisNode node, int valueField, bool carriesValues, PivotRowLabel[] labels)
        => new(role, node, valueField, carriesValues, labels, _lineage);

    // The same layout rules used by a complete walk, applied to one affected place: an axis node and
    // the block it stands in, −1 above the blocks; a node just above Σ Values with a block is that
    // block (ADR-0782). Tabular pending labels always form a suffix of the path down to it, by depth:
    // a later sibling starts a new suffix, while a first child inherits its parent's pending ancestors.
    internal (PivotReportRow[] Before, PivotReportRow[] After, bool Descend) RowsOf(AxisNode node, int block, int pendingFrom)
    {
        // One node's few rows, collected in lists this builder reuses: a structure is laid out
        // node by node, hundreds of thousands of them.
        _before.Clear();
        _after.Clear();
        var descend = LayOut(node, block, pendingFrom, _before, _after);
        return ([.. _before], [.. _after], descend);
    }

    /// <summary>As <see cref="RowsOf(AxisNode, int, int)"/>, the place's rows before its children's
    /// appended to <paramref name="rows"/>; answers its rows after them, for the caller to append
    /// once the children are laid out.</summary>
    internal PivotReportRow[] RowsInto(AxisNode node, int block, int pendingFrom, List<PivotReportRow> rows, out bool descend)
    {
        _after.Clear();
        descend = LayOut(node, block, pendingFrom, rows, _after);
        return _after.Count == 0 ? [] : [.. _after];
    }

    private bool LayOut(AxisNode node, int block, int pendingFrom, List<PivotReportRow> before, List<PivotReportRow> after)
    {
        if (Empty) return false;
        if (node.Item is null && block < 0)
        {
            if (RowLevels == 0)
            {
                Slicer.Run(EmitRowsAsync(before, Slicer.Unsliced));
                return false;
            }
            if (_layout.GrandTotalRow && ValueCount > 0)
                for (var vf = _valuesOnRows ? 0 : -1; vf < (_valuesOnRows ? ValueCount : 0); vf++)
                    after.Add(NewRow(PivotRowRole.GrandTotal, node, vf, true, GrandTotalLabels(vf)));
            return true;
        }
        Array.Clear(_pending);
        for (var depth = pendingFrom; depth < RowDepth(node, block); depth++)
            _pending[depth] = AncestorAt(node, LevelAt(depth));
        var tabular = _layout.Form == PivotReportForm.Tabular;
        var descend = (tabular ? EnterTabular(node, block, before) : EnterGrouped(node, block, before)) >= 0;
        Array.Clear(_pending);
        if (descend)
        {
            if (tabular) LeaveTabular(node, block, after);
            else LeaveGrouped(node, block, after);
        }
        return descend;
    }

    private readonly List<PivotReportRow> _before = [];
    private readonly List<PivotReportRow> _after = [];

    // The nodes of the places under one, in their order: its node once for each of its blocks, or its
    // node's children.
    internal async ValueTask<List<AxisNode>> OrderedChildrenAsync(AxisNode node, int block, Slicer slicer)
    {
        if (HasRowBlocks(node, block))
            return [.. Enumerable.Repeat(node, ValueCount)];
        var order = Order(node, rows: true);
        while (true)
        {
            var budget = Slicer.PieceUnits;
            var done = order.Step(ref budget);
            if (slicer.Done(Slicer.PieceUnits - budget)) await slicer.PauseAsync().ConfigureAwait(false);
            if (done) return order.Result!;
        }
    }

    internal async ValueTask<PivotReport> WithRowsAsync(PivotReport previous, IReadOnlyList<PivotReportRow> rows,
        bool columnsChanged, Slicer slicer)
    {
        if (!columnsChanged)
            return new(_cube, _layout, _options, _reader, previous.LabelColumns, previous.ValueColumns,
                previous.HeaderSpans, previous.HeaderTierCount, rows, _lineage);
        var columns = new List<PivotReportColumn>();
        var spans = new List<PivotHeaderSpan>();
        if (!Empty) await EmitColumnsAsync(columns, spans, slicer).ConfigureAwait(false);
        var old = previous.ValueColumns.ToDictionary(c => c.Name);
        for (var i = 0; i < columns.Count; i++)
            if (old.TryGetValue(columns[i].Name, out var held) && held.Header == columns[i].Header)
                columns[i] = held;
        return new(_cube, _layout, _options, _reader, previous.LabelColumns, columns, spans,
            previous.HeaderTierCount, rows, _lineage);
    }

    private string Word(string id) => _options.Word(id);

    private string Label(AxisNode node, FieldMeta meta) => _labels.Of(node.Item!, meta);

    // An Item's own label cell: its text, and for a number Item the number its copy carries.
    private PivotRowLabel ItemLabel(AxisNode node, int level, int indent = 0, PivotToggle? toggle = null)
        => new(Label(node, _rowMeta[level]), indent, toggle)
        {
            Number = global::ExPivot.Engine.ItemLabels.NumberOf(node.Item!, _rowMeta[level]),
        };

    private List<PivotLabelColumn> LabelColumns()
    {
        var columns = new List<PivotLabelColumn>(_labelColumnCount);
        if (_labelColumnCount == 0)
            return columns;
        if (_layout.Form == PivotReportForm.Compact)
        {
            columns.Add(new PivotLabelColumn("row-labels", Word(PivotWords.RowLabels), null));
            return columns;
        }
        for (var i = 0; i < RowLevels; i++)
            columns.Add(new PivotLabelColumn("row:" + _rowPlacements[i].Field, _rowMeta[i].Info.Caption, _rowPlacements[i].Field));
        if (_valuesOnRows)
            columns.Insert(CaptionColumn, new PivotLabelColumn("row:#values", Word(PivotWords.Values), null));
        return columns;
    }

    // ---- The walk ------------------------------------------------------------------------

    /// <summary>
    /// Walks the tree under <paramref name="root"/> depth first, children in their order: each node
    /// entered (<paramref name="enter"/>, which answers −1 when its children are not walked, or a
    /// mark it is left with), its children walked, then left (<paramref name="leave"/>). The root is
    /// entered and left too. It stops after a step whenever the slice is spent, and goes on from
    /// there once the thread was yielded. A node just above Σ Values has its blocks for children, each
    /// the same node with its Value Field, and each block the node's children (ADR-0782).
    /// </summary>
    private async ValueTask WalkAsync(
        AxisNode root, bool rows, Func<AxisNode, int, int> enter, Action<AxisNode, int, int> leave, Func<int> emitted, int unitsEach, Slicer slicer)
    {
        var walk = new Walk(this, root, rows, enter, leave, emitted, unitsEach);
        while (!walk.Run(slicer))
            await slicer.PauseAsync().ConfigureAwait(false);
    }

    private sealed class Walk(
        ReportBuilder builder, AxisNode root, bool rows, Func<AxisNode, int, int> enter, Action<AxisNode, int, int> leave, Func<int> emitted, int unitsEach)
    {
        private Frame[] _frames = [new Frame { Node = root, Block = -1 }];
        private int _depth = 1;

        /// <summary>Walks on until the tree is done — true — or the slice is spent after a step —
        /// false, to be run again once the thread was yielded.</summary>
        public bool Run(Slicer slicer)
        {
            while (_depth > 0)
            {
                ref var top = ref _frames[_depth - 1];
                var before = emitted();
                var units = 1;
                if (top.Divided)
                {
                    if (top.Next < builder.ValueCount)
                    {
                        Push(top.Node, top.Next++);
                        continue;
                    }
                    leave(top.Node, top.Mark, top.Block);
                    _depth--;
                }
                else if (top.Children is not null)
                {
                    if (top.Next < top.Children.Count)
                    {
                        Push(top.Children[top.Next++], top.Block);
                        continue;
                    }
                    leave(top.Node, top.Mark, top.Block);
                    _depth--;
                }
                else if (top.Ordering is { } ordering)
                {
                    var budget = Slicer.PieceUnits;
                    if (ordering.Step(ref budget))
                    {
                        top.Children = ordering.Result;
                        top.Ordering = null;
                    }
                    units = Slicer.PieceUnits - budget;
                }
                else
                {
                    var mark = enter(top.Node, top.Block);
                    if (mark < 0)
                        _depth--;
                    else
                    {
                        top.Mark = mark;
                        if (builder.Divides(top.Node, top.Block, rows))
                            top.Divided = true;
                        else
                            top.Ordering = builder.Order(top.Node, rows);
                    }
                }
                if (slicer.Done(units + ((emitted() - before) * unitsEach)))
                    return false;
            }
            return true;
        }

        private void Push(AxisNode node, int block)
        {
            if (_depth == _frames.Length)
                Array.Resize(ref _frames, _frames.Length * 2);
            _frames[_depth++] = new Frame { Node = node, Block = block };
        }

        private struct Frame
        {
            public AxisNode Node;
            public int Block;
            public int Mark;
            // Whether its children are its node's blocks.
            public bool Divided;
            public ChildOrder? Ordering;
            public List<AxisNode>? Children;
            public int Next;
        }
    }

    // ---- Columns -------------------------------------------------------------------------

    // The tier of a level of Items: one is taken by Σ Values, above the levels it stands above.
    private int TierOf(int level) => ColumnLevels - 1 - level + (_valuesOnColumns && level < ValuesLevel ? 1 : 0);

    // How many column fields stand above Σ Values, and the tier it takes: 0, the leaf, where it is
    // innermost.
    private int ValuesLevel => _columnBlocksAt ?? ColumnLevels;

    private int ValuesTier => ColumnLevels - ValuesLevel;

    private async ValueTask EmitColumnsAsync(List<PivotReportColumn> columns, List<PivotHeaderSpan> spans, Slicer slicer)
    {
        var root = _cube.ColumnRoot;
        if (ColumnLevels == 0)
        {
            if (ValueCount == 0)
                return;
            if (_valuesOnColumns)
            {
                for (var vf = 0; vf < ValueCount; vf++)
                    columns.Add(Column(PivotColumnRole.Item, root, vf, _values[vf].Caption));
            }
            else
            {
                // One value column: the one Value Field's caption, or "Values" when several stand
                // in rows and the column shows each in turn.
                columns.Add(Column(PivotColumnRole.Item, root, -1,
                    ValueCount == 1 ? _values[0].Caption : Word(PivotWords.Values)));
            }
            return;
        }

        await WalkAsync(root, rows: false,
            (node, block) => EnterColumn(node, block, columns, spans),
            (node, start, block) => LeaveColumn(node, block, start, columns, spans),
            () => columns.Count + spans.Count, ColumnUnits, slicer).ConfigureAwait(false);

        if (_layout.GrandTotalColumn && ValueCount > 0)
        {
            var label = Word(PivotWords.GrandTotal);
            if (_valuesOnColumns && ValuesLevel == 0)
            {
                // Σ Values is outermost: no tier is left for a rectangle over the captions, and each
                // says its total.
                for (var vf = 0; vf < ValueCount; vf++)
                    columns.Add(Column(PivotColumnRole.GrandTotal, root, vf, PivotWords.Fill(Word(PivotWords.TotalOf), _values[vf].Caption)));
            }
            else if (_valuesOnColumns)
            {
                EachValueField(PivotColumnRole.GrandTotal, root, label, TierOf(0), columns, spans);
            }
            else
            {
                columns.Add(Column(PivotColumnRole.GrandTotal, root, -1, label));
            }
        }
    }

    // One column a Value Field under a rectangle with `label`, which reaches from `tier` down to the
    // captions at Σ Values' own tier.
    private void EachValueField(PivotColumnRole role, AxisNode node, string label, int tier, List<PivotReportColumn> columns, List<PivotHeaderSpan> spans)
    {
        var first = columns.Count;
        for (var vf = 0; vf < ValueCount; vf++)
            columns.Add(Column(role, node, vf, _values[vf].Caption));
        spans.Add(new PivotHeaderSpan(label, first, ValueCount, tier, tier - ValuesTier));
    }

    // A column Item: an innermost or collapsed one emits its columns, and its children are not
    // walked; any other is left with the first column under it, and so is a Value Field's block. The
    // root's children are walked.
    private int EnterColumn(AxisNode node, int block, List<PivotReportColumn> columns, List<PivotHeaderSpan> spans)
    {
        if (IsBlock(node, block, rows: false))
            return columns.Count;
        if (node.Item is null)
            return 0;
        var level = node.Level;
        var innermost = level == ColumnLevels - 1;
        var collapsed = !innermost && (_cube.IsBare(node, rows: false) || _columnCollapse[level].IsCollapsed(node.Item.Key));
        if (!innermost && !collapsed)
            return columns.Count;
        var label = Label(node, _columnMeta[level]);
        if (_valuesOnColumns && block < 0)
        {
            // The Item over its Value Fields' captions: one tier for an innermost Item, and
            // down to the captions for a collapsed one, which has no levels below it.
            EachValueField(PivotColumnRole.Item, node, label, TierOf(level), columns, spans);
        }
        else
        {
            // Its own leaf header; for a collapsed Item it stretches up to its parent's
            // rectangle (ADR-0032). A number Item's header carries its number for a copy.
            columns.Add(new(ColumnName(PivotColumnRole.Item, node, block), label, PivotColumnRole.Item, block, node)
            {
                HeaderNumber = global::ExPivot.Engine.ItemLabels.NumberOf(node.Item, _columnMeta[level]),
            });
        }
        return -1;
    }

    // An outer column Item, its children walked: its rectangle over them, then its subtotal. A Value
    // Field's block: its caption over its columns.
    private void LeaveColumn(AxisNode node, int block, int start, List<PivotReportColumn> columns, List<PivotHeaderSpan> spans)
    {
        if (IsBlock(node, block, rows: false))
        {
            spans.Add(new PivotHeaderSpan(_values[block].Caption, start, columns.Count - start, ValuesTier, 1));
            return;
        }
        if (node.Item is null)
            return;
        var level = node.Level;
        var label = Label(node, _columnMeta[level]);
        var tier = TierOf(level);
        spans.Add(new PivotHeaderSpan(label, start, columns.Count - start, tier, 1));

        if (_columnPlacements[level].Subtotals && ValueCount > 0)
        {
            var total = PivotWords.Fill(Word(PivotWords.ItemTotal), label);
            if (_valuesOnColumns && block < 0)
                EachValueField(PivotColumnRole.Subtotal, node, total, tier, columns, spans);
            else
                columns.Add(Column(PivotColumnRole.Subtotal, node, block, total));
        }
    }

    private PivotReportColumn Column(PivotColumnRole role, AxisNode node, int vf, string header)
        => new(ColumnName(role, node, vf), header, role, vf, node);

    // A column's name is its role, its Items and its Value Field's caption — stable across
    // reports for the same column, so a width the user gave it survives a refresh (ADR-0016).
    private string ColumnName(PivotColumnRole role, AxisNode node, int vf)
    {
        var path = new List<string>();
        for (var at = node; at.Item is not null; at = at.Parent!)
        {
            var key = at.Item.PublicKey;
            var text = key.Kind == PivotItemKind.Text ? key.Value!.ToUpperInvariant() : key.Value ?? "";
            path.Add(((int)key.Kind).ToString(CultureInfo.InvariantCulture) + ":" + Uri.EscapeDataString(text));
        }
        path.Reverse();
        var name = new StringBuilder("v:").Append(role switch
        {
            PivotColumnRole.Item => 'i',
            PivotColumnRole.Subtotal => 's',
            _ => 'g',
        });
        foreach (var part in path)
            name.Append('/').Append(part);
        if (vf >= 0)
            name.Append('#').Append(Uri.EscapeDataString(_values[vf].Caption));
        return name.ToString();
    }

    // ---- Rows ----------------------------------------------------------------------------

    private async ValueTask EmitRowsAsync(List<PivotReportRow> rows, Slicer slicer)
    {
        var root = _cube.RowRoot;
        if (RowLevels == 0)
        {
            if (ValueCount == 0)
                return;
            if (_valuesOnRows)
            {
                for (var vf = 0; vf < ValueCount; vf++)
                {
                    var labels = NewLabels();
                    labels[_labelColumnCount - 1] = new PivotRowLabel(_values[vf].Caption);
                    rows.Add(NewRow(PivotRowRole.Item, root, vf, carriesValues: true, labels));
                }
            }
            else
            {
                rows.Add(NewRow(PivotRowRole.GrandTotal, root, -1, carriesValues: true, NewLabels()));
            }
            return;
        }

        if (_layout.Form == PivotReportForm.Tabular)
            await WalkAsync(root, rows: true, (node, block) => EnterTabular(node, block, rows), (node, _, block) => LeaveTabular(node, block, rows), () => rows.Count, RowUnits, slicer).ConfigureAwait(false);
        else
            await WalkAsync(root, rows: true, (node, block) => EnterGrouped(node, block, rows), (node, _, block) => LeaveGrouped(node, block, rows), () => rows.Count, RowUnits, slicer).ConfigureAwait(false);

        if (_layout.GrandTotalRow && ValueCount > 0)
        {
            if (_valuesOnRows)
            {
                for (var vf = 0; vf < ValueCount; vf++)
                    rows.Add(NewRow(PivotRowRole.GrandTotal, root, vf, carriesValues: true, GrandTotalLabels(vf)));
            }
            else
            {
                rows.Add(NewRow(PivotRowRole.GrandTotal, root, -1, carriesValues: true, GrandTotalLabels(-1)));
            }
        }
    }

    private PivotRowLabel[] NewLabels()
    {
        var labels = new PivotRowLabel[_labelColumnCount];
        Array.Fill(labels, PivotRowLabel.None);
        return labels;
    }

    // The label column of the Value Fields' captions in the Outline and Tabular forms: where Σ Values
    // stands among them.
    private int CaptionColumn => _rowBlocksAt ?? RowLevels;

    private PivotRowLabel[] GrandTotalLabels(int vf)
    {
        var labels = NewLabels();
        if (_layout.Form == PivotReportForm.Compact)
        {
            labels[0] = new PivotRowLabel(vf < 0
                ? Word(PivotWords.GrandTotal)
                : PivotWords.Fill(Word(PivotWords.TotalOf), _values[vf].Caption));
            return labels;
        }
        if (vf >= 0 && CaptionColumn == 0)
        {
            // Σ Values is outermost: its column is the first, and says both.
            labels[0] = new PivotRowLabel(PivotWords.Fill(Word(PivotWords.TotalOf), _values[vf].Caption));
            return labels;
        }
        labels[0] = new PivotRowLabel(Word(PivotWords.GrandTotal));
        if (vf >= 0)
            labels[CaptionColumn] = new PivotRowLabel(_values[vf].Caption);
        return labels;
    }

    private PivotToggle? ToggleOf(AxisNode node)
    {
        var level = node.Level;
        if (level >= RowLevels - 1 || _cube.IsBare(node, rows: true))
            return null;
        return new PivotToggle(_rowPlacements[level].Field, node.Item!.PublicKey, Label(node, _rowMeta[level]),
            _rowCollapse[level].IsCollapsed(node.Item.Key));
    }

    private AxisNode AncestorAt(AxisNode node, int level)
    {
        var at = node;
        while (at.Level > level)
            at = at.Parent!;
        return _cube.NodeOf(at, rows: true);
    }

    // The Compact and Outline forms: a group row heads each outer Item's block (ADR-0060). An
    // innermost or collapsed Item is its rows, and its children are not walked; an outer one is
    // its group row, then its children, then — when they stand at the bottom — its subtotals. A
    // Value Field's block is headed by its caption's row.
    private int EnterGrouped(AxisNode node, int block, List<PivotReportRow> rows)
    {
        if (IsBlock(node, block, rows: true))
        {
            rows.Add(NewRow(PivotRowRole.Group, node, block, carriesValues: false, CaptionLabels(node, block)));
            return 0;
        }
        if (node.Item is null)
            return 0;
        var level = node.Level;
        var innermost = level == RowLevels - 1;
        var collapsed = !innermost && (_cube.IsBare(node, rows: true) || _rowCollapse[level].IsCollapsed(node.Item.Key));
        if (innermost || collapsed)
        {
            if (_valuesOnRows && block < 0)
            {
                rows.Add(NewRow(PivotRowRole.Group, node, -1, carriesValues: false, ItemLabels(node, block)));
                for (var vf = 0; vf < ValueCount; vf++)
                    rows.Add(NewRow(PivotRowRole.Item, node, vf, carriesValues: true, CaptionLabels(node, vf)));
            }
            else
            {
                rows.Add(NewRow(innermost ? PivotRowRole.Item : PivotRowRole.Group, node, block,
                    carriesValues: true, ItemLabels(node, block)));
            }
            return -1;
        }

        var (_, atTop) = SubtotalsOf(level, block);
        rows.Add(NewRow(PivotRowRole.Group, node, block, carriesValues: atTop, ItemLabels(node, block)));
        return 0;
    }

    private void LeaveGrouped(AxisNode node, int block, List<PivotReportRow> rows)
    {
        if (node.Item is null || IsBlock(node, block, rows: true))
            return;
        var (subtotals, atTop) = SubtotalsOf(node.Level, block);
        if (!subtotals || atTop)
            return;
        if (_valuesOnRows && block < 0)
        {
            for (var vf = 0; vf < ValueCount; vf++)
                rows.Add(NewRow(PivotRowRole.Subtotal, node, vf, carriesValues: true, SubtotalLabels(node, block, vf)));
        }
        else
        {
            rows.Add(NewRow(PivotRowRole.Subtotal, node, block, carriesValues: true, SubtotalLabels(node, block, -1)));
        }
    }

    // Whether an outer Item of a level has subtotals, and whether they stand on its group row: one
    // group row cannot carry a subtotal for each Value Field, so one that splits stands at the bottom.
    private (bool Subtotals, bool AtTop) SubtotalsOf(int level, int block)
    {
        var subtotals = _rowPlacements[level].Subtotals && ValueCount > 0;
        return (subtotals, subtotals && _layout.SubtotalsAtTop && (!_valuesOnRows || block >= 0));
    }

    // An Item's own row: its label where its form puts it, the button beside an outer one, and
    // its outer Items' labels too when they are repeated.
    private PivotRowLabel[] ItemLabels(AxisNode node, int block)
    {
        var labels = NewLabels();
        var level = node.Level;
        var depth = RowDepth(node, block);
        if (_layout.Form == PivotReportForm.Compact)
        {
            labels[0] = ItemLabel(node, level, depth, ToggleOf(node));
            return labels;
        }
        labels[depth] = ItemLabel(node, level, 0, ToggleOf(node));
        RepeatOuter(labels, node, block, depth - 1);
        return labels;
    }

    private PivotRowLabel[] CaptionLabels(AxisNode node, int vf)
    {
        var labels = NewLabels();
        if (_layout.Form == PivotReportForm.Compact)
        {
            labels[0] = new PivotRowLabel(_values[vf].Caption, node.Level + 1);
            return labels;
        }
        labels[CaptionColumn] = new PivotRowLabel(_values[vf].Caption);
        RepeatOuter(labels, node, -1, node.Level);
        return labels;
    }

    private PivotRowLabel[] SubtotalLabels(AxisNode node, int block, int vf)
    {
        var labels = NewLabels();
        var depth = RowDepth(node, block);
        var label = Label(node, _rowMeta[node.Level]);
        if (_layout.Form == PivotReportForm.Compact)
        {
            labels[0] = new PivotRowLabel(vf < 0
                ? PivotWords.Fill(Word(PivotWords.ItemTotal), label)
                : PivotWords.Fill(Word(PivotWords.ItemValue), label, _values[vf].Caption), depth);
            return labels;
        }
        labels[depth] = new PivotRowLabel(PivotWords.Fill(Word(PivotWords.ItemTotal), label));
        if (vf >= 0)
            labels[CaptionColumn] = new PivotRowLabel(_values[vf].Caption);
        RepeatOuter(labels, node, block, depth - 1);
        return labels;
    }

    private void RepeatOuter(PivotRowLabel[] labels, AxisNode node, int block, int upToDepth)
    {
        if (!_layout.RepeatItemLabels)
            return;
        for (var depth = 0; depth <= upToDepth; depth++)
            labels[depth] = OuterLabel(node, block, depth, toggles: false);
    }

    // The label at a depth above a place: its ancestor's, or its block's caption at Σ Values' depth.
    private PivotRowLabel OuterLabel(AxisNode node, int block, int depth, bool toggles)
    {
        if (block >= 0 && depth == _rowBlocksAt)
            return new PivotRowLabel(_values[block].Caption);
        var level = LevelAt(depth);
        var ancestor = AncestorAt(node, level);
        return ItemLabel(ancestor, level, 0, toggles ? ToggleOf(ancestor) : null);
    }

    // The Tabular form: no group rows — an outer Item's label stands on the first row of its
    // block, and its subtotal at the bottom (ADR-0060).
    private int EnterTabular(AxisNode node, int block, List<PivotReportRow> rows)
    {
        var depth = RowDepth(node, block);
        if (IsBlock(node, block, rows: true))
        {
            _pending[depth] = _cube.NodeOf(node, rows: true);
            return 0;
        }
        if (node.Item is null)
            return 0;
        var level = node.Level;
        _pending[depth] = node;
        var innermost = level == RowLevels - 1;
        var collapsed = !innermost && (_cube.IsBare(node, rows: true) || _rowCollapse[level].IsCollapsed(node.Item.Key));
        if (!innermost && !collapsed)
            return 0;
        var role = innermost ? PivotRowRole.Item : PivotRowRole.Group;
        if (_valuesOnRows && block < 0)
        {
            for (var vf = 0; vf < ValueCount; vf++)
            {
                var labels = TabularLabels(node, block, depth);
                labels[CaptionColumn] = new PivotRowLabel(_values[vf].Caption);
                rows.Add(NewRow(role, node, vf, carriesValues: true, labels));
            }
        }
        else
        {
            rows.Add(NewRow(role, node, block, carriesValues: true, TabularLabels(node, block, depth)));
        }
        return -1;
    }

    private void LeaveTabular(AxisNode node, int block, List<PivotReportRow> rows)
    {
        if (node.Item is null || IsBlock(node, block, rows: true))
            return;
        var level = node.Level;
        var depth = RowDepth(node, block);
        if (!_rowPlacements[level].Subtotals || ValueCount == 0)
            return;
        var total = PivotWords.Fill(Word(PivotWords.ItemTotal), Label(node, _rowMeta[level]));
        var splits = _valuesOnRows && block < 0;
        for (var vf = splits ? 0 : block; vf < (splits ? ValueCount : block + 1); vf++)
        {
            var labels = TabularLabels(node, block, depth - 1);
            labels[depth] = new PivotRowLabel(total);
            if (splits)
                labels[CaptionColumn] = new PivotRowLabel(_values[vf].Caption);
            rows.Add(NewRow(PivotRowRole.Subtotal, node, vf, carriesValues: true, labels));
        }
    }

    private PivotRowLabel[] TabularLabels(AxisNode node, int block, int upToDepth)
    {
        var labels = NewLabels();
        for (var depth = 0; depth <= upToDepth; depth++)
        {
            if (ReferenceEquals(_pending[depth], AncestorAt(node, LevelAt(depth))))
            {
                labels[depth] = OuterLabel(node, block, depth, toggles: true);
                _pending[depth] = null;
            }
            else if (_layout.RepeatItemLabels)
            {
                labels[depth] = OuterLabel(node, block, depth, toggles: false);
            }
        }
        return labels;
    }

    // ---- Order ---------------------------------------------------------------------------

    /// <summary>
    /// The children of <paramref name="node"/> in their order (ADR-0060), to be made a step at a
    /// time. By a Value Field's value at each Item's total across the other axis, as shown; blank
    /// and error values last, ties by label ascending — the Order Key does not touch a sort by
    /// value. Otherwise by label, under the field's declared order and Order Key.
    /// </summary>
    private ChildOrder Order(AxisNode node, bool rows)
    {
        var level = node.Level + 1;
        var placement = rows ? _rowPlacements[level] : _columnPlacements[level];
        var meta = rows ? _rowMeta[level] : _columnMeta[level];
        var children = _cube.ChildrenOf(node, rows).ToList();
        var descending = placement.Sort.Direction == PivotSortDirection.Descending;
        if (placement.Sort.ByValue is { } vf)
        {
            var other = rows ? _cube.ColumnRoot : _cube.RowRoot;
            var byLabel = new ItemOrder(meta, _labels, _culture, descending: false, byKey: false);
            var keys = new double?[children.Count];
            return new ChildOrder(children,
                i =>
                {
                    var child = children[i];
                    var value = rows ? _reader.OrderValue(child, other, vf) : _reader.OrderValue(other, child, vf);
                    keys[i] = value.IsEmpty || value.IsError ? null : value.Number;
                },
                (i, j) =>
                {
                    var x = keys[i];
                    var y = keys[j];
                    if (x is null || y is null)
                        return x is null && y is null ? byLabel.Compare(children[i].Item, children[j].Item) : x is null ? 1 : -1;
                    var compared = x.Value.CompareTo(y.Value);
                    if (descending)
                        compared = -compared;
                    return compared != 0 ? compared : byLabel.Compare(children[i].Item, children[j].Item);
                });
        }
        var order = new ItemOrder(meta, _labels, _culture, descending);
        return new ChildOrder(children, i => order.Prepare(children[i].Item!), (i, j) => order.Compare(children[i].Item, children[j].Item));
    }

    // A node's children in their order, made at once: what a Show Values As runs along (ADR-0780).
    private IReadOnlyList<AxisNode> OrderedAtOnce(AxisNode node, bool rows)
    {
        var order = Order(node, rows);
        var budget = int.MaxValue;
        while (!order.Step(ref budget))
            budget = int.MaxValue;
        return order.Result!;
    }

    /// <summary>
    /// A node's children ordered a step at a time: each child prepared — its Order Key, or its value
    /// — then a stable merge sort, bottom up, from runs sorted by insertion, every comparison and
    /// every move a unit of work. The order is a total one, so the result is the one any sort
    /// gives.
    /// </summary>
    private sealed class ChildOrder(List<AxisNode> children, Action<int> prepare, Comparison<int> compare)
    {
        private const int Run = 16;

        private readonly int _count = children.Count;
        private int[] _from = [.. Enumerable.Range(0, children.Count)];
        private int[] _to = new int[children.Count];
        private int _prepared;
        private int _runs;
        private int _width = Run;
        private bool _merging;
        private int _lo;
        private int _i;
        private int _j;
        private int _k;
        private int _mid;
        private int _hi;

        /// <summary>The children in their order, once <see cref="Step"/> has answered true.</summary>
        public List<AxisNode>? Result { get; private set; }

        /// <summary>Goes on ordering until it is done — true — or <paramref name="budget"/> units of
        /// work are spent — false; what is left of the budget is left in it.</summary>
        public bool Step(ref int budget)
        {
            while (_prepared < _count)
            {
                if (budget <= 0)
                    return false;
                prepare(_prepared++);
                budget -= 2;
            }
            while (_runs < _count)
            {
                if (budget <= 0)
                    return false;
                var end = Math.Min(_runs + Run, _count);
                budget -= InsertionSort(_runs, end);
                _runs = end;
            }
            while (_width < _count)
            {
                if (!_merging)
                {
                    if (_lo >= _count)
                    {
                        (_from, _to) = (_to, _from);
                        _width *= 2;
                        _lo = 0;
                        continue;
                    }
                    _mid = Math.Min(_lo + _width, _count);
                    _hi = Math.Min(_lo + (2 * _width), _count);
                    _i = _lo;
                    _j = _mid;
                    _k = _lo;
                    _merging = true;
                }
                while (_k < _hi)
                {
                    if (budget <= 0)
                        return false;
                    // The left run's first on a tie: the merge keeps the order runs were in.
                    _to[_k++] = _i < _mid && (_j >= _hi || compare(_from[_i], _from[_j]) <= 0) ? _from[_i++] : _from[_j++];
                    budget--;
                }
                _merging = false;
                _lo += 2 * _width;
            }
            var result = new List<AxisNode>(_count);
            foreach (var index in _from)
                result.Add(children[index]);
            Result = result;
            budget--;
            return true;
        }

        // Sorts [from, to) of the order in place, stably; answers the comparisons made.
        private int InsertionSort(int from, int to)
        {
            var comparisons = 1;
            for (var n = from + 1; n < to; n++)
            {
                var index = _from[n];
                var at = n;
                while (at > from)
                {
                    comparisons++;
                    if (compare(_from[at - 1], index) <= 0)
                        break;
                    _from[at] = _from[at - 1];
                    at--;
                }
                _from[at] = index;
            }
            return comparisons;
        }
    }
}

/// <summary>A field's collapse state, read per Item without searching the layout's list.</summary>
internal sealed class CollapseState(PivotFieldPlacement placement)
{
    private readonly HashSet<ItemKey> _toggled = placement.ToggledItems.Select(ItemKey.FromPublic).ToHashSet();

    public bool IsCollapsed(ItemKey item) => placement.Collapsed != _toggled.Contains(item);
}

/// <summary>
/// The Value Fields' captions (ADR-0060): a caption of its own, or
/// <c>&lt;Aggregation&gt; of &lt;field caption&gt;</c>; a default a second Value Field would
/// repeat takes a number, as Excel's <c>Sum of Amount2</c>.
/// </summary>
public static class ValueCaptions
{
    /// <summary>
    /// Each Value Field's caption, in order. Refuses by name a caption of a Value Field's own that
    /// another Value Field's caption, or a declared Pivot Field's caption, already is — Excel's
    /// "PivotTable field name already exists".
    /// </summary>
    public static IReadOnlyList<string> Resolve(
        IReadOnlyList<PivotValueField> values,
        IReadOnlyDictionary<string, PivotFieldInfo> fields,
        PivotOptions? options = null)
    {
        ArgumentNullException.ThrowIfNull(values);
        ArgumentNullException.ThrowIfNull(fields);
        var resolved = options ?? PivotOptions.Default;
        var captions = new string[values.Count];
        var taken = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var fieldCaptions = fields.Values.Select(f => f.Caption).ToHashSet(StringComparer.OrdinalIgnoreCase);

        // A caption of its own is fixed; a default takes whatever number keeps it unique.
        for (var i = 0; i < values.Count; i++)
        {
            if (values[i].Caption is not { } own)
                continue;
            if (own.Length == 0)
                throw new InvalidOperationException($"The Value Field of '{values[i].Field}' has an empty caption (ADR-0060).");
            if (!taken.Add(own))
                throw new InvalidOperationException($"Two Value Fields are captioned '{own}' (ADR-0060).");
            if (fieldCaptions.Contains(own))
                throw new InvalidOperationException($"The Value Field of '{values[i].Field}' is captioned '{own}', which is a Pivot Field's caption (ADR-0060).");
            captions[i] = own;
        }
        for (var i = 0; i < values.Count; i++)
        {
            if (captions[i] is not null)
                continue;
            var fieldCaption = fields.TryGetValue(values[i].Field, out var info) ? info.Caption : values[i].Field;
            var basis = values[i].CustomAggregation is not { } custom ? PivotWords.Fill(resolved.Word(PivotWords.CaptionOf(values[i].Aggregation)), fieldCaption)
                : custom.Expression.ReadsOwnField ? PivotWords.Fill(resolved.Word("caption-custom"), fieldCaption, custom.Name) : custom.Name;
            var caption = basis;
            for (var n = 2; taken.Contains(caption) || fieldCaptions.Contains(caption); n++)
                caption = basis + n.ToString(CultureInfo.InvariantCulture);
            taken.Add(caption);
            captions[i] = caption;
        }
        return captions;
    }
}
