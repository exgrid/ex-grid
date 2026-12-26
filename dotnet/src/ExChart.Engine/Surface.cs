using System.Globalization;
using ScriptFunction = global::ExGrid.Data.ScriptFunction;

namespace ExChart.Engine;

/// <summary>
/// One axis of a 3D surface (ADR-0274): its title and its values in order — strikes, deltas or
/// tenors — each written through <see cref="Format"/>. A grid's lines are evenly spaced, one per value,
/// unless <see cref="Scale"/> places them by value (ADR-0312).
/// </summary>
public sealed record SurfaceAxis
{
    /// <summary>An axis of the given values, in the order the grid holds them.</summary>
    public SurfaceAxis(string title, IReadOnlyList<object> values, Func<object, string>? format = null)
    {
        Title = title;
        Values = values;
        Format = format;
    }

    /// <summary>The axis' title.</summary>
    public string Title { get; }

    /// <summary>The values, one per grid line, in order.</summary>
    public IReadOnlyList<object> Values { get; }

    /// <summary>Writes a value as the column it came from writes it; null writes it invariantly.</summary>
    public Func<object, string>? Format { get; }

    /// <summary>
    /// An Excel number format code in the invariant spelling, such as <c>0.0%</c> or <c>yyyy-mm-dd</c>, read by the
    /// family's <see cref="ExGrid.Data.FormatCode"/> (ADR-0420): it writes the axis' values and its ticks between them.
    /// It stands where a <see cref="Format"/> would, and is what a surface drawn in the browser takes, where no .NET
    /// function can be called. A number code writes an axis of numbers, a date code an axis of dates.
    /// </summary>
    /// <exception cref="ChartRefusedException">The reader does not read the code, the axis has a <see cref="Format"/>
    /// too, or its values are not of the kind the code writes.</exception>
    public string? FormatCode
    {
        get;
        init
        {
            var (code, read, refusal) = ChartCodes.Read(value);
            if (code is not null) ChartCodes.CheckSurfaceAxis(this, code, read, refusal);
            (field, _code) = (code, read);
        }
    }

    private readonly ExGrid.Data.FormatCode? _code;

    /// <summary>
    /// A function of the Consumer's own script that writes the axis' values and its ticks between them (ADR-0420
    /// section 3), for what a <see cref="FormatCode"/> cannot say. Only a surface drawn in the browser calls it.
    /// </summary>
    /// <exception cref="ChartRefusedException">The axis has a <see cref="Format"/> or a <see cref="FormatCode"/> too.</exception>
    public ScriptFunction? FormatScript
    {
        get;
        init
        {
            if (value is not null && (Format is not null || FormatCode is not null))
            {
                var name = Title.Length > 0 ? $"the surface axis '{Title}'" : "a surface axis";
                throw new ChartRefusedException($"The script function {value} of {name} stands beside its {(Format is not null ? "Format" : "format code")}: it would write one value two ways.");
            }
            field = value;
        }
    }

    /// <summary>
    /// How the axis places its values (ADR-0312): <see cref="AxisScale.Categories"/>, the default, spaces a
    /// grid's lines evenly, one per value, as a market quotes tenors and deltas;
    /// <see cref="AxisScale.Proportional"/> and <see cref="AxisScale.Logarithmic"/> place numbers by their
    /// value or its logarithm, rising along the axis, and a logarithmic axis' values are above zero.
    /// </summary>
    public AxisScale Scale { get; init; } = AxisScale.Categories;

    /// <summary>Writes the value at <paramref name="index"/> through <see cref="Format"/> or <see cref="FormatCode"/>.</summary>
    public string Write(int index) => Write(Values[index]);

    /// <summary>Writes <paramref name="value"/> through <see cref="Format"/> or <see cref="FormatCode"/>.</summary>
    public string Write(object value) =>
        Format is { } f ? f(value) : _code is { } code ? code.Format(value, CultureInfo.InvariantCulture) : Convert.ToString(value, CultureInfo.InvariantCulture) ?? "";

    /// <summary>
    /// Writes a position that need not be one of <see cref="Values"/>, such as a tick: through a number
    /// <see cref="FormatCode"/>, through <see cref="Format"/> when it is exactly a value of the values' own type,
    /// invariantly otherwise.
    /// </summary>
    public string WriteTick(double position)
    {
        if (_code is { IsDate: false } code)
            return code.Format(position, CultureInfo.InvariantCulture);
        if (Format is not null && Values.Count > 0 && IsNumber(Values[0]))
        {
            try
            {
                var typed = Convert.ChangeType(position, Values[0].GetType(), CultureInfo.InvariantCulture);
                if (Convert.ToDouble(typed, CultureInfo.InvariantCulture) == position) return Write(typed);
            }
            catch (Exception e) when (e is OverflowException or InvalidCastException)
            {
                // Not a value of the axis' type: written invariantly below.
            }
        }
        return SurfaceMesh.Plain(position);
    }

    /// <summary>The index of <paramref name="value"/> among <see cref="Values"/>, or -1.</summary>
    public int IndexOf(object value)
    {
        for (var i = 0; i < Values.Count; i++)
            if (Equals(Values[i], value)) return i;
        return -1;
    }

    /// <summary>An axis of typed values, written through a typed format.</summary>
    public static SurfaceAxis Of<T>(string title, IEnumerable<T> values, Func<T, string>? format = null) where T : notnull =>
        new(title, values.Select(v => (object)v).ToArray(), format is null ? null : o => format((T)o));


    internal static bool IsNumber(object? value) =>
        value is double or float or decimal or int or long or short or byte or sbyte or uint or ulong or ushort;

    internal static bool IsDate(object? value) => value is DateOnly or DateTime or DateTimeOffset;

    internal double Number(int index) => Convert.ToDouble(Values[index], CultureInfo.InvariantCulture);
}

/// <summary>Which of a surface's two axes a slice holds fixed.</summary>
public enum SurfaceSliceAxis
{
    /// <summary>An x value held fixed: the slice runs along y, such as a term structure at one strike.</summary>
    X,

    /// <summary>A y value held fixed: the slice runs along x, such as a smile at one tenor.</summary>
    Y,
}

/// <summary>
/// A slice of a surface, named in the data's terms (ADR-0272, ADR-0274): the axis held fixed and its
/// value there, so new data with the same tenor keeps the slice.
/// </summary>
/// <param name="Axis">The axis held fixed.</param>
/// <param name="Value">Its value, as the axis holds it.</param>
public sealed record SurfaceSlice(SurfaceSliceAxis Axis, object Value)
{
    /// <summary>The slice at x value <paramref name="value"/>, running along y.</summary>
    public static SurfaceSlice AtX(object value) => new(SurfaceSliceAxis.X, value);

    /// <summary>The slice at y value <paramref name="value"/>, running along x.</summary>
    public static SurfaceSlice AtY(object value) => new(SurfaceSliceAxis.Y, value);
}

/// <summary>
/// The slices drawn beside a surface, laid over one another in one chart (ADR-0969), each once, in their order. They hold one
/// axis fixed, since their chart runs along the other. Two of the same slices are equal.
/// </summary>
public sealed record SurfaceSlices
{
    /// <summary>The slices <paramref name="items"/>.</summary>
    /// <exception cref="ChartRefusedException">Some are at x values and some at y values.</exception>
    public SurfaceSlices(IEnumerable<SurfaceSlice> items)
    {
        Items = items.Distinct().ToEquatableList();
        if (Items.Any(s => s.Axis != Items[0].Axis))
            throw new ChartRefusedException("Slices drawn together hold one axis fixed, since their chart runs along the other: these are at x values and at y values (ADR-0969).");
    }

    /// <summary>No slice.</summary>
    public static SurfaceSlices None { get; } = new([]);

    /// <summary>The slices, in their order.</summary>
    public EquatableList<SurfaceSlice> Items { get; }

    /// <summary>The slices at the x values <paramref name="values"/>, running along y.</summary>
    public static SurfaceSlices AtX(params IEnumerable<object> values) => new(values.Select(SurfaceSlice.AtX));

    /// <summary>The slices at the y values <paramref name="values"/>, running along x.</summary>
    public static SurfaceSlices AtY(params IEnumerable<object> values) => new(values.Select(SurfaceSlice.AtY));
}

/// <summary>Where a surface is looked at from (ADR-0969): each a view its buttons turn it to.</summary>
public enum SurfaceSide
{
    /// <summary>Level, along the y axis: the values over x.</summary>
    Front,

    /// <summary>Level, along the x axis: the values over y.</summary>
    Side,

    /// <summary>Straight down, x across.</summary>
    Above,
}

/// <summary>
/// How a surface is seen, in its own terms (ADR-0272): the angles in degrees, the zoom, and the
/// centre's offset as fractions of the drawing's width and height. Never pixels.
/// </summary>
/// <param name="Yaw">The turn about the vertical, in degrees.</param>
/// <param name="Pitch">The tilt from level, in degrees, -90 (seen from below) to 90 (seen from above).</param>
/// <param name="Zoom">The zoom, 1 fitting the surface to its box.</param>
/// <param name="PanX">The centre's horizontal offset, as a fraction of the width.</param>
/// <param name="PanY">The centre's vertical offset, as a fraction of the height.</param>
public sealed record SurfaceView(double Yaw = -35, double Pitch = 28, double Zoom = 1, double PanX = 0, double PanY = 0)
{
    /// <summary>The view a surface is first drawn at.</summary>
    public static SurfaceView Default { get; } = new();

    /// <summary>Whether it is seen flat, as contour lines (ADR-0948), or turned as a surface; null as its definition says.</summary>
    public bool? Flat { get; init; }

    /// <summary>Whether it is seen as its difference from the surface it is compared with (ADR-0968); null as its definition says.</summary>
    public bool? Difference { get; init; }
}

/// <summary>A node of a Consumer's triangle mesh (ADR-0311): its place in the plane and its value there, or null where it has none.</summary>
/// <param name="X">Its x position.</param>
/// <param name="Y">Its y position.</param>
/// <param name="Z">Its value, or null: a node without a value is a hole, and no triangle at it is drawn.</param>
public readonly record struct SurfaceNode(double X, double Y, ChartValue? Z);

/// <summary>A triangle of a Consumer's mesh (ADR-0311): the indices of its three nodes.</summary>
/// <param name="A">The first corner's index.</param>
/// <param name="B">The second corner's index.</param>
/// <param name="C">The third corner's index.</param>
public readonly record struct SurfaceTriangle(int A, int B, int C);

/// <summary>
/// A 3D surface in the data's terms (ADR-0274): x values × y values × a table of z, one row per y
/// value and one column per x value. A missing value is a hole, drawn as one: never 0 and never filled
/// from its neighbours. Scattered points are refused by name (<see cref="FromPoints{TX, TY}"/>).
/// <para>
/// Interpolation is the Consumer's (ADR-0257): a surface may be handed in as a function z(x, y), which
/// ExChart samples (<see cref="Sampled(string, double, double, double, double, Func{double, double, ChartValue?}, string, string, string, int, Func{double, string}?, Func{double, string}?, Func{object, string}?, AxisScale, AxisScale, string?, string?, string?)"/>),
/// or as a grid whose interpolated values are marked; either way it names its method, which the
/// tooltip and the Notes say. A Consumer's own triangle mesh is drawn as its triangles
/// (<see cref="FromTriangles"/>, ADR-0311).
/// </para>
/// </summary>
public sealed record SurfaceDefinition
{
    /// <summary>The method a slice through a Consumer's triangles reads between its nodes with (ADR-0311).</summary>
    public const string TrianglesMethod = "linear on the Consumer's triangles (P1)";

    /// <summary>A surface of the given grid; <paramref name="z"/> holds one row per y value, each with one value per x value.</summary>
    /// <exception cref="ChartRefusedException">The grid cannot be drawn as asked.</exception>
    /// <param name="x">The x axis: the table's columns.</param>
    /// <param name="y">The y axis: the table's rows.</param>
    /// <param name="z">The values, one row per y value, null at a hole.</param>
    /// <param name="zTitle">What the values are.</param>
    /// <param name="zFormat">Writes a value as its cell writes it.</param>
    /// <param name="method">The method the interpolated values were made with, as the tooltip and the Notes say it.</param>
    /// <param name="interpolated">Which values are interpolated, in the table's shape; null with a method marks every value.</param>
    /// <param name="notes">The Consumer's Notes, shown under the surface (ADR-0257).</param>
    public SurfaceDefinition(SurfaceAxis x, SurfaceAxis y, IReadOnlyList<IReadOnlyList<ChartValue?>> z, string zTitle = "", Func<object, string>? zFormat = null,
        string? method = null, IReadOnlyList<IReadOnlyList<bool>>? interpolated = null, IReadOnlyList<string>? notes = null)
    {
        X = x;
        Y = y;
        Z = z;
        ZTitle = zTitle;
        ZFormat = zFormat;
        Method = string.IsNullOrWhiteSpace(method) ? null : method;
        Interpolated = interpolated;
        Notes = notes ?? [];
        Validate();
    }

    private SurfaceDefinition(SurfaceAxis x, SurfaceAxis y, IReadOnlyList<SurfaceNode> nodes, IReadOnlyList<SurfaceTriangle> triangles, string zTitle,
        Func<object, string>? zFormat, IReadOnlyList<string>? notes)
    {
        X = x;
        Y = y;
        Z = [];
        ZTitle = zTitle;
        ZFormat = zFormat;
        Notes = notes ?? [];
        Nodes = nodes;
        Triangles = triangles;
        ValidateMesh();
    }

    /// <summary>The x axis: the table's columns, or a mesh's x positions in order.</summary>
    public SurfaceAxis X { get; }

    /// <summary>The y axis: the table's rows, or a mesh's y positions in order.</summary>
    public SurfaceAxis Y { get; }

    /// <summary>A grid's values, one row per y value, null where the grid has a hole; empty for a mesh.</summary>
    public IReadOnlyList<IReadOnlyList<ChartValue?>> Z { get; }

    /// <summary>What the values are, such as "Volatility".</summary>
    public string ZTitle { get; }

    /// <summary>Writes a value as the cell it came from writes it; null writes it invariantly.</summary>
    public Func<object, string>? ZFormat { get; }

    /// <summary>
    /// An Excel number format code in the invariant spelling, such as <c>0.00%</c>, read by the family's
    /// <see cref="ExGrid.Data.FormatCode"/> (ADR-0420): it writes the values the surface holds and the ones a slice
    /// reads between them. It stands where <see cref="ZFormat"/> would, and is what a surface drawn in the browser
    /// takes, where no .NET function can be called.
    /// </summary>
    /// <exception cref="ChartRefusedException">The reader does not read the code, it writes dates, or the surface has a
    /// <see cref="ZFormat"/> too.</exception>
    public string? ZFormatCode
    {
        get;
        init
        {
            var (code, read, refusal) = ChartCodes.Read(value);
            if (code is not null) ChartCodes.CheckZ(ZTitle, ZFormat is not null ? "ZFormat" : ZFormatScript is not null ? "script function" : null, code, read, refusal);
            (field, _zCode) = (code, read);
        }
    }

    private readonly ExGrid.Data.FormatCode? _zCode;

    /// <summary>
    /// A function of the Consumer's own script that writes the values the surface holds, the ones a slice reads between
    /// them and its vertical ticks (ADR-0420 section 3), for what a <see cref="ZFormatCode"/> cannot say. Only a surface
    /// drawn in the browser calls it.
    /// </summary>
    /// <exception cref="ChartRefusedException">The surface has a <see cref="ZFormat"/> or a <see cref="ZFormatCode"/> too.</exception>
    public ScriptFunction? ZFormatScript
    {
        get;
        init
        {
            if (value is not null && (ZFormat is not null || ZFormatCode is not null))
            {
                var name = ZTitle.Length > 0 ? $"the surface's '{ZTitle}'" : "the surface's values";
                throw new ChartRefusedException($"The script function {value} of {name} stands beside its {(ZFormat is not null ? "ZFormat" : "format code")}: it would write one value two ways.");
            }
            field = value;
        }
    }

    /// <summary>The method the interpolated values were made with, or null when the surface claims none.</summary>
    public string? Method { get; }

    /// <summary>Which values are interpolated, in the table's shape; null with a <see cref="Method"/> marks every value.</summary>
    public IReadOnlyList<IReadOnlyList<bool>>? Interpolated { get; }

    /// <summary>The Consumer's Notes (ADR-0257).</summary>
    public IReadOnlyList<string> Notes { get; }

    /// <summary>A mesh's nodes, or null for a grid (ADR-0311).</summary>
    public IReadOnlyList<SurfaceNode>? Nodes { get; }

    /// <summary>A mesh's triangles, or null for a grid (ADR-0311).</summary>
    public IReadOnlyList<SurfaceTriangle>? Triangles { get; }

    /// <summary>Whether the surface is a Consumer's triangle mesh rather than a grid (ADR-0311).</summary>
    public bool IsMesh => Triangles is not null;

    /// <summary>
    /// Every function of the Consumer's own script the surface names (ADR-0420 section 3), its axes' and its values';
    /// empty for a surface a component drawing in .NET can draw.
    /// </summary>
    public IEnumerable<ScriptFunction> ScriptFunctions => new[] { X.FormatScript, Y.FormatScript, ZFormatScript, Colour?.FormatScript }.OfType<ScriptFunction>();

    /// <summary>
    /// The vertical scale (ADR-0312): proportional, or logarithmic. A value at or below zero, or a
    /// <see cref="Centre"/> at or below zero, keeps it proportional, with a Note naming it, as a 2D
    /// chart's vertical axis does (ADR-0290).
    /// </summary>
    /// <exception cref="ChartRefusedException">Set to <see cref="AxisScale.Categories"/>: values are never spaced as categories.</exception>
    public AxisScale ZScale
    {
        get;
        init => field = value == AxisScale.Categories
            ? throw new ChartRefusedException("A surface's values are placed proportionally or logarithmically, never as categories.")
            : value;
    } = AxisScale.Proportional;

    /// <summary>
    /// The value the colours diverge from, such as 0 for a P&amp;L or 1 for a ratio (ADR-0310): values
    /// below it take one hue and values above it another, deepening alike with the distance from it, and
    /// the band holding it is neutral. Null colours the values in one run from the lowest to the highest.
    /// </summary>
    /// <exception cref="ChartRefusedException">The centre is not a finite number.</exception>
    public double? Centre
    {
        get;
        init => field = value is { } c && !double.IsFinite(c)
            ? throw new ChartRefusedException("The value the colours diverge from is a finite number.")
            : value is not null && Colour is { } colour ? throw CentreBeside(colour.Title)
            : value;
    }

    /// <summary>
    /// Whether the surface is first seen flat, as contour lines over bands of colour (ADR-0948): its values are then read at round levels and not by its height.
    /// The viewer may turn to the other.
    /// </summary>
    public bool Flat { get; init; }

    /// <summary>The values the contour lines are drawn at, rising (ADR-0948); null has round ones chosen, nine bands at most.</summary>
    /// <exception cref="ChartRefusedException">None is given, one is not a finite number, or one is not above the one before it.</exception>
    public IReadOnlyList<double>? Contours
    {
        get;
        init => field = value is null ? null
            : value.Count == 0 || value.Where((v, i) => !double.IsFinite(v) || (i > 0 && !(v > value[i - 1]))).Any()
                ? throw new ChartRefusedException("The values contour lines are drawn at are finite numbers, one at least, each above the one before it.")
                : [.. value];
    }

    /// <summary>
    /// What the faces are coloured by where that is not their height (ADR-0967): the volume traded at each strike and tenor on a surface of volatility. The
    /// contour lines stay the height's.
    /// </summary>
    /// <exception cref="ChartRefusedException">Its table has another shape than the surface's, it holds no value where the surface has one, or the surface has a
    /// <see cref="Centre"/> of its own.</exception>
    public SurfaceColour? Colour
    {
        get;
        init
        {
            if (value is not null)
            {
                if (Centre is not null) throw CentreBeside(value.Title);
                Shaped(value.Title, value.Values);
                if (!Points().Any(p => p.Z is not null && value.Values[p.Row][p.Column] is not null))
                    throw new ChartRefusedException($"{value.Title}, which the surface is coloured by, holds no value where the surface has one.");
            }
            field = value;
        }
    }

    private static ChartRefusedException CentreBeside(string title) =>
        new($"The surface is coloured by {title}: the value its colours diverge from stands in the colour, not beside it.");

    /// <summary>
    /// Whether the surface is drawn as its lines alone, each in the colour of what it passes, so that what lies behind it is seen through it (ADR-0967).
    /// </summary>
    public bool Wireframe { get; init; }

    /// <summary>Whether its contour lines are drawn on the floor under it as well (ADR-0967).</summary>
    public bool FloorContours { get; init; }

    /// <summary>The slices first drawn beside it, all on one axis, in one chart (ADR-0969); the viewer may click others.</summary>
    public SurfaceSlices Slices { get; init; } = SurfaceSlices.None;

    /// <summary>Where it is first looked at from (ADR-0969); null from a corner, <see cref="SurfaceView.Default"/>.</summary>
    /// <exception cref="ChartRefusedException">Set to no side of a surface's.</exception>
    public SurfaceSide? SeenFrom
    {
        get;
        init => field = value is not { } side || Enum.IsDefined(side) ? value : throw new ChartRefusedException($"A surface is looked at from 'front', 'side' or 'above', never '{side}' (ADR-0969).");
    }

    /// <summary>The view it is first seen at, and returned to by Reset view.</summary>
    public SurfaceView FirstView => SeenFrom switch
    {
        SurfaceSide.Front => SurfaceView.Default with { Yaw = 0, Pitch = 0 },
        SurfaceSide.Side => SurfaceView.Default with { Yaw = -90, Pitch = 0 },
        SurfaceSide.Above => SurfaceView.Default with { Yaw = 0, Pitch = 90 },
        _ => SurfaceView.Default,
    };

    /// <summary>Another surface at the same points, laid over this one as bare lines (ADR-0968); the viewer may turn to the difference between them.</summary>
    /// <exception cref="ChartRefusedException">Its table has another shape than the surface's, or it holds no value where the surface has one.</exception>
    public SurfaceCompared? Compared
    {
        get;
        init
        {
            if (value is not null)
            {
                Shaped(value.Title, value.Values);
                if (!Points().Any(p => p.Z is not null && value.Values[p.Row][p.Column] is not null))
                    throw new ChartRefusedException($"{value.Title}, which the surface is compared with, holds no value where the surface has one.");
            }
            field = value;
        }
    }

    /// <summary>Whether it is first seen as its difference from the one it is compared with (ADR-0968).</summary>
    /// <exception cref="ChartRefusedException">Asked of a surface with none <see cref="Compared"/>; say which it is compared with first.</exception>
    public bool Difference
    {
        get;
        init => field = value && Compared is null ? throw new ChartRefusedException("A surface is seen as its difference only from another it is compared with (ADR-0968).") : value;
    }

    /// <summary>
    /// The points it was made from, or is held against, each drawn where it was quoted with a line to the surface (ADR-0968). One outside the surface is left
    /// out, which the Notes say.
    /// </summary>
    public IReadOnlyList<SurfaceQuote> Quotes { get; init => field = [.. value]; } = [];

    /// <summary>The values it is read against, such as a limit, each a line on the surface where it reaches them (ADR-0968).</summary>
    /// <exception cref="ChartRefusedException">One has no name, or two share one.</exception>
    public IReadOnlyList<SurfaceLevel> Levels
    {
        get;
        init
        {
            for (var k = 0; k < value.Count; k++)
            {
                var (at, name, _) = value[k];
                if (string.IsNullOrWhiteSpace(name))
                    throw new ChartRefusedException($"The level at {at.ToInvariantString()} has a name, which says what the surface is read against.");
                if (value.Take(k).Any(l => l.Name == name))
                    throw new ChartRefusedException($"Two levels are named {name}; each has a name of its own.");
            }
            field = [.. value];
        }
    } = [];

    // Whether its values are differences, written with their sign.
    private bool Signed { get; init; }

    /// <summary>The surface this one is compared with as a surface of its own, on the same axes and scales, or null where there is none (ADR-0968).</summary>
    public SurfaceDefinition? ComparedSurface() => Compared is { } compared ? Standing(compared.Title, k => compared.Values[k / Wide][k % Wide], null, null, []) : null;

    /// <summary>
    /// This surface less the one it is compared with, as a surface of its own (ADR-0968), its colours diverging from 0, each value written with its sign; a hole
    /// where either has one. Null where it is compared with none.
    /// </summary>
    public SurfaceDefinition? DifferenceSurface()
    {
        if (Compared is not { } compared) return null;
        var name = Name(ZTitle, "Value");
        ChartValue? Other(int k) => compared.Values[k / Wide][k % Wide];
        var alone = Enumerable.Range(0, NodeCount).Count(k => Node(k).Z is null != Other(k) is null);
        List<string> notes = [.. Notes, $"The height is {name} less {compared.Title}."];
        if (alone > 0) notes.Add($"{alone} {(alone == 1 ? "point has" : "points have")} a value on one of the two alone, and no difference.");
        return Standing($"{name} less {compared.Title}", k => Node(k).Z is { } own && Other(k) is { } other ? SurfaceBeside.Less(own, other) : null, Method, Interpolated, notes)
            with { Centre = 0, Signed = true, ZScale = AxisScale.Proportional };
    }

    // How many values a row of its table holds.
    private int Wide => Nodes?.Count ?? X.Values.Count;

    // A surface of other values at this one's points, seen and written as this one is, with nothing beside it.
    private SurfaceDefinition Standing(string zTitle, Func<int, ChartValue?> at, string? method, IReadOnlyList<IReadOnlyList<bool>>? interpolated, IReadOnlyList<string> notes)
    {
        var standing = Nodes is { } nodes
            ? new SurfaceDefinition(X, Y, nodes.Select((n, k) => n with { Z = at(k) }).ToArray(), Triangles!, zTitle, ZFormat, notes)
            : new SurfaceDefinition(X, Y, Y.Values.Select((_, j) => (IReadOnlyList<ChartValue?>)X.Values.Select((_, i) => at(j * Wide + i)).ToArray()).ToArray(), zTitle, ZFormat,
                method, interpolated, notes);
        return standing with
        {
            ZFormatCode = ZFormatCode, ZFormatScript = ZFormatScript, ZScale = ZScale, Flat = Flat, Wireframe = Wireframe, FloorContours = FloorContours, IsSampled = IsSampled,
            Slices = Slices, SeenFrom = SeenFrom,
        };
    }

    /// <summary>
    /// Whether the axes' values are where a function was sampled, and none that the reader looks for (ADR-0967): they are numbers, placed by value, the axes are
    /// marked at round numbers, and a slice is read along numbers. A surface made by <c>Sampled</c> says so of itself.
    /// </summary>
    /// <exception cref="ChartRefusedException">Set on a grid with an axis whose values are no numbers, or do not rise.</exception>
    public bool IsSampled
    {
        get;
        init
        {
            if (value && !IsMesh)
            {
                Placed(X, "x", sampled: true);
                Placed(Y, "y", sampled: true);
            }
            field = value;
        }
    }

    /// <summary>
    /// A table in the surface's shape for what stands beside its values, such as a <see cref="SurfaceColour"/>: what <paramref name="at"/> says of each point, by
    /// its x and its y as the axes hold them, null where it has none. A mesh's is one row, a value per node.
    /// </summary>
    /// <param name="at">The value at a point.</param>
    public IReadOnlyList<IReadOnlyList<ChartValue?>> Table(Func<object, object, ChartValue?> at)
    {
        ArgumentNullException.ThrowIfNull(at);
        return Nodes is { } nodes ? [nodes.Select(n => at(n.X, n.Y)).ToArray()] : Y.Values.Select(y => (IReadOnlyList<ChartValue?>)X.Values.Select(x => at(x, y)).ToArray()).ToArray();
    }

    // The points in the shape of the surface's table: a grid's rows, or a mesh's nodes as one.
    private IEnumerable<(int Row, int Column, ChartValue? Z)> Points() =>
        Nodes is { } nodes ? nodes.Select((n, k) => (0, k, n.Z)) : Z.SelectMany((row, j) => row.Select((z, i) => (j, i, z)));

    // Refuses a table given beside the surface's values that has not their shape.
    private void Shaped(string title, IReadOnlyList<IReadOnlyList<ChartValue?>> table)
    {
        var (rows, columns) = Nodes is { } nodes ? (1, nodes.Count) : (Y.Values.Count, X.Values.Count);
        if (table.Count != rows || table.Any(r => r.Count != columns))
            throw new ChartRefusedException($"The table of {title} needs the surface's shape, {rows} {(rows == 1 ? "row" : "rows")} of {columns} values; a value that is missing is handed in as null, never left out.");
    }

    // What the point at an index is coloured by, or null where it has none: its own value where no other is given.
    internal ChartValue? ColourOf(int index)
    {
        if (Colour is not { } colour) return Node(index).Z;
        return colour.Values[index / Wide][index % Wide];
    }

    /// <summary>Writes a value the faces are coloured by (ADR-0967), as its own format or code does; the height's own way where they are coloured by it.</summary>
    /// <param name="value">The value.</param>
    public string WriteColour(ChartValue value) => Colour is { } colour ? colour.Write(value) : WriteZ(value);

    // What the points that have a height are coloured by.
    internal IEnumerable<ChartValue> Coloured() => Enumerable.Range(0, NodeCount).Where(k => Node(k).Z is not null).Select(ColourOf).OfType<ChartValue>();

    /// <summary>The vertical scale as drawn: <see cref="ZScale"/>, unless a value or the <see cref="Centre"/> cannot lie on it.</summary>
    public AxisScale EffectiveZScale => ZScaleNote is null ? ZScale : AxisScale.Proportional;

    // Why a logarithmic vertical scale stays proportional, or null when it does not.
    private string? ZScaleNote
    {
        get
        {
            if (ZScale != AxisScale.Logarithmic) return null;
            var low = Present().MinBy(v => v.ToDouble());
            if (!(low.ToDouble() > 0))
                return $"The vertical scale stays proportional: {Name(ZTitle, "the values")} reach {WriteZ(low)}, which a logarithmic scale cannot place.";
            if (Centre is { } c && !(c > 0))
                return $"The vertical scale stays proportional: the colours diverge from {WriteZTick(c)}, which a logarithmic scale cannot place.";
            var beside = new List<(string Name, IEnumerable<ChartValue> Values)>();
            if (Compared is { } compared) beside.Add((compared.Title, compared.Values.SelectMany(row => row).OfType<ChartValue>()));
            beside.Add(("a quoted point", Quotes.Select(q => q.Z)));
            beside.AddRange(Levels.Select(l => (l.Name, (IEnumerable<ChartValue>)[l.Value])));
            foreach (var (name, values) in beside)
                if (values.Where(v => !(v.ToDouble() > 0)).OrderBy(v => v.ToDouble()).Select(v => (ChartValue?)v).FirstOrDefault() is { } least)
                    return $"The vertical scale stays proportional: {name} stands at {WriteZ(least)}, which a logarithmic scale cannot place.";
            return null;
        }
    }

    /// <summary>
    /// The lines shown under the surface: the Consumer's Notes, the method that made its interpolated
    /// values (ADR-0257), and why a logarithmic scale stays proportional (ADR-0312).
    /// </summary>
    public IReadOnlyList<string> AllNotes
    {
        get
        {
            var lines = new List<string>(Notes);
            if (Method is not null) lines.Add($"Interpolated by the Consumer: {Method}.");
            if (ZScaleNote is { } note) lines.Add(note);
            if (Compared is { } compared) lines.Add($"The {(Flat ? "broken" : "bare")} lines are {compared.Title}.");
            foreach (var level in Levels)
            {
                var reached = Present().Any(v => v.ToDouble() >= level.Value.ToDouble()) && Present().Any(v => v.ToDouble() <= level.Value.ToDouble());
                lines.Add(reached ? $"The heavy line is {level.Name}, {WriteZ(level.Value)}." : $"No part of the surface reaches {level.Name}, {WriteZ(level.Value)}.");
            }
            var outside = Quotes.Count - SurfaceBeside.Placed(this).Count;
            if (outside > 0) lines.Add($"{outside} quoted {(outside == 1 ? "point lies" : "points lie")} outside the surface, and {(outside == 1 ? "is" : "are")} left out.");
            if (Colour is { } colour)
            {
                var bare = Enumerable.Range(0, NodeCount).Count(k => Node(k).Z is not null && ColourOf(k) is null);
                lines.Add($"The colours are {colour.Title}, not the height.");
                if (bare > 0) lines.Add($"{bare} {(bare == 1 ? "point has" : "points have")} no {colour.Title}: the faces there have no colour.");
            }
            return lines;
        }
    }

    /// <summary>Whether a grid's value at x index <paramref name="x"/> and y index <paramref name="y"/> is interpolated.</summary>
    /// <exception cref="InvalidOperationException">The surface is a mesh, which has no grid indices.</exception>
    public bool IsInterpolated(int x, int y) => GridOnly() && Method is not null && (Interpolated is null || Interpolated[y][x]);

    /// <summary>A grid's value at x index <paramref name="x"/> and y index <paramref name="y"/>, or null at a hole.</summary>
    /// <exception cref="InvalidOperationException">The surface is a mesh, which has no grid indices.</exception>
    public ChartValue? At(int x, int y) => GridOnly() ? Z[y][x] : null;

    // A grid's indices on a mesh would read the wrong value or none; refused by name (spine rule 1).
    private bool GridOnly() => !IsMesh ? true
        : throw new InvalidOperationException("A mesh has no grid to index: read its points through Node, counted as NodeCount counts them (ADR-0311).");

    /// <summary>How many points the surface holds: a grid's points, row by row, or a mesh's nodes.</summary>
    public int NodeCount => Nodes?.Count ?? X.Values.Count * Y.Values.Count;

    /// <summary>
    /// The point at <paramref name="index"/>, counted as <see cref="NodeCount"/> counts: its x and y as the
    /// axes hold them, and its value, or null at a hole.
    /// </summary>
    public (object X, object Y, ChartValue? Z) Node(int index)
    {
        if (Nodes is { } nodes) return (nodes[index].X, nodes[index].Y, nodes[index].Z);
        var (i, j) = (index % X.Values.Count, index / X.Values.Count);
        return (X.Values[i], Y.Values[j], Z[j][i]);
    }

    /// <summary>Whether the point at <paramref name="index"/> is interpolated; a mesh's nodes are its values.</summary>
    public bool IsInterpolatedNode(int index) => Nodes is null && IsInterpolated(index % X.Values.Count, index / X.Values.Count);

    // A tick on the vertical axis or the colour bar, and the centre the colours diverge from: through the code, as the
    // values are, or plainly; a ZFormat, written for the values a column holds, leaves them plain (ADR-0420).
    internal string WriteZTick(double value) => _zCode is { } code ? code.Format(value, CultureInfo.InvariantCulture) : SurfaceMesh.Plain(value);

    /// <summary>Writes a value through <see cref="ZFormat"/> or <see cref="ZFormatCode"/>.</summary>
    public string WriteZ(ChartValue value)
    {
        var text = ZFormat is { } f ? f(value.Value) : _zCode is { } code ? code.Format(value.Value, CultureInfo.InvariantCulture) : value.ToInvariantString();
        return Signed ? WithSign(value, text) : text;
    }

    /// <summary>Writes how far one value lies above another, as the values are written and with its sign (ADR-0968).</summary>
    /// <param name="value">The value.</param>
    /// <param name="from">What it is measured from.</param>
    public string WriteDifference(ChartValue value, ChartValue from)
    {
        var less = SurfaceBeside.Less(value, from);
        return WithSign(less, WriteZ(less));
    }

    private static string WithSign(ChartValue value, string text) => value.ToDouble() > 0 && !text.StartsWith('+') ? $"+{text}" : text;

    // The value at a height of the vertical scale, kept a decimal where the surface's are, so that its Format is handed what it writes.
    internal ChartValue ValueAt(double height)
    {
        var value = Math.Round(EffectiveZScale == AxisScale.Logarithmic ? Math.Pow(10, height) : height, 12);
        return Present().All(v => v.IsDecimal) ? ChartValue.Of(DecimalReading.Of(value)) : ChartValue.Of(value);
    }

    internal IEnumerable<ChartValue> Present() =>
        Nodes is { } nodes ? nodes.Select(n => n.Z).OfType<ChartValue>() : Z.SelectMany(r => r).OfType<ChartValue>();

    /// <summary>
    /// A surface from points, each at an x value and a y value. The points must lie on a grid: every x
    /// value they name must hold a value at two y values at least, and every y value at two x values,
    /// or the point stands alone and could join a surface only by interpolation, which ExChart does not
    /// compute (ADR-0257, ADR-0274). Where the grid has no point, it has a hole.
    /// </summary>
    /// <exception cref="ChartRefusedException">The points are scattered, or two share a place.</exception>
    public static SurfaceDefinition FromPoints<TX, TY>(IEnumerable<(TX X, TY Y, ChartValue Z)> points, string xTitle, string yTitle, string zTitle = "",
        Func<TX, string>? xFormat = null, Func<TY, string>? yFormat = null, Func<object, string>? zFormat = null,
        string? xFormatCode = null, string? yFormatCode = null, string? zFormatCode = null)
        where TX : notnull where TY : notnull
    {
        var list = points.ToList();
        var xs = list.Select(p => p.X).Distinct().Order().ToList();
        var ys = list.Select(p => p.Y).Distinct().Order().ToList();
        var xAxis = Coded(SurfaceAxis.Of(xTitle, xs, xFormat), xFormatCode);
        var yAxis = Coded(SurfaceAxis.Of(yTitle, ys, yFormat), yFormatCode);
        foreach (var x in xs)
            if (list.Count(p => Equals(p.X, x)) < 2)
                throw new ChartRefusedException($"{Name(xTitle, "x")} {xAxis.Write(x)} has a value at only one {Name(yTitle, "y")}: {ScatteredReason}");
        foreach (var y in ys)
            if (list.Count(p => Equals(p.Y, y)) < 2)
                throw new ChartRefusedException($"{Name(yTitle, "y")} {yAxis.Write(y)} has a value at only one {Name(xTitle, "x")}: {ScatteredReason}");

        var xIndex = xs.Select((v, i) => (v, i)).ToDictionary(t => t.v, t => t.i);
        var yIndex = ys.Select((v, i) => (v, i)).ToDictionary(t => t.v, t => t.i);
        var z = ys.Select(_ => new ChartValue?[xs.Count]).ToArray();
        foreach (var p in list)
        {
            ref var cell = ref z[yIndex[p.Y]][xIndex[p.X]];
            if (cell is not null)
                throw new ChartRefusedException($"Two points lie at {Name(xTitle, "x")} {xAxis.Write(p.X)} and {Name(yTitle, "y")} {yAxis.Write(p.Y)}; a grid point holds one value.");
            cell = p.Z;
        }
        return Coded(new SurfaceDefinition(xAxis, yAxis, z, zTitle, zFormat), zFormatCode);
    }

    private const string ScatteredReason =
        "scattered points form no grid, and a surface through them is an interpolation, which ExChart does not choose. Interpolate them, with a method of ExChart.Engine.Interpolation or your own, and hand the surface in as a function that names its method, or hand in your own triangles (ADR-0257, ADR-0274, ADR-0311).";

    /// <summary>
    /// A surface drawn on the Consumer's own triangle mesh (ADR-0311) — a finite element solution, or a
    /// triangulation of quotes the Consumer chose — as its triangles: each is drawn flat through its
    /// three corners, never resampled onto a grid. The nodes are the values: a dot marks each, and the
    /// tooltip reads the nearest. A slice cuts the triangles exactly, reading between nodes linearly on
    /// them (<see cref="TrianglesMethod"/>), which it says. The axes place the nodes by their position,
    /// proportionally unless <paramref name="xScale"/> or <paramref name="yScale"/> is logarithmic.
    /// </summary>
    /// <exception cref="ChartRefusedException">The mesh cannot be drawn as asked: a triangle names a node it does not hold, has no area, or two nodes share a place.</exception>
    public static SurfaceDefinition FromTriangles(IReadOnlyList<SurfaceNode> nodes, IReadOnlyList<SurfaceTriangle> triangles, string xTitle, string yTitle, string zTitle = "",
        Func<double, string>? xFormat = null, Func<double, string>? yFormat = null, Func<object, string>? zFormat = null,
        AxisScale xScale = AxisScale.Proportional, AxisScale yScale = AxisScale.Proportional, IReadOnlyList<string>? notes = null,
        string? xFormatCode = null, string? yFormatCode = null, string? zFormatCode = null)
    {
        ArgumentNullException.ThrowIfNull(nodes);
        ArgumentNullException.ThrowIfNull(triangles);
        if (xScale == AxisScale.Categories || yScale == AxisScale.Categories)
            throw new ChartRefusedException("A mesh's nodes are placed by their position: its axes are proportional or logarithmic, never categories (ADR-0311).");
        foreach (var n in nodes)
            if (!double.IsFinite(n.X) || !double.IsFinite(n.Y))
                throw new ChartRefusedException($"A node lies at ({n.X}, {n.Y}), which is no place in the plane.");
        var xAxis = Coded(SurfaceAxis.Of(xTitle, nodes.Select(n => n.X).Distinct().Order(), xFormat) with { Scale = xScale }, xFormatCode);
        var yAxis = Coded(SurfaceAxis.Of(yTitle, nodes.Select(n => n.Y).Distinct().Order(), yFormat) with { Scale = yScale }, yFormatCode);
        return Coded(new SurfaceDefinition(xAxis, yAxis, nodes.ToArray(), triangles.ToArray(), zTitle, zFormat, notes), zFormatCode);
    }

    /// <summary>
    /// A surface handed in as a function z(x, y): the Consumer's interpolation, which names its method
    /// (ADR-0257). ExChart samples it on a grid of <paramref name="samples"/> values an axis across the
    /// rectangle — evenly in the axis' own scale, so geometrically on a logarithmic one (ADR-0312) — and
    /// draws a hole where it returns null, outside the points it was made from, as
    /// <see cref="Interpolation.Interpolate"/>'s methods do. Every value is marked interpolated.
    /// </summary>
    /// <exception cref="ChartRefusedException">The function names no method, or has no value on the rectangle.</exception>
    public static SurfaceDefinition Sampled(string method, double xFrom, double xTo, double yFrom, double yTo, Func<double, double, ChartValue?> z,
        string xTitle, string yTitle, string zTitle = "", int samples = 25, Func<double, string>? xFormat = null, Func<double, string>? yFormat = null, Func<object, string>? zFormat = null,
        AxisScale xScale = AxisScale.Categories, AxisScale yScale = AxisScale.Categories, string? xFormatCode = null, string? yFormatCode = null,
        string? zFormatCode = null)
    {
        if (string.IsNullOrWhiteSpace(method))
            throw new ChartRefusedException("A surface handed in as a function names its method, so the chart can say how its values were made (ADR-0257).");
        if (!(xFrom < xTo) || !(yFrom < yTo))
            throw new ChartRefusedException("A surface handed in as a function is sampled over a rectangle that is not empty.");
        if (samples < 2)
            throw new ArgumentOutOfRangeException(nameof(samples), samples, "A surface is sampled at two values an axis at least.");
        if ((xScale == AxisScale.Logarithmic && !(xFrom > 0)) || (yScale == AxisScale.Logarithmic && !(yFrom > 0)))
            throw new ChartRefusedException("A surface sampled on a logarithmic axis is sampled from above zero, which is where a logarithmic axis begins.");
        double At(double from, double to, AxisScale scale, int k) => k == samples - 1 ? to
            : scale == AxisScale.Logarithmic ? from * Math.Pow(to / from, (double)k / (samples - 1))
            : from + (to - from) * k / (samples - 1);
        var xs = Enumerable.Range(0, samples).Select(k => At(xFrom, xTo, xScale, k)).ToArray();
        var ys = Enumerable.Range(0, samples).Select(k => At(yFrom, yTo, yScale, k)).ToArray();
        var table = ys.Select(v => (IReadOnlyList<ChartValue?>)xs.Select(u => z(u, v)).ToArray()).ToArray();
        // A sampled axis is written plainly, as its ticks are, unless the Consumer gives a Format or a code.
        return Coded(new SurfaceDefinition(
            Coded(SurfaceAxis.Of(xTitle, xs, xFormat ?? (xFormatCode is null ? SurfaceMesh.Plain : null)) with { Scale = xScale }, xFormatCode),
            Coded(SurfaceAxis.Of(yTitle, ys, yFormat ?? (yFormatCode is null ? SurfaceMesh.Plain : null)) with { Scale = yScale }, yFormatCode),
            table, zTitle, zFormat, method), zFormatCode) with { IsSampled = true };
    }

    /// <summary>A surface interpolated by one of <see cref="Interpolation.Interpolate"/>'s methods, sampled across its rectangle under its method's name.</summary>
    public static SurfaceDefinition Sampled(Interpolation.Interpolant2D surface, string xTitle, string yTitle, string zTitle = "", int samples = 25,
        Func<double, string>? xFormat = null, Func<double, string>? yFormat = null, Func<object, string>? zFormat = null,
        AxisScale xScale = AxisScale.Categories, AxisScale yScale = AxisScale.Categories, string? xFormatCode = null, string? yFormatCode = null,
        string? zFormatCode = null) =>
        Sampled(surface.Method, surface.XFrom, surface.XTo, surface.YFrom, surface.YTo, surface.ValueAt, xTitle, yTitle, zTitle, samples, xFormat, yFormat, zFormat,
            xScale, yScale, xFormatCode, yFormatCode, zFormatCode);

    /// <summary>
    /// The slice as a 2D chart (ADR-0274): the values along the other axis, where they are read exactly —
    /// as categories on an evenly spaced axis, as numbers on the axis' own scale otherwise (ADR-0312). A
    /// hole is a gap. A mesh's slice cuts its triangles, at any position between its first node and its
    /// last, and reads between nodes linearly on them, which the slice says (ADR-0311). Null when the
    /// slice's value is not on this surface.
    /// </summary>
    public ChartDefinition? SliceChart(SurfaceSlice slice) => SliceChart(new SurfaceSlices([slice]));

    /// <summary>
    /// Several slices as one 2D chart (ADR-0969), each a line of its own colour, read as one alone is. One that is not on this
    /// surface is left out; null when none is.
    /// </summary>
    public ChartDefinition? SliceChart(SurfaceSlices slices)
    {
        var compared = ComparedSurface();
        var alone = slices.Items.Count == 1;
        ChartAxis? axis = null;
        var series = new List<ChartSeries>();
        foreach (var slice in slices.Items)
        {
            if (SliceSeries(slice) is not { } own) continue;
            axis ??= own.Axis;
            // One alone is told from the surface compared with by its colour; of several, each has its own, and the other surface's is the same, broken.
            var colour = $"slice {(slice.Axis == SurfaceSliceAxis.X ? X : Y).Write(IsMesh ? Convert.ToDouble(slice.Value, CultureInfo.InvariantCulture) : slice.Value)}";
            series.Add(alone ? own.Series : own.Series with { Id = colour, Keys = new AppearanceKeys(colour) });
            if (compared?.SliceSeries(slice) is { } other)
                series.Add(other.Series with { Id = alone ? "compared" : $"compared {colour}", Keys = new AppearanceKeys(alone ? "compared" : colour, "dashed") });
        }
        return axis is null ? null : new ChartDefinition(axis, series) { ReferenceLines = [.. Levels.Select(l => new ReferenceLine(l.Name) { At = l.Value, Tone = l.Tone })] };
    }

    // The slice's axis and the surface's own values along it.
    private (ChartAxis Axis, ChartSeries Series)? SliceSeries(SurfaceSlice slice)
    {
        var fixedAxis = slice.Axis == SurfaceSliceAxis.X ? X : Y;
        var along = slice.Axis == SurfaceSliceAxis.X ? Y : X;
        if (IsMesh)
        {
            if (Cut(slice) is not { Count: > 0 } runs) return null;
            var cut = new List<ChartPoint>();
            foreach (var run in runs)
            {
                // A gap between runs is a point without a value, where no triangle is.
                if (cut.Count > 0) cut.Add(new ChartPoint((cut[^1].X + run[0].Along) / 2, null));
                cut.AddRange(run.Select(p => new ChartPoint(p.Along, p.Z)));
            }
            var meshSeries = ChartSeries.Of("slice", $"{Name(ZTitle, "Value")} at {fixedAxis.Write(Convert.ToDouble(slice.Value, CultureInfo.InvariantCulture))}", SeriesKind.Level, cut)
                with { FromZero = false, Format = ZFormat, FormatCode = ZFormatCode, FormatScript = ZFormatScript, Interpolated = true, Segments = [new Segment(cut[0].X, cut[^1].X, TrianglesMethod)] };
            return (NumberAxis(along), meshSeries);
        }

        var at = fixedAxis.IndexOf(slice.Value);
        if (at < 0) return null;
        // A sampled axis holds where it was sampled, no value of the data's: its slice is read along numbers.
        var placed = along.Scale != AxisScale.Categories || IsSampled;
        var points = Enumerable.Range(0, along.Values.Count)
            .Select(k => new ChartPoint(placed ? along.Number(k) : k, slice.Axis == SurfaceSliceAxis.X ? At(at, k) : At(k, at)));
        var name = $"{Name(ZTitle, "Value")} at {fixedAxis.Write(at)}";
        var series = ChartSeries.Of("slice", name, SeriesKind.Level, points) with { FromZero = false, Format = ZFormat, FormatCode = ZFormatCode, FormatScript = ZFormatScript };
        var interpolated = Enumerable.Range(0, along.Values.Count).Any(k => slice.Axis == SurfaceSliceAxis.X ? IsInterpolated(at, k) : IsInterpolated(k, at));
        if (interpolated)
            series = series with
            {
                Interpolated = true,
                Segments = [new Segment(placed ? along.Number(0) : 0, placed ? along.Number(along.Values.Count - 1) : along.Values.Count - 1, Method!)],
            };
        var axis = placed ? NumberAxis(along) : ChartAxis.Categories(Enumerable.Range(0, along.Values.Count).Select(along.Write).ToArray(), along.Title);
        return (axis, series);
    }

    private static ChartAxis NumberAxis(SurfaceAxis along) =>
        ChartAxis.Numbers(along.Title) with { Scale = along.Scale == AxisScale.Logarithmic ? AxisScale.Logarithmic : AxisScale.Proportional, Format = along.WriteTick };

    /// <summary>
    /// A mesh cut at the slice's value (ADR-0311): the runs of positions along the other axis and the
    /// values there, linear on each triangle, broken where no triangle is. Null when the value is not a
    /// number within the mesh's positions.
    /// </summary>
    internal IReadOnlyList<IReadOnlyList<(double Along, ChartValue Z)>>? Cut(SurfaceSlice slice)
    {
        if (Nodes is not { } nodes || Triangles is not { } triangles || !SurfaceAxis.IsNumber(slice.Value)) return null;
        var c = Convert.ToDouble(slice.Value, CultureInfo.InvariantCulture);
        var onX = slice.Axis == SurfaceSliceAxis.X;
        double Fixed(SurfaceNode n) => onX ? n.X : n.Y;
        double Along(SurfaceNode n) => onX ? n.Y : n.X;
        var fixedAxis = onX ? X : Y;
        if (c < fixedAxis.Number(0) || c > fixedAxis.Number(fixedAxis.Values.Count - 1)) return null;

        var alongAxis = onX ? Y : X;
        var span = Math.Max(alongAxis.Number(alongAxis.Values.Count - 1) - alongAxis.Number(0), double.Epsilon);
        var segments = new List<((double U, ChartValue Z) From, (double U, ChartValue Z) To)>();
        foreach (var t in triangles)
        {
            SurfaceNode[] corners = [nodes[t.A], nodes[t.B], nodes[t.C]];
            if (corners.Any(n => n.Z is null)) continue;
            var hits = new List<(double U, ChartValue Z)>();
            for (var e = 0; e < 3; e++)
            {
                var p = corners[e];
                var q = corners[(e + 1) % 3];
                var (dp, dq) = (Fixed(p) - c, Fixed(q) - c);
                if (dp == 0) hits.Add((Along(p), p.Z!.Value));
                if (dp * dq < 0)
                {
                    var w = dp / (dp - dq);
                    hits.Add((Along(p) + w * (Along(q) - Along(p)), Mix(p.Z!.Value, q.Z!.Value, w)));
                }
            }
            if (hits.Count < 2) continue;
            var lo = hits.MinBy(h => h.U);
            var hi = hits.MaxBy(h => h.U);
            if (hi.U > lo.U) segments.Add((lo, hi));
        }

        // Neighbouring triangles meet on an edge, so their segments meet end to start; one that starts
        // past the run's end begins another run, the gap between them a hole.
        var runs = new List<List<(double Along, ChartValue Z)>>();
        foreach (var (from, to) in segments.OrderBy(s => s.From.U).ThenBy(s => s.To.U))
        {
            var run = runs.Count > 0 ? runs[^1] : null;
            var tolerance = 1e-9 * span;
            if (run is not null && from.U <= run[^1].Along + tolerance)
            {
                if (to.U > run[^1].Along + tolerance) run.Add(to);
                continue;
            }
            runs.Add([from, to]);
        }
        return runs;
    }

    // A value a fraction w of the way from a to b, kept a decimal where both are.
    private static ChartValue Mix(ChartValue a, ChartValue b, double w) =>
        a.IsDecimal && b.IsDecimal
            ? ChartValue.Of((decimal)a.Value + DecimalReading.Of(w) * ((decimal)b.Value - (decimal)a.Value))
            : ChartValue.Of(a.ToDouble() + w * (b.ToDouble() - a.ToDouble()));

    // An axis, or a surface's values, given a code where the factory was handed one.
    private static SurfaceAxis Coded(SurfaceAxis axis, string? formatCode) => formatCode is null ? axis : axis with { FormatCode = formatCode };

    private static SurfaceDefinition Coded(SurfaceDefinition surface, string? zFormatCode) =>
        zFormatCode is null ? surface : surface with { ZFormatCode = zFormatCode };

    private static string Name(string title, string fallback) => string.IsNullOrWhiteSpace(title) ? fallback : title;

    private void Validate()
    {
        if (X.Values.Count < 2 || Y.Values.Count < 2)
            throw new ChartRefusedException($"A surface needs two {Name(X.Title, "x")} values and two {Name(Y.Title, "y")} values at least; this one has {X.Values.Count} and {Y.Values.Count}.");
        if (Z.Count != Y.Values.Count)
            throw new ChartRefusedException($"The surface's table has {Z.Count} rows for {Y.Values.Count} {Name(Y.Title, "y")} values; it needs one row per value.");
        for (var j = 0; j < Z.Count; j++)
            if (Z[j].Count != X.Values.Count)
                throw new ChartRefusedException($"The surface's row at {Name(Y.Title, "y")} {Y.Write(j)} has {Z[j].Count} values for {X.Values.Count} {Name(X.Title, "x")} values; a hole is handed in as null, never left out.");
        Distinct(X, "x");
        Distinct(Y, "y");
        Placed(X, "x");
        Placed(Y, "y");
        if (Z.All(row => row.All(v => v is null)))
            throw new ChartRefusedException("The surface holds no value.");
        if (Interpolated is not null)
        {
            if (Method is null)
                throw new ChartRefusedException("The surface marks values interpolated but names no method; the chart says how its values were made (ADR-0257).");
            if (Interpolated.Count != Y.Values.Count || Interpolated.Any(r => r.Count != X.Values.Count))
                throw new ChartRefusedException("The surface's marks of interpolated values need the table's shape: one row per y value, one mark per x value.");
        }
    }

    private void ValidateMesh()
    {
        var nodes = Nodes!;
        var triangles = Triangles!;
        if (triangles.Count == 0)
            throw new ChartRefusedException("A mesh needs a triangle (ADR-0311).");
        var places = new Dictionary<(double, double), int>();
        for (var k = 0; k < nodes.Count; k++)
            if (!places.TryAdd((nodes[k].X, nodes[k].Y), k))
                throw new ChartRefusedException($"Nodes {places[(nodes[k].X, nodes[k].Y)]} and {k} both lie at {Name(X.Title, "x")} {X.WriteTick(nodes[k].X)}, {Name(Y.Title, "y")} {Y.WriteTick(nodes[k].Y)}; a place in the plane holds one value.");
        var span = Math.Max(nodes.Max(n => n.X) - nodes.Min(n => n.X), nodes.Max(n => n.Y) - nodes.Min(n => n.Y));
        for (var t = 0; t < triangles.Count; t++)
        {
            var (a, b, c) = (triangles[t].A, triangles[t].B, triangles[t].C);
            if (a < 0 || b < 0 || c < 0 || a >= nodes.Count || b >= nodes.Count || c >= nodes.Count)
                throw new ChartRefusedException($"Triangle {t} names a node the mesh does not hold; it has {nodes.Count} nodes.");
            var (p, q, r) = (nodes[a], nodes[b], nodes[c]);
            var area = (q.X - p.X) * (r.Y - p.Y) - (r.X - p.X) * (q.Y - p.Y);
            if (!(Math.Abs(area) > 1e-12 * span * span))
                throw new ChartRefusedException($"Triangle {t} has no area: its corners {a}, {b} and {c} lie on one line, so it holds no plane to draw.");
        }
        Placed(X, "x");
        Placed(Y, "y");
        if (nodes.All(n => n.Z is null))
            throw new ChartRefusedException("The surface holds no value.");
    }

    // An axis that places its values by value holds numbers, rising, above zero when logarithmic (ADR-0312).
    private static void Placed(SurfaceAxis axis, string fallback, bool sampled = false)
    {
        if (axis.Scale == AxisScale.Categories && !sampled) return;
        for (var i = 0; i < axis.Values.Count; i++)
        {
            if (!SurfaceAxis.IsNumber(axis.Values[i]))
                throw new ChartRefusedException($"{Name(axis.Title, fallback)} {axis.Write(i)} is not a number, which a {Scaled(axis)} axis cannot place; {(sampled ? "a sampled surface's axes are numbers (ADR-0967)" : "leave the axis evenly spaced (ADR-0312)")}.");
            var v = axis.Number(i);
            if (axis.Scale == AxisScale.Logarithmic && !(v > 0))
                throw new ChartRefusedException($"{Name(axis.Title, fallback)} {axis.Write(i)} is at or below zero, which a logarithmic axis cannot place: every position must be above zero.");
            if (i > 0 && !(v > axis.Number(i - 1)))
                throw new ChartRefusedException($"{Name(axis.Title, fallback)} {axis.Write(i)} comes after {axis.Write(i - 1)}; a {Scaled(axis)} axis' values rise along it.");
        }
    }

    private static string Scaled(SurfaceAxis axis) => axis.Scale == AxisScale.Logarithmic ? "logarithmic" : "proportional";

    private static void Distinct(SurfaceAxis axis, string fallback)
    {
        for (var i = 0; i < axis.Values.Count; i++)
            for (var k = 0; k < i; k++)
                if (Equals(axis.Values[i], axis.Values[k]))
                    throw new ChartRefusedException($"{Name(axis.Title, fallback)} {axis.Write(i)} appears twice; each grid line needs a value of its own.");
    }
}
