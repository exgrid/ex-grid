using System.Globalization;
using ExSheet.Engine.Formulas;

namespace ExSheet.Engine;

/// <summary>
/// What a user put into a cell: a constant or a Formula (CONTEXT.md). An Entry is what a Sheet
/// Document records, and what the user sees again when editing the cell. A constant is held
/// already parsed, never as the text that was typed (ADR-0048); a Formula is held in Excel's
/// invariant syntax (ADR-0047). Immutable.
/// </summary>
public sealed class Entry : IEquatable<Entry>
{
    private Entry(Value constant)
    {
        Constant = constant;
    }

    private Entry(string formula, Node parsed)
    {
        Formula = formula;
        Parsed = parsed;
    }

    private Entry(string formula, Node parsed, UnreadFormula unread) : this(formula, parsed)
    {
        Unread = unread;
    }

    /// <summary>The constant, or <see langword="null"/> when this Entry is a Formula.</summary>
    public Value? Constant { get; }

    /// <summary>
    /// The Formula in invariant syntax, beginning with <c>=</c>: the whitespace as it was typed
    /// where Excel keeps it (not at the end, nor before a <c>,</c>), and each token as the engine writes it (function names and References in upper case,
    /// <c>,</c> between arguments, <c>.</c> as the decimal separator) (ADR-0047);
    /// <see langword="null"/> when this Entry is a constant.
    /// </summary>
    public string? Formula { get; }

    /// <summary>Whether this Entry is a Formula.</summary>
    public bool IsFormula => Formula is not null;

    internal Node? Parsed { get; }

    /// <summary>
    /// For an Unread Cell's Entry, why the engine does not compute the Formula and the Values the file saved (ADR-0835);
    /// <see langword="null"/> for every other.
    /// </summary>
    public UnreadFormula? Unread { get; }

    /// <summary>
    /// The functions the Formula calls that are outside ExSheet's declared set
    /// (<see cref="DeclaredFunction"/>), in the text's order, each once without regard to case: each
    /// gives <c>#NAME?</c> (ADR-0047). Empty for a constant, and for a Formula that calls only
    /// declared functions. A reader of another program's workbook lists them before the user meets
    /// them (ADR-0330 §4).
    /// </summary>
    public IReadOnlyList<string> UndeclaredFunctions =>
        Parsed is null
            ? []
            : Parsed.Calls.Where(c => c.Function is null).Select(c => c.Name).Distinct(StringComparer.OrdinalIgnoreCase).ToArray();

    /// <summary>
    /// The names the Formula reads that nothing in it binds — not a function's, not a <c>LET</c>'s,
    /// not a <c>LAMBDA</c>'s parameter, not <c>TRUE</c> or <c>FALSE</c> — in the text's order, each once without regard to case. Each is
    /// a Defined Name where the Workbook defines it, and gives <c>#NAME?</c> where it does not; in Excel one
    /// may be an Excel Table's too (ADR-0047, ADR-0330 §4, ADR-0832). Empty for a constant.
    /// </summary>
    public IReadOnlyList<string> UnboundNames => Parsed is null ? [] : UnboundNameWalk.Of(Parsed);

    /// <summary>
    /// The Sheets the Formula names in its References (<c>Rates!B2</c>, <c>'My rates'!A:A</c>), in the
    /// text's order, each once without regard to case and as written; a 3D Reference names the two its span
    /// ends at. A Reference to a Sheet the Workbook does not have gives <c>#REF!</c>, so whoever writes a
    /// Formula can check them first (ADR-0800). Empty for a constant, and for a Formula that reads its own
    /// Sheet unqualified.
    /// </summary>
    public IReadOnlyList<string> SheetNames =>
        Parsed is null
            ? []
            : Parsed.References.SelectMany(r => new[] { r.SheetName, r.LastSheetName }).OfType<string>().Distinct(StringComparer.OrdinalIgnoreCase).ToArray();

    /// <summary>
    /// What each structured reference of the Formula reads (<c>Sales[Revenue]</c>, <c>[@Revenue]</c>), in the text's order.
    /// Empty for a constant. A reader or writer of an <c>.xlsx</c> file asks whether the file's Excel Tables hold them
    /// (ADR-0330 §4, ADR-0833).
    /// </summary>
    public IReadOnlyList<TableReference> TableReferences
    {
        get
        {
            var found = new List<TableReference>();
            if (Formula is { } formula && Unread is null && formula.Contains('[', StringComparison.Ordinal))
            {
                FormulaText.RewriteStructuredReferences(formula, r =>
                {
                    found.Add(new TableReference(r.Table, r.ColumnNames, r.Rows == TableRows.ThisRow, r.ColumnAlone is not null));
                    return null;
                });
            }
            return found;
        }
    }

    /// <summary>
    /// The Entry with each structured reference in the form Excel's Formula Bar shows — <c>Sales[@Revenue]</c> for the
    /// <c>Sales[[#This Row],[Revenue]]</c> an <c>.xlsx</c> file holds, <c>Sales</c> for its <c>Sales[]</c> — and one that names no table naming
    /// <paramref name="table"/>, which its cell stands in; <see langword="null"/> leaves those as they are (ADR-0833).
    /// </summary>
    public Entry WithTable(string? table) =>
        Respelled(r => r.ColumnAlone is not null ? null
            : r is { Rows: null, Column: null } ? r.Table
            : r.Of(r.Table.Length == 0 && table is not null ? table : r.Table).Write(), _ => null);

    /// <summary>
    /// The Entry as a Formula that takes one Value where one is wanted, as Excel's did before arrays spilled: with <c>@</c>
    /// before each range, and each call that can give several Values, that stands there (<c>=A1:C1*2</c> is
    /// <c>=@A1:C1*2</c>), as Excel shows the Formula of a file that is not marked as a dynamic array (ADR-0834). The same
    /// Entry where it has none.
    /// </summary>
    /// <param name="nameOf">What a Defined Name stands for, given the Sheet written before it; <see langword="null"/> where there is none.</param>
    public Entry WithImplicitIntersection(Func<string, string?, Entry?> nameOf)
    {
        if (Formula is null || Unread is not null) return this;
        var node = Parser.ParseWithSpans(Formula, out var spans);
        var written = new ImplicitIntersection((name, sheet) => nameOf(name, sheet)?.Parsed).Write(Formula, node, spans);
        return string.Equals(written, Formula, StringComparison.Ordinal) ? this : FromFormula(written);
    }

    /// <summary>
    /// The Formula Excel takes one Value of without an <c>@</c> written, and shows as this one (ADR-0834): this one without
    /// its <c>@</c>s, where <see cref="WithImplicitIntersection"/> gives them back; <see langword="null"/> for one that has
    /// none, or that only <c>@</c> can say.
    /// </summary>
    /// <param name="nameOf">What a Defined Name stands for, given the Sheet written before it; <see langword="null"/> where there is none.</param>
    public Entry? WithoutImplicitIntersection(Func<string, string?, Entry?> nameOf)
    {
        if (Formula is null || Parsed is null || Unread is not null || !Node.TakesOneByPlace(Parsed)) return null;
        _ = Parser.ParseWithSpans(Formula, out var spans);
        var formula = Formula;
        foreach (var at in spans.Where(s => s.Key is SingleNode).Select(s => s.Value.Start).OrderDescending()) formula = formula.Remove(at, 1);
        var plain = FromFormula(formula);
        return string.Equals(plain.WithImplicitIntersection(nameOf).Formula, Formula, StringComparison.Ordinal) ? plain : null;
    }

    /// <summary>
    /// The Entry that answers, spilling, what this Formula entered with Ctrl+Shift+Enter over <paramref name="rows"/> by
    /// <paramref name="columns"/> cells answers (ADR-0834): itself, or with <c>@</c> where one cell shows an array's first Value.
    /// <see langword="null"/> for one whose text does not show that the two agree.
    /// </summary>
    /// <param name="rows">How many rows it fills.</param>
    /// <param name="columns">How many columns it fills.</param>
    /// <param name="nameOf">What a Defined Name stands for, given the Sheet written before it; <see langword="null"/> where there is none.</param>
    public Entry? AsEnteredOver(int rows, int columns, Func<string, string?, Entry?> nameOf)
    {
        if (Formula is null || Parsed is null || Unread is not null) return this;
        var written = new ImplicitIntersection((name, sheet) => nameOf(name, sheet)?.Parsed).WriteEntered(Formula, Parsed, rows, columns);
        if (written is null) return null;
        return string.Equals(written, Formula, StringComparison.Ordinal) ? this : FromFormula(written);
    }

    /// <summary>
    /// The Formula that shows the same Value entered with Ctrl+Shift+Enter in one cell, where this one is an array's first Value,
    /// <c>=@(…)</c> (ADR-0836): the text between the parentheses, where <see cref="AsEnteredOver"/> gives this one back;
    /// <see langword="null"/> for any other.
    /// </summary>
    /// <param name="nameOf">What a Defined Name stands for, given the Sheet written before it; <see langword="null"/> where there is none.</param>
    public Entry? AsArrayFormula(Func<string, string?, Entry?> nameOf)
    {
        if (Formula is not { } formula || Parsed is not SingleNode { Operand: ParenthesesNode }) return null;
        var inner = FromFormula($"={formula[(formula.IndexOf('(', StringComparison.Ordinal) + 1)..formula.LastIndexOf(')')]}");
        return string.Equals(inner.AsEnteredOver(1, 1, nameOf)?.Formula, formula, StringComparison.Ordinal) ? inner : null;
    }

    /// <summary>
    /// The Formula's text as an <c>.xlsx</c> file spells it, but for the prefixes of newer functions: the row it stands in
    /// spelled out in each structured reference (ADR-0833), and <c>@</c> written as a call of <c>SINGLE</c> (ADR-0834);
    /// <see langword="null"/> for a constant.
    /// </summary>
    public string? FormulaInFull
    {
        get
        {
            if (Formula is not { } formula) return null;
            if (Unread is not null) return formula;
            if (Node.TakesOneByPlace(Parsed!)) formula = SinglesInFull(formula);
            return formula.Contains('[', StringComparison.Ordinal)
                ? FormulaText.RewriteStructuredReferences(formula, r => r.ColumnAlone is null ? r.WriteInFull() : null)
                : formula;
        }
    }

    /// <summary>A Formula with each <c>@</c> written as a call of <c>SINGLE</c> around what it takes one Value of (ADR-0834).</summary>
    private static string SinglesInFull(string formula)
    {
        _ = Parser.ParseWithSpans(formula, out var spans);
        var edits = spans.Where(s => s.Key is SingleNode).SelectMany(s => new[] { (At: s.Value.Start, Text: "SINGLE(", Over: 1), (At: s.Value.End, Text: ")", Over: 0) });
        foreach (var (at, text, over) in edits.OrderByDescending(e => e.At)) formula = formula[..at] + text + formula[(at + over)..];
        return formula;
    }

    /// <summary>
    /// The Entry as a copy writes it <paramref name="rows"/> down and <paramref name="columns"/>
    /// across from where it stands, as Excel writes a copied Formula and a shared formula's cells
    /// (ADR-0048, ADR-0330 §4): each relative part of a Reference moves by that distance, each
    /// absolute part (<c>$</c>) stays, a whole column or row spans every row or column still, and a
    /// Reference moved off the Sheet is written <c>#REF!</c>. A constant, or a move of nothing, is
    /// this Entry. Negative distances move up and left. An Unread Cell's Formula moves the same way, and its copy has no Value:
    /// the file saved none for it (ADR-0835).
    /// </summary>
    public Entry MovedBy(int rows, int columns) => ReferenceShift.Shift(this, rows, columns);

    /// <summary>
    /// The Entry with its structured references written as <paramref name="spell"/> writes them, and the names nothing in
    /// it binds as <paramref name="bare"/> does; the same instance when nothing changed (ADR-0833).
    /// </summary>
    internal Entry Respelled(Func<StructuredReference, string?> spell, Func<string, string?> bare)
    {
        if (Formula is not { } formula || Parsed is not { } parsed || Unread is not null) return this;
        var spelled = new Dictionary<int, string>();
        foreach (var name in DefinedNames.Read(parsed))
        {
            if (name is { SheetName: null, IsCalled: false } && bare(name.Name) is { } text) spelled[name.Position] = text;
        }
        var rewritten = FormulaText.RewriteStructuredReferences(spelled.Count == 0 ? formula : FormulaText.RewriteNames(formula, spelled), spell);
        return ReferenceEquals(rewritten, formula) ? this : FromFormula(rewritten);
    }

    /// <summary>
    /// The constant Entry of an Error Value written exactly as Excel writes one in a file, case and all
    /// (<c>#N/A</c>, <c>#DIV/0!</c>, <c>#SPILL!</c>), or <see langword="null"/> when the text is no Error
    /// Value a cell can hold: <c>#GETTING_DATA</c> and <c>#CIRC!</c> are not one, and nothing else is read
    /// as a Formula or a number. A reader of another program's workbook takes an error cell through it
    /// (ADR-0330 §4).
    /// </summary>
    public static Entry? FromErrorText(string text)
    {
        ArgumentNullException.ThrowIfNull(text);
        return ErrorValues.TryParseWritten(text, out var error) ? new Entry(Value.FromError(error)) : null;
    }

    /// <summary>
    /// A constant Entry. <c>#GETTING_DATA</c> and <c>#CIRC!</c> are states of a computation and cannot be one,
    /// and neither can the <c>#VALUE!</c> of a cell whose Formula ExSheet refuses, read from it: held as a
    /// constant it would be an Error Value a Formula can catch (ADR-0047; 2026-10-12, decided with the user:
    /// a refusal is never caught, anywhere).
    /// </summary>
    /// <exception cref="ArgumentException"><paramref name="constant"/> is one of those.</exception>
    public static Entry FromValue(Value constant) =>
        constant.IsRefused
            ? throw new ArgumentException($"This {constant.Error.ToText()} is a Formula ExSheet refused, because it cannot answer it as Excel; held as a constant it would be an Error Value a Formula can catch.", nameof(constant))
            : constant.IsError && constant.Error is ErrorValue.GettingData or ErrorValue.Circ
            ? throw new ArgumentException($"{constant.Error.ToText()} is not a constant a cell can hold.", nameof(constant))
            : new(constant);

    /// <summary>A Formula Entry from its invariant text, which begins with <c>=</c>. Internal
    /// (ADR-0201): <see cref="Parse"/> reads the same text as the same Formula.</summary>
    /// <exception cref="FormulaSyntaxException">The Formula cannot be read.</exception>
    internal static Entry FromFormula(string formula)
    {
        ArgumentNullException.ThrowIfNull(formula);
        var parsed = Parser.Parse(formula, out var tokens);
        return new Entry(FormulaText.Normalize(formula, tokens), parsed);
    }

    /// <summary>
    /// An Unread Cell's Entry (ADR-0835): <paramref name="formula"/>, with its <c>=</c>, as the file spells it, kept as it is
    /// and never computed, and what the file saved for it. Its cell shows those Values, marked; one the file saved no Value for
    /// shows the <c>#VALUE!</c> of a refused Formula, and so does whatever reads it.
    /// </summary>
    /// <exception cref="ArgumentException"><paramref name="formula"/> does not begin with <c>=</c>.</exception>
    public static Entry FromUnread(string formula, UnreadFormula unread)
    {
        ArgumentNullException.ThrowIfNull(formula);
        ArgumentNullException.ThrowIfNull(unread);
        if (!formula.StartsWith('=')) throw new ArgumentException("A Formula begins with an equals sign.", nameof(formula));
        var array = new ValueArray(unread.Values.Count, unread.Values[0].Count);
        for (var r = 0; r < array.Rows; r++)
        {
            for (var c = 0; c < array.Columns; c++) array[r, c] = unread.Values[r][c];
        }
        return new Entry(formula, array.All().Any(v => v is null) ? ErrorNode.Refusal : new ArrayNode(array), unread);
    }

    /// <summary>
    /// What the text of an Unread Cell's Formula names (ADR-0835), each once: the words that may be Defined Names, the tables its
    /// structured references name, and whether it reads another workbook. A writer of an <c>.xlsx</c> file asks whether the file
    /// holds them.
    /// </summary>
    /// <param name="formula">The Formula as the file spells it.</param>
    public static (IReadOnlyList<string> Names, IReadOnlyList<string> Tables, bool ReadsOtherWorkbook) NamesInUnread(string formula)
    {
        ArgumentNullException.ThrowIfNull(formula);
        return UnreadText.NamesIn(formula);
    }

    /// <summary>
    /// Reads text as a user typed it into a cell: text beginning with <c>=</c> is a Formula in
    /// invariant syntax; anything else is a constant read under <paramref name="culture"/> and
    /// recorded parsed (ADR-0048). Empty text is no Entry, and gives <see langword="null"/>.
    /// </summary>
    /// <exception cref="FormulaSyntaxException">
    /// The text is a Formula that cannot be read, or text with a leading <c>+</c> or <c>-</c> that
    /// Excel reads as a Formula using syntax the engine does not implement (<c>-B2 C2</c>) or nested
    /// past the limits the engine reads.
    /// </exception>
    public static Entry? Parse(string typed, CultureInfo culture)
    {
        ArgumentNullException.ThrowIfNull(typed);
        ArgumentNullException.ThrowIfNull(culture);
        culture = HeldCulture.Of(culture);
        if (typed.Length == 0) return null;
        if (typed[0] == '=') return FromFormula(typed);
        var constant = ConstantParser.Parse(typed, culture);
        if (constant.Kind == ValueKind.Text && SignedFormula(typed) is { } formula) return formula;
        return new Entry(constant);
    }

    /// <summary>
    /// Text typed with a leading <c>+</c> or <c>-</c> that is not a constant is the Formula it
    /// spells after an <c>=</c>, as Excel's cell editor reads it: <c>+A1</c> is <c>=+A1</c> and
    /// <c>-A1</c> is <c>=-A1</c> (observed with real keys; Excel's <c>Range.FormulaLocal</c> keeps
    /// them as text, which is not what a user typing gets). Text that does not read as a Formula
    /// that way stays text. <see langword="null"/> when the text is not such a Formula.
    /// </summary>
    /// <exception cref="FormulaSyntaxException">
    /// The Formula is refused for its size alone, nested past the limits (<see cref="FormulaSyntaxException.IsBeyondLimit"/>): it is a
    /// Formula still, and kept as text it would quietly be another Entry than the one typed.
    /// </exception>
    internal static Entry? SignedFormula(string typed)
    {
        if (typed.Length < 2 || typed[0] is not ('+' or '-')) return null;
        try
        {
            return FromFormula("=" + typed);
        }
        catch (FormulaSyntaxException e) when (!e.IsBeyondLimit)
        {
            return null;
        }
    }

    /// <summary>Whether typed text would not be kept as text because of its leading sign: <see cref="SignedFormula"/> reads it as a Formula, or refuses it.</summary>
    internal static bool IsSignedFormula(string typed)
    {
        try
        {
            return SignedFormula(typed) is not null;
        }
        catch (FormulaSyntaxException)
        {
            return true;
        }
    }

    /// <summary>Two Entries are equal when they hold the same constant (exactly) or the same Formula text, and an Unread Cell's when the file saved the same for both.</summary>
    public bool Equals(Entry? other) =>
        other is not null && Nullable.Equals(Constant, other.Constant) && string.Equals(Formula, other.Formula, StringComparison.Ordinal)
        && Equals(Unread, other.Unread);

    /// <inheritdoc />
    public override bool Equals(object? obj) => Equals(obj as Entry);

    /// <inheritdoc />
    public override int GetHashCode() => HashCode.Combine(Constant, Formula);

    /// <summary>The Formula text, or the constant's invariant diagnostic form.</summary>
    public override string ToString() => Formula ?? Constant!.Value.ToString();
}
