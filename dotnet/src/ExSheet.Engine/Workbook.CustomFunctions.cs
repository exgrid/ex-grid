using ExSheet.Engine.Formulas;

namespace ExSheet.Engine;

/// <summary>Custom Functions (ADR-0843): the functions the application declares for the Workbook's Formulas.</summary>
public sealed partial class Workbook
{
    private Dictionary<string, DeclaredCustomFunction> _custom = new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, CustomFunctionFailure> _customFailures = new(StringComparer.Ordinal);
    private bool _runningCustom;

    /// <summary>The Custom Functions declared, as completion and the argument hint list them, in the order they were declared (ADR-0843).</summary>
    public IReadOnlyList<DeclaredFunction> CustomFunctions { get; private set; } = [];

    /// <summary>The names of the Custom Functions declared volatile.</summary>
    internal IReadOnlyList<string> VolatileCustomFunctions { get; private set; } = [];

    /// <summary>The ones a recalculation calls whatever changed: none while an entry is only tried, so that no answer moves unreported.</summary>
    internal IReadOnlyList<string> CalledAtEveryChange => _trying ? [] : VolatileCustomFunctions;

    /// <summary>
    /// Declares the functions the application has for the Workbook's Formulas (CONTEXT.md, Custom Function; ADR-0843), in
    /// place of the ones declared before: the whole list, each call. The Formulas that call one declared, changed or taken
    /// away are recalculated, and what reads them; one that calls a name no longer declared is <c>#NAME?</c>. The same
    /// <see cref="CustomFunction"/> handed again is the same function, so handing the same list changes nothing. It is not
    /// an operation a user undoes, and no part of a document: whoever opens one declares the functions again.
    /// </summary>
    /// <param name="functions">The functions, each under a name of its own.</param>
    /// <returns>What the recalculation changed, Sheet by Sheet.</returns>
    /// <exception cref="ArgumentException">One cannot be declared: a name Excel has or that no Formula could call, a name
    /// given twice, or arguments that contradict themselves. Nothing changed.</exception>
    public WorkbookChange SetCustomFunctions(IReadOnlyList<CustomFunction> functions)
    {
        ArgumentNullException.ThrowIfNull(functions);
        if (CustomFunction.ProblemOf(functions.Select(f => (f.Name, f.Arguments, f.Repeats))) is { } problem) throw new ArgumentException(problem, nameof(functions));
        var declared = functions.ToDictionary(f => f.Name, f => new DeclaredCustomFunction(f), StringComparer.OrdinalIgnoreCase);
        var changed = _custom.Keys.Union(declared.Keys, StringComparer.OrdinalIgnoreCase)
            .Where(name => _custom.GetValueOrDefault(name)?.Declaration != declared.GetValueOrDefault(name)?.Declaration)
            .ToList();
        return Collecting(_shown, () =>
        {
            _custom = declared;
            CustomFunctions = [.. functions.Select(f => DeclaredFunction.OfCustom(declared[f.Name]))];
            VolatileCustomFunctions = [.. functions.Where(f => f.Volatile).Select(f => f.Name)];
            return RecalculateCallers(changed);
        });
    }

    /// <summary>
    /// Recalculates the Formulas that call the Custom Functions named, without regard to case, on every Sheet, and what
    /// reads them (ADR-0843): what an application asks once the data a function was waiting for has come, or has changed.
    /// It is not an operation a user undoes.
    /// </summary>
    /// <param name="names">The functions' names.</param>
    /// <returns>What the recalculation changed, Sheet by Sheet.</returns>
    /// <exception cref="ArgumentException">A name is not declared.</exception>
    public WorkbookChange RecalculateFunctions(params IReadOnlyList<string> names)
    {
        ArgumentNullException.ThrowIfNull(names);
        foreach (var name in names)
        {
            if (!_custom.ContainsKey(name)) throw new ArgumentException($"No Custom Function named '{name}' is declared (ADR-0843).", nameof(names));
        }
        return Collecting(_shown, () => RecalculateCallers(names));
    }

    /// <summary>
    /// What the Custom Functions threw since this was last asked, and forgets it: the first of each function's, so a
    /// function broken for a thousand cells is told once (ADR-0843). Each such Formula is refused, <c>#VALUE!</c> in its cell.
    /// </summary>
    public IReadOnlyList<CustomFunctionFailure> TakeFunctionFailures()
    {
        CustomFunctionFailure[] failures = [.. _customFailures.Values];
        _customFailures.Clear();
        return failures;
    }

    /// <summary>
    /// Gives the Formulas that call Custom Functions the answers another copy of this Workbook computed, whose application's
    /// code runs there and not here (ADR-0843), as <see cref="SheetWire.ReadCustomFunctionResults"/> reads them, and
    /// recalculates what reads them. The answers stand until something recalculates those Formulas, which then call a
    /// function this Workbook does not have: <c>#NAME?</c>. It is not an operation a user undoes.
    /// </summary>
    /// <param name="results">Each Formula's Sheet, its cell and its Values, rows of them, more than one where it spills.</param>
    /// <returns>What the recalculation changed, Sheet by Sheet.</returns>
    /// <exception cref="ArgumentException">No Sheet is named so, or a cell holds no Formula.</exception>
    public WorkbookChange TakeCustomFunctionResults(IReadOnlyList<(string Sheet, CellAddress Cell, IReadOnlyList<IReadOnlyList<Value?>> Rows)> results)
    {
        ArgumentNullException.ThrowIfNull(results);
        try
        {
            var cells = new HashSet<SheetCell>(results.Select(result => Named(result.Sheet).HoldCustomResult(result.Cell, result.Rows)));
            return Collecting(_shown, () => cells.Count == 0 ? SheetChange.None : _shown.RecalculateCells(cells));
        }
        finally
        {
            foreach (var sheet in _sheets) sheet.ForgetCustomResults();
        }
    }

    private SheetChange RecalculateCallers(IReadOnlyList<string> names)
    {
        // A Conditional Format's Formula calls them too, and is no Formula cell to recalculate (ADR-0770 section 3).
        if (names.Count > 0) ForgetLooks();
        var callers = new HashSet<SheetCell>(_sheets.SelectMany(sheet => names.SelectMany(sheet.CustomCallers)));
        return callers.Count == 0 ? SheetChange.None : _shown.RecalculateCells(callers);
    }

    /// <summary>The Custom Function of that name, without regard to case.</summary>
    internal DeclaredCustomFunction? CustomFunctionNamed(string name) => _custom.GetValueOrDefault(name);

    /// <summary>Keeps the first failure of each function until <see cref="TakeFunctionFailures"/>.</summary>
    internal void CustomFailed(CustomFunctionFailure failure) => _customFailures.TryAdd(failure.Name, failure);

    /// <summary>
    /// Calls the application's code, during which the Workbook takes no change. Whatever it throws refuses the Formula that
    /// called it and is kept for <see cref="TakeFunctionFailures"/>, so that one function cannot leave a recalculation half done.
    /// </summary>
    internal bool TryRunCustom(DeclaredCustomFunction custom, CustomFunctionCall call, out CustomFunctionResult answer, out Exception? thrown)
    {
        _runningCustom = true;
        try
        {
            answer = custom.Declaration.Calculate(call);
            thrown = null;
            return true;
        }
        catch (Exception e)
        {
            answer = default;
            thrown = e;
            return false;
        }
        finally
        {
            _runningCustom = false;
        }
    }
}
