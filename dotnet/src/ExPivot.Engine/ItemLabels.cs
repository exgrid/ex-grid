using System.Globalization;

namespace ExPivot.Engine;

/// <summary>
/// How an Item is painted (ADR-0060): text as it is, a number by the field's format or else in
/// General as a value cell shows it (<see cref="PivotGeneral"/>: at most eleven characters besides
/// a minus sign, and <c>-</c> for that sign in every culture), a date by the field's format or the
/// culture's short date (with the time when there is one), a Boolean as <c>TRUE</c> /
/// <c>FALSE</c>, a Blank as <c>(blank)</c>. Each Item is labelled once per report, however many
/// branches it stands in.
/// </summary>
internal sealed class ItemLabels(PivotOptions options)
{
    private readonly Dictionary<ItemRef, string> _labels = new(ReferenceEqualityComparer.Instance);

    public string Of(ItemRef item, FieldMeta meta)
    {
        if (!_labels.TryGetValue(item, out var label))
        {
            label = Compute(item, meta);
            _labels[item] = label;
        }
        return label;
    }

    /// <summary>The number a number Item's label shows, which its copy carries in full; null for
    /// any other Item, a date part labelled by its words and a group included.</summary>
    public static double? NumberOf(ItemRef item, FieldMeta meta)
    {
        if (item.Key.Kind != PivotItemKind.Number || meta.Grouping is not null)
            return null;
        if (meta.DatePart is { } part && PivotDateWords.Takes(part, item.Key.Number))
            return null;
        return item.Key.Number;
    }

    private string Compute(ItemRef item, FieldMeta meta)
    {
        var culture = options.Culture;
        if (meta.Grouping?.LabelOf(item.Key, meta.WholeNumbers, options) is { } group)
            return group;
        // A date part is labelled as Excel labels it, in the report's words: 2026, Qtr3, Sep.
        if (meta.DatePart is { } part && item.Key.Kind == PivotItemKind.Number && PivotDateWords.Takes(part, item.Key.Number))
            return PivotDateWords.Label(part, (int)item.Key.Number, options);
        switch (item.Key.Kind)
        {
            case PivotItemKind.Blank:
                return options.Word(PivotWords.Blank);
            case PivotItemKind.Error:
                return PivotItemKey.ErrorText;
            case PivotItemKind.Boolean:
                return item.Key.Ticks == 1 ? "TRUE" : "FALSE";
            case PivotItemKind.Number:
                // A number Item with no format of its field's own is labelled in General as Excel
                // labels it, the rule a value cell shows a number by: 1.23456789, 1.23457E+11 (the
                // readings of 2026-10-12, R3 (c), e16b; the same in the English (US) edition). Its
                // key is the number itself, a double whatever the column (ADR-0060, "A number is
                // its value").
                return meta.Format is { } numberFormat && item.FirstValue is IFormattable number
                    ? PivotNumberFormat.Apply(number, numberFormat, culture)
                    : PivotGeneral.Text(item.Key.Number, culture);
            case PivotItemKind.Date:
                var date = new DateTime(item.Key.Ticks);
                var format = meta.Format ?? (date.TimeOfDay == TimeSpan.Zero ? "d" : "G");
                return PivotNumberFormat.Apply(date, format, culture);
            default:
                return item.FirstValue as string ?? Convert.ToString(item.FirstValue, culture) ?? "";
        }
    }
}

/// <summary>
/// The label order of a field's Items (ADR-0060): the declared Items first, in their declared
/// order; then, when the field has an Order Key, the Items it keys, by key, ties by label, and
/// after them the Items it gives no key; then numbers, dates, text, Booleans, <c>#NUM!</c>, each in
/// its own order — text by the culture's comparison ignoring case, ties broken ordinally so the
/// order is total; and <c>(blank)</c> last in both directions. Descending reverses the whole order
/// but <c>(blank)</c>.
/// <para>
/// The Order Key is read only when <paramref name="byKey"/>: a sort by a Value Field breaks its ties
/// by label, and never by key. <see cref="Prepare(IEnumerable{ItemRef})"/> calls it, once per Item, before a sort.
/// </para>
/// </summary>
internal sealed class ItemOrder(FieldMeta meta, ItemLabels labels, CultureInfo culture, bool descending, bool byKey = true)
    : IComparer<ItemRef>
{
    private readonly CompareInfo _compare = culture.CompareInfo;

    // The first Item prepared that has a key: every other key is held to its type.
    private ItemRef? _firstKeyed;

    /// <summary>
    /// Computes the Order Key of each of <paramref name="items"/> that has none yet — once per Item —
    /// and holds the keys to one type. A key function that throws is refused, naming the field and
    /// the value: an order that quietly fell back to the labels would be the plausible wrong answer
    /// (ADR-0060).
    /// </summary>
    /// <exception cref="InvalidOperationException">The Order Key failed on an Item, or gave two
    /// Items keys of two types.</exception>
    public void Prepare(IEnumerable<ItemRef> items)
    {
        foreach (var item in items)
            Prepare(item);
    }

    /// <summary><see cref="Prepare(IEnumerable{ItemRef})"/> for the next Item, so that many can be
    /// prepared a piece at a time (PV-40); the keys of every Item prepared by this order are held to
    /// one type.</summary>
    public void Prepare(ItemRef item)
    {
        if (!byKey || meta.OrderKey is not { } orderKey)
            return;
        if (!item.HasOrderKey)
        {
            IComparable? key = null;
            if (item.Key.Kind is not (PivotItemKind.Blank or PivotItemKind.Error) && item.FirstValue is { } value)
            {
                try
                {
                    key = orderKey(value);
                }
                // Memory running out is not the Order Key's failure: it goes on as itself, for the
                // report to say so (ADR-0067's note of 2026-10-07).
                catch (Exception e) when (e is not OutOfMemoryException)
                {
                    throw new OrderKeyFailedException(meta.Info.Name,
                        $"The Order Key of {meta.Info.Caption} failed on '{labels.Of(item, meta)}'.", e);
                }
            }
            item.SetOrderKey(key);
        }
        if (item.OrderKey is null)
            return;
        if (_firstKeyed is not { } first)
        {
            _firstKeyed = item;
        }
        else if (item.OrderKey.GetType() != first.OrderKey!.GetType())
        {
            throw new OrderKeyFailedException(meta.Info.Name,
                $"The Order Key of {meta.Info.Caption} gave '{labels.Of(first, meta)}' a key of type {first.OrderKey.GetType().Name} "
                + $"and '{labels.Of(item, meta)}' one of type {item.OrderKey.GetType().Name}; a field's keys are of one type.");
        }
    }

    public int Compare(ItemRef? x, ItemRef? y)
    {
        if (ReferenceEquals(x, y))
            return 0;
        ArgumentNullException.ThrowIfNull(x);
        ArgumentNullException.ThrowIfNull(y);
        var xBlank = x.Key.Kind == PivotItemKind.Blank;
        var yBlank = y.Key.Kind == PivotItemKind.Blank;
        if (xBlank || yBlank)
            return xBlank == yBlank ? 0 : xBlank ? 1 : -1;
        var ascending = Ascending(x, y);
        return descending ? -ascending : ascending;
    }

    private int Ascending(ItemRef x, ItemRef y)
    {
        var xDeclared = meta.DeclaredOrder.TryGetValue(x.Key, out var xAt);
        var yDeclared = meta.DeclaredOrder.TryGetValue(y.Key, out var yAt);
        if (xDeclared || yDeclared)
            return xDeclared && yDeclared ? xAt.CompareTo(yAt) : xDeclared ? -1 : 1;
        if (byKey && meta.OrderKey is not null)
        {
            // Keyed Items first, by key; the Items with no key after them; ties by label.
            var xKey = x.HasOrderKey ? x.OrderKey : null;
            var yKey = y.HasOrderKey ? y.OrderKey : null;
            if (xKey is not null && yKey is not null)
            {
                var byKeys = xKey.CompareTo(yKey);
                if (byKeys != 0)
                    return byKeys;
            }
            else if (xKey is not null || yKey is not null)
            {
                return xKey is not null ? -1 : 1;
            }
        }
        if (x.Key.Kind != y.Key.Kind)
            return x.Key.Kind.CompareTo(y.Key.Kind);
        switch (x.Key.Kind)
        {
            case PivotItemKind.Number:
                return x.Key.Number.CompareTo(y.Key.Number);
            case PivotItemKind.Date:
            case PivotItemKind.Boolean:
                return x.Key.Ticks.CompareTo(y.Key.Ticks);
            case PivotItemKind.Text:
                var xText = labels.Of(x, meta);
                var yText = labels.Of(y, meta);
                var compared = _compare.Compare(xText, yText, CompareOptions.IgnoreCase);
                return compared != 0 ? compared : string.CompareOrdinal(xText, yText);
            default:
                return 0;
        }
    }
}

/// <summary>
/// The .NET format strings a Value Field or an Item may be shown in (ADR-0060/0061). A format is
/// refused when it cannot format a number, is longer than <see cref="MaxLength"/> characters,
/// or asks a standard format for more than <see cref="MaxPrecision"/> digits: <c>N999999999</c>
/// is a valid .NET format that writes a billion zeros, and no report asked for that.
/// </summary>
public static class PivotNumberFormat
{
    /// <summary>The longest format accepted.</summary>
    public const int MaxLength = 64;

    /// <summary>The most digits a standard format's precision may ask for.</summary>
    public const int MaxPrecision = 30;

    /// <summary>Why <paramref name="format"/> cannot be used — a phrase that completes "the
    /// format … " — or null when it can.</summary>
    public static string? Check(string format)
    {
        ArgumentNullException.ThrowIfNull(format);
        if (format.Length == 0)
            return "is empty";
        if (format.Length > MaxLength)
            return $"is longer than {MaxLength} characters";
        if (char.IsAsciiLetter(format[0]) && format.Length > 1 && format.AsSpan(1).ContainsOnlyDigits()
            && int.TryParse(format.AsSpan(1), NumberStyles.None, CultureInfo.InvariantCulture, out var precision)
            && precision > MaxPrecision)
            return $"asks for {precision} digits, more than {MaxPrecision}";
        try
        {
            _ = 1234.5m.ToString(format, CultureInfo.InvariantCulture);
            _ = (-1234.5).ToString(format, CultureInfo.InvariantCulture);
            _ = 0.0.ToString(format, CultureInfo.InvariantCulture);
        }
        catch (FormatException)
        {
            return "cannot format a number";
        }
        return null;
    }

    /// <summary>
    /// A figure as a report writes it (ADR-0060): in <paramref name="format"/>, or with none in General, at most
    /// eleven characters besides a minus sign.
    /// </summary>
    /// <param name="figure">The figure.</param>
    /// <param name="format">A .NET format string <see cref="Check"/> takes, or null for General.</param>
    /// <param name="culture">The culture it is written under.</param>
    /// <exception cref="FormatException">The format cannot format a number.</exception>
    public static string Write(decimal figure, string? format, CultureInfo culture)
    {
        ArgumentNullException.ThrowIfNull(culture);
        return format is null ? PivotGeneral.Text(figure, culture) : figure.ToString(format, culture);
    }

    /// <inheritdoc cref="Write(decimal, string?, CultureInfo)"/>
    public static string Write(double figure, string? format, CultureInfo culture)
    {
        ArgumentNullException.ThrowIfNull(culture);
        return format is null ? PivotGeneral.Text(figure, culture) : figure.ToString(format, culture);
    }

    /// <summary>
    /// The Excel format code that shows a number as <paramref name="format"/> shows it under
    /// <paramref name="numbers"/>, or <see langword="null"/> where Excel has no such code (ADR-0640 §5): what a
    /// report's file and its chart (ADR-0752) write a Value Field's figures by.
    /// </summary>
    /// <remarks>
    /// Carried: the standard formats <c>N</c>, <c>F</c>, <c>P</c>, <c>C</c> and <c>E</c> with their precision, and a
    /// custom format made of digit placeholders, the decimal point, the group separator, <c>%</c>, an exponent written
    /// with a capital <c>E</c>, text in quotes or escaped, and up to three sections. Not carried: <c>G</c>, <c>R</c>,
    /// <c>D</c>, <c>X</c>, <c>B</c> and <c>e</c>, a per mille sign, a small <c>e</c> exponent, a group separator outside
    /// the integer's digits, a second decimal point, an empty section and a fourth one.
    /// </remarks>
    /// <param name="format">The .NET format string, standard or custom.</param>
    /// <param name="numbers">The number conventions the report writes numbers under.</param>
    public static string? ExcelCode(string format, NumberFormatInfo numbers)
    {
        ArgumentNullException.ThrowIfNull(format);
        ArgumentNullException.ThrowIfNull(numbers);
        return PivotExcelCodes.Of(format, numbers);
    }

    /// <summary>A value in a format already checked, or in its own general form when the format
    /// does not apply to it (a date's format on a number).</summary>
    internal static string Apply(IFormattable value, string format, CultureInfo culture)
    {
        try
        {
            return value.ToString(format, culture);
        }
        catch (FormatException)
        {
            return value.ToString(null, culture);
        }
    }
}

internal static class SpanDigits
{
    public static bool ContainsOnlyDigits(this ReadOnlySpan<char> span)
    {
        foreach (var c in span)
        {
            if (!char.IsAsciiDigit(c))
                return false;
        }
        return true;
    }
}

/// <summary>A field's Order Key failed on an Item, or gave its Items keys of two types: the order
/// is refused, naming the field and the value (ADR-0060), and a report source answers the refusal
/// by name (<see cref="PivotReportRefusalKind.OrderKeyFailed"/>, ADR-0152) rather than fail.</summary>
internal sealed class OrderKeyFailedException(string field, string message, Exception? inner = null)
    : InvalidOperationException(message, inner)
{
    /// <summary>The field whose Order Key failed.</summary>
    public string Field { get; } = field;
}
