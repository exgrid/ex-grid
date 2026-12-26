using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Xunit;
using static ExGrid.Data.Xlsx.Tests.Fixtures;

namespace ExGrid.Data.Xlsx.Tests.Cases;

/// <summary>
/// What the shared .xlsx cases write — a file, a workbook written step by step, text and colours — read into ExGrid.Data.Xlsx's
/// own types, and what the reader gives written as a case expects it. ExSheet.Xlsx's case runner compiles this file too, so
/// that its cases write a file, and read one back, as these do.
/// </summary>
public partial class XlsxCaseTests
{
    internal static readonly string[] AllAspects = ["workbook", "sharedStrings", "styles", "theme", "sheets", "batches", "comments"];

    /// <summary>Takes one step of a write case; true when the step completed the workbook.</summary>
    internal static async Task<bool> Step(XlsxWriter writer, JsonObject step)
    {
        var (verb, argument) = step.Single(p => p.Key is not ("columns" or "visibility" or "protected" or "frozen" or "hiddenRows" or "rowHeights" or "outline"));
        switch (verb)
        {
            case "addSheet":
                var columns = step["columns"]?.AsArray().Select(c => ColumnInput(c!.AsObject())).ToList();
                var visibility = step["visibility"] is { } v ? Enum.Parse<XlsxSheetVisibility>((string)v!, ignoreCase: true) : XlsxSheetVisibility.Visible;
                var frozenPanes = step["frozen"] is JsonArray frozen ? new XlsxFrozenPanes((int)frozen[0]!, (int)frozen[1]!) : null;
                XlsxRowRun[]? hiddenRows = step["hiddenRows"] is JsonArray runs ? [.. runs.Select(r => new XlsxRowRun((int)r![0]!, (int)r[1]!))] : null;
                XlsxRowHeightRun[]? rowHeights = step["rowHeights"] is JsonArray heights
                    ? [.. heights.Select(r => new XlsxRowHeightRun((int)r![0]!, (int)r[1]!, (double)r[2]!))] : null;
                var outlined = step["outline"] is JsonObject outline ? OutlineInput(outline) : null;
                LastSheet.AddOrUpdate(writer, hiddenRows is not null || rowHeights is not null || outlined is not null
                    ? writer.AddSheet(Text(argument!), new XlsxSheetOptions
                    {
                        Columns = columns, Visibility = visibility, Frozen = frozenPanes, HiddenRows = hiddenRows, RowHeights = rowHeights, Outline = outlined,
                    })
                    : frozenPanes is not null
                        ? writer.AddSheet(Text(argument!), frozenPanes, columns, visibility)
                        : writer.AddSheet(Text(argument!), columns, visibility));
                if ((bool?)step["protected"] == true)
                    Last(writer).Protect();
                return false;
            case "write":
                Last(writer).Write(CellInput(argument!.AsObject()));
                return false;
            case "writeAll":
                await Last(writer).WriteAsync([.. argument!.AsArray().Select(c => CellInput(c!.AsObject()))], Token);
                return false;
            case "writeRow":
                var row = argument!.AsArray();
                Last(writer).WriteRow(new XlsxRow((int)row[0]!, (int)row[1]!));
                return false;
            case "addTable":
                Last(writer).AddTable(TableInput(argument!.AsObject()));
                return false;
            case "addPivotTable":
                Last(writer).AddPivotTable(new XlsxPivotTable(Text(Must(argument!.AsObject(), "definition")), Text(Must(argument.AsObject(), "cache"))));
                return false;
            case "autoFilter":
                Last(writer).AutoFilter(AutoFilterInput(argument!.AsObject()));
                return false;
            case "conditionalFormat":
                Last(writer).AddConditionalFormat(ConditionalFormatInput(argument!.AsObject()));
                return false;
            case "dataValidation":
                Last(writer).AddDataValidation(DataValidationInput(argument!.AsObject()));
                return false;
            case "note":
                Last(writer).AddNote(NoteInput(argument!.AsObject()));
                return false;
            case "commentThread":
                Last(writer).AddCommentThread(ThreadInput(argument!.AsObject()));
                return false;
            case "mergeCells":
                Last(writer).MergeCells([.. argument!.AsArray().Select(corners => new XlsxMergedCell((int)corners![0]!, (int)corners[1]!, (int)corners[2]!, (int)corners[3]!))]);
                return false;
            case "flush":
                await Last(writer).FlushAsync(Token);
                return false;
            case "complete":
                await writer.CompleteAsync(Token);
                return true;
            default:
                throw new InvalidOperationException($"'{verb}' is not a write step.");
        }
    }

    internal static XlsxSheetWriter Last(XlsxWriter writer)
        => LastSheet.TryGetValue(writer, out var sheet) ? sheet : throw new InvalidOperationException("The case writes before it adds a sheet.");

    // The sheet each writer added last: a step writes to it, as the cases say.
    internal static readonly System.Runtime.CompilerServices.ConditionalWeakTable<XlsxWriter, XlsxSheetWriter> LastSheet = [];

    internal static JsonArray PartsOf(byte[] file)
    {
        using var zip = new ZipArchive(new MemoryStream(file), ZipArchiveMode.Read);
        return new JsonArray([.. zip.Entries.Select(e =>
        {
            using var reader = new StreamReader(e.Open(), Encoding.UTF8);
            return (JsonNode)new JsonArray(e.FullName, reader.ReadToEnd().ReplaceLineEndings("\n"));
        })]);
    }

    internal static XlsxWriteOptions WriteOptions(JsonObject? options)
    {
        var given = options ?? [];
        Known(given, "styles", "activeSheet", "date1904", "fullCalculationOnLoad", "definedNames", "maxUncompressedBytes");
        return new XlsxWriteOptions
        {
            Styles = given["styles"] is JsonObject styles ? StylesInput(styles) : null,
            ActiveSheet = (int?)given["activeSheet"] ?? 0,
            Date1904 = (bool?)given["date1904"] ?? false,
            FullCalculationOnLoad = (bool?)given["fullCalculationOnLoad"] ?? false,
            DefinedNames = given["definedNames"] is JsonArray names
                ? [.. names.Select(n => new XlsxDefinedName(
                    Text(Must(n!.AsObject(), "name")), Text(Must(n.AsObject(), "text")), (int?)n["localSheet"], (bool?)n["hidden"] ?? false))]
                : null,
            MaxUncompressedBytes = given["maxUncompressedBytes"] is { } max ? (long)max : XlsxReadOptions.DefaultMaxUncompressedBytes,
        };
    }

    /// <summary>Fails a case whose object names a key the cases do not.</summary>
    internal static void Known(JsonObject given, params string[] keys)
    {
        if (given.FirstOrDefault(p => !keys.Contains(p.Key)) is { Key: { } unknown })
            throw new InvalidOperationException($"'{unknown}' is not a key the cases name here.");
    }

    internal static XlsxCell CellInput(JsonObject cell)
    {
        Assert.True(XlsxCellReference.TryParse((string)Must(cell, "at")!, out var row, out var column));
        foreach (var key in cell.Select(p => p.Key))
        {
            if (key is not ("at" or "type" or "value" or "text" or "formula" or "style"))
                throw new InvalidOperationException($"'{key}' is not a key of a cell.");
        }
        return new XlsxCell(row, column, Enum.Parse<XlsxCellType>((string)Must(cell, "type")!, ignoreCase: true),
            OptionalText(cell["value"]), OptionalText(cell["text"]),
            cell["formula"] is JsonObject formula ? FormulaInput(formula) : null,
            (int?)cell["style"] ?? 0);
    }

    internal static XlsxFormula FormulaInput(JsonObject formula) => new(
        Text(Must(formula, "text")),
        formula["kind"] is { } kind ? Enum.Parse<XlsxFormulaKind>((string)kind!, ignoreCase: true) : XlsxFormulaKind.Normal,
        OptionalText(formula["ref"]),
        (int?)formula["si"],
        (bool?)formula["dynamic"] ?? false);

    internal static XlsxColumn ColumnInput(JsonObject column) => new(
        (int)Must(column, "first"), (int)Must(column, "last"), (double?)column["width"],
        (bool?)column["hidden"] ?? false, (int?)column["style"] ?? 0, (bool?)column["bestFit"] ?? false, (bool?)column["customWidth"] ?? true)
        {
            OutlineLevel = (int?)column["outlineLevel"] ?? 0,
            Collapsed = (bool?)column["collapsed"] ?? false,
        };

    /// <summary>A sheet's outline to write: <c>{"rows": [[first, last, level, collapsed], …], "summaryAbove": true, "summaryLeft": true}</c>.</summary>
    private static XlsxOutline OutlineInput(JsonObject outline) =>
        new([.. (outline["rows"]?.AsArray() ?? []).Select(run => new XlsxOutlineRun((int)run![0]!, (int)run[1]!, (int)run[2]!, (bool)run[3]!))],
            (bool?)outline["summaryAbove"] ?? false, (bool?)outline["summaryLeft"] ?? false);

    internal static XlsxTable TableInput(JsonObject table) => new(
        Text(Must(table, "name")), (int)Must(table, "headerRow"), (int)Must(table, "firstColumn"),
        [.. Must(table, "columns").AsArray().Select(c => Text(c!))], (int)Must(table, "dataRows"))
    {
        AutoFilter = (bool?)table["autoFilter"] ?? true,
    };

    /// <summary>An AutoFilter as read, as a case expects it: the model's shape, each column's filter with its <c>kind</c>.</summary>
    private static JsonObject AutoFilterAnswer(XlsxAutoFilterRead read) => new()
    {
        ["reference"] = read.Reference,
        ["filter"] = read.Filter is not { } filter ? null : new JsonObject
        {
            ["headerRow"] = filter.HeaderRow,
            ["firstColumn"] = filter.FirstColumn,
            ["lastRow"] = filter.LastRow,
            ["lastColumn"] = filter.LastColumn,
            ["columns"] = new JsonArray([.. filter.Columns.Select(column => (JsonNode)(column switch
            {
                XlsxValueFilter values => new JsonObject
                {
                    ["kind"] = "values",
                    ["column"] = values.Column,
                    ["values"] = new JsonArray([.. values.Values.Select(v => (JsonNode)v)]),
                    ["blanks"] = values.Blanks,
                },
                XlsxCustomFilters custom => new JsonObject
                {
                    ["kind"] = "custom",
                    ["column"] = custom.Column,
                    ["conditions"] = new JsonArray([.. custom.Conditions.Select(c => (JsonNode)new JsonObject
                    {
                        ["operator"] = OperatorAnswer(c.Operator),
                        ["value"] = c.Value,
                    })]),
                    ["and"] = custom.And,
                },
                _ => throw new InvalidOperationException($"{column.GetType().Name} is no AutoFilter column."),
            }))]),
        },
        ["notRead"] = new JsonArray([.. read.NotRead.Select(name => (JsonNode)name)]),
    };

    private static string OperatorAnswer(XlsxFilterOperator op) => op switch
    {
        XlsxFilterOperator.Equal => "equal",
        XlsxFilterOperator.NotEqual => "notEqual",
        XlsxFilterOperator.GreaterThan => "greaterThan",
        XlsxFilterOperator.GreaterThanOrEqual => "greaterThanOrEqual",
        XlsxFilterOperator.LessThan => "lessThan",
        XlsxFilterOperator.LessThanOrEqual => "lessThanOrEqual",
        _ => throw new InvalidOperationException($"{op} is no operator."),
    };

    /// <summary>An AutoFilter as a case writes it, the model's shape: each column's filter with its <c>kind</c>.</summary>
    internal static XlsxAutoFilter AutoFilterInput(JsonObject filter) => new(
        (int)Must(filter, "headerRow"), (int)Must(filter, "firstColumn"), (int)Must(filter, "lastRow"), (int)Must(filter, "lastColumn"),
        [.. Must(filter, "columns").AsArray().Select(item =>
        {
            var column = item!.AsObject();
            return Text(Must(column, "kind")) switch
            {
                "values" => (XlsxFilterColumn)new XlsxValueFilter((int)Must(column, "column"), [.. Must(column, "values").AsArray().Select(v => Text(v!))], (bool)Must(column, "blanks")),
                "custom" => new XlsxCustomFilters((int)Must(column, "column"),
                    [.. Must(column, "conditions").AsArray().Select(c => new XlsxCustomFilter(OperatorInput(Text(Must(c!.AsObject(), "operator"))), Text(Must(c.AsObject(), "value"))))],
                    (bool)Must(column, "and")),
                var kind => throw new InvalidOperationException($"'{kind}' is no kind of AutoFilter column."),
            };
        })]);

    /// <summary>A Custom AutoFilter's operator as the file names it; one the file does not know is passed on as no operator, for the writer to refuse.</summary>
    private static XlsxFilterOperator OperatorInput(string name) => name switch
    {
        "equal" => XlsxFilterOperator.Equal,
        "notEqual" => XlsxFilterOperator.NotEqual,
        "greaterThan" => XlsxFilterOperator.GreaterThan,
        "greaterThanOrEqual" => XlsxFilterOperator.GreaterThanOrEqual,
        "lessThan" => XlsxFilterOperator.LessThan,
        "lessThanOrEqual" => XlsxFilterOperator.LessThanOrEqual,
        _ => (XlsxFilterOperator)(-1),
    };

    /// <summary>A colour in the model's shape: its kind, its value and its tint.</summary>
    private static JsonObject ColorAnswer(XlsxColor color)
    {
        var shown = new JsonObject { ["kind"] = Name(color.Kind) };
        if (color.Kind != XlsxColorKind.Automatic)
            shown["value"] = color.Kind == XlsxColorKind.Rgb ? Hex(color.Value) : color.Value;
        if (color.Tint != 0)
            shown["tint"] = color.Tint;
        return shown;
    }

    /// <summary>A worksheet's conditional formats as read, as a case expects them: the model's shape, what a rule leaves at its default left out.</summary>
    private static JsonObject ConditionalFormatsAnswer(XlsxConditionalFormatsRead read) => new()
    {
        ["formats"] = new JsonArray([.. read.Formats.Select(f => (JsonNode)ConditionalFormatAnswer(f))]),
        ["notRead"] = new JsonArray([.. read.NotRead.Select(name => (JsonNode)name)]),
    };

    private static JsonObject ValueAnswer(XlsxConditionalValue value)
    {
        var stands = new JsonObject { ["type"] = Name(value.Type) };
        if (value.Value is { } at) stands["value"] = at;
        if (!value.GreaterOrEqual) stands["greaterOrEqual"] = false;
        return stands;
    }

    private static JsonObject DataBarAnswer(XlsxDataBar bar)
    {
        var shown = new JsonObject { ["min"] = ValueAnswer(bar.Min), ["max"] = ValueAnswer(bar.Max), ["color"] = ColorAnswer(bar.Color) };
        if (bar.MinLength != 0) shown["minLength"] = bar.MinLength;
        if (bar.MaxLength != 100) shown["maxLength"] = bar.MaxLength;
        if (!bar.ShowValue) shown["showValue"] = false;
        if (!bar.Gradient) shown["gradient"] = false;
        if (bar.BorderColor is { } border) shown["borderColor"] = ColorAnswer(border);
        if (bar.NegativeColor is { } negative) shown["negativeColor"] = ColorAnswer(negative);
        if (bar.NegativeBorderColor is { } outline) shown["negativeBorderColor"] = ColorAnswer(outline);
        if (bar.AxisPosition != XlsxDataBarAxisPosition.Automatic) shown["axisPosition"] = Name(bar.AxisPosition);
        if (bar.AxisColor is { } axis) shown["axisColor"] = ColorAnswer(axis);
        if (bar.Direction != XlsxDataBarDirection.Context) shown["direction"] = Name(bar.Direction);
        return shown;
    }

    private static XlsxConditionalValue ValueInput(JsonNode? value) =>
        new(Enum.Parse<XlsxConditionalValueType>((string)value!["type"]!, ignoreCase: true), OptionalText(value["value"]), (bool?)value["greaterOrEqual"] ?? true);

    /// <summary>An icon set's name in a file: <c>3Arrows</c>.</summary>
    private static string IconSetText(XlsxIconSetType set) => set.ToString()
        .Replace("Three", "3", StringComparison.Ordinal).Replace("Four", "4", StringComparison.Ordinal).Replace("Five", "5", StringComparison.Ordinal);

    private static XlsxIconSetType IconSetInput(JsonNode? name) => Enum.GetValues<XlsxIconSetType>().Single(set => IconSetText(set) == (string?)name);

    private static XlsxDataBar DataBarInput(JsonObject bar)
    {
        Known(bar, "min", "max", "minLength", "maxLength", "showValue", "gradient", "axisPosition", "direction", "color", "borderColor", "negativeColor",
            "negativeBorderColor", "axisColor");
        return new XlsxDataBar(ValueInput(bar["min"]), ValueInput(bar["max"]), ColorInput(bar["color"])!.Value)
        {
            MinLength = (int?)bar["minLength"] ?? 0,
            MaxLength = (int?)bar["maxLength"] ?? 100,
            ShowValue = (bool?)bar["showValue"] ?? true,
            Gradient = (bool?)bar["gradient"] ?? true,
            BorderColor = ColorInput(bar["borderColor"]),
            NegativeColor = ColorInput(bar["negativeColor"]),
            NegativeBorderColor = ColorInput(bar["negativeBorderColor"]),
            AxisPosition = bar["axisPosition"] is { } axis ? Enum.Parse<XlsxDataBarAxisPosition>((string)axis!, ignoreCase: true) : XlsxDataBarAxisPosition.Automatic,
            AxisColor = ColorInput(bar["axisColor"]),
            Direction = bar["direction"] is { } way ? Enum.Parse<XlsxDataBarDirection>((string)way!, ignoreCase: true) : XlsxDataBarDirection.Context,
        };
    }

    private static XlsxIconSet IconsInput(JsonObject set) => new(IconSetInput(Must(set, "set")), [.. Must(set, "values").AsArray().Select(ValueInput)])
    {
        Reverse = (bool?)set["reverse"] ?? false,
        ShowValue = (bool?)set["showValue"] ?? true,
        Icons = set["icons"] is JsonArray icons
            ? [.. icons.Select(icon => icon is null ? (XlsxIcon?)null : new XlsxIcon(IconSetInput(icon["set"]), (int)icon["index"]!))]
            : null,
    };

    private static JsonObject ConditionalFormatAnswer(XlsxConditionalFormat rule)
    {
        var shown = new JsonObject { ["reference"] = rule.Reference, ["type"] = Name(rule.Type), ["priority"] = rule.Priority };
        if (rule.StopIfTrue) shown["stopIfTrue"] = true;
        if (rule.Operator is { } op) shown["operator"] = Name(op);
        if (rule.Formulas.Count > 0) shown["formulas"] = new JsonArray([.. rule.Formulas.Select(f => (JsonNode)f)]);
        if (rule.Text is { } text) shown["text"] = text;
        if (rule.TimePeriod is { } period) shown["timePeriod"] = Name(period);
        if (rule.Rank is { } rank) shown["rank"] = rank;
        if (rule.Percent) shown["percent"] = true;
        if (rule.Bottom) shown["bottom"] = true;
        if (!rule.AboveAverage) shown["aboveAverage"] = false;
        if (rule.EqualAverage) shown["equalAverage"] = true;
        if (rule.StdDev is { } deviations) shown["stdDev"] = deviations;
        if (rule.ColorScale.Count > 0)
        {
            shown["colorScale"] = new JsonArray([.. rule.ColorScale.Select(point =>
            {
                var stands = new JsonObject { ["type"] = Name(point.Type) };
                if (point.Value is { } value) stands["value"] = value;
                stands["color"] = ColorAnswer(point.Color);
                return (JsonNode)stands;
            })]);
        }
        if (rule.DataBar is { } bar) shown["dataBar"] = DataBarAnswer(bar);
        if (rule.IconSet is { } set)
        {
            var icons = new JsonObject { ["set"] = IconSetText(set.Set), ["values"] = new JsonArray([.. set.Values.Select(v => (JsonNode)ValueAnswer(v))]) };
            if (set.Reverse) icons["reverse"] = true;
            if (!set.ShowValue) icons["showValue"] = false;
            if (set.Icons is { } own)
                icons["icons"] = new JsonArray([.. own.Select(icon => icon is { } known ? new JsonObject { ["set"] = IconSetText(known.Set), ["index"] = known.Index } : null)]);
            shown["iconSet"] = icons;
        }
        if (rule.Format is { } format) shown["format"] = DifferentialAnswer(format);
        if (rule.IsExtension) shown["isExtension"] = true;
        return shown;
    }

    private static JsonObject DifferentialAnswer(XlsxDifferentialFormat format)
    {
        var shown = new JsonObject();
        if (format.NumberFormat is { } code) shown["numberFormat"] = code;
        if (format.Font is { } font)
        {
            var parts = new JsonObject();
            if (font.Bold is { } bold) parts["bold"] = bold;
            if (font.Italic is { } italic) parts["italic"] = italic;
            if (font.Underline is { } underline) parts["underline"] = Name(underline);
            if (font.Strike is { } strike) parts["strike"] = strike;
            if (font.Color is { } color) parts["color"] = ColorAnswer(color);
            shown["font"] = parts;
        }
        if (format.Fill is { } fill)
        {
            var parts = new JsonObject { ["pattern"] = fill.Pattern };
            if (fill.Foreground is { } foreground) parts["foreground"] = ColorAnswer(foreground);
            if (fill.Background is { } background) parts["background"] = ColorAnswer(background);
            if (fill.IsGradient) parts["gradient"] = true;
            shown["fill"] = parts;
        }
        if (format.Border is { } border)
        {
            static JsonObject Edge(XlsxBorderEdge edge)
            {
                var drawn = new JsonObject { ["style"] = Name(edge.Style) };
                if (edge.Color is { } color) drawn["color"] = ColorAnswer(color);
                return drawn;
            }
            var parts = new JsonObject
            {
                ["left"] = Edge(border.Left), ["right"] = Edge(border.Right), ["top"] = Edge(border.Top), ["bottom"] = Edge(border.Bottom),
                ["diagonal"] = Edge(border.Diagonal),
            };
            if (border.DiagonalUp) parts["diagonalUp"] = true;
            if (border.DiagonalDown) parts["diagonalDown"] = true;
            shown["border"] = parts;
        }
        return shown;
    }

    /// <summary>What a worksheet says about its cells as read, as a case expects it: the model's shape, each cell by its place, what one
    /// leaves at its default left out.</summary>
    private static JsonObject CommentsAnswer(XlsxCommentsRead read) => new()
    {
        ["notes"] = new JsonArray([.. read.Notes.Select(NoteAnswer)]),
        ["threads"] = new JsonArray([.. read.Threads.Select(ThreadAnswer)]),
        ["notRead"] = new JsonArray([.. read.NotRead.Select(name => (JsonNode)name)]),
    };

    private static JsonNode NoteAnswer(XlsxNote note)
    {
        var shown = new JsonObject { ["at"] = XlsxCellReference.Format(note.Row, note.Column), ["author"] = note.Author, ["text"] = note.Text };
        if (note.IsOpen)
            shown["isOpen"] = true;
        if (note.IsRich)
            shown["isRich"] = true;
        return shown;
    }

    private static JsonNode ThreadAnswer(XlsxCommentThread thread)
    {
        var shown = new JsonObject
        {
            ["at"] = XlsxCellReference.Format(thread.Row, thread.Column),
            ["comments"] = new JsonArray([.. thread.Comments.Select(CommentAnswer)]),
        };
        if (thread.IsResolved)
            shown["isResolved"] = true;
        return shown;
    }

    private static JsonNode CommentAnswer(XlsxComment comment)
    {
        var shown = new JsonObject();
        if (comment.Author is { } author)
        {
            var person = new JsonObject { ["name"] = author.Name };
            if (author.UserId is { } userId)
                person["userId"] = userId;
            if (author.ProviderId is { } providerId)
                person["providerId"] = providerId;
            shown["author"] = person;
        }
        if (comment.Posted is { } posted)
            shown["posted"] = posted;
        shown["text"] = comment.Text;
        if (comment.Id is { } id)
            shown["id"] = id;
        if (comment.HasMentions)
            shown["hasMentions"] = true;
        return shown;
    }

    /// <summary>A Note as a case writes it, the shape <see cref="NoteAnswer"/> writes.</summary>
    internal static XlsxNote NoteInput(JsonObject note)
    {
        Known(note, "at", "author", "text", "isOpen");
        var (row, column) = CommentPlace(note);
        return new XlsxNote(row, column, Text(Must(note, "author")), Text(Must(note, "text"))) { IsOpen = (bool?)note["isOpen"] ?? false };
    }

    /// <summary>A thread as a case writes it, the shape <see cref="ThreadAnswer"/> writes.</summary>
    internal static XlsxCommentThread ThreadInput(JsonObject thread)
    {
        Known(thread, "at", "comments", "isResolved");
        var (row, column) = CommentPlace(thread);
        return new XlsxCommentThread(row, column, [.. Must(thread, "comments").AsArray().Select(c => CommentInput(c!.AsObject()))])
        {
            IsResolved = (bool?)thread["isResolved"] ?? false,
        };
    }

    private static XlsxComment CommentInput(JsonObject comment)
    {
        Known(comment, "author", "posted", "text", "id");
        XlsxPerson? author = null;
        if (comment["author"] is JsonObject person)
        {
            Known(person, "name", "userId", "providerId");
            author = new XlsxPerson(Text(Must(person, "name")), OptionalText(person["userId"]), OptionalText(person["providerId"]));
        }
        return new XlsxComment(author, (string?)comment["posted"], Text(Must(comment, "text"))) { Id = (string?)comment["id"] };
    }

    /// <summary>The cell a Note or a thread is on: its <c>at</c>, or a <c>[row, column]</c> no sheet has.</summary>
    private static (int Row, int Column) CommentPlace(JsonObject on)
    {
        if (Must(on, "at") is JsonArray place)
            return ((int)place[0]!, (int)place[1]!);
        Assert.True(XlsxCellReference.TryParse((string)on["at"]!, out var row, out var column), $"'{on["at"]}' is no cell.");
        return (row, column);
    }

    /// <summary>A worksheet's data validations as read, as a case expects them: the model's shape, what one leaves at its default left out.</summary>
    private static JsonObject DataValidationsAnswer(XlsxDataValidationsRead read) => new()
    {
        ["validations"] = new JsonArray([.. read.Validations.Select(v => (JsonNode)DataValidationAnswer(v))]),
        ["notRead"] = new JsonArray([.. read.NotRead.Select(n => (JsonNode)n)]),
    };

    private static JsonObject DataValidationAnswer(XlsxDataValidation validation)
    {
        var shown = new JsonObject { ["reference"] = validation.Reference, ["type"] = Name(validation.Type) };
        void Flag(string name, bool set)
        {
            if (set)
                shown[name] = true;
        }
        void Said(string name, string? text)
        {
            if (text is not null)
                shown[name] = text;
        }
        if (validation.Operator != XlsxConditionalOperator.Between)
            shown["operator"] = Name(validation.Operator);
        if (validation.Formulas.Count > 0)
            shown["formulas"] = new JsonArray([.. validation.Formulas.Select(f => (JsonNode)f)]);
        Flag("allowBlank", validation.AllowBlank);
        Flag("hidesDropDown", validation.HidesDropDown);
        Flag("showsInputMessage", validation.ShowsInputMessage);
        Flag("showsErrorMessage", validation.ShowsErrorMessage);
        if (validation.ErrorStyle != XlsxDataValidationErrorStyle.Stop)
            shown["errorStyle"] = Name(validation.ErrorStyle);
        Said("errorTitle", validation.ErrorTitle);
        Said("error", validation.Error);
        Said("promptTitle", validation.PromptTitle);
        Said("prompt", validation.Prompt);
        Said("imeMode", validation.ImeMode);
        Flag("isExtension", validation.IsExtension);
        return shown;
    }

    /// <summary>A data validation as a case writes it, the model's shape as <see cref="DataValidationAnswer"/> writes it.</summary>
    internal static XlsxDataValidation DataValidationInput(JsonObject validation)
    {
        Known(validation, "reference", "type", "operator", "formulas", "allowBlank", "hidesDropDown", "showsInputMessage", "showsErrorMessage",
            "errorStyle", "errorTitle", "error", "promptTitle", "prompt", "imeMode", "isExtension");
        return new XlsxDataValidation(Text(Must(validation, "reference")), Enum.Parse<XlsxDataValidationType>((string)Must(validation, "type")!, ignoreCase: true))
        {
            Operator = validation["operator"] is { } op ? Enum.Parse<XlsxConditionalOperator>((string)op!, ignoreCase: true) : XlsxConditionalOperator.Between,
            Formulas = validation["formulas"] is JsonArray formulas ? [.. formulas.Select(f => Text(f!))] : [],
            AllowBlank = (bool?)validation["allowBlank"] ?? false,
            HidesDropDown = (bool?)validation["hidesDropDown"] ?? false,
            ShowsInputMessage = (bool?)validation["showsInputMessage"] ?? false,
            ShowsErrorMessage = (bool?)validation["showsErrorMessage"] ?? false,
            ErrorStyle = validation["errorStyle"] is { } style ? Enum.Parse<XlsxDataValidationErrorStyle>((string)style!, ignoreCase: true) : XlsxDataValidationErrorStyle.Stop,
            ErrorTitle = OptionalText(validation["errorTitle"]),
            Error = OptionalText(validation["error"]),
            PromptTitle = OptionalText(validation["promptTitle"]),
            Prompt = OptionalText(validation["prompt"]),
            ImeMode = (string?)validation["imeMode"],
            IsExtension = (bool?)validation["isExtension"] ?? false,
        };
    }

    /// <summary>A conditional format as a case writes it, the model's shape as <see cref="ConditionalFormatAnswer"/> writes it.</summary>
    internal static XlsxConditionalFormat ConditionalFormatInput(JsonObject rule)
    {
        Known(rule, "reference", "type", "priority", "stopIfTrue", "operator", "formulas", "text", "timePeriod", "rank", "percent", "bottom",
            "aboveAverage", "equalAverage", "stdDev", "colorScale", "dataBar", "iconSet", "format", "isExtension");
        return new XlsxConditionalFormat(Text(Must(rule, "reference")), Enum.Parse<XlsxConditionalFormatType>((string)Must(rule, "type")!, ignoreCase: true), (int)Must(rule, "priority"))
        {
            StopIfTrue = (bool?)rule["stopIfTrue"] ?? false,
            Operator = rule["operator"] is { } op ? Enum.Parse<XlsxConditionalOperator>((string)op!, ignoreCase: true) : null,
            Formulas = rule["formulas"] is JsonArray formulas ? [.. formulas.Select(f => Text(f!))] : [],
            Text = OptionalText(rule["text"]),
            TimePeriod = rule["timePeriod"] is { } period ? Enum.Parse<XlsxTimePeriod>((string)period!, ignoreCase: true) : null,
            Rank = (int?)rule["rank"],
            Percent = (bool?)rule["percent"] ?? false,
            Bottom = (bool?)rule["bottom"] ?? false,
            AboveAverage = (bool?)rule["aboveAverage"] ?? true,
            EqualAverage = (bool?)rule["equalAverage"] ?? false,
            StdDev = (int?)rule["stdDev"],
            ColorScale = rule["colorScale"] is JsonArray points
                ? [.. points.Select(p => new XlsxColorScalePoint(Enum.Parse<XlsxColorScalePointType>((string)p!["type"]!, ignoreCase: true), ColorInput(p["color"])!.Value, OptionalText(p["value"])))]
                : [],
            DataBar = rule["dataBar"] is JsonObject bar ? DataBarInput(bar) : null,
            IconSet = rule["iconSet"] is JsonObject set ? IconsInput(set) : null,
            Format = rule["format"] is JsonObject format ? DifferentialInput(format) : null,
            IsExtension = (bool?)rule["isExtension"] ?? false,
        };
    }

    private static XlsxDifferentialFormat DifferentialInput(JsonObject format)
    {
        Known(format, "numberFormat", "font", "fill", "border");
        return new XlsxDifferentialFormat(
            OptionalText(format["numberFormat"]),
            format["font"] is JsonObject font ? new XlsxDifferentialFont((bool?)font["bold"], (bool?)font["italic"],
                font["underline"] is { } u ? Enum.Parse<XlsxUnderline>((string)u!, ignoreCase: true) : null, (bool?)font["strike"], ColorInput(font["color"])) : null,
            format["fill"] is JsonObject fill ? FillInput(fill) : null,
            format["border"] is JsonObject border ? BorderInput(border) : null);
    }

    private static XlsxFill FillInput(JsonNode fill) => new(
        (string?)fill["pattern"], ColorInput(fill["foreground"]), ColorInput(fill["background"]), (bool?)fill["gradient"] ?? false);

    private static XlsxBorder BorderInput(JsonObject border) => new(
        EdgeInput(Must(border, "left")), EdgeInput(Must(border, "right")), EdgeInput(Must(border, "top")),
        EdgeInput(Must(border, "bottom")), EdgeInput(Must(border, "diagonal")),
        (bool?)border["diagonalUp"] ?? false, (bool?)border["diagonalDown"] ?? false);

    /// <summary>Styles as a case writes them, a list it leaves out taken from <see cref="XlsxStyles.Default"/>.</summary>
    internal static XlsxStyles StylesInput(JsonObject styles)
    {
        var result = XlsxStyles.Default;
        foreach (var (key, value) in styles)
        {
            result = key switch
            {
                "numberFormats" => result with
                {
                    NumberFormats = value!.AsObject().ToDictionary(p => int.Parse(p.Key, CultureInfo.InvariantCulture), p => Text(p.Value!)),
                },
                "fonts" => result with
                {
                    Fonts = [.. value!.AsArray().Select(f => new XlsxFont(
                        OptionalText(f!["name"]), (double?)f["size"], (bool?)f["bold"] ?? false, (bool?)f["italic"] ?? false,
                        f["underline"] is { } u ? Enum.Parse<XlsxUnderline>((string)u!, ignoreCase: true) : XlsxUnderline.None,
                        (bool?)f["strike"] ?? false, ColorInput(f["color"])))],
                },
                "fills" => result with
                {
                    Fills = [.. value!.AsArray().Select(f => FillInput(f!))],
                },
                "borders" => result with
                {
                    Borders = [.. value!.AsArray().Select(b => BorderInput(b!.AsObject()))],
                },
                "cellFormats" => result with
                {
                    CellFormats = [.. value!.AsArray().Select(x => new XlsxCellFormat(
                        (int?)x!["numberFormat"] ?? 0, (int?)x["font"] ?? 0, (int?)x["fill"] ?? 0, (int?)x["border"] ?? 0,
                        x["alignment"] is JsonObject a ? new XlsxAlignment(
                            a["horizontal"] is { } h ? Enum.Parse<XlsxHorizontalAlignment>((string)h!, ignoreCase: true) : XlsxHorizontalAlignment.General,
                            a["vertical"] is { } v ? Enum.Parse<XlsxVerticalAlignment>((string)v!, ignoreCase: true) : XlsxVerticalAlignment.Bottom,
                            (bool?)a["wrapText"] ?? false, (int?)a["indent"] ?? 0, (int?)a["textRotation"] ?? 0, (bool?)a["shrinkToFit"] ?? false) : null)
                    {
                        Protection = x["protection"] is JsonObject p ? new XlsxProtection((bool?)p["locked"] ?? true, (bool?)p["hidden"] ?? false) : null,
                    })],
                },
                "indexedColors" => result with { IndexedColors = value is null ? null : [.. value.AsArray().Select(c => ParseHex((string)c!))] },
                _ => throw new InvalidOperationException($"'{key}' is not a key of styles."),
            };
        }
        return result;
    }

    internal static XlsxBorderEdge EdgeInput(JsonNode edge) => new(
        Enum.Parse<XlsxBorderStyle>((string)Must(edge.AsObject(), "style")!, ignoreCase: true), ColorInput(edge["color"]));

    internal static XlsxColor? ColorInput(JsonNode? color)
    {
        if (color is null)
            return null;
        var kind = Enum.Parse<XlsxColorKind>((string)Must(color.AsObject(), "kind")!, ignoreCase: true);
        var tint = (double?)color["tint"] ?? 0;
        return kind switch
        {
            XlsxColorKind.Automatic => XlsxColor.Automatic,
            XlsxColorKind.Rgb => new XlsxColor(kind, ParseHex((string)Must(color.AsObject(), "value")!), tint),
            _ => new XlsxColor(kind, (uint)Must(color.AsObject(), "value"), tint),
        };
    }

    /// <summary>The file a read case reads, as tests/cases/README.md writes one.</summary>
    internal static byte[] FileOf(JsonObject file)
    {
        if (file["protected"] is JsonObject inner)
        {
            Known(file, "protected", "password", "scheme", "hash", "keyBits", "spinCount", "integrity", "edits", "info", "damage", "sectorSize");
            var scheme = (string?)file["scheme"] ?? "agile";
            return ProtectedFiles.Protect(FileOf(inner), new Protection(
                Text(Must(file, "password")), scheme, (string?)file["hash"] ?? "SHA512", (int?)file["keyBits"] ?? (scheme == "agile" ? 256 : 128),
                (int?)file["spinCount"] ?? 1000, (bool?)file["integrity"] ?? true,
                [.. (file["edits"]?.AsArray() ?? []).Select(edit => (Text(edit![0]!), Text(edit[1]!)))],
                file["info"] is { } info ? Bytes(info) : null, (string?)file["damage"], (int?)file["sectorSize"] ?? 512));
        }
        byte[] bytes;
        if (file["bytes"] is { } pieces)
            bytes = Bytes(pieces);
        else if (file["ole"] is { } names)
            bytes = Ole([.. names.AsArray().Select(n => Text(n!))]);
        else if (file["zip"] is { } parts)
            bytes = Zip([.. parts.AsArray().Select(p => (Text(p![0]!), Text(p[1]!)))]);
        else if (file["book"] is JsonObject book)
            bytes = BookOf(book);
        else
            throw new InvalidOperationException($"{file.ToJsonString()} is not a file.");
        if (file["stored"] is { } stored && (bool)stored)
            bytes = Stored(bytes);
        if (file["damage"] is { } damaged)
            bytes = Damage(bytes, (string)damaged!);
        if (file["lie"] is JsonObject lie)
        {
            var part = (string)Must(lie, "part")!;
            Lie(bytes, part, Inflated(bytes, part), (int)Must(lie, "declared"));
        }
        return bytes;
    }

    internal static int Inflated(byte[] zip, string part)
    {
        using var archive = new ZipArchive(new MemoryStream(zip), ZipArchiveMode.Read);
        return checked((int)(archive.GetEntry(part) ?? throw new InvalidOperationException($"The zip has no part '{part}'.")).Length);
    }

    /// <summary>A workbook of one worksheet, laid out as <see cref="Fixtures.Book"/> lays it out.</summary>
    internal static byte[] BookOf(JsonObject book)
    {
        foreach (var key in book.Select(p => p.Key))
        {
            if (key is not ("sheet" or "sheetData" or "head" or "tail" or "sharedStrings" or "styles" or "theme" or "metadata" or "workbook"))
                throw new InvalidOperationException($"'{key}' is not a key of a book.");
        }
        var sheet = book["sheet"] is { } whole
            ? Text(whole)
            : Sheet(Text(Must(book, "sheetData")), OptionalText(book["head"]) ?? "", OptionalText(book["tail"]) ?? "");
        return Book(sheet, OptionalText(book["sharedStrings"]), OptionalText(book["styles"]), OptionalText(book["theme"]),
            OptionalText(book["metadata"]), OptionalText(book["workbook"]));
    }

    /// <summary>Text as a case writes it: a string, <c>{"utf16": …}</c> with <c>\uXXXX</c> escapes for text JSON cannot hold, or a
    /// list of pieces, each one of those or <c>{"each": …, "from": m, "to": n}</c>, text written once for each number from
    /// <c>m</c> to <c>n</c> with <c>{i}</c> standing for it. <c>{Main}</c> and <c>{Rel}</c> stand for SpreadsheetML's two
    /// namespaces.</summary>
    internal static string Text(JsonNode node)
    {
        var text = node switch
        {
            JsonValue value => (string)value!,
            JsonObject { Count: 1 } utf16 when utf16["utf16"] is { } escaped => Utf16((string)escaped!),
            JsonArray pieces => string.Concat(pieces.Select(Piece)),
            _ => throw new InvalidOperationException($"{node.ToJsonString()} is not text."),
        };
        return text.Replace("{Main}", Main, StringComparison.Ordinal).Replace("{Rel}", Rel, StringComparison.Ordinal);
    }

    internal static string Piece(JsonNode? piece)
    {
        if (piece is JsonObject each && each["each"] is { } template)
        {
            var once = (string)template!;
            var builder = new StringBuilder();
            for (var i = (int)Must(each, "from"); i <= (int)Must(each, "to"); i++)
                builder.Append(once.Replace("{i}", i.ToString(CultureInfo.InvariantCulture), StringComparison.Ordinal));
            return builder.ToString();
        }
        return Text(piece!);
    }

    internal static string? OptionalText(JsonNode? node) => node is null ? null : Text(node);

    internal static string Utf16(string escaped)
        => System.Text.RegularExpressions.Regex.Replace(escaped, @"\\u([0-9a-fA-F]{4})",
            m => ((char)int.Parse(m.Groups[1].Value, NumberStyles.HexNumber, CultureInfo.InvariantCulture)).ToString());

    /// <summary>The bytes of a file that is not a zip, as the CSV cases write them: UTF-8 text, <c>{"hex": …}</c>,
    /// <c>{"base64": [lines]}</c> or <c>{"repeat": …, "times": n}</c>.</summary>
    internal static byte[] Bytes(JsonNode file)
    {
        var bytes = new List<byte>();
        foreach (var piece in file.AsArray())
        {
            switch (piece)
            {
                case JsonValue text:
                    bytes.AddRange(Encoding.UTF8.GetBytes((string)text!));
                    break;
                case JsonObject base64 when base64["base64"] is { } lines:
                    bytes.AddRange(Convert.FromBase64String(string.Concat(lines.AsArray().Select(line => (string)line!))));
                    break;
                case JsonObject hex when hex["hex"] is { } written:
                    bytes.AddRange(Convert.FromHexString(((string)written!).Replace(" ", "", StringComparison.Ordinal)));
                    break;
                case JsonObject repeat:
                    var once = Encoding.UTF8.GetBytes((string)Must(repeat, "repeat")!);
                    for (var i = 0; i < (int)Must(repeat, "times"); i++)
                        bytes.AddRange(once);
                    break;
                default:
                    throw new InvalidOperationException($"{piece?.ToJsonString()} is not a piece of a file.");
            }
        }
        return [.. bytes];
    }

    internal static string Name<T>(T value) where T : struct, Enum => JsonNamingPolicy.CamelCase.ConvertName(value.ToString());

    internal static string Hex(uint argb) => argb.ToString("X8", CultureInfo.InvariantCulture);

    internal static uint ParseHex(string hex) => uint.Parse(hex, NumberStyles.HexNumber, CultureInfo.InvariantCulture);

    internal static JsonNode Must(JsonObject node, string key)
        => node[key] ?? throw new InvalidOperationException($"The case names no '{key}'.");

    /// <summary>The aspects of a read a case holds, <c>sheets</c> when it names none.</summary>
    internal static List<string> Holds(JsonNode? listed)
    {
        List<string> holds = listed is null ? ["sheets"] : [.. listed.AsArray().Select(a => (string)a!)];
        if (holds.FirstOrDefault(a => !AllAspects.Contains(a)) is { } unknown)
            throw new InvalidOperationException($"'{unknown}' is not an aspect of a read.");
        return holds;
    }

    /// <summary>What reading <paramref name="bytes"/> gives, in the aspects <paramref name="holds"/> names, or how it was refused.</summary>
    internal static async Task<JsonNode> Answer(byte[] bytes, List<string> holds, XlsxReadOptions options, string? saying)
    {
        try
        {
            using var reader = await XlsxReader.OpenAsync(new MemoryStream(bytes, writable: false), options, Token);
            var answer = new JsonObject();
            if (holds.Contains("workbook"))
            {
                answer["workbook"] = new JsonObject
                {
                    ["part"] = reader.WorkbookPartName,
                    ["sheets"] = new JsonArray([.. reader.Sheets.Select(s => (JsonNode)new JsonObject
                    {
                        ["name"] = s.Name,
                        ["sheetId"] = s.SheetId,
                        ["visibility"] = Name(s.Visibility),
                        ["part"] = s.Part,
                        ["kind"] = Name(s.Kind),
                    })]),
                    ["activeSheet"] = reader.ActiveSheet,
                    ["date1904"] = reader.Date1904,
                    ["definedNames"] = new JsonArray([.. reader.DefinedNames.Select(DefinedName)]),
                    ["hasTheme"] = reader.HasTheme,
                    ["parts"] = new JsonArray([.. reader.Parts.Order(StringComparer.Ordinal).Select(p => (JsonNode)p)]),
                };
                // Only where the file holds macros, so that the cases written before ADR-1005 stand as they are.
                if (reader.HasMacros)
                    answer["workbook"]!["hasMacros"] = true;
            }
            if (holds.Contains("sharedStrings"))
            {
                answer["sharedStrings"] = new JsonArray([.. Enumerable.Range(0, reader.SharedStrings.Count)
                    .Select(i => (JsonNode)new JsonArray(reader.SharedStrings[i], reader.SharedStrings.IsRich(i)))]);
            }
            if (holds.Contains("styles"))
                answer["styles"] = StylesAnswer(reader.Styles, reader.Theme);
            if (holds.Contains("theme"))
                answer["theme"] = new JsonArray([.. reader.Theme.SchemeColors.Select(c => (JsonNode)Hex(c))]);
            if (holds.Contains("sheets") || holds.Contains("batches"))
            {
                var sheets = new JsonArray();
                var everyBatch = new JsonArray();
                for (var i = 0; i < reader.Sheets.Count; i++)
                {
                    if (reader.Sheets[i].Part is null)
                    {
                        sheets.Add(null);
                        everyBatch.Add(null);
                        continue;
                    }
                    using var sheet = reader.OpenSheet(i);
                    var cells = new JsonArray();
                    var rows = new JsonArray();
                    var batches = new JsonArray();
                    while (await sheet.ReadAsync())
                    {
                        batches.Add(new JsonArray(sheet.Cells.Count, sheet.Rows.Count));
                        foreach (var cell in sheet.Cells)
                            cells.Add(CellAnswer(cell));
                        foreach (var row in sheet.Rows)
                            rows.Add(new JsonArray(row.Row, row.StyleIndex));
                    }
                    var shown = new JsonObject
                    {
                        ["columns"] = new JsonArray([.. sheet.Columns.Select(ColumnAnswer)]),
                        ["rows"] = rows,
                        ["cells"] = cells,
                        ["otherElements"] = new JsonArray([.. sheet.OtherElements.Select(ElementAnswer)]),
                        ["customRowHeights"] = sheet.CustomRowHeights,
                        ["hiddenRows"] = sheet.HiddenRows,
                        ["frozenPanes"] = sheet.FrozenPanes,
                    };
                    // The runs of hidden rows, only where a row is hidden, so that the answers of sheets that hide none stay as they were.
                    if (sheet.RowHeights.Count > 0)
                        shown["rowHeights"] = new JsonArray([.. sheet.RowHeights.Select(run => (JsonNode)new JsonArray(run.First, run.Last, run.Height))]);
                    if (sheet.HiddenRowRuns.Count > 0)
                        shown["hiddenRowRuns"] = new JsonArray([.. sheet.HiddenRowRuns.Select(run => (JsonNode)new JsonArray(run.First, run.Last))]);
                    // The runs of grouped rows, only where a row is grouped, for the same reason.
                    if (sheet.RowOutlineRuns.Count > 0)
                        shown["rowOutlineRuns"] = new JsonArray([.. sheet.RowOutlineRuns.Select(run => (JsonNode)new JsonArray(run.First, run.Last, run.Level, run.Collapsed))]);
                    // The AutoFilter, only where the sheet has one, for the same reason.
                    if (sheet.AutoFilter is { } autoFilter)
                        shown["autoFilter"] = AutoFilterAnswer(autoFilter);
                    // The conditional formats, only where the sheet has some.
                    if (sheet.ConditionalFormats is { } conditional && (conditional.Formats.Count > 0 || conditional.NotRead.Count > 0))
                        shown["conditionalFormats"] = ConditionalFormatsAnswer(conditional);
                    // The data validations, only where the sheet has some.
                    if (sheet.DataValidations is { } validations && (validations.Validations.Count > 0 || validations.NotRead.Count > 0))
                        shown["dataValidations"] = DataValidationsAnswer(validations);
                    // The Merged Cells, and the references of one that name no range, only where the sheet has one, for the same reason.
                    if (sheet.MergedCells.Count > 0)
                        shown["mergedCells"] = new JsonArray([.. sheet.MergedCells.Select(cell => (JsonNode)cell.Reference)]);
                    if (sheet.MergedCellsNotRead.Count > 0)
                        shown["mergedCellsNotRead"] = new JsonArray([.. sheet.MergedCellsNotRead.Select(reference => (JsonNode)reference)]);
                    sheets.Add(shown);
                    everyBatch.Add(batches);
                }
                if (holds.Contains("sheets"))
                    answer["sheets"] = sheets;
                if (holds.Contains("batches"))
                    answer["batches"] = everyBatch;
            }
            if (holds.Contains("comments"))
                answer["comments"] = new JsonArray([.. Enumerable.Range(0, reader.Sheets.Count).Select(i => reader.Sheets[i].Part is null ? null : CommentsAnswer(reader.ReadComments(i)))]);
            if (saying is not null)
                throw new InvalidOperationException($"The case expects a refusal saying \"{saying}\", and the file was read.");
            return answer;
        }
        catch (XlsxException refusal)
        {
            var message = refusal.Message;
            if (saying is not null)
            {
                Assert.StartsWith(saying, message, StringComparison.Ordinal);
                message = saying;
            }
            return new JsonObject
            {
                ["refused"] = new JsonObject
                {
                    ["reason"] = Name(refusal.Reason),
                    ["part"] = refusal.Part,
                    ["sheet"] = refusal.Sheet,
                    ["cell"] = refusal.Cell,
                    ["message"] = message,
                },
            };
        }
    }

    internal static JsonNode CellAnswer(XlsxCell cell)
    {
        var shown = new JsonObject
        {
            ["at"] = cell.Reference,
            ["type"] = Name(cell.Type),
            ["value"] = cell.Value,
        };
        if (cell.Text is not null)
            shown["text"] = cell.Text;
        if (cell.Formula is { } formula)
            shown["formula"] = FormulaAnswer(formula);
        if (cell.StyleIndex != 0)
            shown["style"] = cell.StyleIndex;
        if (cell.IsRichText)
            shown["rich"] = true;
        return shown;
    }

    internal static JsonNode FormulaAnswer(XlsxFormula formula)
    {
        var shown = new JsonObject { ["text"] = formula.Text };
        if (formula.Kind != XlsxFormulaKind.Normal)
            shown["kind"] = Name(formula.Kind);
        if (formula.Reference is not null)
            shown["ref"] = formula.Reference;
        if (formula.SharedIndex is { } index)
            shown["si"] = index;
        if (formula.IsDynamicArray)
            shown["dynamic"] = true;
        return shown;
    }

    internal static JsonNode ColumnAnswer(XlsxColumn column)
    {
        var shown = new JsonObject
        {
            ["first"] = column.First,
            ["last"] = column.Last,
            ["width"] = column.Width,
            ["hidden"] = column.Hidden,
            ["style"] = column.StyleIndex,
            ["bestFit"] = column.BestFit,
            ["customWidth"] = column.CustomWidth,
        };
        // How the columns are grouped, only where they are, so that the answers of sheets that group none stay as they were.
        if (column.OutlineLevel > 0)
            shown["outlineLevel"] = column.OutlineLevel;
        if (column.Collapsed)
            shown["collapsed"] = true;
        return shown;
    }

    internal static JsonNode ElementAnswer(XlsxElement element)
    {
        var shown = new JsonObject { ["name"] = element.Name };
        if (element.Attributes.Count > 0)
            shown["attributes"] = new JsonObject(element.Attributes.Select(a => KeyValuePair.Create(a.Key, (JsonNode?)a.Value)));
        if (element.Children.Count > 0)
            shown["children"] = new JsonArray([.. element.Children.Select(ElementAnswer)]);
        if (element.Text is not null)
            shown["text"] = element.Text;
        if (element.ChildrenCut)
            shown["cut"] = true;
        return shown;
    }

    internal static JsonNode DefinedName(XlsxDefinedName name) => new JsonObject
    {
        ["name"] = name.Name,
        ["text"] = name.Text,
        ["localSheet"] = name.LocalSheet,
        ["hidden"] = name.Hidden,
    };

    internal static JsonNode StylesAnswer(XlsxStyles styles, XlsxTheme theme)
    {
        JsonNode? Color(XlsxColor? color)
        {
            if (color is not { } c)
                return null;
            var shown = new JsonObject { ["kind"] = Name(c.Kind) };
            if (c.Kind == XlsxColorKind.Rgb)
                shown["value"] = Hex(c.Value);
            else if (c.Kind != XlsxColorKind.Automatic)
                shown["value"] = c.Value;
            if (c.Tint != 0)
                shown["tint"] = c.Tint;
            shown["resolved"] = theme.Resolve(c, styles.IndexedColors) is { } argb ? Hex(argb) : null;
            return shown;
        }
        JsonNode Edge(XlsxBorderEdge edge)
        {
            var shown = new JsonObject { ["style"] = Name(edge.Style) };
            if (edge.Color is not null)
                shown["color"] = Color(edge.Color);
            return shown;
        }
        return new JsonObject
        {
            ["numberFormats"] = new JsonObject(styles.NumberFormats.OrderBy(p => p.Key)
                .Select(p => KeyValuePair.Create(p.Key.ToString(CultureInfo.InvariantCulture), (JsonNode?)p.Value))),
            ["fonts"] = new JsonArray([.. styles.Fonts.Select(font =>
            {
                var shown = new JsonObject();
                if (font.Name is not null)
                    shown["name"] = font.Name;
                if (font.Size is { } size)
                    shown["size"] = size;
                if (font.Bold)
                    shown["bold"] = true;
                if (font.Italic)
                    shown["italic"] = true;
                if (font.Underline != XlsxUnderline.None)
                    shown["underline"] = Name(font.Underline);
                if (font.Strike)
                    shown["strike"] = true;
                if (font.Color is not null)
                    shown["color"] = Color(font.Color);
                return (JsonNode)shown;
            })]),
            ["fills"] = new JsonArray([.. styles.Fills.Select(fill =>
            {
                var shown = new JsonObject { ["pattern"] = fill.Pattern };
                if (fill.Foreground is not null)
                    shown["foreground"] = Color(fill.Foreground);
                if (fill.Background is not null)
                    shown["background"] = Color(fill.Background);
                if (fill.IsGradient)
                    shown["gradient"] = true;
                return (JsonNode)shown;
            })]),
            ["borders"] = new JsonArray([.. styles.Borders.Select(border =>
            {
                var shown = new JsonObject
                {
                    ["left"] = Edge(border.Left),
                    ["right"] = Edge(border.Right),
                    ["top"] = Edge(border.Top),
                    ["bottom"] = Edge(border.Bottom),
                    ["diagonal"] = Edge(border.Diagonal),
                };
                if (border.DiagonalUp)
                    shown["diagonalUp"] = true;
                if (border.DiagonalDown)
                    shown["diagonalDown"] = true;
                return (JsonNode)shown;
            })]),
            ["cellFormats"] = new JsonArray([.. styles.CellFormats.Select(format =>
            {
                var shown = new JsonObject
                {
                    ["numberFormat"] = format.NumberFormatId,
                    ["font"] = format.FontId,
                    ["fill"] = format.FillId,
                    ["border"] = format.BorderId,
                };
                if (format.Alignment is { } alignment)
                {
                    var a = new JsonObject();
                    if (alignment.Horizontal != XlsxHorizontalAlignment.General)
                        a["horizontal"] = Name(alignment.Horizontal);
                    if (alignment.Vertical != XlsxVerticalAlignment.Bottom)
                        a["vertical"] = Name(alignment.Vertical);
                    if (alignment.WrapText)
                        a["wrapText"] = true;
                    if (alignment.Indent != 0)
                        a["indent"] = alignment.Indent;
                    if (alignment.TextRotation != 0)
                        a["textRotation"] = alignment.TextRotation;
                    if (alignment.ShrinkToFit)
                        a["shrinkToFit"] = true;
                    shown["alignment"] = a;
                }
                if (format.Protection is { } protection)
                    shown["protection"] = new JsonObject { ["locked"] = protection.Locked, ["hidden"] = protection.Hidden };
                return (JsonNode)shown;
            })]),
            ["indexedColors"] = styles.IndexedColors is { } indexed ? new JsonArray([.. indexed.Select(c => (JsonNode)Hex(c))]) : null,
        };
    }
}
