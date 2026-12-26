using System.Globalization;
using ScriptFunction = global::ExGrid.Data.ScriptFunction;

namespace ExChart.Engine;

/// <summary>
/// Another value a surface's faces are coloured by, their height staying what it is (ADR-0967): the volume traded at each strike and tenor on a surface of
/// volatility. It stands at the surface's own points.
/// </summary>
public sealed record SurfaceColour
{
    private readonly ExGrid.Data.FormatCode? _code;

    /// <summary>What a surface's faces are coloured by.</summary>
    /// <param name="title">What the colours say, which the colour bar and the tooltip name.</param>
    /// <param name="values">The values in the shape of the surface's table, one row per y value; a mesh's are one row, a value per node. Null where a point has
    /// none. <see cref="SurfaceDefinition.Table"/> makes one from a function.</param>
    /// <exception cref="ChartRefusedException">It has no title.</exception>
    public SurfaceColour(string title, IReadOnlyList<IReadOnlyList<ChartValue?>> values)
    {
        ArgumentNullException.ThrowIfNull(values);
        if (string.IsNullOrWhiteSpace(title))
            throw new ChartRefusedException("What a surface is coloured by has a title: the colour bar and the tooltip name it.");
        Title = title;
        Values = values;
    }

    /// <summary>What the colours say.</summary>
    public string Title { get; }

    /// <summary>The values, in the shape of the surface's table.</summary>
    public IReadOnlyList<IReadOnlyList<ChartValue?>> Values { get; }

    /// <summary>Writes a value as the cell it came from writes it; null writes it invariantly.</summary>
    /// <exception cref="ChartRefusedException">A <see cref="FormatCode"/> or a <see cref="FormatScript"/> writes the values already.</exception>
    public Func<object, string>? Format
    {
        get;
        init
        {
            if (value is not null) Alone("Format", FormatCode is not null ? "format code" : FormatScript is not null ? "script function" : null);
            field = value;
        }
    }

    /// <summary>An Excel number format code its values and the colour bar's ticks are written by, in place of a <see cref="Format"/> (ADR-0420).</summary>
    /// <exception cref="ChartRefusedException">The reader does not read the code, it writes dates, or the values have another writer.</exception>
    public string? FormatCode
    {
        get;
        init
        {
            var (code, read, refusal) = ChartCodes.Read(value);
            if (code is not null) ChartCodes.CheckZ(Title, Format is not null ? "Format" : FormatScript is not null ? "script function" : null, code, read, refusal);
            (field, _code) = (code, read);
        }
    }

    /// <summary>A function of the Consumer's own script that writes the values (ADR-0420 section 3), for what a <see cref="FormatCode"/> cannot say.</summary>
    /// <exception cref="ChartRefusedException">A <see cref="Format"/> or a <see cref="FormatCode"/> writes the values already.</exception>
    public ScriptFunction? FormatScript
    {
        get;
        init
        {
            if (value is not null) Alone($"script function {value}", Format is not null ? "Format" : FormatCode is not null ? "format code" : null);
            field = value;
        }
    }

    /// <summary>The value the colours diverge from (ADR-0310); null colours the values in one run from the lowest to the highest.</summary>
    /// <exception cref="ChartRefusedException">The centre is not a finite number.</exception>
    public double? Centre
    {
        get;
        init => field = value is { } c && !double.IsFinite(c) ? throw new ChartRefusedException("The value the colours diverge from is a finite number.") : value;
    }

    private void Alone(string writer, string? beside)
    {
        if (beside is not null) throw new ChartRefusedException($"The {writer} of the surface's '{Title}' stands beside its {beside}: it would write one value two ways.");
    }

    internal string Write(ChartValue value) =>
        Format is { } f ? f(value.Value) : _code is { } code ? code.Format(value.Value, CultureInfo.InvariantCulture) : value.ToInvariantString();

    // A tick of the colour bar: through the code, or plainly; a Format, written for the values a column holds, leaves them plain.
    internal string WriteTick(double value) => _code is { } code ? code.Format(value, CultureInfo.InvariantCulture) : SurfaceMesh.Plain(value);
}
