using System.Text.Json;
using ExSheet.Engine.Formulas;

namespace ExSheet.Engine;

/// <summary>
/// One user operation on a Sheet, described before it is done: an edit, a paste, a Cell Format, an
/// insertion or deletion, a fill. <see cref="Sheet.Do"/> does it and returns the one
/// <see cref="SheetStep"/> that undoes it (ADR-0048): a paste over a thousand cells is one step.
/// </summary>
public abstract class SheetEdit
{
    // How the edit is written for the Script Core (SheetWire.Write): the factory that made it, and the arguments it took.
    private Action<Utf8JsonWriter>? _wire;

    private protected SheetEdit()
    {
    }

    /// <summary>Writes the edit's factory and its arguments as one property of the object being written (<see cref="SheetWire.Write(SheetEdit)"/>).</summary>
    internal void WriteTo(Utf8JsonWriter json) =>
        (_wire ?? throw new InvalidOperationException("Internal: an edit was made without the factory's wire."))(json);

    private static SheetEdit Wired(SheetEdit edit, Action<Utf8JsonWriter> wire)
    {
        edit._wire = wire;
        return edit;
    }

    /// <summary>Text typed into one cell, read under the Sheet's culture (<see cref="Sheet.Enter(CellAddress, string)"/>).</summary>
    public static SheetEdit Enter(CellAddress address, string typed) =>
        Enter([new KeyValuePair<CellAddress, string>(address, typed ?? throw new ArgumentNullException(nameof(typed)))]);

    /// <summary>Several typed texts as one operation, such as a paste from another program.</summary>
    public static SheetEdit Enter(IEnumerable<KeyValuePair<CellAddress, string>> typed)
    {
        ArgumentNullException.ThrowIfNull(typed);
        var list = typed.ToList();
        return Wired(new CellsEdit(list.Select(p => p.Key), sheet => sheet.Enter(list), written: Written(list)), json => SheetWire.WriteTyped(json, "enter", list));
    }

    /// <summary>Entries set or cleared (<see langword="null"/>) as one operation.</summary>
    public static SheetEdit SetEntries(IEnumerable<KeyValuePair<CellAddress, Entry?>> entries)
    {
        ArgumentNullException.ThrowIfNull(entries);
        var list = entries.ToList();
        return Wired(new CellsEdit(list.Select(p => p.Key), sheet => sheet.SetEntries(list), written: Written(list)), json => SheetWire.WriteEntries(json, "setEntries", list));
    }

    /// <summary>A Number Format set on cells; <see langword="null"/> is General.</summary>
    public static SheetEdit SetNumberFormat(IEnumerable<CellAddress> addresses, NumberFormat? format)
    {
        ArgumentNullException.ThrowIfNull(addresses);
        var list = addresses.ToList();
        return Wired(new CellsEdit(list, sheet => sheet.SetNumberFormat(list, format), formats: true), json =>
        {
            json.WriteStartObject("setNumberFormat");
            SheetWire.WriteAddresses(json, "at", list);
            WriteFormat(json, format);
            json.WriteEndObject();
        });
    }

    /// <summary>A horizontal alignment set on cells.</summary>
    public static SheetEdit SetAlignment(IEnumerable<CellAddress> addresses, HorizontalAlignment alignment)
    {
        ArgumentNullException.ThrowIfNull(addresses);
        var list = addresses.ToList();
        return Wired(new CellsEdit(list, sheet => sheet.SetAlignment(list, alignment), formats: true), json =>
        {
            json.WriteStartObject("setAlignment");
            SheetWire.WriteAddresses(json, "at", list);
            json.WriteString("alignment", SheetWire.Camel(alignment));
            json.WriteEndObject();
        });
    }

    /// <summary>
    /// A Number Format set on a range (<see cref="Sheet.SetNumberFormat(CellRange, NumberFormat?)"/>);
    /// <see langword="null"/> is General. Whole columns and whole rows are recorded as one entry
    /// each, and undoing the step puts back every level exactly (ADR-0047).
    /// </summary>
    public static SheetEdit SetNumberFormat(CellRange range, NumberFormat? format) =>
        Wired(new CellFormatEdit(range, new CellFormatChange { NumberFormat = format ?? NumberFormat.General }), json =>
        {
            json.WriteStartObject("setNumberFormat");
            json.WriteString("at", range.ToString());
            WriteFormat(json, format);
            json.WriteEndObject();
        });

    private static void WriteFormat(Utf8JsonWriter json, NumberFormat? format)
    {
        if (format is null) json.WriteNull("format");
        else json.WriteString("format", format.Code);
    }

    /// <summary>A horizontal alignment set on a range, recorded as <see cref="SetNumberFormat(CellRange, NumberFormat?)"/> records a Number Format.</summary>
    public static SheetEdit SetAlignment(CellRange range, HorizontalAlignment alignment)
    {
        if (!Enum.IsDefined(alignment)) throw new ArgumentOutOfRangeException(nameof(alignment), alignment, "Not an alignment.");
        return Wired(new CellFormatEdit(range, new CellFormatChange { Alignment = alignment }), json =>
        {
            json.WriteStartObject("setAlignment");
            json.WriteString("at", range.ToString());
            json.WriteString("alignment", SheetWire.Camel(alignment));
            json.WriteEndObject();
        });
    }

    /// <summary>
    /// Excel's Delete (ADR-0054): every Entry inside <paramref name="ranges"/> cleared as one operation,
    /// the Cell Formats left as they are. On a Protected Sheet it is judged on every cell the ranges
    /// cover, whether or not it holds an Entry, so the same ranges get the same answer whatever they
    /// hold (ADR-0650).
    /// </summary>
    /// <exception cref="ArgumentException">There is no range.</exception>
    public static SheetEdit Clear(IEnumerable<CellRange> ranges)
    {
        ArgumentNullException.ThrowIfNull(ranges);
        IReadOnlyList<CellRange> list = [.. ranges];
        if (list.Count == 0) throw new ArgumentException("There is no range to clear.", nameof(ranges));
        return Wired(new ClearEdit(list), json => SheetWire.WriteRanges(json, "clear", list));
    }

    /// <summary>
    /// The parts <paramref name="change"/> names set on several ranges as one step (ADR-0046,
    /// ADR-0071), such as a selection of several rectangles, whole columns and whole rows among
    /// them; each range is recorded as <see cref="SetNumberFormat(CellRange, NumberFormat?)"/>
    /// records one, and every part the change does not name stays as each cell has it. The change's
    /// Borders are relative to each range, so each range gets its own outline. Undoing the step puts
    /// back every level exactly (<see cref="Sheet.SetCellFormat"/>).
    /// </summary>
    /// <exception cref="ArgumentException">There is no range, or the change sets nothing.</exception>
    /// <exception cref="ArgumentOutOfRangeException">The alignment is not one.</exception>
    public static SheetEdit SetCellFormat(IEnumerable<CellRange> ranges, CellFormatChange change)
    {
        var checkedRanges = Sheet.CheckCellFormat(ranges, change);
        return Wired(new CellFormatsEdit(checkedRanges, change), json =>
        {
            json.WriteStartObject("setCellFormat");
            SheetWire.WriteRanges(json, "ranges", checkedRanges);
            json.WritePropertyName("change");
            SheetWire.WriteChange(json, change);
            json.WriteEndObject();
        });
    }

    /// <summary>
    /// The Sheet's Conditional Formats become <paramref name="rules"/>, the first first (ADR-0770): what Excel's Rules Manager
    /// does, as one step. Refused on a Protected Sheet (<see cref="SheetRefusalReason.SheetProtected"/>).
    /// </summary>
    public static SheetEdit SetConditionalFormats(IEnumerable<ConditionalFormat> rules)
    {
        ArgumentNullException.ThrowIfNull(rules);
        IReadOnlyList<ConditionalFormat> list = [.. rules];
        foreach (var rule in list) ArgumentNullException.ThrowIfNull(rule, nameof(rules));
        return Wired(new RulesEdit<ConditionalFormat>(ConditionalFormatList, _ => list), json => ConditionalFormatJson.Write(json, "setConditionalFormats", list));
    }

    /// <summary><paramref name="rule"/> added before every rule the Sheet has, as Excel's New Rule adds one (ADR-0770). Refused as <see cref="SetConditionalFormats"/>.</summary>
    public static SheetEdit AddConditionalFormat(ConditionalFormat rule)
    {
        ArgumentNullException.ThrowIfNull(rule);
        return Wired(new RulesEdit<ConditionalFormat>(ConditionalFormatList, rules => [rule, .. rules]), json =>
        {
            json.WritePropertyName("addConditionalFormat");
            ConditionalFormatJson.Write(json, rule);
        });
    }

    /// <summary>
    /// The Conditional Formats taken off the cells of <paramref name="ranges"/>, or off the whole Sheet when it is
    /// <see langword="null"/> (ADR-0770): Excel's Clear Rules. A rule goes on over the cells it keeps. Refused on a Protected
    /// Sheet (<see cref="SheetRefusalReason.SheetProtected"/>).
    /// </summary>
    /// <exception cref="ArgumentException">There is no range in <paramref name="ranges"/>.</exception>
    public static SheetEdit ClearConditionalFormats(IEnumerable<CellRange>? ranges = null)
    {
        if (ranges is null) return Wired(new RulesEdit<ConditionalFormat>(ConditionalFormatList, _ => []), json => json.WriteNull("clearConditionalFormats"));
        IReadOnlyList<CellRange> list = [.. ranges];
        if (list.Count == 0) throw new ArgumentException("There is no range to clear.", nameof(ranges));
        return Wired(new RulesEdit<ConditionalFormat>(ConditionalFormatList, rules => RangedRules.Without(rules, list)),
            json => SheetWire.WriteRanges(json, "clearConditionalFormats", list));
    }

    /// <summary>
    /// The Sheet's Data Validations become <paramref name="validations"/> (ADR-0773), as one step; of two over one cell, the
    /// first keeps it. Refused on a Protected Sheet (<see cref="SheetRefusalReason.SheetProtected"/>).
    /// </summary>
    public static SheetEdit SetDataValidations(IEnumerable<DataValidation> validations)
    {
        ArgumentNullException.ThrowIfNull(validations);
        List<DataValidation> given = [.. validations];
        foreach (var validation in given) ArgumentNullException.ThrowIfNull(validation, nameof(validations));
        var list = DataValidation.WithoutOverlaps(given);
        return Wired(new RulesEdit<DataValidation>(DataValidationList, _ => list), json => DataValidationJson.Write(json, "setDataValidations", list));
    }

    /// <summary>
    /// <paramref name="validation"/> set on the cells of its ranges, in place of any they had (ADR-0773), as Excel's Data
    /// Validation dialog sets one; one that allows any value and says nothing takes theirs away. A validation of the Sheet that
    /// allows and says the same takes the cells in. Refused as <see cref="SetDataValidations"/>.
    /// </summary>
    public static SheetEdit SetDataValidation(DataValidation validation)
    {
        ArgumentNullException.ThrowIfNull(validation);
        return Wired(new RulesEdit<DataValidation>(DataValidationList, rules =>
            RangedRules.Written(rules, validation.IsEmpty ? [] : [(validation, validation.Ranges)], validation.Ranges, extending: false)), json =>
        {
            json.WritePropertyName("setDataValidation");
            DataValidationJson.Write(json, validation);
        });
    }

    /// <summary>
    /// The Data Validations taken off the cells of <paramref name="ranges"/>, or off the whole Sheet when it is
    /// <see langword="null"/> (ADR-0773): Excel's Clear All. A validation goes on over the cells it keeps. Refused on a
    /// Protected Sheet (<see cref="SheetRefusalReason.SheetProtected"/>).
    /// </summary>
    /// <exception cref="ArgumentException">There is no range in <paramref name="ranges"/>.</exception>
    public static SheetEdit ClearDataValidations(IEnumerable<CellRange>? ranges = null)
    {
        if (ranges is null) return Wired(new RulesEdit<DataValidation>(DataValidationList, _ => []), json => json.WriteNull("clearDataValidations"));
        IReadOnlyList<CellRange> list = [.. ranges];
        if (list.Count == 0) throw new ArgumentException("There is no range to clear.", nameof(ranges));
        return Wired(new RulesEdit<DataValidation>(DataValidationList, rules => RangedRules.Without(rules, list)),
            json => SheetWire.WriteRanges(json, "clearDataValidations", list));
    }

    /// <summary>
    /// <paramref name="annotation"/> put on the cell at <paramref name="address"/>, in place of any it has (ADR-0776): a Note
    /// written or changed, a Comment Thread begun, answered or resolved, each a whole Annotation given again. Refused on a
    /// Protected Sheet (<see cref="SheetRefusalReason.SheetProtected"/>).
    /// </summary>
    public static SheetEdit Annotate(CellAddress address, CellAnnotation annotation)
    {
        IReadOnlyList<AnnotatedCell> placed = [new AnnotatedCell(address, annotation)];
        return Wired(new AnnotationsEdit(now => now.With(placed), placed.Select(cell => cell.Address)), json =>
        {
            json.WritePropertyName("annotate");
            AnnotationJson.Write(json, placed[0]);
        });
    }

    /// <summary>
    /// The Sheet's Annotations become <paramref name="cells"/> (ADR-0776), as one step; of two on one cell, the last stands.
    /// Refused as <see cref="Annotate"/>.
    /// </summary>
    public static SheetEdit SetAnnotations(IEnumerable<AnnotatedCell> cells)
    {
        ArgumentNullException.ThrowIfNull(cells);
        List<AnnotatedCell> given = [.. cells];
        foreach (var cell in given) ArgumentNullException.ThrowIfNull(cell, nameof(cells));
        var list = Annotations.Of(given);
        return Wired(new AnnotationsEdit(_ => list, list.List.Select(cell => cell.Address)), json => AnnotationJson.Write(json, "setAnnotations", list.List));
    }

    /// <summary>
    /// The Annotations taken off the cells of <paramref name="ranges"/>, or off the whole Sheet when it is
    /// <see langword="null"/> (ADR-0776): Excel's Clear Comments and Notes. Refused on a Protected Sheet
    /// (<see cref="SheetRefusalReason.SheetProtected"/>).
    /// </summary>
    /// <exception cref="ArgumentException">There is no range in <paramref name="ranges"/>.</exception>
    public static SheetEdit ClearAnnotations(IEnumerable<CellRange>? ranges = null)
    {
        if (ranges is null) return Wired(new AnnotationsEdit(_ => Annotations.None, []), json => json.WriteNull("clearAnnotations"));
        IReadOnlyList<CellRange> list = [.. ranges];
        if (list.Count == 0) throw new ArgumentException("There is no range to clear.", nameof(ranges));
        return Wired(new AnnotationsEdit(now => now.Without(list), []), json => SheetWire.WriteRanges(json, "clearAnnotations", list));
    }

    /// <summary>
    /// A width the user set on every column <paramref name="columns"/> spans, in characters
    /// (<see cref="Sheet.SetColumnWidth"/>): <see cref="SheetColumnWidthKind.SetByUser"/>, so an
    /// entry never widens them; <see langword="null"/> puts them back at the default width. Undoing
    /// the step puts back every column's width, and its kind, exactly (ADR-0046).
    /// </summary>
    /// <exception cref="ArgumentOutOfRangeException">The width is not more than 0 and at most <see cref="Sheet.MaxColumnWidth"/>.</exception>
    public static SheetEdit SetColumnWidth(CellRange columns, double? width) =>
        Wired(new ColumnWidthEdit(columns, Sheet.CheckColumnWidth(width) is { } w ? new SheetColumnWidth(w, SheetColumnWidthKind.SetByUser) : null), json =>
        {
            json.WriteStartObject("setColumnWidth");
            json.WriteString("columns", columns.ToString());
            if (width is { } given) json.WriteNumber("width", given);
            else json.WriteNull("width");
            json.WriteEndObject();
        });

    /// <summary>
    /// A width an entry widened every column <paramref name="columns"/> spans to, in characters
    /// (<see cref="Sheet.SetAutomaticColumnWidth"/>): <see cref="SheetColumnWidthKind.WidenedByEntry"/>,
    /// marked custom as Excel's file marks it, and widened again by a longer entry (ADR-0046,
    /// 2026-09-28; CW-028). It is the edit a component records a typed entry's widening with.
    /// Undoing the step puts back every column's width, and its kind, exactly.
    /// </summary>
    /// <exception cref="ArgumentOutOfRangeException">The width is not more than 0 and at most <see cref="Sheet.MaxColumnWidth"/>.</exception>
    public static SheetEdit SetAutomaticColumnWidth(CellRange columns, double width) =>
        Wired(new ColumnWidthEdit(columns, new SheetColumnWidth(Sheet.CheckColumnWidth(width)!.Value, SheetColumnWidthKind.WidenedByEntry)), json =>
        {
            json.WriteStartObject("setAutomaticColumnWidth");
            json.WriteString("columns", columns.ToString());
            json.WriteNumber("width", width);
            json.WriteEndObject();
        });

    /// <summary>
    /// A height set by hand on every row <paramref name="rows"/> spans, in points (ADR-0873): <see langword="null"/> makes them
    /// automatic again, as tall as what they show. Undoing the step puts back every row's height exactly.
    /// </summary>
    /// <exception cref="ArgumentOutOfRangeException">The height is not more than 0 and at most <see cref="SheetRowHeights.MaxHeight"/>.</exception>
    public static SheetEdit SetRowHeight(CellRange rows, double? height) => SetRowHeights([rows], height);

    /// <summary>
    /// A height set by hand on every row of several runs, in one step, as <see cref="SetRowHeight"/> sets it on one (ADR-0873).
    /// </summary>
    /// <exception cref="ArgumentException">There is no run.</exception>
    /// <exception cref="ArgumentOutOfRangeException">The height is not more than 0 and at most <see cref="SheetRowHeights.MaxHeight"/>.</exception>
    public static SheetEdit SetRowHeights(IEnumerable<CellRange> rows, double? height)
    {
        ArgumentNullException.ThrowIfNull(rows);
        var list = rows.ToList();
        if (list.Count == 0) throw new ArgumentException("A height is set on at least one row.", nameof(rows));
        return Wired(new RowHeightEdit(list, SheetRowHeights.CheckHeight(height)), json =>
        {
            json.WriteStartObject("setRowHeight");
            SheetWire.WriteRanges(json, "rows", list);
            if (height is { } given) json.WriteNumber("height", given);
            else json.WriteNull("height");
            json.WriteEndObject();
        });
    }

    /// <summary>Rows inserted (<see cref="Sheet.InsertRows"/>).</summary>
    public static SheetEdit InsertRows(int row, int count = 1) =>
        Wired(new StructureEdit(new StructuralEdit(SheetAxis.Rows, row, count, true)), json => SheetWire.WritePlaceAndCount(json, "insertRows", row, count));

    /// <summary>Rows deleted (<see cref="Sheet.DeleteRows"/>).</summary>
    public static SheetEdit DeleteRows(int row, int count = 1) =>
        Wired(new StructureEdit(new StructuralEdit(SheetAxis.Rows, row, count, false)), json => SheetWire.WritePlaceAndCount(json, "deleteRows", row, count));

    /// <summary>Columns inserted (<see cref="Sheet.InsertColumns"/>).</summary>
    public static SheetEdit InsertColumns(int column, int count = 1) =>
        Wired(new StructureEdit(new StructuralEdit(SheetAxis.Columns, column, count, true)), json => SheetWire.WritePlaceAndCount(json, "insertColumns", column, count));

    /// <summary>Columns deleted (<see cref="Sheet.DeleteColumns"/>).</summary>
    public static SheetEdit DeleteColumns(int column, int count = 1) =>
        Wired(new StructureEdit(new StructuralEdit(SheetAxis.Columns, column, count, false)), json => SheetWire.WritePlaceAndCount(json, "deleteColumns", column, count));

    /// <summary>
    /// A block copied inside ExSheet, pasted with its top-left cell at <paramref name="origin"/>:
    /// Entries with their relative References shifted by the distance pasted (a Reference shifted
    /// off the Sheet is <c>#REF!</c>, as in Excel), Cell Formats with them (ADR-0048, ADR-0071). A
    /// block that would run past the Sheet's edge is refused by name (ADR-0050). The Merged Cells the
    /// block was copied with are merged again where it lands, in place of those there, and a block of
    /// one cell goes into the Merged Cell it is pasted at (ADR-0877); a paste that would cut one is
    /// refused (<see cref="SheetRefusalReason.CutsMergedCell"/>).
    /// </summary>
    public static SheetEdit Paste(SheetBlock block, CellAddress origin)
    {
        ArgumentNullException.ThrowIfNull(block);
        var refusal = Sheet.OffSheet(origin, block.RowCount, block.ColumnCount);
        CellRange[] ranges = refusal is null ? [new CellRange(origin, new CellAddress(origin.Row + block.RowCount - 1, origin.Column + block.ColumnCount - 1))] : [];
        return Wired(PastedOver(ranges, () => new PasteEdit(block, refusal, ranges, [origin])),
            json => WritePaste(json, block, at => at.WriteString("at", origin.ToString())));
    }

    /// <summary>
    /// A block pasted over <paramref name="target"/>, repeated to fill it as Excel repeats a paste
    /// over a selection that is a whole multiple of the block's size. A target of more cells than one whole
    /// column holds is refused (<see cref="SheetRefusalReason.TooManyCells"/>; ADR-0050).
    /// </summary>
    /// <exception cref="ArgumentException">The target is not a whole multiple of the block in both directions.</exception>
    public static SheetEdit Paste(SheetBlock block, CellRange target)
    {
        ArgumentNullException.ThrowIfNull(block);
        CheckWholeMultiple(block, target, nameof(target));
        return Wired(PastedOver([target], () => new PasteEdit(block, null, [target], [.. Tiles(block, target)])),
            json => WritePaste(json, block, at => at.WriteString("at", SheetWire.RangeText(target))));
    }

    /// <summary>
    /// A block copied inside ExSheet, pasted over every range of <paramref name="targets"/> as one
    /// operation (ADR-0048, ADR-0014): a range the block's size takes it at its top-left, and a range
    /// that is a whole multiple of it takes it repeated, as <see cref="Paste(SheetBlock, CellRange)"/>
    /// repeats it. A paste onto a Selection of several ranges is one step on the undo stack, and one
    /// change, however many ranges it writes (ADR-0180). A cell two ranges share is written once, with
    /// what the later range gives it. Ranges of more cells together than one whole column holds are refused
    /// (<see cref="SheetRefusalReason.TooManyCells"/>; ADR-0050).
    /// </summary>
    /// <exception cref="ArgumentException">There is no range, or one is not a whole multiple of the block in both directions.</exception>
    public static SheetEdit Paste(SheetBlock block, IEnumerable<CellRange> targets)
    {
        ArgumentNullException.ThrowIfNull(block);
        ArgumentNullException.ThrowIfNull(targets);
        var ranges = targets.ToList();
        if (ranges.Count == 0) throw new ArgumentException("There is no range to paste over.", nameof(targets));
        foreach (var target in ranges) CheckWholeMultiple(block, target, nameof(targets));
        return Wired(PastedOver(ranges, () => new PasteEdit(block, null, ranges, [.. ranges.SelectMany(target => Tiles(block, target))])), json => WritePaste(json, block, at =>
        {
            at.WriteStartArray("at");
            foreach (var target in ranges) at.WriteStringValue(SheetWire.RangeText(target));
            at.WriteEndArray();
        }));
    }

    // The paste over `ranges`, or its refusal: judged before a cell or a copy of the block is listed (ADR-0050 item 10).
    private static SheetEdit PastedOver(IReadOnlyList<CellRange> ranges, Func<SheetEdit> paste) =>
        CellsWritten.Refusal("Pasting over", ranges) is { } tooMany ? new RefusedEdit(tooMany) : paste();

    private static void WritePaste(Utf8JsonWriter json, SheetBlock block, Action<Utf8JsonWriter> at)
    {
        json.WriteStartObject("paste");
        SheetWire.WriteBlock(json, "block", block);
        at(json);
        json.WriteEndObject();
    }

    private static void CheckWholeMultiple(SheetBlock block, CellRange target, string parameter)
    {
        if (target.RowCount % block.RowCount != 0 || target.ColumnCount % block.ColumnCount != 0)
        {
            throw new ArgumentException($"A {target.RowCount} × {target.ColumnCount} target is not a whole multiple of a {block.RowCount} × {block.ColumnCount} block.", parameter);
        }
    }

    /// <summary>The top-left cell of each copy of <paramref name="block"/> that fills <paramref name="target"/>.</summary>
    internal static IEnumerable<CellAddress> Tiles(SheetBlock block, CellRange target)
    {
        for (var row = target.First.Row; row <= target.Last.Row; row += block.RowCount)
        {
            for (var column = target.First.Column; column <= target.Last.Column; column += block.ColumnCount) yield return new CellAddress(row, column);
        }
    }

    /// <summary>
    /// Text pasted from another program, each field taken as if the user had typed it into its cell
    /// under the Sheet's culture: <c>=A1+1</c> becomes a Formula and <c>1,234</c> a number under
    /// <c>en-US</c> (ADR-0048). A field beginning with <c>=</c> that cannot be read as a Formula is
    /// taken as text, as Excel takes a pasted <c>=1+</c>; it is not refused.
    /// <paramref name="fields"/> is rectangular, rows of columns, with the
    /// top-left field at <paramref name="origin"/>; an empty field clears its cell. A block that
    /// would run past the Sheet's edge is refused by name (ADR-0050).
    /// </summary>
    /// <exception cref="ArgumentException">The rows are not all the same length, or there are none.</exception>
    public static SheetEdit PasteText(IReadOnlyList<IReadOnlyList<string>> fields, CellAddress origin)
    {
        ArgumentNullException.ThrowIfNull(fields);
        if (fields.Count == 0 || fields[0].Count == 0) throw new ArgumentException("Nothing to paste.", nameof(fields));
        var width = fields[0].Count;
        if (fields.Any(row => row is null || row.Count != width)) throw new ArgumentException("The pasted fields are not rectangular.", nameof(fields));
        var refusal = Sheet.OffSheet(origin, fields.Count, width);
        List<IReadOnlyList<string>> rows = [.. fields.Select(row => (IReadOnlyList<string>)[.. row])];
        void Wire(Utf8JsonWriter json)
        {
            json.WriteStartObject("pasteText");
            json.WriteStartArray("fields");
            foreach (var row in rows)
            {
                json.WriteStartArray();
                foreach (var field in row) json.WriteStringValue(field ?? throw new ArgumentException("A field is null.", nameof(fields)));
                json.WriteEndArray();
            }
            json.WriteEndArray();
            json.WriteString("at", origin.ToString());
            json.WriteEndObject();
        }
        if (refusal is not null) return Wired(new RefusedEdit(refusal), Wire);
        var typed = new List<KeyValuePair<CellAddress, string>>();
        for (var r = 0; r < fields.Count; r++)
        {
            for (var c = 0; c < width; c++) typed.Add(new(new CellAddress(origin.Row + r, origin.Column + c), fields[r][c] ?? throw new ArgumentException("A field is null.", nameof(fields))));
        }
        return Wired(PasteText(typed), Wire);
    }

    /// <summary>
    /// Text pasted from another program, given field by field, each taken as <see cref="PasteText(IReadOnlyList{IReadOnlyList{string}}, CellAddress)"/>
    /// takes it: as if typed under the Sheet's culture, except that a field that cannot be read
    /// as a Formula is taken as text (ADR-0048). One operation.
    /// </summary>
    public static SheetEdit PasteText(IEnumerable<KeyValuePair<CellAddress, string>> fields)
    {
        ArgumentNullException.ThrowIfNull(fields);
        var list = fields.ToList();
        return Wired(new CellsEdit(list.Select(p => p.Key), sheet => sheet.Enter(list, pasted: true), written: Written(list)), json =>
        {
            json.WriteStartObject("pasteFields");
            SheetWire.WriteTyped(json, "typed", list);
            json.WriteEndObject();
        });
    }

    /// <summary>
    /// Text pasted from another program, some of whose fields carry their exact Value: the typed
    /// <paramref name="fields"/> are taken as <see cref="PasteText(IEnumerable{KeyValuePair{CellAddress, string}})"/>
    /// takes them, and <paramref name="entries"/> are set as they are, such as an invariant number
    /// with every digit its double holds (ADR-0048, ADR-0050 item 10). The fields are read first,
    /// so a format typing gives a cell is given before the Entries are set; a cell named in both
    /// takes its Entry. One operation: one step on the undo stack, and one change (ADR-0180).
    /// </summary>
    public static SheetEdit PasteText(IEnumerable<KeyValuePair<CellAddress, string>> fields, IEnumerable<KeyValuePair<CellAddress, Entry?>> entries)
    {
        ArgumentNullException.ThrowIfNull(fields);
        ArgumentNullException.ThrowIfNull(entries);
        var typed = fields.ToList();
        var exact = entries.ToList();
        return Wired(new CellsEdit(typed.Select(p => p.Key).Concat(exact.Select(p => p.Key)),
            sheet => SheetChange.Merge([sheet.Enter(typed, pasted: true), sheet.SetEntries(exact)]), written: Written(typed).Concat(Written(exact))), json =>
        {
            json.WriteStartObject("pasteFields");
            SheetWire.WriteTyped(json, "typed", typed);
            SheetWire.WriteEntries(json, "entries", exact);
            json.WriteEndObject();
        });
    }

    /// <summary>
    /// A Fill Intent resolved as Excel fills (ADR-0050, item 5): <paramref name="target"/> extends
    /// <paramref name="source"/> in <paramref name="direction"/>, given as the new cells alone or as
    /// the whole extended range. Formulas are copied with their References shifted, two or more
    /// numbers continue as Excel's linear trend, a single date goes on by day, a single number in a
    /// line of a fill from whole columns or whole rows goes on by one, and any other single number,
    /// text without a pattern, booleans, Error Values and blanks are copied. Any other pattern is
    /// refused (<see cref="SheetRefusalReason.FillPatternNotSupported"/>), never filled with copies, and so is a
    /// fill that would write more cells than one whole column holds, a line that holds nothing not counted
    /// (<see cref="SheetRefusalReason.TooManyCells"/>);
    /// <see cref="Sheet.Check"/> says so before anything is written.
    /// </summary>
    public static SheetEdit Fill(CellRange source, CellRange target, FillDirection direction)
    {
        if (!Enum.IsDefined(direction)) throw new ArgumentOutOfRangeException(nameof(direction), direction, "Not a fill direction.");
        return Wired(new FillEdit(source, target, direction, copyOnly: false), json => WriteFill(json, "fill", source, target, direction));
    }

    /// <summary>
    /// Excel's fill keys, Ctrl+D and Ctrl+R (ADR-0035; ADR-0050, item 5, 2026-09-28):
    /// <paramref name="target"/> extends <paramref name="source"/> in <paramref name="direction"/>
    /// as a copy of it, repeated — Formulas with their relative References shifted, constants as
    /// they are, Cell Formats with them — and never as a series. Where the fill handle
    /// continues a date or two numbers, or refuses <c>Item 1</c>, the keys copy, as Excel's do.
    /// Only a target that does not extend the source along one axis is refused, and one of too many
    /// cells, as <see cref="Fill"/> refuses it.
    /// </summary>
    public static SheetEdit FillCopy(CellRange source, CellRange target, FillDirection direction)
    {
        if (!Enum.IsDefined(direction)) throw new ArgumentOutOfRangeException(nameof(direction), direction, "Not a fill direction.");
        return Wired(new FillEdit(source, target, direction, copyOnly: true), json => WriteFill(json, "fillCopy", source, target, direction));
    }

    /// <summary>
    /// Excel's Sort (ADR-0732): the rows of <paramref name="range"/> reordered by <paramref name="levels"/>, the first
    /// deciding first, equal rows keeping their order, as one step. Each row's cells move together as a paste moves
    /// them, a Formula's relative References following its row; the rows the Sheet hides keep their places, and so
    /// does the first row where <see cref="SortOptions.Header"/>. Ascending, numbers, text in Excel's collation,
    /// <c>FALSE</c>, <c>TRUE</c>, then Error Values, all equal; descending reverses that; a blank cell is last either
    /// way. Refused on a Protected Sheet (<see cref="SheetRefusalReason.SheetProtected"/>), over a cell of a Spill
    /// Range (<see cref="SheetRefusalReason.SortCutsArray"/>), over a range that holds nothing below its header
    /// (<see cref="SheetRefusalReason.SortRangeEmpty"/>), and keyed on a <c>#GETTING_DATA</c>
    /// (<see cref="SheetRefusalReason.WaitingForData"/>).
    /// </summary>
    /// <exception cref="ArgumentException">There is no level, or a level's column lies outside the range or appears twice.</exception>
    public static SheetEdit Sort(CellRange range, IReadOnlyList<SortLevel> levels, SortOptions? options = null)
    {
        ArgumentNullException.ThrowIfNull(levels);
        if (levels.Count == 0) throw new ArgumentException("A sort has at least one level.", nameof(levels));
        HashSet<int> seen = [];
        foreach (var level in levels)
        {
            ArgumentNullException.ThrowIfNull(level, nameof(levels));
            if (level.Column < range.First.Column || level.Column > range.Last.Column)
                throw new ArgumentException($"Column {level.Column} is not a column of {range}.", nameof(levels));
            if (!seen.Add(level.Column)) throw new ArgumentException($"Column {level.Column} is sorted by twice.", nameof(levels));
        }
        var taken = options ?? new SortOptions();
        SortLevel[] list = [.. levels];
        return Wired(new SortEdit(range, list, taken), json =>
        {
            json.WriteStartObject("sort");
            json.WriteString("range", range.ToString());
            json.WriteStartArray("levels");
            foreach (var level in list)
            {
                json.WriteStartObject();
                json.WriteString("column", CellAddress.ColumnName(level.Column));
                json.WriteBoolean("descending", level.Descending);
                json.WriteEndObject();
            }
            json.WriteEndArray();
            if (taken.Header) json.WriteBoolean("header", true);
            if (taken.CaseSensitive) json.WriteBoolean("caseSensitive", true);
            json.WriteEndObject();
        });
    }

    private static void WriteFill(Utf8JsonWriter json, string name, CellRange source, CellRange target, FillDirection direction)
    {
        json.WriteStartObject(name);
        json.WriteString("source", source.ToString());
        json.WriteString("target", target.ToString());
        json.WriteString("direction", SheetWire.Camel(direction));
        json.WriteEndObject();
    }

    /// <summary>
    /// Excel's Ctrl+Enter (ADR-0050, item 5, 2026-09-28): <paramref name="typed"/>, read under the
    /// Sheet's culture as entered in <paramref name="enteredAt"/>, written into every cell of
    /// <paramref name="targets"/> as one operation. A Formula — <c>=</c>, or a signed text such as
    /// <c>-A1</c> that Excel reads as one — is written as entered in <paramref name="enteredAt"/>, and
    /// into every other cell with its relative References shifted by that cell's offset from
    /// <paramref name="enteredAt"/>, by the rule <see cref="FillCopy"/> shifts them: absolute parts
    /// stay, and a Reference shifted off the Sheet is <c>#REF!</c>. Anything else is entered into
    /// every cell as typed. No Cell Format is copied from <paramref name="enteredAt"/>; each
    /// cell takes what typing implies for it, as Excel's Ctrl+Enter does. Overlapping ranges write
    /// their shared cells once, and ranges of more cells together than one whole column holds are refused
    /// (<see cref="SheetRefusalReason.TooManyCells"/>; ADR-0050).
    /// </summary>
    /// <exception cref="ArgumentException">There is no target, or <paramref name="enteredAt"/> lies outside every target.</exception>
    /// <exception cref="FormulaSyntaxException">Thrown when the edit is done: the text is a Formula that cannot be read; nothing changes.</exception>
    public static SheetEdit EnterInto(IEnumerable<CellRange> targets, CellAddress enteredAt, string typed)
    {
        ArgumentNullException.ThrowIfNull(targets);
        ArgumentNullException.ThrowIfNull(typed);
        var ranges = targets.ToList();
        if (ranges.Count == 0) throw new ArgumentException("There is no cell to enter into.", nameof(targets));
        if (!ranges.Any(range => range.Contains(enteredAt)))
        {
            throw new ArgumentException($"{enteredAt} is not inside any target range.", nameof(enteredAt));
        }
        return Wired(CellsWritten.Refusal("Entering into", ranges) is { } tooMany ? new RefusedEdit(tooMany) : Entered(), json =>
        {
            json.WriteStartObject("enterInto");
            SheetWire.WriteRanges(json, "targets", ranges);
            json.WriteString("at", enteredAt.ToString());
            json.WriteString("typed", typed);
            json.WriteEndObject();
        });

        SheetEdit Entered()
        {
            var cells = ranges.SelectMany(range => range.Cells()).Distinct().ToList();
            return new CellsEdit(cells, sheet => sheet.EnterInto(cells, enteredAt, typed), FocusFirst(ranges, enteredAt), written: [enteredAt]);
        }
    }

    /// <summary>
    /// A Sheet Table named <paramref name="name"/> over <paramref name="range"/> (ADR-0833), its header's texts naming its
    /// columns: a blank one is named <c>Column1</c>, a repeated one numbered, and any other Value made its text, as Excel
    /// leaves a header. Refused (<see cref="SheetRefusalReason.TableCannotBeDefined"/>) for a name no table can have or
    /// something else has, a range with no row of data, one that shares cells with another table and one that holds an array.
    /// </summary>
    /// <param name="name">The name Formulas read it by.</param>
    /// <param name="range">Every cell of it, its header row and its totals row included.</param>
    /// <param name="hasHeaders">Whether the range's first row is the header; without one its columns are <c>Column1</c> and on.</param>
    /// <param name="hasTotals">Whether the range's last row is the totals row.</param>
    public static SheetEdit DefineTable(string name, CellRange range, bool hasHeaders = true, bool hasTotals = false)
    {
        ArgumentNullException.ThrowIfNull(name);
        return Wired(new TableEdit(name, range, hasHeaders, hasTotals, null), json =>
        {
            json.WriteStartObject("defineTable");
            json.WriteString("name", name);
            json.WriteString("range", SheetWire.RangeText(range));
            if (!hasHeaders) json.WriteBoolean("hasHeaders", false);
            if (hasTotals) json.WriteBoolean("hasTotals", true);
            json.WriteEndObject();
        });
    }

    /// <summary>
    /// The table <paramref name="name"/> named <paramref name="newName"/>, with every Formula that reads it (ADR-0833). Refused
    /// (<see cref="SheetRefusalReason.TableNotDefined"/>, <see cref="SheetRefusalReason.TableCannotBeDefined"/>).
    /// </summary>
    /// <param name="name">The table's name, without regard to case.</param>
    /// <param name="newName">The name it takes.</param>
    public static SheetEdit RenameTable(string name, string newName)
    {
        ArgumentNullException.ThrowIfNull(name);
        ArgumentNullException.ThrowIfNull(newName);
        return Wired(new TableEdit(name, null, false, false, newName), json =>
        {
            json.WriteStartObject("renameTable");
            json.WriteString("name", name);
            json.WriteString("newName", newName);
            json.WriteEndObject();
        });
    }

    /// <summary>
    /// The table <paramref name="name"/> made a range again, as Excel's Convert to Range: its cells stay, and what read it reads
    /// them by Reference (ADR-0833). Refused (<see cref="SheetRefusalReason.TableNotDefined"/>).
    /// </summary>
    /// <param name="name">The table's name, without regard to case.</param>
    public static SheetEdit DeleteTable(string name)
    {
        ArgumentNullException.ThrowIfNull(name);
        return Wired(new TableEdit(name, null, false, false, null), json => json.WriteString("deleteTable", name));
    }

    /// <summary>
    /// The Defined Name <paramref name="name"/> standing for <paramref name="refersTo"/> (ADR-0832): the Workbook's, or
    /// with <paramref name="ofSheet"/> the own name of the Sheet the edit is done on; one of the same name there, without
    /// regard to case, is replaced. A Reference in it that names no Sheet names the Sheet the edit is done on. Refused
    /// (<see cref="SheetRefusalReason.NameCannotBeDefined"/>) for a name Excel lets no workbook define, a Linked Table's, a
    /// relative Reference, and a name that would stand for itself.
    /// </summary>
    /// <param name="name">The name.</param>
    /// <param name="refersTo">The Formula it stands for, beginning with <c>=</c>, such as <c>=$B$1</c>.</param>
    /// <param name="ofSheet">Whether it is the Sheet's own name, rather than one every Sheet reads.</param>
    /// <exception cref="FormulaSyntaxException"><paramref name="refersTo"/> cannot be read.</exception>
    public static SheetEdit DefineName(string name, string refersTo, bool ofSheet = false)
    {
        ArgumentNullException.ThrowIfNull(name);
        ArgumentNullException.ThrowIfNull(refersTo);
        return Wired(new NameEdit(name, Entry.FromFormula(refersTo), ofSheet), json =>
        {
            json.WriteStartObject("defineName");
            json.WriteString("name", name);
            json.WriteString("refersTo", refersTo);
            if (ofSheet) json.WriteBoolean("ofSheet", true);
            json.WriteEndObject();
        });
    }

    /// <summary>
    /// The Defined Name <paramref name="name"/> deleted (ADR-0832), the Workbook's or with <paramref name="ofSheet"/> the
    /// Sheet's own: a Formula that reads it is <c>#NAME?</c>. Refused (<see cref="SheetRefusalReason.NameNotDefined"/>) where
    /// there is none.
    /// </summary>
    /// <param name="name">The name, without regard to case.</param>
    /// <param name="ofSheet">Whether it is the Sheet's own name, rather than one every Sheet reads.</param>
    public static SheetEdit DeleteName(string name, bool ofSheet = false)
    {
        ArgumentNullException.ThrowIfNull(name);
        return Wired(new NameEdit(name, null, ofSheet), json =>
        {
            json.WriteStartObject("deleteName");
            json.WriteString("name", name);
            if (ofSheet) json.WriteBoolean("ofSheet", true);
            json.WriteEndObject();
        });
    }

    /// <summary>
    /// The Sheet renamed (ADR-0046): every Reference qualified with the old name is rewritten to the
    /// new one, as Excel rewrites them, and a Formula whose qualifier now names or stops naming the
    /// Sheet is recalculated. A rename is a change, so <c>RAND</c>, <c>RANDBETWEEN</c> and <c>RANDARRAY</c> draw again,
    /// as Excel's do (ADR-0180); a rename to the name the Sheet already has changes nothing. Undoing
    /// it puts back the name and those Formulas exactly.
    /// </summary>
    /// <exception cref="ArgumentException">The name is not one a Sheet can have (<see cref="Sheet.IsValidName"/>).</exception>
    /// <remarks>On a Sheet of a Workbook, every Reference on every Sheet qualified with the old name is rewritten; a name another Sheet has, without regard to case, is refused (<see cref="SheetRefusalReason.SheetNameTaken"/>; ADR-0331).</remarks>
    public static SheetEdit Rename(string name)
    {
        ArgumentNullException.ThrowIfNull(name);
        return Wired(new RenameEdit(Sheet.CheckName(name, nameof(name))), json => json.WriteString("rename", name));
    }

    /// <summary>
    /// A new, empty Sheet inserted beside the Sheet the edit is done on — after it, as Excel's <c>+</c>
    /// button adds one, or before it, as Shift+F11 does — named <paramref name="name"/>, or <c>Sheet</c>
    /// and the next number of the Workbook's count of the Sheets it has made, as Excel numbers one
    /// (ADR-0331): with Sheet1 renamed Sheet5, Sheet2. Undoing it takes the Sheet out again, and gives
    /// its number back. The step's <see cref="WorkbookStep.Sheet"/> is the new Sheet.
    /// </summary>
    /// <exception cref="ArgumentException">The name is not one a Sheet can have (<see cref="Sheet.IsValidName"/>).</exception>
    public static SheetEdit InsertSheet(string? name = null, bool before = false) =>
        Wired(new InsertSheetEdit(name is null ? null : Sheet.CheckName(name, nameof(name)), before), json =>
        {
            json.WriteStartObject("insertSheet");
            if (name is not null) json.WriteString("name", name);
            json.WriteBoolean("before", before);
            json.WriteEndObject();
        });

    /// <summary>
    /// The Sheet deleted (ADR-0331): every Reference on another Sheet qualified with its name becomes
    /// <c>#REF!</c>. Unlike Excel, nothing is asked first, and undoing it gives back the Sheet and those
    /// Formulas exactly. The Workbook's last Sheet, or the last not hidden, is not deleted (<see cref="SheetRefusalReason.LastSheet"/>).
    /// </summary>
    public static SheetEdit DeleteSheet() => Wired(new DeleteSheetEdit(), json => json.WriteBoolean("deleteSheet", true));

    /// <summary>The Sheet moved to <paramref name="index"/> in the order of the Sheets after the move (ADR-0331).</summary>
    /// <exception cref="ArgumentOutOfRangeException">The index is negative.</exception>
    public static SheetEdit MoveSheet(int index)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(index);
        return Wired(new MoveSheetEdit(index), json => json.WriteNumber("moveSheet", index));
    }

    /// <summary>
    /// A copy of the Sheet — its Entries, Cell Formats and column widths — named as Excel names one,
    /// <c>Name (2)</c>, placed at <paramref name="index"/> in the order after the copy, or just after the
    /// Sheet (ADR-0331). A Reference in it qualified with the Sheet's name names the copy. The step's
    /// <see cref="WorkbookStep.Sheet"/> is the copy.
    /// </summary>
    /// <exception cref="ArgumentOutOfRangeException">The index is negative.</exception>
    public static SheetEdit CopySheet(int? index = null)
    {
        if (index is { } at) ArgumentOutOfRangeException.ThrowIfNegative(at, nameof(index));
        return Wired(new CopySheetEdit(index), json =>
        {
            if (index is { } at) json.WriteNumber("copySheet", at);
            else json.WriteBoolean("copySheet", true);
        });
    }

    /// <summary>
    /// Each range merged into one Merged Cell (<c>CONTEXT.md</c>; ADR-0877), as one step, or with <see cref="MergeOptions.Across"/>
    /// each of its rows. The first Entry in reading order is kept, moved to the first cell as it is written, and every cell
    /// takes the Cell Format of the one it was in, its Borders aside. Where another Entry would go, the merge is refused
    /// (<see cref="SheetRefusalReason.MergeWouldDiscard"/>) unless <see cref="MergeOptions.DiscardOthers"/>. Merged Cells inside a
    /// range become part of it. A range of one cell is not merged, and is only centred where <see cref="MergeOptions.Center"/>.
    /// Refused over a part of a Merged Cell and where two ranges share a cell (<see cref="SheetRefusalReason.CutsMergedCell"/>),
    /// over a cell of a Spill Range (<see cref="SheetRefusalReason.MergeCutsArray"/>), and on a Protected Sheet.
    /// </summary>
    /// <exception cref="ArgumentException">There is no range.</exception>
    public static SheetEdit MergeCells(IEnumerable<CellRange> ranges, MergeOptions? options = null)
    {
        ArgumentNullException.ThrowIfNull(ranges);
        var list = ranges.ToList();
        if (list.Count == 0) throw new ArgumentException("There is no range to merge.", nameof(ranges));
        var chosen = options ?? new MergeOptions();
        return Wired(new MergeEdit(list, chosen), json =>
        {
            json.WriteStartObject("mergeCells");
            SheetWire.WriteRanges(json, "ranges", list);
            json.WriteBoolean("across", chosen.Across);
            json.WriteBoolean("center", chosen.Center);
            json.WriteBoolean("discardOthers", chosen.DiscardOthers);
            json.WriteEndObject();
        });
    }

    /// <summary>
    /// Every Merged Cell that shares a cell with one of <paramref name="ranges"/> made its cells again, as one step (ADR-0877):
    /// its Entry stays in its first cell, and the others are blank. Refused on a Protected Sheet.
    /// </summary>
    /// <exception cref="ArgumentException">There is no range.</exception>
    public static SheetEdit UnmergeCells(IEnumerable<CellRange> ranges)
    {
        ArgumentNullException.ThrowIfNull(ranges);
        var list = ranges.ToList();
        if (list.Count == 0) throw new ArgumentException("There is no range to unmerge.", nameof(ranges));
        return Wired(new UnmergeEdit(list), json => SheetWire.WriteRanges(json, "unmergeCells", list));
    }

    /// <summary>Whether the Sheet would refuse this operation as it stands, and why. Changes nothing.</summary>
    internal virtual SheetRefusal? Check(Sheet sheet) => null;

    /// <summary>
    /// Why a Protected Sheet refuses this operation (ADR-0650): a write that covers a Locked cell, or a
    /// change to a format, a width or the rows and columns. Asked only of a Protected Sheet, after
    /// <see cref="Check"/>. An operation on the Workbook's Sheets is not refused.
    /// </summary>
    internal virtual SheetRefusal? CheckProtected(Sheet sheet) => null;

    internal abstract SheetStep Apply(Sheet sheet);

    /// <summary>
    /// The ranges the operation changes on its Sheet, the one it acts from first: what an undo or a redo
    /// of it selects, as Excel's do (ADR-0331 §3). None for an operation on the Sheets themselves.
    /// </summary>
    internal virtual IReadOnlyList<CellRange> Ranges => [];

    /// <summary>Whether it writes Entries where they were not, which a table beside them takes in (ADR-0833).</summary>
    internal virtual bool TypesEntries => false;

    /// <summary>The rows it inserts, the first and the last; <see langword="null"/> for any other operation.</summary>
    internal virtual (int First, int Last)? InsertedRows => null;

    /// <summary>The smallest range holding every one of <paramref name="cells"/>; none for no cells.</summary>
    internal static IReadOnlyList<CellRange> Bounding(IEnumerable<CellAddress> cells)
    {
        int top = int.MaxValue, left = int.MaxValue, bottom = -1, right = -1;
        foreach (var cell in cells)
        {
            top = Math.Min(top, cell.Row);
            left = Math.Min(left, cell.Column);
            bottom = Math.Max(bottom, cell.Row);
            right = Math.Max(right, cell.Column);
        }
        return bottom < 0 ? [] : [new CellRange(new CellAddress(top, left), new CellAddress(bottom, right))];
    }

    /// <summary><paramref name="ranges"/> with the one holding <paramref name="cell"/> first.</summary>
    private static IReadOnlyList<CellRange> FocusFirst(IReadOnlyList<CellRange> ranges, CellAddress cell)
    {
        var at = ranges.ToList().FindIndex(range => range.Contains(cell));
        return at <= 0 ? ranges : [ranges[at], .. ranges.Where((_, i) => i != at)];
    }

    /// <summary>
    /// An operation on cells in place: undone by putting back what those cells recorded before,
    /// redone by putting back what they recorded after.
    /// </summary>
    /// <param name="touched">The cells it names.</param>
    /// <param name="apply">The operation.</param>
    /// <param name="ranges">The ranges the cells were named from, when it was given them.</param>
    /// <param name="formats">The operation sets a Cell Format, where every other sets Entries.</param>
    /// <param name="written">The cells it writes an Entry into, none of which may be covered (ADR-0877).</param>
    internal sealed class CellsEdit(IEnumerable<CellAddress> touched, Func<Sheet, SheetChange> apply, IReadOnlyList<CellRange>? ranges = null, bool formats = false,
        IEnumerable<CellAddress>? written = null) : SheetEdit
    {
        internal override SheetRefusal? Check(Sheet sheet) => written is null ? null : sheet.CoveredRefusal(written);

        // The cells it names, unless it was given the ranges they were named from.
        internal override IReadOnlyList<CellRange> Ranges => ranges ??= Bounding(touched);

        internal override bool TypesEntries => !formats;

        // An Entry is judged on the cells it is written into; a format is refused whatever cells it names (ADR-0650).
        internal override SheetRefusal? CheckProtected(Sheet sheet) => formats ? sheet.ProtectedRefusal() : sheet.LockedRefusalOf(touched);

        internal override SheetStep Apply(Sheet sheet)
        {
            var addresses = touched.Distinct().ToList();
            var before = sheet.Record(addresses);
            var change = apply(sheet);
            var after = sheet.Record(addresses);
            return new SheetStep(sheet, change, s => s.Restore(before), s => s.Restore(after));
        }
    }

    /// <summary>The cells given something, and not only cleared: a covered cell takes none of it (ADR-0877).</summary>
    private static IEnumerable<CellAddress> Written(IReadOnlyList<KeyValuePair<CellAddress, string>> typed) => typed.Where(p => p.Value is { Length: > 0 }).Select(p => p.Key);

    /// <inheritdoc cref="Written(IReadOnlyList{KeyValuePair{CellAddress, string}})"/>
    private static IEnumerable<CellAddress> Written(IReadOnlyList<KeyValuePair<CellAddress, Entry?>> entries) => entries.Where(p => p.Value is not null).Select(p => p.Key);

    /// <summary><paramref name="step"/>, and the Merged Cells made <paramref name="merged"/> with it, as one step (ADR-0877).</summary>
    private static SheetStep WithMerged(Sheet sheet, MergedCells merged, SheetStep step)
    {
        var before = sheet.MergedCells;
        if (before.Equals(merged)) return step;
        return new SheetStep(sheet, SheetChange.Merge([step.Change, sheet.PutMergedCells(merged)]),
            s => SheetChange.Merge([s.PutMergedCells(before), step.Undo()]),
            s => SheetChange.Merge([step.Redo(), s.PutMergedCells(merged)]));
    }

    /// <summary>
    /// A block pasted: cells written whole, Entry and Cell Format, planned against the Sheet as it stands when it is checked or
    /// done (ADR-0877). A refusal known in advance stops it. <paramref name="origins"/> are where the top-left cell of each copy
    /// of the block lands, which its rules and Annotations are laid from (ADR-0770, ADR-0776).
    /// </summary>
    internal sealed class PasteEdit(SheetBlock block, SheetRefusal? refusal, IReadOnlyList<CellRange> ranges, IReadOnlyList<CellAddress> origins) : SheetEdit
    {
        internal override SheetRefusal? Check(Sheet sheet) => refusal ?? sheet.PlanPaste(block, ranges).Refusal;

        internal override SheetRefusal? CheckProtected(Sheet sheet) => sheet.LockedRefusal(ranges);

        internal override bool TypesEntries => true;

        internal override IReadOnlyList<CellRange> Ranges => ranges;

        internal override SheetStep Apply(Sheet sheet)
        {
            var plan = sheet.PlanPaste(block, ranges);
            if (plan.Refusal is not null) throw new SheetRefusedException(plan.Refusal);
            var placed = sheet.Settle(plan.States);
            var rules = new SheetRules(
                RangedRules.AfterPaste(sheet.ConditionalFormats, block.ConditionalFormats, block.Source, origins, ranges),
                RangedRules.AfterPaste(sheet.DataValidations, block.DataValidations, block.Source, origins, ranges),
                sheet.Rules.Annotations.AfterPaste(block.Annotations, block.Source, origins).Uncovered(plan.Merged));
            return WithRules(WithMerged(sheet, plan.Merged, new CellsEdit(placed.Select(p => p.Address), s => s.Restore(placed)).Apply(sheet)), rules);
        }
    }

    /// <summary>A sort, planned against the Sheet as it stands when it is checked or done (ADR-0732).</summary>
    internal sealed class SortEdit(CellRange range, IReadOnlyList<SortLevel> levels, SortOptions options) : SheetEdit
    {
        internal override SheetRefusal? Check(Sheet sheet) => sheet.PlanSort(range, levels, options).Refusal;

        // A Protected Sheet refuses sorting whatever the range, as Excel's does unless the sheet allows it (ADR-0732).
        internal override SheetRefusal? CheckProtected(Sheet sheet) => sheet.SortProtectedRefusal();

        internal override IReadOnlyList<CellRange> Ranges => [range];

        internal override SheetStep Apply(Sheet sheet)
        {
            var plan = sheet.PlanSort(range, levels, options);
            if (plan.Refusal is not null) throw new SheetRefusedException(plan.Refusal);
            var settled = sheet.Settle(plan.States);
            // An Annotation goes with its row (ADR-0776 section 2).
            var rules = sheet.Rules;
            var annotations = rules.Annotations.Moved(address =>
                range.Contains(address) && plan.Rows.TryGetValue(address.Row, out var row) ? new CellAddress(row, address.Column) : address);
            return WithRules(new CellsEdit(settled.Select(s => s.Address), s => s.Restore(settled)).Apply(sheet), rules with { Annotations = annotations });
        }
    }

    /// <summary>A fill, planned against the Sheet as it stands when it is checked or done.</summary>
    internal sealed class FillEdit(CellRange source, CellRange target, FillDirection direction, bool copyOnly) : SheetEdit
    {
        internal override SheetRefusal? Check(Sheet sheet) => sheet.PlanFill(source, target, direction, copyOnly).Refusal;

        // Judged on the cells the fill writes, never on its source (ADR-0035, ADR-0650).
        internal override SheetRefusal? CheckProtected(Sheet sheet) => sheet.LockedRefusal([Sheet.FillTargetOf(source, target, direction)]);

        // The source and what it was extended over, as Excel's fill leaves them selected.
        internal override IReadOnlyList<CellRange> Ranges =>
            [new CellRange(
                new CellAddress(Math.Min(source.First.Row, target.First.Row), Math.Min(source.First.Column, target.First.Column)),
                new CellAddress(Math.Max(source.Last.Row, target.Last.Row), Math.Max(source.Last.Column, target.Last.Column)))];

        internal override SheetStep Apply(Sheet sheet)
        {
            var plan = sheet.PlanFill(source, target, direction, copyOnly);
            if (plan.Refusal is not null) throw new SheetRefusedException(plan.Refusal);
            var over = Sheet.FillTargetOf(source, target, direction);
            var rules = new SheetRules(RangedRules.AfterFill(sheet.ConditionalFormats, source, over), RangedRules.AfterFill(sheet.DataValidations, source, over), sheet.Rules.Annotations);
            // From whole columns or whole rows: the target's own formats, then its cells.
            if (plan.Levels is not null) return WithRules(WithMerged(sheet, plan.Merged, sheet.DoFillWithLevels(plan)), rules);
            var settled = sheet.Settle(plan.States);
            return WithRules(WithMerged(sheet, plan.Merged, new CellsEdit(settled.Select(s => s.Address), s => s.Restore(settled)).Apply(sheet)), rules);
        }
    }

    /// <summary>
    /// A change set on a range: undone by the row and column levels and the cells it touched put
    /// back exactly, redone by setting it again.
    /// </summary>
    internal sealed class CellFormatEdit(CellRange range, CellFormatChange change) : SheetEdit
    {
        internal override SheetRefusal? CheckProtected(Sheet sheet) => sheet.ProtectedRefusal();

        internal override IReadOnlyList<CellRange> Ranges => [range];

        internal override SheetStep Apply(Sheet sheet)
        {
            var outcome = sheet.ApplyCellFormat(range, change);
            return new SheetStep(sheet, outcome.Change, s => s.UndoCellFormat(outcome), s => s.ApplyCellFormat(range, change).Change);
        }
    }

    /// <summary>A change set on several ranges: undone by every range's part undone in reverse, redone by setting it again.</summary>
    internal sealed class CellFormatsEdit(IReadOnlyList<CellRange> ranges, CellFormatChange change) : SheetEdit
    {
        internal override SheetRefusal? CheckProtected(Sheet sheet) => sheet.ProtectedRefusal();

        internal override IReadOnlyList<CellRange> Ranges => ranges;

        internal override SheetStep Apply(Sheet sheet)
        {
            var outcome = sheet.ApplyCellFormats(ranges, change);
            return new SheetStep(sheet, outcome.Change, s => s.UndoCellFormats(outcome), s => s.ApplyCellFormats(ranges, change).Change);
        }
    }

    /// <summary><paramref name="step"/>, just done, with the Sheet's rules become <paramref name="rules"/> in it (ADR-0770 section 4, ADR-0773 section 6).</summary>
    private static SheetStep WithRules(SheetStep step, SheetRules rules)
    {
        var before = step.Sheet.Rules;
        var change = step.Sheet.PutRules(rules);
        return ReferenceEquals(change, SheetChange.None) ? step : new SheetStep(step.Sheet, SheetChange.Merge([step.Change, change]),
            s => SheetChange.Merge([step.Undo(), s.PutRules(before)]),
            s => SheetChange.Merge([step.Redo(), s.PutRules(rules)]));
    }

    /// <summary>One of the Sheet's lists of rules: how it is read, and how it is put in place.</summary>
    internal sealed record RuleList<T>(Func<Sheet, IReadOnlyList<T>> Of, Func<Sheet, IReadOnlyList<T>, SheetChange> Put);

    private static readonly RuleList<ConditionalFormat> ConditionalFormatList = new(sheet => sheet.ConditionalFormats, (sheet, rules) => sheet.PutConditionalFormats(rules));

    private static readonly RuleList<DataValidation> DataValidationList = new(sheet => sheet.DataValidations, (sheet, rules) => sheet.PutDataValidations(rules));

    /// <summary>One of the Sheet's lists of rules changed: undone by the list it was, redone by the list it became (ADR-0770, ADR-0773).</summary>
    internal sealed class RulesEdit<T>(RuleList<T> list, Func<IReadOnlyList<T>, IReadOnlyList<T>> next) : SheetEdit
    {
        internal override SheetRefusal? CheckProtected(Sheet sheet) => sheet.ProtectedRefusal();

        internal override SheetStep Apply(Sheet sheet)
        {
            var before = list.Of(sheet);
            var after = next(before);
            return new SheetStep(sheet, list.Put(sheet, after), s => list.Put(s, before), s => list.Put(s, after));
        }
    }

    /// <summary>The Sheet's Annotations changed: undone by the ones it had, redone by the ones it got (ADR-0776).</summary>
    /// <param name="next">The ones it gets, from the ones it has.</param>
    /// <param name="given">The cells the caller puts one on, none of which may be covered (ADR-0877).</param>
    internal sealed class AnnotationsEdit(Func<Annotations, Annotations> next, IEnumerable<CellAddress> given) : SheetEdit
    {
        internal override SheetRefusal? Check(Sheet sheet) => sheet.CoveredRefusal(given);

        internal override SheetRefusal? CheckProtected(Sheet sheet) => sheet.ProtectedRefusal();

        internal override SheetStep Apply(Sheet sheet)
        {
            var before = sheet.Rules.Annotations;
            var after = next(before);
            return new SheetStep(sheet, sheet.PutAnnotations(after), s => s.PutAnnotations(before), s => s.PutAnnotations(after));
        }
    }

    /// <summary>A width set on columns: undone by every column's width put back, redone by the widths it left.</summary>
    internal sealed class ColumnWidthEdit(CellRange columns, SheetColumnWidth? width) : SheetEdit
    {
        internal override SheetRefusal? CheckProtected(Sheet sheet) => sheet.ProtectedRefusal();

        internal override IReadOnlyList<CellRange> Ranges => [columns];

        internal override SheetStep Apply(Sheet sheet)
        {
            var (change, before) = sheet.ApplyColumnWidth(columns, width);
            var after = sheet.ColumnWidthsNow();
            return new SheetStep(sheet, change, s => s.RestoreColumnWidths(before), s => s.RestoreColumnWidths(after));
        }
    }

    /// <summary>Heights set by hand on rows: undone by every row's height put back (ADR-0873).</summary>
    internal sealed class RowHeightEdit(IReadOnlyList<CellRange> rows, double? height) : SheetEdit
    {
        internal override SheetRefusal? CheckProtected(Sheet sheet) => sheet.ProtectedRefusal();

        internal override IReadOnlyList<CellRange> Ranges => rows;

        internal override SheetStep Apply(Sheet sheet)
        {
            var before = sheet.RowHeights;
            var change = SheetChange.Merge(rows.Select(r => sheet.SetRowHeight(r, height)));
            var after = sheet.RowHeights;
            return new SheetStep(sheet, change, s => s.PutRowHeights(before), s => s.PutRowHeights(after));
        }
    }

    /// <summary>Every Entry inside ranges cleared: undone by the Entries put back. Judged on every cell the ranges cover (ADR-0650).</summary>
    internal sealed class ClearEdit(IReadOnlyList<CellRange> ranges) : SheetEdit
    {
        internal override IReadOnlyList<CellRange> Ranges => ranges;

        internal override SheetRefusal? CheckProtected(Sheet sheet) => sheet.LockedRefusal(ranges);

        // The cells that hold an Entry now are the ones it clears, and the ones its undo puts back.
        internal override SheetStep Apply(Sheet sheet) =>
            new CellsEdit(sheet.EntriesIn(ranges), s => s.ClearEntries(ranges), ranges).Apply(sheet);
    }

    /// <summary>Ranges merged (ADR-0877): their Cell Formats, then their Entries, then the Merged Cells, undone in the reverse order.</summary>
    internal sealed class MergeEdit(IReadOnlyList<CellRange> ranges, MergeOptions options) : SheetEdit
    {
        internal override SheetRefusal? Check(Sheet sheet) => sheet.PlanMerge(ranges, options).Refusal;

        internal override SheetRefusal? CheckProtected(Sheet sheet) => sheet.ProtectedRefusal();

        internal override IReadOnlyList<CellRange> Ranges => ranges;

        internal override SheetStep Apply(Sheet sheet)
        {
            var plan = sheet.PlanMerge(ranges, options);
            if (plan.Refusal is not null) throw new SheetRefusedException(plan.Refusal);
            List<SheetStep> steps =
            [
                .. plan.Formats.Select(format => new CellFormatEdit(format.Range, format.Change).Apply(sheet)),
                new CellsEdit(plan.Entries.Select(p => p.Key), s => s.SetEntries(plan.Entries)).Apply(sheet),
            ];
            return WithRules(WithMerged(sheet, plan.Merged, new SheetStep(sheet, SheetChange.Merge(steps.Select(step => step.Change)),
                _ => SheetChange.Merge([.. Enumerable.Reverse(steps).Select(step => step.Undo())]),
                _ => SheetChange.Merge([.. steps.Select(step => step.Redo())]))), sheet.Rules with { Annotations = plan.Annotations });
        }
    }

    /// <summary>The Merged Cells that touch ranges made cells again (ADR-0877).</summary>
    internal sealed class UnmergeEdit(IReadOnlyList<CellRange> ranges) : SheetEdit
    {
        internal override SheetRefusal? CheckProtected(Sheet sheet) => sheet.ProtectedRefusal();

        internal override IReadOnlyList<CellRange> Ranges => ranges;

        internal override SheetStep Apply(Sheet sheet)
        {
            var before = sheet.MergedCells;
            var after = before.Without(ranges);
            return new SheetStep(sheet, sheet.PutMergedCells(after), s => s.PutMergedCells(before), s => s.PutMergedCells(after));
        }
    }

    /// <summary>A rename: undone by the old name and the Formulas it rewrote put back.</summary>
    internal sealed class RenameEdit(string name) : SheetEdit
    {
        internal override SheetRefusal? Check(Sheet sheet) => sheet.Workbook.NameTaken(name, sheet);

        internal override SheetStep Apply(Sheet sheet)
        {
            var outcome = sheet.ApplyRename(name);
            return new SheetStep(sheet, outcome.Change, s => s.UndoRename(outcome), s => s.ApplyRename(name).Change);
        }
    }

    /// <summary>
    /// An operation on the Workbook's Sheets rather than on one Sheet's cells (ADR-0331). Done through
    /// <see cref="Sheet.Do"/>, its step reports what it changed on that Sheet.
    /// </summary>
    internal abstract class WorkbookEdit : SheetEdit
    {
        /// <summary>What doing it changed on the Sheet it names, and how to undo and redo it.</summary>
        internal sealed record Done(Sheet Sheet, SheetChange Change, Func<SheetChange> Undo, Func<SheetChange> Redo);

        internal abstract SheetRefusal? Check(Workbook workbook, Sheet sheet);

        internal abstract Done Apply(Workbook workbook, Sheet sheet);

        internal override SheetRefusal? Check(Sheet sheet) => Check(sheet.Workbook, sheet);

        internal override SheetStep Apply(Sheet sheet)
        {
            var done = Apply(sheet.Workbook, sheet);
            return new SheetStep(done.Sheet, done.Change, _ => done.Undo(), _ => done.Redo());
        }

        /// <summary>
        /// A new Sheet's step, an insertion's or a copy's: undone, the Sheet is taken out and the count of Sheets
        /// made put back (<see cref="Workbook.UncountSheetMade"/>); redone, it is put back and counted again.
        /// </summary>
        private protected static Done Counted(Workbook workbook, Sheet made, int index, int? numbered, int counted, SheetChange change, HeldNames namesBefore)
        {
            var namesAfter = workbook.Held;
            return new(made, change, () =>
            {
                workbook.HoldNames(namesBefore);
                workbook.UncountSheetMade(counted);
                return workbook.TakeOut(made, delete: false, new Workbook.RewrittenFormulas());
            }, () =>
            {
                workbook.HoldNames(namesAfter);
                workbook.CountSheetMade(numbered);
                return workbook.Reinsert(made, index);
            });
        }

        private protected static int CheckIndex(int index, int count)
        {
            ArgumentOutOfRangeException.ThrowIfGreaterThan(index, count - 1, nameof(index));
            return index;
        }
    }

    internal sealed class InsertSheetEdit(string? name, bool before) : WorkbookEdit
    {
        internal override SheetRefusal? Check(Workbook workbook, Sheet sheet) => name is null ? null : workbook.NameTaken(name, null);

        internal override Done Apply(Workbook workbook, Sheet sheet)
        {
            var index = workbook.IndexOf(sheet) + (before ? 0 : 1);
            int? numbered = name is null ? workbook.NextSheetNumber() : null;
            var counted = workbook.CountSheetMade(numbered);
            var inserted = workbook.InsertSheet(index, name ?? Workbook.SheetName(numbered!.Value), out var change);
            return Counted(workbook, inserted, index, numbered, counted, change, workbook.Held);
        }
    }

    internal sealed class DeleteSheetEdit : WorkbookEdit
    {
        internal override SheetRefusal? Check(Workbook workbook, Sheet sheet) =>
            workbook.Sheets.Count == 1 ? new SheetRefusal(SheetRefusalReason.LastSheet, $"'{sheet.Name}' is the Workbook's only Sheet, and a Workbook holds at least one.")
            // Every other Sheet hidden, it is the only one shown, and a Workbook shows one (ADR-0735).
            : !sheet.IsHidden && workbook.Sheets.All(other => other == sheet || other.IsHidden)
                ? new SheetRefusal(SheetRefusalReason.LastSheet, $"'{sheet.Name}' is the only Sheet shown, and a Workbook shows at least one.")
            : null;

        internal override Done Apply(Workbook workbook, Sheet sheet)
        {
            var index = workbook.IndexOf(sheet);
            var shown = workbook.Shown == sheet;
            var rewritten = new Workbook.RewrittenFormulas();
            var names = workbook.Held;
            var change = workbook.TakeOut(sheet, delete: true, rewritten);
            return new Done(sheet, change, () =>
            {
                workbook.HoldNames(names);
                return workbook.PutBack(sheet, index, rewritten, shown);
            }, () =>
            {
                rewritten.Clear();
                return workbook.TakeOut(sheet, delete: true, rewritten);
            });
        }
    }

    internal sealed class MoveSheetEdit(int index) : WorkbookEdit
    {
        internal override SheetRefusal? Check(Workbook workbook, Sheet sheet) => null;

        internal override Done Apply(Workbook workbook, Sheet sheet)
        {
            var to = CheckIndex(index, workbook.Sheets.Count);
            var from = workbook.IndexOf(sheet);
            if (from == to) return new Done(sheet, SheetChange.None, () => SheetChange.None, () => SheetChange.None);
            var rewritten = new Workbook.RewrittenFormulas();
            var names = workbook.Held;
            var change = workbook.Move(sheet, to, rewritten);
            return new Done(sheet, change, () =>
            {
                workbook.HoldNames(names);
                return workbook.MoveBack(sheet, from, rewritten);
            }, () =>
            {
                rewritten.Clear();
                return workbook.Move(sheet, to, rewritten);
            });
        }
    }

    internal sealed class CopySheetEdit(int? index) : WorkbookEdit
    {
        internal override SheetRefusal? Check(Workbook workbook, Sheet sheet) => null;

        internal override Done Apply(Workbook workbook, Sheet sheet)
        {
            var at = index is { } given ? CheckIndex(given, workbook.Sheets.Count + 1) : workbook.IndexOf(sheet) + 1;
            var counted = workbook.CountSheetMade(null);
            var names = workbook.Held;
            var copy = workbook.Copy(sheet, at, workbook.CopyName(sheet.Name), out var change);
            return Counted(workbook, copy, at, null, counted, change, names);
        }
    }

    /// <summary>A Defined Name defined, given another meaning or deleted (ADR-0832).</summary>
    internal sealed class NameEdit(string name, Entry? refersTo, bool ofSheet) : WorkbookEdit
    {
        internal override SheetRefusal? Check(Workbook workbook, Sheet sheet)
        {
            var scope = ofSheet ? sheet : null;
            if (refersTo is null)
            {
                if (!workbook.Held.Names.Any(n => n.Scope == scope && string.Equals(n.Name, name, StringComparison.OrdinalIgnoreCase)))
                {
                    return new SheetRefusal(SheetRefusalReason.NameNotDefined, $"{(ofSheet ? $"The Sheet '{sheet.Name}'" : "The Workbook")} defines no name '{name}'.");
                }
                return workbook.WhyNotWithout(name, scope) is { } whyNot ? new SheetRefusal(SheetRefusalReason.NameCannotBeDefined, whyNot) : null;
            }
            return workbook.WhyNotAName(name, scope, Workbook.Qualified(refersTo, sheet)) is { } why ? new SheetRefusal(SheetRefusalReason.NameCannotBeDefined, why) : null;
        }

        internal override Done Apply(Workbook workbook, Sheet sheet)
        {
            var before = workbook.Held;
            var after = workbook.NamesWith(name, ofSheet ? sheet : null, refersTo is null ? null : Workbook.Qualified(refersTo, sheet));
            return new Done(sheet, Set(after), () => Set(before), () => Set(after));

            SheetChange Set(HeldNames names)
            {
                sheet.CountChange();
                return workbook.SetNames(sheet, names);
            }
        }
    }

    /// <summary>A Sheet Table defined over <paramref name="range"/>, or for none named <paramref name="newName"/>, or for neither made a range again (ADR-0833).</summary>
    internal sealed class TableEdit(string name, CellRange? range, bool hasHeaders, bool hasTotals, string? newName) : WorkbookEdit
    {
        internal override SheetRefusal? Check(Workbook workbook, Sheet sheet)
        {
            var was = workbook.TableNamed(name);
            if (range is null && was is null) return new SheetRefusal(SheetRefusalReason.TableNotDefined, $"The Workbook has no table named '{name}'.");
            return TableOf(sheet, was) is { } table && workbook.WhyNotTable(table, range is null ? was : null) is { } why ? new SheetRefusal(SheetRefusalReason.TableCannotBeDefined, why) : null;
        }

        internal override SheetRefusal? CheckProtected(Sheet sheet) => sheet.ProtectedRefusal();

        internal override Done Apply(Workbook workbook, Sheet sheet)
        {
            var was = range is null ? workbook.TableNamed(name) : null;
            var set = workbook.SetTable(sheet, was, TableOf(sheet, was));
            return new Done(sheet, set.Change, set.Undo, set.Redo);
        }

        private HeldTable? TableOf(Sheet sheet, HeldTable? was)
        {
            if (range is not { } cells) return newName is null ? null : was! with { Table = was.Table with { Name = newName } };
            var columns = cells.IsWholeRows ? [] : Enumerable.Range(cells.First.Column, cells.ColumnCount)
                .Select(column => hasHeaders ? sheet.HeaderText(new CellAddress(cells.First.Row, column)) : null).ToList();
            return new HeldTable(new object(), sheet, new SheetTable(name, cells, SheetTables.NamedByHeader(columns, [])) { HasHeaders = hasHeaders, HasTotals = hasTotals });
        }
    }

    /// <summary>An operation refused before anything was computed for it.</summary>
    internal sealed class RefusedEdit(SheetRefusal refusal) : SheetEdit
    {
        internal override SheetRefusal? Check(Sheet sheet) => refusal;

        internal override SheetStep Apply(Sheet sheet) => throw new SheetRefusedException(refusal);
    }

    /// <summary>
    /// An insertion or deletion: undone by the inverse edit, then putting back the Formulas it
    /// rewrote and the cells it dropped, exactly as they were — the inverse alone does not restore
    /// a range a deletion shrank, nor a Reference it made <c>#REF!</c>.
    /// </summary>
    internal sealed class StructureEdit(StructuralEdit edit) : SheetEdit
    {
        internal override SheetRefusal? Check(Sheet sheet) => sheet.CheckStructural(edit);

        internal override SheetRefusal? CheckProtected(Sheet sheet) => sheet.ProtectedRefusal();

        internal override (int First, int Last)? InsertedRows => edit.IsInsert && edit.Axis == SheetAxis.Rows ? (edit.Start, edit.Start + edit.Count - 1) : null;

        // The whole rows or columns inserted, or deleted.
        internal override IReadOnlyList<CellRange> Ranges => edit.Axis == SheetAxis.Rows
            ? [CellRange.WholeRows(edit.Start, edit.Start + edit.Count - 1)]
            : [CellRange.WholeColumns(edit.Start, edit.Start + edit.Count - 1)];

        internal override SheetStep Apply(Sheet sheet)
        {
            var outcome = sheet.Restructure(edit);
            return new SheetStep(sheet, outcome.Change, s => s.Unrestructure(edit, outcome), s => s.Restructure(edit).Change);
        }
    }
}
