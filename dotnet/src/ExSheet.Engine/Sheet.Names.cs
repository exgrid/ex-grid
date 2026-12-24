using ExSheet.Engine.Formulas;

namespace ExSheet.Engine;

/// <summary>The Defined Names a Sheet's Formulas read (ADR-0832).</summary>
public sealed partial class Sheet
{
    /// <summary>The Formula cells that read a name no <c>LET</c> binds, defined or not, which a change of the Defined Names reads again.</summary>
    private readonly HashSet<CellAddress> _nameReaders = [];

    /// <summary>For each Formula cell that reads a Defined Name, the Formula with its names bound.</summary>
    private readonly Dictionary<CellAddress, Node> _bound = [];

    /// <summary>The Formula of a cell as it is computed: with the Defined Names it reads bound.</summary>
    private Node Computed(CellAddress formulaCell, Node formula) => _bound.GetValueOrDefault(formulaCell, formula);

    /// <summary>Binds the Defined Names a Formula reads, as the Workbook defines them now.</summary>
    private Node BindNames(CellAddress formulaCell, Node formula)
    {
        _bound.Remove(formulaCell);
        if (DefinedNames.Read(formula).Count == 0 && formula.StructuredReferences.All(r => LinkedStates.ContainsKey(r.Structured.Table)))
        {
            _nameReaders.Remove(formulaCell);
            return formula;
        }
        _nameReaders.Add(formulaCell);
        if (WithNames(_cells[formulaCell].Entry!.Formula!, formulaCell) is not { } bound) return formula;
        _bound[formulaCell] = bound;
        return bound;
    }

    /// <summary>The text of the Formula of <paramref name="at"/>, or of a rule, read with the Defined Names it reads bound, or <see langword="null"/> where it reads none that is defined.</summary>
    private Node? WithNames(string text, CellAddress at, bool isRule = false)
    {
        try
        {
            return DefinedNames.Bind(text, new NamesAt(this, at.Row, Workbook.FindName, name => Workbook.TableRead(name, this, at), isRule));
        }
        catch (FormulaSyntaxException)
        {
            // Names nested deeper than the engine computes: the Formula is refused, as one typed so deep is.
            return ErrorNode.Refusal;
        }
    }

    /// <summary>Reads again every Formula that reads a name, after the Defined Names changed: the cells to compute.</summary>
    internal List<SheetCell> RebindNames()
    {
        var readers = _nameReaders.ToList();
        foreach (var address in readers) Reregister(address, _cells[address].Entry!);
        return [.. readers.Select(a => new SheetCell(this, a))];
    }

    /// <summary>A typed Formula with every Defined Name in it written in the case it is defined in, as Excel writes it. The same instance when nothing changes.</summary>
    private Entry InDefinedCase(Entry entry)
    {
        if (entry.Parsed is not { } parsed) return entry;
        var spelled = new Dictionary<int, string>();
        foreach (var name in DefinedNames.Read(parsed))
        {
            if (Workbook.FindName(name.Name, name.SheetName, this) is { } held) spelled[name.Position] = held.Name;
            else if (name is { SheetName: null, IsCalled: false } && Workbook.TableNamed(name.Name) is { } table) spelled[name.Position] = table.Name;
        }
        var rewritten = spelled.Count == 0 ? entry.Formula! : FormulaText.RewriteNames(entry.Formula!, spelled);
        return ReferenceEquals(rewritten, entry.Formula) ? entry : Entry.FromFormula(rewritten);
    }
}
