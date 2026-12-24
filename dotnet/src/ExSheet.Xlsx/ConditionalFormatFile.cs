using System.Globalization;
using ExGrid.Data.Xlsx;
using ExSheet.Engine;

namespace ExSheet.Xlsx;

/// <summary>
/// A Sheet's Conditional Formats across a file (ADR-0770 section 6), as conditional-format-file.ts carries them: each of Excel's
/// rules that ExSheet has, in the order the file judges them, with the look it paints, both ways. What has no place in a Sheet
/// is left out and said, and never refuses the file: it changes how a cell looks, and no Value.
/// </summary>
internal static class ConditionalFormatFile
{
    /// <summary>The Conditional Formats read from a file, and what of them the Open Report says.</summary>
    /// <param name="Formats">The rules, the first judged first.</param>
    /// <param name="NotCarried">What is not carried, each once, as <see cref="NotCarriedKind.ConditionalFormatting"/> names it.</param>
    /// <param name="NamesTheme">Whether a colour of theirs names the workbook's theme.</param>
    internal sealed record FileConditionalFormats(IReadOnlyList<ConditionalFormat> Formats, IReadOnlyList<string> NotCarried, bool NamesTheme);

    /// <summary>The Sheet's Conditional Formats from what the file layer read, in the order of their priority.</summary>
    /// <param name="read">What the file layer read.</param>
    /// <param name="resolve">The RGB a colour of the file's names, or null for one that names none.</param>
    /// <param name="readable">Whether every name and function a Formula names is one ExSheet reads.</param>
    internal static FileConditionalFormats FromFile(XlsxConditionalFormatsRead read, Func<XlsxColor, uint?> resolve, Func<Entry, bool> readable)
    {
        var reading = new Reading(resolve, readable);
        foreach (var name in read.NotRead) reading.Note(name is "dataBar" or "iconSet" ? name : name == "dxf" ? "look" : "rule");
        // Of two rules of one priority, which Excel does not write, the file's first stands first.
        var formats = read.Formats.OrderBy(rule => rule.Priority).Select(reading.Rule).OfType<ConditionalFormat>().ToList();
        return new FileConditionalFormats(formats, reading.NotCarried, reading.NamesTheme);
    }

    private sealed class Reading(Func<XlsxColor, uint?> resolve, Func<Entry, bool> readable)
    {
        private readonly List<string> notCarried = [];

        public IReadOnlyList<string> NotCarried => notCarried;

        public bool NamesTheme { get; private set; }

        public void Note(string detail)
        {
            if (!notCarried.Contains(detail)) notCarried.Add(detail);
        }

        public ConditionalFormat? Rule(XlsxConditionalFormat rule)
        {
            CellRange[] ranges = [.. rule.Reference.Split(' ').Select(RangeOf)];
            if (Condition(rule, ranges) is not { } condition) return null;
            return condition is ColourScaleCondition or DataBarCondition or IconSetCondition ? new ConditionalFormat(ranges, condition)
                : new ConditionalFormat(ranges, condition, Look(rule.Format), rule.StopIfTrue);
        }

        /// <summary>What the rule asks of a cell, or null, said, for a rule ExSheet has no place for.</summary>
        private FormatCondition? Condition(XlsxConditionalFormat rule, CellRange[] ranges)
        {
            switch (rule.Type)
            {
                case XlsxConditionalFormatType.CellIs when rule.Operator is { } compares:
                    var operands = rule.Formulas.Select(Formula).ToList();
                    return operands.Contains(null) ? Without<FormatCondition>("formula") : new CellCondition(Operator(compares), operands[0]!, operands.ElementAtOrDefault(1));
                case XlsxConditionalFormatType.Expression:
                    return Formula(rule.Formulas[0]) is { } formula ? new FormulaCondition(formula) : Without<FormatCondition>("formula");
                case XlsxConditionalFormatType.TimePeriod when rule.TimePeriod is { } period:
                    return new DateCondition(Period(period));
                case XlsxConditionalFormatType.Top10 when rule.Rank is { } rank && rank >= 1 && rank <= (rule.Percent ? 100 : 1000):
                    return new TopCondition(rank, rule.Percent, rule.Bottom);
                case XlsxConditionalFormatType.AboveAverage:
                    return rule.StdDev > 0 ? Without<FormatCondition>("stdDev") : new AverageCondition(!rule.AboveAverage, rule.EqualAverage);
                case XlsxConditionalFormatType.ColorScale:
                    var points = rule.ColorScale.Select(Point).ToList();
                    return points.Contains(null) ? null : new ColourScaleCondition([.. points.OfType<ColourScalePoint>()]);
                case XlsxConditionalFormatType.DataBar:
                    return rule.DataBar is { } bar ? DataBar(bar) : Without<FormatCondition>("dataBar");
                case XlsxConditionalFormatType.IconSet:
                    return rule.IconSet is { } set ? IconSet(set) : Without<FormatCondition>("iconSet");
                case XlsxConditionalFormatType.ContainsText: return Text(ConditionTextOperator.Contains, rule, ranges);
                case XlsxConditionalFormatType.NotContainsText: return Text(ConditionTextOperator.NotContains, rule, ranges);
                case XlsxConditionalFormatType.BeginsWith: return Text(ConditionTextOperator.BeginsWith, rule, ranges);
                case XlsxConditionalFormatType.EndsWith: return Text(ConditionTextOperator.EndsWith, rule, ranges);
                case XlsxConditionalFormatType.ContainsBlanks: return new BlankCondition();
                case XlsxConditionalFormatType.NotContainsBlanks: return new BlankCondition(Not: true);
                case XlsxConditionalFormatType.ContainsErrors: return new ErrorCondition();
                case XlsxConditionalFormatType.NotContainsErrors: return new ErrorCondition(Not: true);
                case XlsxConditionalFormatType.DuplicateValues: return new DuplicateCondition();
                case XlsxConditionalFormatType.UniqueValues: return new DuplicateCondition(Unique: true);
                default: return Without<FormatCondition>("rule");
            }
        }

        /// <summary>
        /// A rule about text. Excel judges it by the Formula beside it, so it is one of ExSheet's only where that Formula is the
        /// one its text writes; any other Formula, as one that looks for another cell's text, is a rule of its Formula.
        /// </summary>
        private FormatCondition? Text(ConditionTextOperator asks, XlsxConditionalFormat rule, CellRange[] ranges)
        {
            var condition = string.IsNullOrEmpty(rule.Text) ? null : new TextCondition(asks, rule.Text);
            if (rule.Formulas.Count == 0) return condition ?? Without<FormatCondition>("rule");
            if (Formula(rule.Formulas[0]) is not { } formula) return Without<FormatCondition>("formula");
            if (condition is null) return new FormulaCondition(formula);
            var own = new ConditionalFormat(ranges, condition);
            return own.JudgedBy == formula || (Counted(condition, own.Corner) is { } counted && Parsed(counted).Formula == formula) ? condition : new FormulaCondition(formula);
        }

        /// <summary>A colour scale's point, or null, said, for one no colour scale of ExSheet's has.</summary>
        private ColourScalePoint? Point(XlsxColorScalePoint point)
        {
            if (Colour(point.Color) is not { } colour) return Without<ColourScalePoint>("rule");
            return point.Type switch
            {
                XlsxColorScalePointType.Min => ColourScalePoint.Min(colour),
                XlsxColorScalePointType.Max => ColourScalePoint.Max(colour),
                XlsxColorScalePointType.Percent => Place(XlsxConditionalValueType.Percent, point.Value, "rule") is { } percent ? ColourScalePoint.Percent(percent.Value, colour) : null,
                XlsxColorScalePointType.Percentile => Place(XlsxConditionalValueType.Percentile, point.Value, "rule") is { } percentile
                    ? ColourScalePoint.Percentile(percentile.Value, colour) : null,
                _ => Place(XlsxConditionalValueType.Num, point.Value, "rule") is not { } place ? null
                    : place.Formula is { } formula ? ColourScalePoint.AtFormula(formula, colour) : ColourScalePoint.Number(place.Value, colour),
            };
        }

        /// <summary>A place among the numbers a file writes with a number or a Formula, or null, said, for one that is neither.</summary>
        private ScalePlace? Place(XlsxConditionalValueType type, string? written, string detail)
        {
            if (written is null) return Without<ScalePlace>(detail);
            double? number = double.TryParse(written, NumberStyles.Float, CultureInfo.InvariantCulture, out var value) && double.IsFinite(value) ? value : null;
            if (type is XlsxConditionalValueType.Percent or XlsxConditionalValueType.Percentile)
            {
                return number is not (>= 0 and <= 100) ? Without<ScalePlace>(detail)
                    : type == XlsxConditionalValueType.Percent ? ScalePlace.Percent(value) : ScalePlace.Percentile(value);
            }
            // A number Excel was given as a Reference is written as one of type num.
            if (number is not null) return ScalePlace.Number(value);
            return Formula(written) is { } formula ? ScalePlace.AtFormula(formula) : Without<ScalePlace>("formula");
        }

        private DataBarCondition? DataBar(XlsxDataBar bar)
        {
            ScalePlace? End(XlsxConditionalValue end) => end.Type switch
            {
                XlsxConditionalValueType.AutoMin or XlsxConditionalValueType.AutoMax => ScalePlace.Auto,
                XlsxConditionalValueType.Min => ScalePlace.Min,
                XlsxConditionalValueType.Max => ScalePlace.Max,
                _ => Place(end.Type, end.Value, "dataBar"),
            };
            var (colour, border, negative, negativeBorder, axis) =
                (Colour(bar.Color), Colour(bar.BorderColor), Colour(bar.NegativeColor), Colour(bar.NegativeBorderColor), Colour(bar.AxisColor));
            // A colour the file names and that is none would show another bar than Excel's.
            if (colour is not { } own || (bar.BorderColor is not null && border is null) || (bar.NegativeColor is not null && negative is null)
                || (bar.NegativeBorderColor is not null && negativeBorder is null) || (bar.AxisColor is not null && axis is null))
            {
                return Without<DataBarCondition>("dataBar");
            }
            if (End(bar.Min) is not { } min || End(bar.Max) is not { } max) return null;
            var read = new DataBarCondition(own)
            {
                Min = min, Max = max, Gradient = bar.Gradient, BorderColour = border, NegativeColour = negative, NegativeBorderColour = negativeBorder,
                Axis = Enum.Parse<DataBarAxis>(bar.AxisPosition.ToString()), Direction = Enum.Parse<DataBarDirection>(bar.Direction.ToString()),
                ShowsValue = bar.ShowValue, MinLength = bar.MinLength, MaxLength = bar.MaxLength,
            };
            return axis is { } named ? read with { AxisColour = named } : read;
        }

        private IconSetCondition? IconSet(XlsxIconSet set)
        {
            var steps = new List<IconStep>();
            // Where the first icon begins Excel writes, and does not read.
            foreach (var value in set.Values.Skip(1))
            {
                if (Place(value.Type, value.Value, "iconSet") is not { } place) return null;
                steps.Add(new IconStep(place, value.GreaterOrEqual));
            }
            return new IconSetCondition(IconSetFromFile(set.Set))
            {
                Steps = steps, Reversed = set.Reverse, ShowsValue = set.ShowValue,
                Icons = set.Icons is { } icons ? [.. icons.Select(icon => icon is { } known ? new SetIcon(IconSetFromFile(known.Set), known.Index) : (SetIcon?)null)] : null,
            };
        }

        /// <summary>A Formula as the engine writes it, or null for one ExSheet cannot read, or that names what it does not have.</summary>
        private string? Formula(string stored)
        {
            var text = StoredFormula.Read(stored, out var problem);
            if (problem != StoredFormulaProblem.None) return null;
            try
            {
                var entry = Parsed(text);
                return readable(entry) ? entry.Formula : null;
            }
            catch (FormulaSyntaxException)
            {
                // A Formula the engine cannot read leaves its rule out, said by name.
                return null;
            }
        }

        /// <summary>The RGB colour, or null for an automatic one and for one that names none.</summary>
        private CellColour? Colour(XlsxColor? color)
        {
            if (color is not { } named || resolve(named) is not { } argb) return null;
            NamesTheme |= named.Kind == XlsxColorKind.Theme;
            return CellColour.FromRgb((int)(argb & 0xFFFFFF));
        }

        private ConditionalLook Look(XlsxDifferentialFormat? format)
        {
            if (format is null) return ConditionalLook.None;
            NumberFormat? numberFormat = null;
            if (format.NumberFormat is { } code && !NumberFormat.TryParseAsWritten(code, out numberFormat, out _)) Note("look");
            if (format.Font?.Underline is not (null or XlsxUnderline.None or XlsxUnderline.Single)) Note("look");
            if (format.Border is { } border && (border.DiagonalUp || border.DiagonalDown) && border.Diagonal.Style != XlsxBorderStyle.None) Note("look");
            // A look sets no Automatic colour: the cell keeps its Font's own, where Excel would show it in the Ink.
            var fontColour = Colour(format.Font?.Color);
            if (format.Font?.Color is not null && fontColour is null) Note("look");
            return new ConditionalLook
            {
                NumberFormat = numberFormat,
                FontColour = fontColour,
                Bold = format.Font?.Bold, Italic = format.Font?.Italic, Strikethrough = format.Font?.Strike,
                Underline = format.Font?.Underline is { } underline ? underline != XlsxUnderline.None : null,
                Fill = format.Fill is { } fill ? Fill(fill) : null,
                Top = Line(format.Border?.Top), Right = Line(format.Border?.Right), Bottom = Line(format.Border?.Bottom), Left = Line(format.Border?.Left),
            };
        }

        // A line of no colour the file holds is drawn in the Ink, as a cell format's is.
        private BorderLine? Line(XlsxBorderEdge? edge) => edge is null || edge.Style == XlsxBorderStyle.None ? null
            : new BorderLine(StyleReading.LineStyle(edge.Style), Colour(edge.Color) ?? CellColour.Automatic);

        /// <summary>A solid Fill, which a differential format paints in its background colour, not in its foreground as a cell format does.</summary>
        private CellFill? Fill(XlsxFill fill)
        {
            // A gradient, a pattern, and no fill at all (which Excel shows over the cell's own) are none a Conditional Look sets.
            if (!fill.IsGradient && fill.Pattern is null or "solid" && Colour(fill.Background ?? fill.Foreground) is { } colour) return CellFill.Solid(colour);
            Note("look");
            return null;
        }

        private T? Without<T>(string detail) where T : class
        {
            Note(detail);
            return null;
        }
    }

    private static CellRange RangeOf(string reference)
    {
        var corners = reference.Split(':');
        return new CellRange(CellAddress.Parse(corners[0]), CellAddress.Parse(corners[^1]));
    }

    private static Entry Parsed(string formula) => Entry.Parse(formula, CultureInfo.InvariantCulture)!;

    /// <summary>The Formula Excel 2007 wrote beside a rule about the text's beginning or end, the length counted, not computed; null for any other rule.</summary>
    private static string? Counted(TextCondition condition, CellAddress cell)
    {
        var side = condition.Operator switch { ConditionTextOperator.BeginsWith => "LEFT", ConditionTextOperator.EndsWith => "RIGHT", _ => null };
        return side is null ? null
            : string.Create(CultureInfo.InvariantCulture, $"={side}({cell},{condition.Text.Length})=\"{condition.Text.Replace("\"", "\"\"", StringComparison.Ordinal)}\"");
    }

    /// <summary>
    /// The Sheet's Conditional Formats as the file layer writes them, the first of priority 1. A rule whose Formula names a Sheet
    /// is one of the worksheet's extension list, where Excel writes it.
    /// </summary>
    /// <param name="formats">The rules.</param>
    /// <param name="culture">The Workbook's culture, whose form a look's built-in date and currency are spelled in.</param>
    /// <param name="stored">A Formula of a rule, with its <c>=</c>, as the file stores it, and whether it names a Sheet, or a refusal; the second argument is the rule's corner.</param>
    internal static IEnumerable<XlsxConditionalFormat> ToFile(
        IReadOnlyList<ConditionalFormat> formats, CultureInfo culture, Func<string, CellAddress, (string Text, bool NamesSheet)> stored)
    {
        for (var i = 0; i < formats.Count; i++)
        {
            var rule = formats[i];
            var namesSheet = false;
            string Store(string formula)
            {
                var (text, names) = stored(formula, rule.Corner);
                namesSheet |= names;
                return text;
            }
            var written = ConditionToFile(new XlsxConditionalFormat(string.Join(' ', rule.Ranges), XlsxConditionalFormatType.Expression, i + 1), rule, Store);
            yield return written with { StopIfTrue = rule.StopIfTrue, Format = LookToFile(rule.Look, culture), IsExtension = namesSheet };
        }
    }

    private static XlsxConditionalFormat ConditionToFile(XlsxConditionalFormat file, ConditionalFormat rule, Func<string, string> stored)
    {
        switch (rule.Condition)
        {
            case CellCondition cell:
                return file with
                {
                    Type = XlsxConditionalFormatType.CellIs, Operator = OperatorToFile(cell.Operator),
                    Formulas = cell.Second is null ? [stored(cell.First)] : [stored(cell.First), stored(cell.Second)],
                };
            case TextCondition text:
                return file with { Type = TextType(text.Operator), Text = text.Text, Formulas = [stored(rule.JudgedBy!)] };
            case DateCondition date:
                // For a date Excel writes FLOOR, which the engine does not have, where the engine takes the cell's INT.
                var judged = rule.JudgedBy!.Replace($"INT({rule.Corner})", $"FLOOR({rule.Corner},1)", StringComparison.Ordinal);
                return file with { Type = XlsxConditionalFormatType.TimePeriod, TimePeriod = PeriodToFile(date.Period), Formulas = [stored(judged)] };
            // The Formula Excel writes beside a rule on the cell alone is the one the engine judges by.
            case BlankCondition blank:
                return file with { Type = blank.Not ? XlsxConditionalFormatType.NotContainsBlanks : XlsxConditionalFormatType.ContainsBlanks, Formulas = [stored(rule.JudgedBy!)] };
            case ErrorCondition error:
                return file with { Type = error.Not ? XlsxConditionalFormatType.NotContainsErrors : XlsxConditionalFormatType.ContainsErrors, Formulas = [stored(rule.JudgedBy!)] };
            case DuplicateCondition duplicate:
                return file with { Type = duplicate.Unique ? XlsxConditionalFormatType.UniqueValues : XlsxConditionalFormatType.DuplicateValues };
            case TopCondition top:
                return file with { Type = XlsxConditionalFormatType.Top10, Rank = top.Rank, Percent = top.Percent, Bottom = top.Bottom };
            case AverageCondition average:
                return file with { Type = XlsxConditionalFormatType.AboveAverage, AboveAverage = !average.Below, EqualAverage = average.OrEqual };
            case FormulaCondition formula:
                return file with { Type = XlsxConditionalFormatType.Expression, Formulas = [stored(formula.Formula)] };
            case ColourScaleCondition scale:
                return file with { Type = XlsxConditionalFormatType.ColorScale, ColorScale = [.. scale.Points.Select(point => PointToFile(point, stored))] };
            case DataBarCondition bar:
                return file with { Type = XlsxConditionalFormatType.DataBar, DataBar = DataBarToFile(bar, stored) };
            case IconSetCondition icons:
                return file with { Type = XlsxConditionalFormatType.IconSet, IconSet = IconSetToFile(icons, stored) };
            default:
                throw new InvalidOperationException($"Internal: {rule.Condition} is no condition a file is written with.");
        }
    }

    private static XlsxColorScalePoint PointToFile(ColourScalePoint point, Func<string, string> stored)
    {
        var place = PlaceToFile(point.At, point.Value, point.Formula, stored);
        return new XlsxColorScalePoint(Enum.Parse<XlsxColorScalePointType>(place.Type.ToString()), ColourToFile(point.Colour), place.Value);
    }

    private static XlsxConditionalValue PlaceToFile(ScalePosition at, double value, string? formula, Func<string, string> stored) => at switch
    {
        ScalePosition.Min => new(XlsxConditionalValueType.Min),
        ScalePosition.Max => new(XlsxConditionalValueType.Max),
        ScalePosition.Number => new(XlsxConditionalValueType.Num, value.ToString("R", CultureInfo.InvariantCulture)),
        ScalePosition.Percent => new(XlsxConditionalValueType.Percent, value.ToString("R", CultureInfo.InvariantCulture)),
        ScalePosition.Percentile => new(XlsxConditionalValueType.Percentile, value.ToString("R", CultureInfo.InvariantCulture)),
        ScalePosition.Formula => new(XlsxConditionalValueType.Formula, stored(formula!)),
        _ => throw new InvalidOperationException("Internal: only a Data Bar's end is automatic."),
    };

    private static XlsxConditionalValue PlaceToFile(ScalePlace place, Func<string, string> stored) => PlaceToFile(place.At, place.Value, place.Formula, stored);

    private static XlsxDataBar DataBarToFile(DataBarCondition bar, Func<string, string> stored) => new(
        bar.Min.At == ScalePosition.Auto ? new XlsxConditionalValue(XlsxConditionalValueType.AutoMin) : PlaceToFile(bar.Min, stored),
        bar.Max.At == ScalePosition.Auto ? new XlsxConditionalValue(XlsxConditionalValueType.AutoMax) : PlaceToFile(bar.Max, stored),
        ColourToFile(bar.Colour))
    {
        MinLength = bar.MinLength, MaxLength = bar.MaxLength, ShowValue = bar.ShowsValue, Gradient = bar.Gradient,
        BorderColor = bar.BorderColour is { } border ? ColourToFile(border) : null,
        NegativeColor = bar.NegativeColour is { } negative ? ColourToFile(negative) : null,
        NegativeBorderColor = bar.NegativeBorderColour is { } outline ? ColourToFile(outline) : null,
        AxisPosition = Enum.Parse<XlsxDataBarAxisPosition>(bar.Axis.ToString()), AxisColor = ColourToFile(bar.AxisColour),
        Direction = Enum.Parse<XlsxDataBarDirection>(bar.Direction.ToString()),
    };

    // Excel writes the first icon as beginning at 0 percent.
    private static XlsxIconSet IconSetToFile(IconSetCondition icons, Func<string, string> stored) => new(IconSetToFile(icons.Set),
        [new XlsxConditionalValue(XlsxConditionalValueType.Percent, "0"), .. icons.Steps.Select(step => PlaceToFile(step.Place, stored) with { GreaterOrEqual = step.OrEqual })])
    {
        Reverse = icons.Reversed, ShowValue = icons.ShowsValue,
        Icons = icons.Icons is { } own ? [.. own.Select(icon => icon is { } known ? new XlsxIcon(IconSetToFile(known.Set), known.Index) : (XlsxIcon?)null)] : null,
    };

    private static XlsxColor ColourToFile(CellColour colour) => XlsxColor.FromArgb(0xFF000000 | (uint)colour.Rgb);

    /// <summary>The look as a differential format, or null for one that sets nothing.</summary>
    private static XlsxDifferentialFormat? LookToFile(ConditionalLook look, CultureInfo culture)
    {
        if (look.IsEmpty) return null;
        var font = new XlsxDifferentialFont(look.Bold, look.Italic,
            look.Underline is { } underline ? underline ? XlsxUnderline.Single : XlsxUnderline.None : null, look.Strikethrough,
            look.FontColour is { } colour ? ColourToFile(colour) : null);
        return new XlsxDifferentialFormat(
            look.NumberFormat is { } format ? XlsxNumberFormats.DifferentialCode(format, culture) : null,
            font == new XlsxDifferentialFont() ? null : font,
            look.Fill is { Colour: { } painted } ? new XlsxFill(null, null, ColourToFile(painted)) : null,
            look.SetsBorders ? new XlsxBorder(EdgeToFile(look.Left), EdgeToFile(look.Right), EdgeToFile(look.Top), EdgeToFile(look.Bottom), XlsxBorderEdge.None) : null);
    }

    private static XlsxBorderEdge EdgeToFile(BorderLine? line) => line is not { } drawn ? XlsxBorderEdge.None
        : new XlsxBorderEdge(StyleReading.FileStyle(drawn.Style), drawn.Colour.IsAutomatic ? XlsxColor.Automatic : ColourToFile(drawn.Colour));

    // The file's words and the engine's, which name the same things alike.

    private static ConditionOperator Operator(XlsxConditionalOperator file) => Enum.Parse<ConditionOperator>(file.ToString());

    private static XlsxConditionalOperator OperatorToFile(ConditionOperator engine) => Enum.Parse<XlsxConditionalOperator>(engine.ToString());

    private static IconSetName IconSetFromFile(XlsxIconSetType file) => Enum.Parse<IconSetName>(file.ToString());

    private static XlsxIconSetType IconSetToFile(IconSetName engine) => Enum.Parse<XlsxIconSetType>(engine.ToString());

    private static ConditionPeriod Period(XlsxTimePeriod file) => Enum.Parse<ConditionPeriod>(file.ToString());

    private static XlsxTimePeriod PeriodToFile(ConditionPeriod engine) => Enum.Parse<XlsxTimePeriod>(engine.ToString());

    private static XlsxConditionalFormatType TextType(ConditionTextOperator asks) => asks switch
    {
        ConditionTextOperator.Contains => XlsxConditionalFormatType.ContainsText,
        ConditionTextOperator.NotContains => XlsxConditionalFormatType.NotContainsText,
        ConditionTextOperator.BeginsWith => XlsxConditionalFormatType.BeginsWith,
        _ => XlsxConditionalFormatType.EndsWith,
    };
}
