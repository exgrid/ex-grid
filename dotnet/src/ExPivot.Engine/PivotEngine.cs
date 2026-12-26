using System.Globalization;
using ExGrid.Data;

namespace ExPivot.Engine;

/// <summary>
/// The pivot engine (ADR-0060/0066). A Pivot Source answers a question with the Leaf Aggregates;
/// the engine builds from them the row and column trees and every total, and lays them out into a
/// Pivot Report. Pure, with no UI: a server computes the same report the screen shows, through
/// <see cref="PivotReportSource.From"/>, and a server-side answer is held to the bundled source's.
///
/// <para>What a Consumer calls here is <see cref="ItemsOf(PivotItemPage, PivotLayout, PivotField, PivotOptions?)"/>,
/// which orders and labels a page of a field's Items as Filter… lists them. A report is computed
/// through <see cref="PivotReportSource"/>, whose Windows carry its rows as
/// <see cref="PivotDisplayRow"/>s (ADR-0151, ADR-0201).</para>
/// </summary>
public static class PivotEngine
{
    /// <summary>Aggregates and lays out in one step — <see cref="Aggregate"/> then
    /// <see cref="Report"/>.</summary>
    internal static PivotReport Compute<TRecord>(
        IReadOnlyList<TRecord> records,
        IReadOnlyList<PivotField<TRecord>> fields,
        PivotLayout layout,
        PivotOptions? options = null)
    {
        ArgumentNullException.ThrowIfNull(layout);
        var filtered = PivotEffectiveLayout.Filtered(layout);
        if (filtered.Length == 0 && !PivotValueFilters.Any(layout))
            return Report(Aggregate(records, fields, layout), layout, options);
        var meta = FieldMeta.Of(fields);
        Validate(layout, meta);
        var source = new RecordPivotSource<TRecord>(records, fields, PivotSlicing.Default);
        var effective = Judged(layout, meta, options ?? PivotOptions.Default, field => source.AllItems(field, layout.Groups), asked => Aggregate(records, fields, asked));
        return Report(Aggregate(records, fields, effective), effective, options);
    }

    // A layout with filters as its effective layout (ADR-0641): the Items that fail each Label or Date Filter, judged
    // over all the data under the options' culture and day, are its Hidden Items; then each Value Filter's, outermost
    // first, from a cube of its own over what the filters before it left.
    private static PivotLayout Judged(PivotLayout layout, IReadOnlyDictionary<string, FieldMeta> meta, PivotOptions options,
        Func<string, FieldItems> itemsOf, Func<PivotLayout, PivotCube> cubeOf)
    {
        var today = PivotDateFilters.TodayOf(options);
        var hidden = PivotEffectiveLayout.Filtered(layout).ToDictionary(p => p.Field,
            p =>
            {
                var (keys, wholeNumbers, refusal) = itemsOf(p.Field);
                if (refusal is not null)
                    throw new InvalidOperationException(refusal.Message);
                var ofField = FieldMeta.Under(meta, layout.Groups, _ => wholeNumbers)[p.Field];
                IReadOnlyList<PivotItemKey> items = keys.Select(key => key.ToPublic()).ToArray();
                // The Items with no data are judged with the rest: a filter that leaves out Q3 leaves it out
                // with or without records.
                if (p.ShowItemsWithNoData)
                    items = PivotNoDataItems.Every(ofField, items, PivotQuery.DefaultMaxLeaves) ?? throw TooManyItems();
                return (IReadOnlyList<PivotItemKey>)PivotEffectiveLayout.Failing(p, items, ofField, options, today);
            },
            StringComparer.Ordinal);
        var effective = PivotEffectiveLayout.Of(layout, hidden);
        foreach (var step in PivotValueFilters.Steps(effective))
        {
            var question = PivotValueFilters.Question(effective, step, PivotQuery.DefaultMaxLeaves);
            effective = PivotValueFilters.WithJudged(effective, step, PivotValueFilters.Failing(effective, step, cubeOf(question.Layout)));
        }
        return effective;
    }

    /// <summary>
    /// The rows of <paramref name="data"/> a pivot under <paramref name="layout"/> shows, by their positions in
    /// <see cref="Snapshot.Rows"/>, ascending (ADR-0884): those no Hidden Item leaves out and every Label, Date and Value
    /// Filter lets through, as a report over the Snapshot judges them. Every row where the layout hides nothing. What a
    /// host narrows another view of the same data by, or a server answers a dashboard's question with.
    /// </summary>
    /// <param name="data">The Snapshot, a field per column.</param>
    /// <param name="layout">The layout.</param>
    /// <param name="options">The culture labels are judged in and the day periods are told from; <see cref="PivotOptions.Default"/>
    /// when left out.</param>
    /// <exception cref="InvalidOperationException">The Snapshot does not hold a field the layout names, or a filter does not
    /// fit its field.</exception>
    public static IReadOnlyList<int> RowsShown(Snapshot data, PivotLayout layout, PivotOptions? options = null)
    {
        ArgumentNullException.ThrowIfNull(data);
        ArgumentNullException.ThrowIfNull(layout);
        var (fields, bindings) = FieldBinding.Of(data, null);
        var meta = FieldMeta.Of(fields);
        Validate(layout, meta);
        FieldItems ItemsOf(string field)
        {
            var pass = new ItemsPass(data, FieldBinding.Under(bindings, layout.Groups.Named(field) is { } group ? [group] : [])[field], null);
            return pass.Step(0, pass.RowCount) ? new(pass.Keys(), pass.WholeNumbers, null) : new([], false, pass.Refusal);
        }
        PivotCube CubeOf(PivotLayout asked)
        {
            var query = PivotQuery.For(asked, int.MaxValue);
            var pass = new AggregationPass(data, bindings, query, keepRows: false, null);
            pass.Step(0, pass.RowCount);
            pass.Complete();
            var answer = pass.Answer("");
            if (answer.IsRefused)
                throw new InvalidOperationException(answer.Refusal!.Message);
            return PivotCube.Build(query, answer, meta);
        }
        var shown = PivotQuery.For(Judged(layout, meta, options ?? PivotOptions.Default, ItemsOf, CubeOf));
        var (hidden, paths) = PivotValueFilters.DetailsHiding(shown);
        var rows = new DetailsPass(data, bindings, new PivotDetailsQuery("", hiddenItems: hidden) { HiddenPaths = paths, Groups = shown.Groups }, null);
        rows.Step(0, rows.RowCount);
        return [.. rows.Matches.Select(match => match.Position)];
    }

    /// <summary>
    /// The cube of <paramref name="layout"/> over records in memory, on the calling thread: the
    /// bundled source answers the layout's question (<see cref="PivotQuery.For"/>), with no cap
    /// on leaves, and <see cref="Cube"/> builds the trees and the totals from its leaves. Refuses by
    /// name a layout that names an undeclared field, stands a field in two of Filters, Rows and
    /// Columns, or orders by a Value Field it does not have; and a field list that declares a name
    /// twice.
    /// </summary>
    internal static PivotCube Aggregate<TRecord>(
        IReadOnlyList<TRecord> records,
        IReadOnlyList<PivotField<TRecord>> fields,
        PivotLayout layout)
    {
        ArgumentNullException.ThrowIfNull(records);
        ArgumentNullException.ThrowIfNull(fields);
        ArgumentNullException.ThrowIfNull(layout);
        var source = new RecordPivotSource<TRecord>(records, fields, PivotSlicing.Default);
        var meta = FieldMeta.Of(fields);
        Validate(layout, meta);
        var query = PivotQuery.For(layout, int.MaxValue);
        var answer = source.Aggregate(query);
        if (answer.IsRefused)
            throw new InvalidOperationException(answer.Refusal!.Message);
        return PivotCube.Build(query, answer, meta, records, fields, source.AllItems);
    }

    /// <summary>
    /// The cube of a Pivot Source's answer (ADR-0066): the row and column trees its leaves form,
    /// and every subtotal and grand total merged from the leaves' parts — each total from its
    /// records, never from the totals below it (ADR-0060). Refuses by name an answer to another
    /// question than <paramref name="query"/>, a refusal, and a field neither declared in
    /// <paramref name="fields"/> nor named by the question.
    /// </summary>
    /// <param name="query">The question the answer was given to.</param>
    /// <param name="answer">The source's answer.</param>
    /// <param name="fields">The source's fields: how Items are labelled and ordered.</param>
    internal static PivotCube Cube(PivotQuery query, PivotAnswer answer, IReadOnlyList<PivotField> fields)
    {
        ArgumentNullException.ThrowIfNull(query);
        ArgumentNullException.ThrowIfNull(answer);
        ArgumentNullException.ThrowIfNull(fields);
        return PivotCube.Build(query, answer, FieldMeta.Of(fields));
    }

    /// <summary>
    /// <see cref="Cube"/> in slices (ADR-0066, PV-40): the same cube, made a piece at a time, the
    /// thread yielded whenever a slice of <see cref="PivotSlicing.Budget"/> is spent — so a browser
    /// keeps painting while the cube of a large answer is made. Cancelled, it throws at the next
    /// yield. A small answer is made without reading the clock, and the task is complete when it
    /// returns.
    /// </summary>
    /// <param name="query">The question the answer was given to.</param>
    /// <param name="answer">The source's answer.</param>
    /// <param name="fields">The source's fields: how Items are labelled and ordered.</param>
    /// <param name="slicing">How the work shares the thread; <see cref="PivotSlicing.Default"/> when left out.</param>
    /// <param name="cancellationToken">Stops the work at the next yield.</param>
    internal static ValueTask<PivotCube> CubeAsync(
        PivotQuery query,
        PivotAnswer answer,
        IReadOnlyList<PivotField> fields,
        PivotSlicing? slicing = null,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(query);
        ArgumentNullException.ThrowIfNull(answer);
        ArgumentNullException.ThrowIfNull(fields);
        var meta = FieldMeta.Of(fields);
        return PivotCube.BuildAsync(query, answer, meta, Slicer.Of(slicing ?? PivotSlicing.Default, cancellationToken));
    }

    /// <summary>
    /// Lays a cube out under <paramref name="layout"/> (ADR-0060): the rows, the label columns,
    /// the value columns and their Header Group spans. Cheap — nothing is asked of the source —
    /// and what a collapse, a sort, a form or a Value Field's Aggregation changing costs. Refuses a
    /// layout the cube does not hold (<see cref="PivotCube.Holds"/>).
    /// </summary>
    internal static PivotReport Report(PivotCube cube, PivotLayout layout, PivotOptions? options = null)
        => Builder(cube, layout, options, Slicer.Run(LaidOutAsync(cube, layout, Slicer.Unsliced))).Build();

    // The cube a layout is laid out from: with every Item of each field that shows those with no data
    // (ADR-0885), which a cube made from records reads from them.
    private static async ValueTask<PivotCube> LaidOutAsync(PivotCube cube, PivotLayout layout, Slicer slicer)
    {
        ArgumentNullException.ThrowIfNull(cube);
        ArgumentNullException.ThrowIfNull(layout);
        var held = cube.Unfilled ?? cube;
        var shown = PivotNoDataItems.Placements(layout);
        if (shown.Length == 0)
            return held;
        // What the layout itself is refused for is said first.
        Check(held, layout);
        if (held.AllItems is not { } allItems)
        {
            throw new InvalidOperationException(
                "The layout shows Items with no data, and this cube was built from a Pivot Source's answer, which carries only " +
                "the Items its leaves have; a report source (PivotReportSource) asks for the others (ADR-0885).");
        }
        var items = shown.ToDictionary(p => p.Field, p =>
        {
            var (keys, wholeNumbers, refusal) = allItems(p.Field, layout.Groups);
            if (refusal is not null)
                throw new InvalidOperationException(refusal.Message);
            return PivotNoDataItems.Every(FieldMeta.Under(held.Meta, layout.Groups, _ => wholeNumbers)[p.Field],
                keys.Select(key => key.ToPublic()).ToArray(), PivotQuery.DefaultMaxLeaves) ?? throw TooManyItems();
        }, StringComparer.Ordinal);
        return await PivotNoDataItems.FillAsync(held, layout, items, PivotQuery.DefaultMaxLeaves, slicer).ConfigureAwait(false) ?? throw TooManyItems();
    }

    private static InvalidOperationException TooManyItems() => new(PivotSourceRefusal.TooManyLeaves(PivotQuery.DefaultMaxLeaves).Message);

    /// <summary>The builder that lays <paramref name="cube"/> out under <paramref name="layout"/>,
    /// once the layout is checked: what <see cref="Report"/> refuses, it refuses.</summary>
    /// <param name="cube">The cube, which must hold the layout.</param>
    /// <param name="layout">The layout.</param>
    /// <param name="options">The culture and the words.</param>
    /// <param name="laidOut">The cube with the Items with no data the layout shows (ADR-0885), or null for
    /// <paramref name="cube"/> without any.</param>
    internal static ReportBuilder Builder(PivotCube cube, PivotLayout layout, PivotOptions? options, PivotCube? laidOut = null)
    {
        ArgumentNullException.ThrowIfNull(cube);
        ArgumentNullException.ThrowIfNull(layout);
        Check(cube, layout);
        return new ReportBuilder(laidOut ?? cube.Unfilled ?? cube, layout, options ?? PivotOptions.Default);
    }

    private static void Check(PivotCube cube, PivotLayout layout)
    {
        Validate(layout, cube.Meta);
        if (!cube.Holds(layout))
        {
            throw new InvalidOperationException(
                "The cube was aggregated under other placed fields, Hidden Items or Value Fields than this layout " +
                "has, or without the parts one of its Aggregations reads; ask again (PivotEngine.Aggregate, or the " +
                "source with PivotQuery.For) before laying it out (ADR-0060/0066).");
        }
    }

    /// <summary>
    /// <see cref="Report"/> in slices (ADR-0066, PV-40): the same report, laid out a piece at a
    /// time — the value columns and their spans, then the rows, each axis walked in its Items'
    /// order — the thread yielded whenever a slice of <see cref="PivotSlicing.Budget"/> is spent, so
    /// a layout that grows long never holds a browser. Cancelled, it throws at the next yield. A
    /// small report is laid out without reading the clock, and the task is complete when it
    /// returns. Refuses, at once, what <see cref="Report"/> refuses.
    /// </summary>
    /// <param name="cube">The cube to lay out.</param>
    /// <param name="layout">The layout, which the cube must hold.</param>
    /// <param name="options">The culture and the words; <see cref="PivotOptions.Default"/> when left out.</param>
    /// <param name="slicing">How the work shares the thread; <see cref="PivotSlicing.Default"/> when left out.</param>
    /// <param name="cancellationToken">Stops the work at the next yield.</param>
    internal static async ValueTask<PivotReport> ReportAsync(
        PivotCube cube,
        PivotLayout layout,
        PivotOptions? options = null,
        PivotSlicing? slicing = null,
        CancellationToken cancellationToken = default)
    {
        var slicer = Slicer.Of(slicing ?? PivotSlicing.Default, cancellationToken);
        var builder = Builder(cube, layout, options, await LaidOutAsync(cube, layout, slicer).ConfigureAwait(false));
        return await builder.BuildAsync(slicer).ConfigureAwait(false);
    }

    /// <summary>Whether <paramref name="cube"/> was aggregated from exactly these records and
    /// field declarations and holds <paramref name="layout"/>, so that a new report needs no pass
    /// over the records. The records and the fields are compared by instance: a new list is a
    /// refresh (ADR-0059).</summary>
    internal static bool CanReuse<TRecord>(
        PivotCube? cube, IReadOnlyList<TRecord> records, IReadOnlyList<PivotField<TRecord>> fields, PivotLayout layout)
        => cube is not null && ReferenceEquals(cube.RecordsIdentity, records)
            && ReferenceEquals(cube.FieldsIdentity, fields) && cube.Holds(layout);

    /// <summary>
    /// Every Item of a placed field over all the records, in the field's order — what Filter…
    /// lists (ADR-0061) — each with its label and whether it is hidden now. For a cube built by
    /// <see cref="Aggregate{TRecord}"/>; a cube built from a source's answer asks the source
    /// (<see cref="PivotSource.ItemsAsync"/>) and lays the page out with
    /// <see cref="ItemsOf(PivotItemPage, PivotLayout, PivotField, PivotOptions?)"/>.
    /// </summary>
    internal static IReadOnlyList<PivotItemInfo> ItemsOf(
        PivotCube cube, PivotLayout layout, string field, PivotOptions? options = null)
    {
        ArgumentNullException.ThrowIfNull(cube);
        ArgumentNullException.ThrowIfNull(layout);
        ArgumentNullException.ThrowIfNull(field);
        // The layout's placement, not the question's: a field in Filters that hides nothing is
        // placed, and is not in the question (ADR-0066, refined).
        if (layout.PlacementOf(field) is null && !cube.Query.Places(field))
            throw new ArgumentException($"'{field}' stands in none of Filters, Rows and Columns of the layout.", nameof(field));
        if (cube.AllItems is not { } allItems)
        {
            throw new InvalidOperationException(
                "This cube was built from a Pivot Source's answer, which carries only the Items its leaves have; ask the " +
                "source for the field's Items (PivotSource.ItemsAsync) under the cube's Source Version (ADR-0066).");
        }
        var (keys, wholeNumbers, refusal) = allItems(field, layout.Groups);
        if (refusal is not null)
            throw new InvalidOperationException(refusal.Message);
        return ItemInfos(keys.Select(key => ItemRef.Of(key)), FieldMeta.Under(cube.Meta, layout.Groups, _ => wholeNumbers)[field], layout, field, options);
    }

    /// <summary>
    /// A page of a field's Items (<see cref="PivotSource.ItemsAsync"/>) as Filter… and the report
    /// filter band list them (ADR-0061): in the field's order under <paramref name="layout"/> —
    /// its declared Items first, then by kind and label under the report's culture, descending when
    /// the field is — each with its label and whether the layout hides it now. A field the layout groups is
    /// given as the source has it, or as <see cref="PivotLayout.FieldsOf"/> lists it (ADR-0783).
    /// </summary>
    public static IReadOnlyList<PivotItemInfo> ItemsOf(
        PivotItemPage page, PivotLayout layout, PivotField field, PivotOptions? options = null)
    {
        ArgumentNullException.ThrowIfNull(page);
        ArgumentNullException.ThrowIfNull(layout);
        ArgumentNullException.ThrowIfNull(field);
        var grouped = field.Group is null && layout.Groups.Named(field.Name) is { } group ? field.In(group) : field;
        return ItemInfos(page.Items.Select(ItemRef.Of), new FieldMeta(grouped, page.WholeNumbers), layout, field.Name, options);
    }

    private static IReadOnlyList<PivotItemInfo> ItemInfos(
        IEnumerable<ItemRef> items, FieldMeta meta, PivotLayout layout, string field, PivotOptions? options)
    {
        var placement = layout.PlacementOf(field) is { } at ? layout.PlacementsIn(at.Area)[at.Index] : new PivotFieldPlacement(field);
        var resolved = options ?? PivotOptions.Default;
        var labels = new ItemLabels(resolved);
        var hidden = placement.HiddenItems.Select(ItemKey.FromPublic).ToHashSet();
        var order = new ItemOrder(meta, labels, resolved.Culture,
            placement.Sort.Direction == PivotSortDirection.Descending && placement.Sort.ByValue is null);
        var listed = items.ToArray();
        order.Prepare(listed);
        return listed
            .OrderBy(item => item, order)
            .Select(item => new PivotItemInfo(item.PublicKey, labels.Of(item, meta), hidden.Contains(item.Key)))
            .ToArray();
    }

    /// <summary>
    /// The Source Records behind one cell of a report — Show Details (ADR-0063) — in their order
    /// in the snapshot: those no Hidden Item leaves out, carrying the row's Items and the
    /// column's. A label cell is <paramref name="valueColumn"/> −1, and is every record of its
    /// row. A row that stands for no records — a Value Field's row — is its Item's. The question is
    /// <see cref="PivotReport.DetailsQuery"/>'s, answered by the bundled source over
    /// <paramref name="records"/>.
    /// </summary>
    internal static IReadOnlyList<TRecord> RecordsBehind<TRecord>(
        IReadOnlyList<TRecord> records,
        IReadOnlyList<PivotField<TRecord>> fields,
        PivotReport report,
        PivotReportRow row,
        int valueColumn)
    {
        ArgumentNullException.ThrowIfNull(records);
        ArgumentNullException.ThrowIfNull(fields);
        ArgumentNullException.ThrowIfNull(report);
        ArgumentNullException.ThrowIfNull(row);
        var query = report.DetailsQuery(row, valueColumn);
        return new RecordPivotSource<TRecord>(records, fields, PivotSlicing.Default).RecordsBehind(query);
    }

    // Whether a placed field's Items are dates: a field of dates, not a part of one, and in no groups.
    private static bool HoldsDates(PivotLayout layout, IReadOnlyDictionary<string, FieldMeta> declared, string field)
        => layout.Groups.Named(field) is null && declared.TryGetValue(field, out var meta) && meta.Field is { Type: PivotFieldType.Date, DatePart: null };

    // The calculated fields of a layout (ADR-0914): each named as no field is, and reading fields that are declared, no
    // ring among them.
    private static void ValidateCalculated(PivotLayout layout, IReadOnlyDictionary<string, FieldMeta> declared)
    {
        if (layout.CalculatedFields.Count == 0)
            return;
        var taken = declared.Keys.Concat(declared.Values.Select(meta => meta.Info.Caption)).Concat(layout.Groups.Select(group => group.Name))
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var name in layout.CalculatedFields.Select(field => field.Name))
        {
            if (taken.Contains(name))
                throw new InvalidOperationException($"The calculated field '{name}' has the name of a Pivot Field, its caption or its group (ADR-0914).");
            if (PivotCalculatedFields.Problem(layout.CalculatedFields, name) is { } problem)
                throw new InvalidOperationException(problem);
            if (PivotCalculatedFields.Reads(layout.CalculatedFields, name).FirstOrDefault(field => !declared.ContainsKey(field)) is { } unknown)
                throw new InvalidOperationException($"The calculated field '{name}' reads '{unknown}', and no Pivot Field of that name is declared (ADR-0914).");
        }
    }

    private static void Validate(PivotLayout layout, IReadOnlyDictionary<string, FieldMeta> declared)
    {
        foreach (var group in layout.Groups)
        {
            if (!declared.ContainsKey(group.Field))
                throw new InvalidOperationException($"The layout groups '{group.Field}', and no Pivot Field of that name is declared (ADR-0783).");
            if (group.Name != group.Field && declared.ContainsKey(group.Name))
                throw new InvalidOperationException($"The layout groups '{group.Field}' as '{group.Name}', which is the name of a Pivot Field; a group takes the name of its own field, or one no field has (ADR-0783).");
        }
        ValidateCalculated(layout, declared);
        bool Placeable(string field) => declared.ContainsKey(field) || layout.Groups.Named(field) is not null;
        var standing = new HashSet<string>(StringComparer.Ordinal);
        foreach (var (area, placements) in new[]
                 {
                     (PivotArea.Filters, layout.Filters), (PivotArea.Columns, layout.Columns), (PivotArea.Rows, layout.Rows),
                 })
        {
            foreach (var placement in placements)
            {
                ArgumentNullException.ThrowIfNull(placement, nameof(layout));
                if (!Placeable(placement.Field) && layout.CalculatedFields.Named(placement.Field) is not null)
                    throw new InvalidOperationException($"The layout places the calculated field '{placement.Field}' in {area}; one stands in Values only (ADR-0914).");
                if (!Placeable(placement.Field))
                    throw new InvalidOperationException($"The layout places '{placement.Field}' in {area}, and no Pivot Field of that name is declared (ADR-0060).");
                if (!standing.Add(placement.Field))
                    throw new InvalidOperationException($"The layout places '{placement.Field}' twice among Filters, Rows and Columns; a field stands in one of them at most (ADR-0061).");
                if (placement.Sort.ByValue is { } byValue && (byValue < 0 || byValue >= layout.Values.Count))
                    throw new InvalidOperationException($"'{placement.Field}' is ordered by Value Field {byValue}, and the layout has {layout.Values.Count} (ADR-0060).");
                if (!Enum.IsDefined(placement.Sort.Direction))
                    throw new InvalidOperationException($"'{placement.Field}' has an unknown sort direction ({placement.Sort.Direction}).");
                if (placement.LabelFilter is not null)
                {
                    if (area == PivotArea.Filters)
                        throw new InvalidOperationException($"'{placement.Field}' stands in Filters with a Label Filter; only a row or column field carries one (ADR-0641).");
                }
                if (!layout.MultipleFilters && placement.FiltersCarried > 1)
                    throw new InvalidOperationException($"'{placement.Field}' carries several filters, and the layout lets a field carry one at a time: say multipleFilters, or keep one (ADR-0641, ADR-0882).");
                if (placement.DateFilter is not null && !HoldsDates(layout, declared, placement.Field))
                    throw new InvalidOperationException($"'{placement.Field}' carries a Date Filter, and its Items are not dates: a field of dates carries one, and not in groups (ADR-0882).");
                if (placement.IsTimeline && !HoldsDates(layout, declared, placement.Field))
                    throw new InvalidOperationException($"'{placement.Field}' carries a timeline, and its Items are not dates: a field of dates carries one, and not in groups (ADR-0883).");
                if (placement.ValueFilter is { } valueFilter)
                {
                    if (area == PivotArea.Filters)
                        throw new InvalidOperationException($"'{placement.Field}' stands in Filters with a Value Filter; only a row or column field carries one (ADR-0641).");
                    if (valueFilter.Value >= layout.Values.Count)
                        throw new InvalidOperationException($"'{placement.Field}' is filtered by Value Field {valueFilter.Value}, and the layout has {layout.Values.Count} (ADR-0641).");
                }
            }
        }
        foreach (var value in layout.Values)
        {
            ArgumentNullException.ThrowIfNull(value, nameof(layout));
            if (!declared.ContainsKey(value.Field) && layout.Groups.Named(value.Field) is not null)
                throw new InvalidOperationException($"The layout places '{value.Field}' in Values, and it is a group of a field; a Value Field summarises a field of the source (ADR-0783).");
            var calculated = layout.CalculatedFields.Named(value.Field) is not null;
            if (calculated && (value.Aggregation != PivotAggregation.Sum || value.CustomAggregation is not null))
                throw new InvalidOperationException($"The Value Field of the calculated field '{value.Field}' is summarised by {value.CustomAggregation?.Name ?? PivotLayoutJson.Name(value.Aggregation)}; a calculated field is summarised by sum alone (ADR-0914).");
            if (!calculated && !declared.ContainsKey(value.Field))
                throw new InvalidOperationException($"The layout places '{value.Field}' in Values, and no Pivot Field of that name is declared (ADR-0060).");
            if (!Enum.IsDefined(value.Aggregation))
                throw new InvalidOperationException($"The Value Field of '{value.Field}' has an unknown Aggregation ({value.Aggregation}).");
            if (value.CustomAggregation is { } custom && custom.Expression.Reads(value.Field).FirstOrDefault(read => !declared.ContainsKey(read.Field)).Field is { } unknown)
                throw new InvalidOperationException($"The Custom Aggregation '{custom.Name}' of '{value.Field}' reads '{unknown}', and no Pivot Field of that name is declared (ADR-0888).");
            if (!Enum.IsDefined(value.ShowValuesAs))
                throw new InvalidOperationException($"The Value Field of '{value.Field}' has an unknown Show Values As ({value.ShowValuesAs}).");
            if (value.BaseProblem is { } wrongBase)
                throw new InvalidOperationException(wrongBase);
            if (value.TakenBaseField is { } baseField && !Placeable(baseField))
                throw new InvalidOperationException($"The Value Field of '{value.Field}' names the Base Field '{baseField}', and no Pivot Field of that name is declared (ADR-0060).");
            if (value.NumberFormat is { } format && PivotNumberFormat.Check(format) is { } problem)
                throw new InvalidOperationException($"The Value Field of '{value.Field}' has the number format '{format}', which {problem} (ADR-0060).");
        }
        if (!Enum.IsDefined(layout.ValuesAxis))
            throw new InvalidOperationException($"Unknown ValuesAxis ({layout.ValuesAxis}).");
        if (layout.ValuesPosition is < 0)
            throw new InvalidOperationException($"Σ Values stands after a whole number of fields from 0, not {layout.ValuesPosition} (ADR-0782).");
        if (!Enum.IsDefined(layout.Form))
            throw new InvalidOperationException($"Unknown report form ({layout.Form}).");
    }
}

/// <summary>What a report is laid out in: the culture its labels and values are written in and
/// its text is ordered by, and the Consumer's words (ADR-0060).</summary>
public sealed record PivotOptions
{
    /// <summary>The invariant culture's report, in English.</summary>
    public static PivotOptions Default { get; } = new();

    /// <summary>The culture labels and values are formatted in, and text Items ordered by. A Held Culture
    /// is read by its name, from the family's Culture Table and not from the machine
    /// (<see cref="ExGrid.Data.HeldCultures.Of"/>, ADR-0510), so the culture read back is that one.</summary>
    public CultureInfo Culture { get; init => field = ExGrid.Data.HeldCultures.Of(value); } = CultureInfo.InvariantCulture;

    /// <summary>The Consumer's word for an id of <see cref="PivotWords"/>, or null to keep the
    /// English.</summary>
    public Func<string, string?>? Label { get; init; }

    /// <summary>The day a Date Filter's periods are told from (ADR-0882): last month is the month
    /// before this day's. Null for the day on the machine's clock.</summary>
    public DateOnly? Today { get; init; }

    internal string Word(string id) => PivotWords.Resolve(id, Label);
}

/// <summary>One Item as Filter… lists it (ADR-0061).</summary>
/// <param name="Key">The Item's key, as a layout writes it.</param>
/// <param name="Label">What it is painted as.</param>
/// <param name="IsHidden">Whether the layout hides it now.</param>
public sealed record PivotItemInfo(PivotItemKey Key, string Label, bool IsHidden);
