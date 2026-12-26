using System.Globalization;
using ExGrid.Data.Xlsx;
using ExPivot.Engine;

namespace ExPivot.Xlsx;

/// <summary>
/// Writes a Pivot Report to an <c>.xlsx</c> file as a PivotTable of Excel's own over the records behind it (ADR-0889), for a
/// reader who will pivot them again: the report's cells on the first sheet, under a PivotTable that says how they were made,
/// and the records on the second, as an Excel Table the PivotTable reads. Excel computes the report again when it opens the
/// file, so what Excel would show another figure for is refused by name. <c>@ex-grid/pivot-xlsx</c>'s
/// <c>writePivotTableXlsx</c> writes the same file, held by the shared cases.
/// </summary>
public static class PivotTableXlsxWriter
{
    // The records' Table, which the PivotTable reads by name.
    private const string TableName = "PivotData";

    // The records asked for at a time.
    private const int RecordPage = 10_000;

    // The characters Excel tells a PivotTable's Items apart by.
    private const int MaxItemLength = 255;

    // Number formats every workbook has: a date, and a date with its time.
    private const int DateFormat = 14;
    private const int DateTimeFormat = 22;

    // The first day Excel's calendar and the real one agree on.
    private static readonly DateTime FirstDay = new(1900, 3, 1);

    /// <summary>
    /// Writes the report <paramref name="layout"/> makes of <paramref name="source"/>'s data to <paramref name="stream"/> as a
    /// PivotTable.
    /// </summary>
    /// <remarks>
    /// The PivotTable has the layout's fields in its areas, with their order, filters, collapsed and hidden Items, totals and
    /// Show Values As. The second sheet holds every record of the source, those the report filters out included. A date part
    /// and a field in groups are columns of labels.
    /// </remarks>
    /// <param name="source">The report source: <see cref="PivotReportSource.From"/> over a Pivot Source, or a server's that
    /// answers the records behind a cell.</param>
    /// <param name="layout">The Pivot Layout the report is made under.</param>
    /// <param name="stream">The stream the file is written to, left open.</param>
    /// <param name="options">The settings, the sheets' names and the cap on leaves.</param>
    /// <param name="cancellationToken">Cancels the write.</param>
    /// <exception cref="PivotXlsxException">A PivotTable would show another figure than the report (a Distinct Count, a Median,
    /// a Custom Aggregation, Items Excel would take for one, a date before its calendar), or
    /// <see cref="PivotReportXlsxWriter"/> would refuse the report; nothing was written.</exception>
    /// <exception cref="ArgumentException">A sheet's name is one Excel would not take; nothing was written.</exception>
    /// <exception cref="OperationCanceledException">The write was cancelled.</exception>
    public static async ValueTask<PivotTableXlsxResult> WriteAsync(PivotReportSource source, PivotLayout layout, Stream stream,
        PivotTableXlsxOptions? options = null, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(source);
        ArgumentNullException.ThrowIfNull(layout);
        ArgumentNullException.ThrowIfNull(stream);
        options ??= new PivotTableXlsxOptions();
        CheckLayout(layout, source.Fields);
        var (metadata, rows) = await ReportCells.AskAsync(source, layout, options.Settings, options.MaxLeaves, cancellationToken).ConfigureAwait(false);
        var sourceVersion = metadata.SourceVersion;
        var total = (await AskRecordsAsync(source, sourceVersion, 0, 1, cancellationToken).ConfigureAwait(false)).Total;
        if (total == 0)
            throw Refuse("The source holds no records, and a PivotTable is not made of none.");
        if (total >= XlsxCellReference.MaxRows)
        {
            throw new PivotXlsxException(PivotXlsxRefusal.TooManyRows, string.Create(CultureInfo.InvariantCulture,
                $"The source has {total} records, which with their header are more than a worksheet's {XlsxCellReference.MaxRows} rows."));
        }
        var recordCount = (int)total;

        layout = metadata.Layout;
        var several = layout.Values.Count > 1;
        var levels = layout.Columns.Count + (several && layout.ValuesAxis == PivotAxis.Columns ? 1 : 0);
        var cells = await ReportCells.PlanAsync(source, metadata, rows, CaptionsOf(source, metadata, levels), cancellationToken).ConfigureAwait(false);
        var made = await MakeAsync(source, metadata, cells.Styles, cancellationToken).ConfigureAwait(false);
        var data = made.Data;
        if (data.Count > XlsxCellReference.MaxColumns)
        {
            throw new PivotXlsxException(PivotXlsxRefusal.TooManyColumns, string.Create(CultureInfo.InvariantCulture,
                $"The source has {data.Count} fields, more than a worksheet's {XlsxCellReference.MaxColumns} columns."));
        }
        IReadOnlyList<int> ColumnsOf(IReadOnlyList<PivotFieldPlacement> placements) => [.. placements.Select(placement => made.Placed[placement.Field])];
        string Word(string id) => metadata.Settings.Words.TryGetValue(id, out var word) ? word : PivotWords.EnglishFor(id)!;
        var parts = new PivotTableParts
        {
            Layout = layout,
            Fields = made.Fields,
            Values = ValuesOf(source, metadata, made, cells.ValueFormats),
            Filters = ColumnsOf(layout.Filters),
            Rows = ColumnsOf(layout.Rows),
            Columns = ColumnsOf(layout.Columns),
            Source = TableName,
            Place = (cells.FilterRows, 0, cells.FirstRow + metadata.RowCount - 1, cells.LabelCount + metadata.ValueColumns.Count - 1),
            FirstHeaderRow = layout.Columns.Count == 0 && several && layout.ValuesAxis == PivotAxis.Columns ? 0 : 1,
            FirstDataRow = cells.FirstRow - cells.FilterRows,
            FirstDataColumn = cells.LabelCount,
            Words = (Word(PivotWords.Values), Word(PivotWords.RowLabels), Word(PivotWords.GrandTotal)),
        };

        var header = cells.Styles.Style(0, bold: true, 0);
        var writer = XlsxWriter.Create(stream, new XlsxWriteOptions { Styles = cells.Styles.Styles() });
        await using (writer.ConfigureAwait(false))
        {
            var sheet = writer.AddSheet(options.SheetName, new XlsxFrozenPanes(cells.FirstRow, cells.LabelCount), cells.Columns);
            sheet.AddPivotTable(new XlsxPivotTable(parts.TableDefinition(), parts.CacheDefinition()));
            await cells.WriteAsync(sheet, cancellationToken).ConfigureAwait(false);
            var columns = data.Select((column, index) => new XlsxColumn(index, index,
                Math.Min(ReportCells.MaxColumnWidth, Math.Max(12, TextWidth.Of(column.Caption) + 4)))).ToList();
            var records = writer.AddSheet(options.DataSheetName, new XlsxFrozenPanes(1, 0), columns);
            records.AddTable(new XlsxTable(TableName, 0, 0, [.. data.Select(column => column.Caption)], recordCount));
            for (var index = 0; index < data.Count; index++)
                records.Write(ReportCells.Shared(0, index, data[index].Caption, header));
            await WriteRecordsAsync(records, source, sourceVersion, data, recordCount, cancellationToken).ConfigureAwait(false);
            // The parts written last are written here, before anything is handed to the stream.
            await writer.CompleteAsync(cancellationToken).ConfigureAwait(false);
        }
        return new PivotTableXlsxResult(sourceVersion, metadata.RowCount, cells.ColumnCount, recordCount, cells.NotCarried, made.NotCarried.AsReadOnly());
    }

    private static PivotXlsxException Refuse(string message) => new(PivotXlsxRefusal.PivotTable, message);

    // ---- What Excel cannot show -----------------------------------------------------------------------

    private static void CheckLayout(PivotLayout layout, IReadOnlyList<PivotField> fields)
    {
        if (layout.Values.Count == 0 || layout.Rows.Count + layout.Columns.Count == 0)
            throw Refuse("A PivotTable is written for a report with a Value Field and a field in Rows or Columns.");
        foreach (var value in layout.Values)
        {
            if (layout.CalculatedFields.Any(calculated => calculated.Name == value.Field))
                throw Refuse($"{value.Field} is a calculated field, which is not written into a PivotTable yet.");
            // A layout that names no field of the source is the source's to refuse.
            if (fields.FirstOrDefault(candidate => candidate.Name == value.Field) is not { } field)
                continue;
            if (value.CustomAggregation is { } custom)
                throw Refuse($"{field.Caption} is summarised by {custom.Name}, an aggregation of the application's own, which a PivotTable does not have.");
            if (!PivotTableParts.Has(value.Aggregation))
            {
                throw Refuse($"{field.Caption} is summarised by {(value.Aggregation == PivotAggregation.Median ? "Median" : "Distinct Count")}, "
                    + "which a PivotTable over a worksheet's records does not have.");
            }
            if (field.DatePart is not null && value.Aggregation != PivotAggregation.Count)
                throw Refuse($"{field.Caption} is part of a date, which the file holds as its label, and a PivotTable only counts labels.");
        }
    }

    // A field's Items under the report, labelled and in its order, or the source's refusal.
    private static async ValueTask<IReadOnlyList<PivotItemInfo>> ItemsAsync(PivotReportSource source, PivotReportMetadata metadata, PivotField field,
        CancellationToken cancellationToken)
    {
        var listed = await source.ItemsAsync(new PivotReportItemsQuery(metadata.Version, field.Name, Max: XlsxCellReference.MaxRows), cancellationToken).ConfigureAwait(false);
        if (listed.Refusal is { } refusal)
            throw new PivotXlsxException(PivotXlsxRefusal.Source, refusal.Message, refusal);
        if (listed.Items.Count < listed.Total)
            throw Refuse(string.Create(CultureInfo.InvariantCulture, $"{field.Caption} has {listed.Total} Items, more than a PivotTable holds."));
        return listed.Items;
    }

    // The Items of a placed field as the cache holds them, refused where Excel would not tell two of them apart.
    private static List<PivotTableItem> TableItems(PivotField field, IReadOnlyList<PivotItemInfo> items, bool holdsLabels)
    {
        var seen = new HashSet<PivotItemKey>();
        var made = new List<PivotTableItem>(items.Count);
        foreach (var item in items)
        {
            var label = holdsLabels && item.Key.Kind is not (PivotItemKind.Blank or PivotItemKind.Error) ? item.Label : null;
            var text = label ?? (item.Key.Kind == PivotItemKind.Text ? item.Key.Value : null);
            if (text is { Length: > MaxItemLength })
            {
                throw Refuse(string.Create(CultureInfo.InvariantCulture,
                    $"{field.Caption} has an Item of {text.Length} characters, and a PivotTable tells Items apart by their first {MaxItemLength}."));
            }
            if (!seen.Add(label is null ? item.Key : PivotItemKey.Text(label)))
                throw Refuse($"{field.Caption} has two Items labelled '{item.Label}', which a PivotTable takes for one.");
            made.Add(new PivotTableItem(item.Key, label));
        }
        return made;
    }

    // ---- The records ----------------------------------------------------------------------------------

    // A column of the records' Table while it is made: the field it holds, in its groups where the layout places it in any;
    // the source's field it reads, by its place in the records; the label of each Item, where it holds labels; and the styles
    // of a day and of a date with a time.
    private sealed record DataColumn(PivotField Field, PivotFieldGroup? Group, int At, string Caption,
        IReadOnlyDictionary<PivotItemKey, string>? Labels, int DayStyle, int TimeStyle);

    // The Item a value of a labelled column belongs to. A source over records answers a date part's whole date, and one over a
    // Snapshot the part's number.
    private static PivotItemKey LabelledKey(object? value, DataColumn column)
    {
        var part = column.Group is null ? column.Field.DatePart : null;
        return PivotItemKey.For(value switch
        {
            DateTime date when part == PivotDatePart.Year => date.Year,
            DateTime date when part == PivotDatePart.Quarter => (date.Month + 2) / 3,
            DateTime date when part == PivotDatePart.Month => date.Month,
            _ => value,
        }, column.Group);
    }

    private static XlsxCell? DataCell(int row, int column, object? value, DataColumn data)
    {
        if (value is null)
            return null;
        if (data.Labels is { } labels)
        {
            var key = LabelledKey(value, data);
            return key.Kind switch
            {
                PivotItemKind.Blank => null,
                PivotItemKind.Error => new XlsxCell(row, column, XlsxCellType.Error, key.Value),
                _ => ReportCells.Shared(row, column, labels.TryGetValue(key, out var label) ? label
                    : throw new InvalidOperationException(string.Create(CultureInfo.InvariantCulture, $"Internal: the Item of '{data.Caption}' in row {row + 1} is missing.")), 0),
            };
        }
        switch (value)
        {
            case string text:
                return ReportCells.Shared(row, column, ReportCells.Text(text, string.Create(CultureInfo.InvariantCulture, $"The value of {data.Caption} in record {row}")), 0);
            case double number:
                return double.IsFinite(number)
                    ? new XlsxCell(row, column, XlsxCellType.Number, number.ToString("R", CultureInfo.InvariantCulture))
                    : new XlsxCell(row, column, XlsxCellType.Error, "#NUM!");
            case decimal number:
                return new XlsxCell(row, column, XlsxCellType.Number, number.ToString(CultureInfo.InvariantCulture));
            case bool flag:
                return new XlsxCell(row, column, XlsxCellType.Boolean, flag ? "1" : "0");
            case DateTime date when date < FirstDay:
                throw Refuse(string.Create(CultureInfo.InvariantCulture, $"The value of {data.Caption} in record {row} is a date before March 1900, which Excel's calendar does not hold."));
            case DateTime date:
                return new XlsxCell(row, column, XlsxCellType.Number, PivotTableParts.SerialOf(date), StyleIndex: date.TimeOfDay == TimeSpan.Zero ? data.DayStyle : data.TimeStyle);
            default:
                throw new InvalidOperationException($"Internal: a record carries a {value.GetType().Name}, which none of its values is.");
        }
    }

    // Every record of the version the report shows, a page at a time, those the report's filters leave out included.
    private static async ValueTask WriteRecordsAsync(XlsxSheetWriter sheet, PivotReportSource source, string sourceVersion, List<DataColumn> data, int total,
        CancellationToken cancellationToken)
    {
        var row = 0;
        while (row < total)
        {
            var records = (await AskRecordsAsync(source, sourceVersion, row, RecordPage, cancellationToken).ConfigureAwait(false)).Records;
            if (records.Count == 0)
            {
                throw new PivotXlsxException(PivotXlsxRefusal.Source, string.Create(CultureInfo.InvariantCulture,
                    $"The source answered {row} of its {total} records, and a file holds all of them or none."));
            }
            foreach (var record in records)
            {
                row++;
                for (var column = 0; column < data.Count; column++)
                {
                    if (DataCell(row, column, record.Values[data[column].At], data[column]) is { } cell)
                        sheet.Write(cell);
                }
                if (row % ReportCells.RowBatch == 0)
                {
                    cancellationToken.ThrowIfCancellationRequested();
                    await sheet.FlushAsync(cancellationToken).ConfigureAwait(false);
                }
            }
        }
    }

    private static async ValueTask<PivotDetailPage> AskRecordsAsync(PivotReportSource source, string sourceVersion, int start, int count, CancellationToken cancellationToken)
    {
        var page = await source.DetailsAsync(new PivotDetailsQuery(sourceVersion, start: start, count: count), cancellationToken).ConfigureAwait(false);
        cancellationToken.ThrowIfCancellationRequested();
        if (page.Refusal is { } refusal)
        {
            throw new PivotXlsxException(PivotXlsxRefusal.Source, refusal.Message,
                new PivotReportRefusal(PivotReportRefusalKind.SourceRefused, refusal.Message) { SourceRefusal = refusal });
        }
        return page;
    }

    // ---- The table ------------------------------------------------------------------------------------

    // The line Excel has above a PivotTable's column Items: the one Value Field's caption, and in the forms that show a field's
    // name, the outermost column field's.
    private static IReadOnlyList<IReadOnlyList<(int Column, string Text)>> CaptionsOf(PivotReportSource source, PivotReportMetadata metadata, int levels)
    {
        var layout = metadata.Layout;
        if (layout.Columns.Count == 0)
            return [];
        var line = new List<(int, string)>();
        if (metadata.ValueCaptions.Count == 1)
            line.Add((0, metadata.ValueCaptions[0]));
        if (layout.Form != PivotReportForm.Compact)
            line.Add((metadata.LabelColumns.Count, layout.FieldsOf(source.Fields).First(field => field.Name == layout.Columns[0].Field).Caption));
        // A header whose Items are all collapsed has fewer tiers than fields; Excel keeps a row for each.
        return [line, .. Enumerable.Repeat<IReadOnlyList<(int, string)>>([], levels - metadata.HeaderTierCount - 1)];
    }

    // The fields, their columns, what of them is not carried, and the column a layout's name stands for: its group's where it
    // is grouped.
    private sealed record Made(List<PivotTableField> Fields, List<DataColumn> Data, List<PivotTableXlsxNotCarried> NotCarried, Dictionary<string, int> Placed);

    private static async ValueTask<Made> MakeAsync(PivotReportSource source, PivotReportMetadata metadata, ReportCells.StylePlan styles, CancellationToken cancellationToken)
    {
        var layout = metadata.Layout;
        var made = new Made([], [], [], new(StringComparer.Ordinal));
        var captions = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var grouped = layout.FieldsOf(source.Fields).Where(field => field.Group is not null).ToList();
        var groupNames = grouped.Select(field => field.Name).ToHashSet(StringComparer.Ordinal);
        var inValues = layout.Values.Select(value => value.Field).ToHashSet(StringComparer.Ordinal);
        // The source's own fields first, then a column for each group the layout places.
        foreach (var field in source.Fields.Concat(grouped))
        {
            var group = field.Group;
            var area = group is not null || !groupNames.Contains(field.Name) ? AreaOf(layout, field.Name) : null;
            if (group is not null && area is null)
                continue;
            var own = group?.Field ?? field.Name;
            var at = Enumerable.Range(0, source.Fields.Count).First(index => source.Fields[index].Name == own);
            var holdsLabels = group is not null || field.DatePart is not null;
            var listed = area is not null || holdsLabels ? await ItemsAsync(source, metadata, field, cancellationToken).ConfigureAwait(false) : [];
            var items = TableItems(field, listed, holdsLabels);
            var formats = holdsLabels ? new ColumnFormats(0, 0, 0, Carried: true) : FormatsOf(field, styles, metadata.Culture.NumberFormat);
            var dates = listed.Any(item => item.Key.Kind == PivotItemKind.Date);
            var times = listed.Any(item => item.Key.Kind == PivotItemKind.Date && !item.Key.Value!.EndsWith("T00:00:00", StringComparison.Ordinal));
            var placement = area?.Placement;
            if (placement is not null)
            {
                made.Placed.Add(field.Name, made.Data.Count);
                if (placement.Slicer is not null)
                    made.NotCarried.Add(new(field.Name, PivotTableXlsxLoss.Slicer));
                if (!formats.Carried)
                    made.NotCarried.Add(new(field.Name, PivotTableXlsxLoss.Format));
                if (placement.ShowItemsWithNoData && holdsLabels)
                    made.NotCarried.Add(new(field.Name, PivotTableXlsxLoss.ItemsWithNoData));
                if (placement.DateFilter?.Value is not null && times && area!.Value.Area != PivotArea.Filters)
                    throw Refuse($"{field.Caption} holds dates with a time and is filtered by a day, which a PivotTable compares with the time.");
            }
            var caption = Unique(captions, ReportCells.Text(field.Caption, $"The caption of the field '{field.Name}'"));
            if (caption.Length > MaxItemLength)
                throw Refuse($"The caption of the field '{field.Name}' is longer than the {PivotXml.Text(MaxItemLength)} characters a Table's column has.");
            made.Data.Add(new DataColumn(field, group, at, caption, holdsLabels ? listed.ToDictionary(item => item.Key, item => item.Label) : null,
                styles.Style(formats.Day, bold: false, 0), styles.Style(formats.Time, bold: false, 0)));
            made.Fields.Add(new PivotTableField
            {
                Caption = caption,
                NumberFormatId = times ? formats.Time : dates || field.Type == PivotFieldType.Date ? formats.Day : formats.Number,
                Area = area?.Area,
                Placement = placement,
                Items = placement is null ? [] : items,
                Hidden = placement is null ? new HashSet<int>() : HiddenOf(field, placement, area!.Value.Area, metadata, items),
                Collapsed = placement is null ? new HashSet<int>() : Indexes(items, placement.IsCollapsed),
                Sorts = !holdsLabels && field.ItemOrder.Count == 0 && field.OrderKey is null && !metadata.Settings.OrderKeyPolicies.ContainsKey(field.Name),
                IsData = group is null && inValues.Contains(field.Name),
            });
        }
        return made;
    }

    private static (PivotArea Area, PivotFieldPlacement Placement)? AreaOf(PivotLayout layout, string name)
        => layout.PlacementOf(name) is var (area, index) ? (area, layout.PlacementsIn(area)[index]) : null;

    // A name no other has, in any case: with a number after it where another has it, as Excel numbers a second one.
    private static string Unique(HashSet<string> taken, string name)
    {
        for (var n = 1; ; n++)
        {
            var tried = n == 1 ? name : name + PivotXml.Text(n);
            if (taken.Add(tried))
                return tried;
        }
    }

    private static HashSet<int> Indexes(List<PivotTableItem> items, Func<PivotItemKey, bool> isOne)
        => [.. Enumerable.Range(0, items.Count).Where(index => isOne(items[index].Key))];

    // The Items hidden: the user's, and in Filters, where Excel has no Date Filter, those the report's judged out.
    private static HashSet<int> HiddenOf(PivotField field, PivotFieldPlacement placement, PivotArea area, PivotReportMetadata metadata, List<PivotTableItem> items)
    {
        var judged = area == PivotArea.Filters ? metadata.FilteredItems.Where(each => each.Field == field.Name).SelectMany(each => each.HiddenItems) : [];
        var keys = placement.HiddenItems.Concat(judged).ToHashSet();
        var hidden = Indexes(items, keys.Contains);
        return items.Count > 0 && hidden.Count == items.Count
            ? throw Refuse($"Every Item of {field.Caption} is hidden, and a PivotTable shows at least one.") : hidden;
    }

    // The number formats of a field's column: its days', its dates with a time's, and its numbers'; and whether they show what
    // the report does.
    private sealed record ColumnFormats(int Day, int Time, int Number, bool Carried);

    private static ColumnFormats FormatsOf(PivotField field, ReportCells.StylePlan styles, NumberFormatInfo numbers)
    {
        var code = (field.Format, field.Type) switch
        {
            ({ } format, PivotFieldType.Date) => ExcelFormatCode.OfDate(format),
            ({ } format, PivotFieldType.Number) => ExcelFormatCode.Of(format, numbers),
            _ => null,
        };
        int? id = code is null ? null : styles.NumberFormat(code);
        var carried = field.Format is null || id is not null;
        // A column holds what its records hold, whatever type its field declares.
        return field.Type == PivotFieldType.Number
            ? new(DateFormat, DateTimeFormat, id ?? 0, carried)
            : new(id ?? DateFormat, id ?? DateTimeFormat, 0, carried);
    }

    private static List<PivotTableValue> ValuesOf(PivotReportSource source, PivotReportMetadata metadata, Made made, int[] formats)
    {
        var columns = made.Fields.Select(field => field.Caption).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var taken = new HashSet<string>(columns, StringComparer.OrdinalIgnoreCase);
        var values = new List<PivotTableValue>();
        for (var index = 0; index < metadata.Layout.Values.Count; index++)
        {
            var value = metadata.Layout.Values[index];
            // A Base Field or a Base Item beside a calculation that takes none says nothing (ADR-0780).
            var baseItem = value.ShowValuesAs.TakesBaseItem() ? value.BaseItem : null;
            int? field = value.ShowValuesAs.TakesBaseField() && value.BaseField is { } name && made.Placed.TryGetValue(name, out var at) ? at : null;
            int? item = null;
            if (baseItem == PivotBaseItem.Previous)
            {
                item = PivotTableParts.PreviousItem;
            }
            else if (baseItem == PivotBaseItem.Next)
            {
                item = PivotTableParts.NextItem;
            }
            else if (baseItem?.Item is { } key && field is { } column)
            {
                var found = made.Fields[column].Items.Select(each => each.Key).ToList().IndexOf(key);
                item = found >= 0 ? found : throw Refuse($"{metadata.ValueCaptions[index]} is compared with an Item the records no longer hold.");
            }
            // Excel gives no Value Field a column's name: a space after it is how its users write one.
            var caption = metadata.ValueCaptions[index];
            values.Add(new PivotTableValue(value, Unique(taken, columns.Contains(caption) ? caption + " " : caption),
                Enumerable.Range(0, source.Fields.Count).First(each => source.Fields[each].Name == value.Field), formats[index], field, item));
        }
        return values;
    }
}
