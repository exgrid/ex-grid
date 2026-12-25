using ExGrid.Data;
using ExSheet.Engine;

namespace ExSheet;

/// <summary>
/// A function the application declares for a Sheet's Formulas (CONTEXT.md, Custom Function; ADR-0843), beside Excel's:
/// <c>=DESK.PV(B2, C2)</c>. A Formula computes in the browser, and at once, which a .NET function across a circuit cannot,
/// so it is computed by a function of the application's own script (ADR-0420), given the call to read its arguments from:
/// <c>export function pv(call) { return call.number(0) / (1 + call.number(1)); }</c>.
/// </summary>
/// <param name="Name">Its name, in any case: letters, digits, <c>.</c> and <c>_</c>, beginning with a letter. A name Excel
/// has is refused, and so is one that reads as a cell's address; a prefix with a dot keeps it apart from the functions
/// Excel adds later.</param>
/// <param name="Description">One sentence saying what it returns, which completion shows.</param>
/// <param name="Arguments">Its arguments, in order; none for a function that takes none.</param>
/// <param name="Script">The function that computes the answer: a number, a string, a boolean, an Error Value
/// (<c>call.error('#N/A')</c>), or an array of rows of them, which spills. What it throws refuses the Formula.</param>
public sealed record SheetFunction(string Name, string Description, IReadOnlyList<CustomArgument> Arguments, ScriptFunction Script)
{
    /// <summary>Whether the last argument may be given again and again, up to Excel's 255 arguments in all.</summary>
    public bool Repeats { get; init; }

    /// <summary>Whether its answer can change while its arguments do not: it is then calculated at every change of the
    /// Workbook, as <c>NOW</c> is. Otherwise it is calculated when an argument changes, or when
    /// <see cref="Components.ExSheet.RecalculateFunctionsAsync"/> names it.</summary>
    public bool Volatile { get; init; }
}

/// <summary>What one of a Sheet's <see cref="SheetFunction"/>s threw as a Formula called it (ADR-0843).</summary>
/// <param name="Name">The function's name, in upper case.</param>
/// <param name="Sheet">The Sheet the Formula stands on.</param>
/// <param name="Cell">The Formula's cell.</param>
/// <param name="Message">What was thrown, in its own words.</param>
public sealed record SheetFunctionFailure(string Name, string Sheet, CellAddress Cell, string Message);
