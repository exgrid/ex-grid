using ExChart.Engine;
using Microsoft.AspNetCore.Components;

namespace ExChart.Chrome;

/// <summary>
/// ExChart's Chrome (ADR-0281, ADR-0410): what draws the chart's toolbar — with Chart Filters' range, the
/// axis switch and the downloads — and its context menu, in the slots the Script Core leaves to Razor. Each member
/// returns the content to draw, or null for the Script Core's own. It renders and calls back; which commands there
/// are, what a typed range means and where the menu opens are ExChart's, so swapping it changes no
/// behaviour (spine rule 4). The legend, the tooltip and the plot are always ExChart's own.
/// </summary>
public interface IChartChrome
{
    /// <summary>The slots this Chrome fills with Razor when the Script Core draws the chart (ADR-0410): each is asked
    /// for through its view overload, and the Script Core draws its own part for every slot not named.</summary>
    ChartScriptSlots ScriptSlots => ChartScriptSlots.None;

    /// <summary>The toolbar over the Script Core: the view's commands, in its order, then, while Chart Filters is open,
    /// its fields and the axis switch, each control marked with a <see cref="ChartScriptSlotAttributes"/> attribute;
    /// or null for the Script Core's own toolbar.</summary>
    RenderFragment? Toolbar(ChartToolbarView view) => null;

    /// <summary>The context menu's content over the Script Core: exactly the view's commands, in its order, each marked
    /// <see cref="ChartScriptSlotAttributes.Command"/>; or null for the Script Core's own items.</summary>
    RenderFragment? Menu(ChartMenuView view) => null;
}

/// <summary>The ids of ExChart's own commands, for a Chrome's icons and a Consumer's words.</summary>
public static class ChartCommandIds
{
    /// <summary>Opens or closes Chart Filters (ADR-0273).</summary>
    public const string Filters = "exchart.filters";

    /// <summary>Returns the range narrowed by a drag or by Chart Filters to the whole axis (ADR-0273).</summary>
    public const string ResetRange = "exchart.reset-range";

    /// <summary>What the id of a button that shows a stretch at the end of the data begins with (ADR-0939): <see cref="Period"/> gives each.</summary>
    public const string PeriodPrefix = "exchart.period.";

    /// <summary>The id of the button that shows <paramref name="period"/> (<see cref="ChartAxis.Periods"/>), which stands first in the toolbar: <c>exchart.period.3-months</c>.</summary>
    public static string Period(ChartPeriod period)
    {
        ArgumentNullException.ThrowIfNull(period);
        return PeriodPrefix + period.ToString().Replace(' ', '-');
    }

    /// <summary>Turns the mode in which a press chooses points and a drag draws a box, a finger's too, on and off (ADR-0935).</summary>
    public const string Select = "exchart.select";

    /// <summary>Lets go of every selected point (ADR-0935).</summary>
    public const string ClearSelection = "exchart.clear-selection";

    /// <summary>Opens and closes the kinds of <see cref="Sketch"/> the user may draw (ADR-0942), which stand beside it while it is open.</summary>
    public const string Draw = "exchart.draw";

    /// <summary>Draws a line from one point to another next (ADR-0942).</summary>
    public const string DrawLine = "exchart.draw.line";

    /// <summary>Draws an arrow next (ADR-0942).</summary>
    public const string DrawArrow = "exchart.draw.arrow";

    /// <summary>Draws a line at a value next (ADR-0942).</summary>
    public const string DrawLevel = "exchart.draw.level";

    /// <summary>Draws a line at a position next (ADR-0942).</summary>
    public const string DrawUpright = "exchart.draw.upright";

    /// <summary>Draws a box next (ADR-0942).</summary>
    public const string DrawArea = "exchart.draw.area";

    /// <summary>Draws the change between two points next (ADR-0942).</summary>
    public const string DrawMeasure = "exchart.draw.measure";

    /// <summary>Draws the levels a move is taken to turn back at next (ADR-0942).</summary>
    public const string DrawRetracement = "exchart.draw.retracement";

    /// <summary>Draws a text at a point next (ADR-0942).</summary>
    public const string DrawNote = "exchart.draw.note";

    /// <summary>Takes everything drawn away (ADR-0942).</summary>
    public const string ClearDrawings = "exchart.draw.clear";

    /// <summary>Writes the text of the Sketch the menu is open on (ADR-0942).</summary>
    public const string EditDrawingText = "exchart.draw.text.edit";

    /// <summary>Gives it the positive tone (ADR-0942).</summary>
    public const string MarkDrawingPositive = "exchart.draw.tone.positive";

    /// <summary>Gives it the negative tone (ADR-0942).</summary>
    public const string MarkDrawingNegative = "exchart.draw.tone.negative";

    /// <summary>Takes its tone away (ADR-0942).</summary>
    public const string MarkDrawingNone = "exchart.draw.tone.none";

    /// <summary>Takes it away (ADR-0942).</summary>
    public const string DeleteDrawing = "exchart.draw.delete";

    /// <summary>Shows or hides the chart's data as a table (ADR-0275).</summary>
    public const string Table = "exchart.table";

    /// <summary>Turns a 3D surface to its contour map and back (ADR-0948).</summary>
    public const string ContourMap = "exchart.surface.contour-map";

    /// <summary>Shows a surface as its difference from the one it is compared with, and back (ADR-0968).</summary>
    public const string Difference = "exchart.surface.difference";

    /// <summary>What every command that turns a surface to one of its sides begins with (ADR-0969).</summary>
    public const string ViewPrefix = "exchart.surface.view.";

    /// <summary>Looks at a surface from the front, level along its y axis (ADR-0969).</summary>
    public const string ViewFront = "exchart.surface.view.front";

    /// <summary>Looks at a surface from the side, level along its x axis (ADR-0969).</summary>
    public const string ViewSide = "exchart.surface.view.side";

    /// <summary>Looks at a surface from straight above (ADR-0969).</summary>
    public const string ViewAbove = "exchart.surface.view.above";

    /// <summary>Returns a surface to the view it is first seen at (ADR-0274).</summary>
    public const string ResetView = "exchart.surface.reset-view";

    /// <summary>Turns the mode in which a click lays a slice over those drawn on and off (ADR-0969).</summary>
    public const string CompareSlices = "exchart.surface.compare-slices";

    /// <summary>Saves the visible series as CSV (ADR-0282).</summary>
    public const string DownloadCsv = "exchart.download.csv";

    /// <summary>Saves the drawing as SVG (ADR-0282).</summary>
    public const string DownloadSvg = "exchart.download.svg";

    /// <summary>Saves the drawing painted as PNG (ADR-0282).</summary>
    public const string DownloadPng = "exchart.download.png";
}
