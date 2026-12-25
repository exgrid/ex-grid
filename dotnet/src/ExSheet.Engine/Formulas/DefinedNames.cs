using System.Text.RegularExpressions;

namespace ExSheet.Engine.Formulas;

/// <summary>
/// A Defined Name, its Sheet told apart by <typeparamref name="TSheet"/>: the Sheet itself in a Workbook, its
/// name in a document. <paramref name="Scope"/> is the Sheet whose own name it is, or <see langword="null"/> for
/// one of the Workbook; <paramref name="RefersTo"/> the Formula it stands for, every Reference in it absolute and
/// qualified (ADR-0832).
/// </summary>
internal sealed record NameOf<TSheet>(string Name, TSheet? Scope, Entry RefersTo)
    where TSheet : class
{
    /// <summary>Whether it is hidden, as a file can hide one: read by Formulas, and offered nowhere.</summary>
    public bool IsHidden { get; init; }
}

/// <summary>A name a Formula reads or calls: a <see cref="NameNode"/>, or the call of what is no function ExSheet declares.</summary>
/// <param name="Name">The name.</param>
/// <param name="SheetName">The Sheet's name written before it, unquoted.</param>
/// <param name="Position">Where it stands in the Formula's text.</param>
/// <param name="IsCalled">Whether it is called, as no table is.</param>
internal readonly record struct NameRead(string Name, string? SheetName, int Position, bool IsCalled);

/// <summary>What a Formula is read in beside its text: the Defined Names it can read (ADR-0832).</summary>
/// <param name="FirstPlace">How many draws are counted before the Formula's first (ADR-0180).</param>
/// <param name="Resolve">What a name no <c>LET</c> binds stands for, given the Sheet's name before it and whether it is called; <see langword="null"/> for none.</param>
/// <param name="Table">What stands in a structured reference's place, where it reads a Sheet Table (ADR-0833); <see langword="null"/> where it reads none.</param>
internal sealed record FormulaNames(int FirstPlace, Func<string, string?, bool, LetBinding?> Resolve, Func<StructuredReference, Node?> Table);

/// <summary>Where a Formula that is bound stands, and how it finds what it reads.</summary>
/// <param name="Sheet">The Sheet it is on.</param>
/// <param name="Row">Its row, 0-based, which <c>[@Revenue]</c> reads.</param>
/// <param name="Find">Finds a Defined Name: the name, its Sheet qualifier, and the Sheet it is read from.</param>
/// <param name="Table">The Sheet Table named so, or, for no name, the one the Formula stands in (ADR-0833).</param>
/// <param name="IsRule">Whether it is a rule's Formula, which reads a table only through a name that stands for its cells (ADR-0770, ADR-0773).</param>
internal sealed record NamesAt(Sheet Sheet, int Row, Func<string, string?, Sheet?, NameOf<Sheet>?> Find, Func<string, HeldTable?> Table, bool IsRule = false);

/// <summary>
/// The Workbook's Defined Names (CONTEXT.md, ADR-0832): what a name can be, and a Formula read with the names it
/// reads bound to what they stand for.
/// </summary>
internal static partial class DefinedNames
{
    /// <summary>The longest name Excel takes: 255 characters.</summary>
    private const int LongestName = 255;

    /// <summary>What Excel's own names begin with (<c>_xlnm.Print_Area</c>).</summary>
    private const string BuiltInPrefix = "_xlnm.";

    [GeneratedRegex(@"\A(?:[Rr][0-9]*(?:[Cc][0-9]*)?|[Cc][0-9]*)\z", RegexOptions.CultureInvariant)]
    private static partial Regex RowColumn();

    /// <summary>
    /// Why <paramref name="name"/> is not a name Excel lets a workbook define, or <see langword="null"/> when it is
    /// one: a letter of any script, <c>_</c> or <c>\</c>, then letters, digits, <c>_</c>, <c>.</c>, <c>\</c> and
    /// <c>?</c>, at most 255 characters, and nothing that reads as a Reference in A1 or R1C1 notation, nor
    /// <c>TRUE</c> or <c>FALSE</c>, nor one of Excel's own, which begin with <c>_xlnm.</c>.
    /// </summary>
    public static string? WhyNotAName(string name)
    {
        if (name.Length == 0) return "A Defined Name cannot be empty.";
        if (name.Length > LongestName) return $"A Defined Name is at most {LongestName} characters.";
        for (var i = 0; i < name.Length; i++)
        {
            var c = name[i];
            var first = char.IsLetter(c) || c is '_' or '\\';
            if (!first && (i == 0 || !(char.IsAsciiDigit(c) || c is '.' or '?')))
            {
                return $"'{name}' cannot be a Defined Name: a name begins with a letter, _ or \\, and holds only letters, digits, _, ., \\ and ?.";
            }
        }
        if (CellAddress.TryParse(name, out _) || RowColumn().IsMatch(name)) return $"'{name}' reads as a Reference, and cannot be a Defined Name.";
        if (name.StartsWith(BuiltInPrefix, StringComparison.OrdinalIgnoreCase)) return $"'{name}' cannot be a Defined Name: Excel keeps the names that begin with {BuiltInPrefix}";
        if (name.Equals("TRUE", StringComparison.OrdinalIgnoreCase) || name.Equals("FALSE", StringComparison.OrdinalIgnoreCase)) return $"'{name}' cannot be a Defined Name.";
        return null;
    }

    /// <summary>
    /// Why <paramref name="refersTo"/> is nothing a Defined Name stands for: no Formula, or one with a Reference that
    /// is relative or names no Sheet; <see langword="null"/> when it is.
    /// </summary>
    public static string? WhyNotStoodFor(string name, Entry refersTo)
    {
        if (refersTo.Parsed is null) return $"What '{name}' stands for is a Formula, which begins with =.";
        foreach (var reference in refersTo.Parsed.References)
        {
            if (reference.SheetName is null) return $"'{name}' stands for {Written(reference)}, which does not name its Sheet.";
            if (reference is not { Row1Absolute: true, Column1Absolute: true, Row2Absolute: true, Column2Absolute: true })
            {
                return $"'{name}' stands for {Written(reference)}, a relative Reference, which would name other cells in each cell that reads it: write it with $.";
            }
        }
        foreach (var node in refersTo.Parsed.StructuredReferences)
        {
            if (node.Structured.Table.Length == 0) return $"'{name}' stands for {node.Structured.Write()}, which does not name its table.";
            if (node.Structured.Rows == TableRows.ThisRow) return $"'{name}' stands for {node.Structured.Write()}, the row of the cell that reads it, which would be another in each cell.";
        }
        return null;

        static string Written(Reference reference)
        {
            var text = new System.Text.StringBuilder();
            reference.WriteTo(text);
            return text.ToString();
        }
    }

    /// <summary>Whether <paramref name="own"/> reads itself among the names that <paramref name="find"/> finds, however far round.</summary>
    public static bool ReadsItself<TSheet>(NameOf<TSheet> own, Func<string, string?, TSheet?, NameOf<TSheet>?> find)
        where TSheet : class
    {
        var seen = new HashSet<NameOf<TSheet>>(ReferenceEqualityComparer.Instance);
        var queue = new Stack<NameOf<TSheet>>([own]);
        while (queue.TryPop(out var next))
        {
            if (next.RefersTo.Parsed is not { } parsed) continue;
            foreach (var read in Read(parsed))
            {
                var held = find(read.Name, read.SheetName, next.Scope);
                if (ReferenceEquals(held, own)) return true;
                if (held is not null && seen.Add(held)) queue.Push(held);
            }
        }
        return false;
    }

    /// <summary>
    /// The names a Formula reads that nothing in it binds, each where it stands, those it calls among them
    /// (<c>Tax(B2)</c>, where <c>Tax</c> stands for a <c>LAMBDA</c>).
    /// </summary>
    public static List<NameRead> Read(Node formula)
    {
        var found = new List<NameRead>();
        Walk(formula, found);
        return found;
    }

    private static void Walk(Node node, List<NameRead> found)
    {
        switch (node)
        {
            case NameNode { Binding: null } name:
                found.Add(new NameRead(name.Name, name.SheetName, name.Position, IsCalled: false));
                break;
            case IntersectionNode intersection:
                Walk(intersection.Left, found);
                Walk(intersection.Right, found);
                break;
            case ParenthesesNode parentheses:
                Walk(parentheses.Inner, found);
                break;
            case UnaryNode unary:
                Walk(unary.Operand, found);
                break;
            case PercentNode percent:
                Walk(percent.Operand, found);
                break;
            case BinaryNode binary:
                // Along the chain of left operands in a loop: a chain of thousands of operators does not deepen the stack.
                foreach (var operand in binary.Operands) Walk(operand, found);
                break;
            case LambdaNode lambda:
                Walk(lambda.Calculation, found);
                break;
            case InvokeNode invoke:
                Walk(invoke.Callee, found);
                foreach (var argument in invoke.Arguments) Walk(argument, found);
                break;
            case FunctionNode call:
                if (call.Position is { } position) found.Add(new NameRead(call.Name, null, position, IsCalled: true));
                foreach (var argument in call.Arguments) Walk(argument, found);
                break;
            case LetNode let:
                foreach (var binding in let.Bindings) Walk(binding.Value, found);
                Walk(let.Calculation, found);
                break;
        }
    }

    /// <summary>
    /// <paramref name="formula"/> read with every Defined Name it reads bound to what the name stands for, as a
    /// <c>LET</c> binds one: computed when first read, and at most once; and with the cells each structured reference and
    /// each bare name of a Sheet Table reads in its place (ADR-0833). <see langword="null"/> where it reads none that is defined. The bindings stand around the Formula, so its References, Linked Tables and calls are its own
    /// and its names', and it is recalculated for either.
    /// </summary>
    /// <exception cref="FormulaSyntaxException">The names nest deeper than the engine computes.</exception>
    public static Node? Bind(string formula, NamesAt at)
    {
        var bindings = new Dictionary<object, LetBinding>(ReferenceEqualityComparer.Instance);
        var readsTable = false;
        var inOrder = new List<LetBinding>();
        var places = Parser.CountDraws(formula);
        var depth = 0;
        var node = Parse(formula, at.Sheet, 0);
        if (inOrder.Count == 0) return readsTable ? node : null;
        return new LetNode(inOrder, node, definesNames: true);

        Node Parse(string text, Sheet? from, int firstPlace) => Parser.Parse(text,
            new FormulaNames(firstPlace,
                (name, qualifier, called) => at.Find(name, qualifier, from) is { } held ? BindingOf(held)
                    : qualifier is null && !called && !(at.IsRule && depth == 0) && at.Table(name) is { } table ? TableBinding(table, from) : null,
                reference => TableNode(reference, from)));

        Node? TableNode(StructuredReference reference, Sheet? from)
        {
            var table = at.Table(reference.Table);
            // A Formula in no table that names none has nothing to read; Excel refuses one as it is typed.
            if (table is null && reference.Table.Length > 0) return null;
            readsTable = true;
            return table is null ? ErrorNode.Refusal : SheetTables.NodeOf(table, reference, from, at.Row);
        }

        LetBinding TableBinding(HeldTable table, Sheet? from)
        {
            if (bindings.TryGetValue(table, out var known)) return known;
            var binding = new LetBinding(table.Name) { Value = SheetTables.NodeOf(table, new StructuredReference(table.Name, null, null, null), from, null) };
            bindings[table] = binding;
            inOrder.Add(binding);
            return binding;
        }

        LetBinding BindingOf(NameOf<Sheet> held)
        {
            if (bindings.TryGetValue(held, out var known)) return known;
            var text = held.RefersTo.Formula!;
            if (++depth > Parser.MostNesting)
            {
                throw new FormulaSyntaxException(text, 0, $"names stand for names more than {Parser.MostNesting} deep.") { IsBeyondLimit = true };
            }
            var firstPlace = places;
            places += Parser.CountDraws(text);
            var binding = new LetBinding(held.Name) { Value = Parse(text, held.Scope, firstPlace) };
            bindings[held] = binding;
            inOrder.Add(binding);
            depth--;
            return binding;
        }
    }

    /// <summary>What <paramref name="node"/> stands for where it is a Defined Name alone (<c>=Rates</c>), through the names it stands for; else <paramref name="node"/> itself.</summary>
    public static Node StoodFor(Node node)
    {
        if (node is not LetNode { DefinesNames: true, Calculation: NameNode { Binding: not null } read }) return node;
        Node stood = read;
        while (stood is NameNode { Binding: { } binding }) stood = binding.Value;
        return stood;
    }
}
