using ExSheet.Engine.Formulas;

namespace ExSheet.Engine;

/// <summary>Custom Functions (ADR-0843): which Formulas of this Sheet call one, and what another engine's copy answered.</summary>
public sealed partial class Sheet
{
    /// <summary>
    /// For each name called that Excel has no function of, the Formula cells that call it: a Custom Function's readers,
    /// whether it is declared yet or not.
    /// </summary>
    private readonly Dictionary<string, HashSet<CellAddress>> _customCallers = new(StringComparer.OrdinalIgnoreCase);

    /// <summary>What another copy of the Workbook answered, for the one recalculation that takes it (<see cref="Workbook.TakeCustomFunctionResults"/>).</summary>
    private readonly Dictionary<CellAddress, ValueArray> _customResults = [];

    /// <summary>The Formula cells of this Sheet that call the function of that name, which Excel does not have.</summary>
    internal IEnumerable<SheetCell> CustomCallers(string name) =>
        _customCallers.TryGetValue(name, out var callers) ? callers.Select(cell => new SheetCell(this, cell)) : [];

    /// <summary>The Formula cells of this Sheet that call a volatile function, a Custom Function declared so among them.</summary>
    private IEnumerable<SheetCell> VolatileCells() =>
        _volatileFormulas.Select(cell => new SheetCell(this, cell)).Concat(Workbook.VolatileCustomFunctions.SelectMany(CustomCallers));

    /// <summary>Holds <paramref name="rows"/> as what the Formula of <paramref name="cell"/> answers, until <see cref="ForgetCustomResults"/>.</summary>
    internal SheetCell HoldCustomResult(CellAddress cell, IReadOnlyList<IReadOnlyList<Value?>> rows)
    {
        if (_cells.GetValueOrDefault(cell)?.Entry?.Parsed is null) throw new ArgumentException($"{cell} of '{Name}' holds no Formula to answer.", nameof(cell));
        if (rows.Count == 0 || rows[0].Count == 0) throw new ArgumentException($"The answer of {cell} of '{Name}' holds no Value.", nameof(rows));
        var array = new ValueArray(rows.Count, rows[0].Count);
        for (var r = 0; r < array.Rows; r++)
        {
            for (var c = 0; c < array.Columns; c++) array[r, c] = rows[r][c];
        }
        _customResults[cell] = array;
        return new SheetCell(this, cell);
    }

    internal void ForgetCustomResults() => _customResults.Clear();

    /// <summary>A held answer as the Formula's result, or <see langword="null"/> where none is held.</summary>
    private Operand? HeldCustomResult(CellAddress cell) =>
        _customResults.TryGetValue(cell, out var array) ? Operand.Of(array) : null;

    private void RegisterCustomCaller(CellAddress formulaCell, Node formula)
    {
        foreach (var call in formula.Calls)
        {
            if (call.Function is not null) continue;
            if (!_customCallers.TryGetValue(call.Name, out var callers)) _customCallers[call.Name] = callers = [];
            callers.Add(formulaCell);
        }
    }

    private void UnregisterCustomCaller(CellAddress formulaCell, Node formula)
    {
        if (_customCallers.Count == 0) return;
        foreach (var call in formula.Calls)
        {
            if (call.Function is null && _customCallers.TryGetValue(call.Name, out var callers) && callers.Remove(formulaCell) && callers.Count == 0)
                _customCallers.Remove(call.Name);
        }
    }
}
