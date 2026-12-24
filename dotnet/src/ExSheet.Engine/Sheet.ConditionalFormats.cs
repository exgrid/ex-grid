using ExSheet.Engine.Formulas;

namespace ExSheet.Engine;

/// <summary>The Sheet's Conditional Formats, and what they show on its cells (ADR-0770).</summary>
public sealed partial class Sheet
{
    private IReadOnlyList<ConditionalFormat> _conditionalFormats = [];

    /// <summary>What the rules show, until a Value or a rule changes, and the Workbook's count it was judged at.</summary>
    private (int Version, ConditionalJudge Judge)? _judge;

    /// <summary>The Sheet's Conditional Formats, in the order of their precedence, the first first (ADR-0770). Change them through a <see cref="SheetEdit"/>.</summary>
    public IReadOnlyList<ConditionalFormat> ConditionalFormats => _conditionalFormats;

    /// <summary>
    /// What the Sheet's Conditional Formats show on the cell, by the Values as they stand (ADR-0770 section 2): each part from
    /// the first rule that holds on it and sets the part. <see cref="ConditionalLook.None"/> for a cell none holds on.
    /// </summary>
    public ConditionalLook GetLook(CellAddress address) => _conditionalFormats.Count == 0 ? ConditionalLook.None : JudgeNow().LookAt(address);

    /// <summary>
    /// What the Sheet's Conditional Formats draw in the cell besides its text, by the Values as they stand (ADR-0772 section 4):
    /// the first Data Bar's bar and the first Icon Set's icon, and whether the number is shown with them.
    /// <see langword="null"/> for a cell in which none draws.
    /// </summary>
    public ShownDrawing? GetShownDrawing(CellAddress address) => _conditionalFormats.Count == 0 ? null : JudgeNow().DrawingAt(address);

    private ConditionalJudge JudgeNow()
    {
        if (_judge is not { } judged || judged.Version != Workbook.LooksVersion)
        {
            _judge = judged = (Workbook.LooksVersion, new ConditionalJudge(this, _conditionalFormats));
        }
        return judged.Judge;
    }

    /// <summary>
    /// The Cell Format the cell is painted with: <see cref="GetCellFormat"/>, under the parts its Conditional Formats show
    /// (ADR-0770 section 3). A line a look sets on a side shows on that edge over the lines recorded there, read the same from
    /// either cell; the upper cell's, or the left one's, where both looks set one.
    /// </summary>
    public CellFormat GetShownFormat(CellAddress address)
    {
        var recorded = GetCellFormat(address);
        if (_conditionalFormats.Count == 0) return recorded;
        var look = GetLook(address);
        var above = address.Row > 0 ? GetLook(new CellAddress(address.Row - 1, address.Column)).Bottom : null;
        var below = address.Row < RowCount - 1 ? GetLook(new CellAddress(address.Row + 1, address.Column)).Top : null;
        var before = address.Column > 0 ? GetLook(new CellAddress(address.Row, address.Column - 1)).Right : null;
        var after = address.Column < ColumnCount - 1 ? GetLook(new CellAddress(address.Row, address.Column + 1)).Left : null;
        return recorded with
        {
            NumberFormat = look.NumberFormat ?? recorded.NumberFormat,
            Font = recorded.Font with
            {
                Colour = look.FontColour ?? recorded.Font.Colour, Bold = look.Bold ?? recorded.Font.Bold, Italic = look.Italic ?? recorded.Font.Italic,
                Underline = look.Underline ?? recorded.Font.Underline, Strikethrough = look.Strikethrough ?? recorded.Font.Strikethrough,
            },
            Fill = look.Fill ?? recorded.Fill,
            Borders = new CellBorders(
                Top: above ?? look.Top ?? recorded.Borders.Top, Bottom: look.Bottom ?? below ?? recorded.Borders.Bottom,
                Left: before ?? look.Left ?? recorded.Borders.Left, Right: look.Right ?? after ?? recorded.Borders.Right),
        };
    }

    /// <summary>Puts <paramref name="rules"/> in place of the Sheet's: whether any was another. What they show may change on any row.</summary>
    internal SheetChange PutConditionalFormats(IReadOnlyList<ConditionalFormat> rules)
    {
        if (_conditionalFormats.SequenceEqual(rules)) return SheetChange.None;
        _conditionalFormats = rules;
        _judge = null;
        Workbook.ForgetLooks();
        return SheetChange.None.ReformattingUnnamedRows();
    }

    /// <summary>Whether what a rule shows can move on a row no change names, since it reads beyond the row (ADR-0770 section 3).</summary>
    internal bool LooksReachOtherRows => _conditionalFormats.Any(rule => rule.ReadsBeyondItsRow);

    /// <summary>Whether a Conditional Format's Formula calls a volatile function, a Custom Function declared so among them (ADR-0843).</summary>
    private bool HasVolatileRules => _conditionalFormats.Any(rule => rule.Formulas.Any(formula => BoundRule(formula).Calls.Any(call => call.Function is null
        ? Workbook.VolatileCustomFunctions.Contains(call.Name, StringComparer.OrdinalIgnoreCase)
        : VolatileFunctions.Contains(call.Name))));

    /// <summary>The Values of the cells in <paramref name="ranges"/> that are not blank, each cell once, in row-major order.</summary>
    internal IEnumerable<Value> ValuesIn(IEnumerable<CellRange> ranges) =>
        ranges.SelectMany(range => CellsIn(new Area(range.First.Row, range.First.Column, range.Last.Row, range.Last.Column)))
            .Distinct().Order().Select(GetValue).OfType<Value>();

    /// <summary>
    /// What a rule's Formula answers for the cell at <paramref name="at"/>, its relative References moved
    /// <paramref name="rows"/> down and <paramref name="columns"/> across from where they are written; <see langword="null"/>
    /// where it waits for data, meets a cycle or is refused.
    /// </summary>
    internal Value? RuleAnswer(Judging formula, CellAddress at, int rows, int columns) =>
        TryReadRule(formula, at, rows, columns, (evaluator, computed) => Evaluator.IsMulti(computed) ? evaluator.ToArray(computed)[0, 0] : evaluator.ScalarOf(computed), out var value)
            && value is not { IsRefused: true } ? value ?? Value.FromNumber(0) : null;

    /// <summary>
    /// What <paramref name="read"/> makes of what a rule's Formula evaluates to for the cell at <paramref name="at"/>:
    /// <see langword="false"/> where it waits, or reads a cell in a cycle or refused.
    /// </summary>
    private bool TryReadRule<T>(Judging rule, CellAddress at, int rows, int columns, Func<Evaluator, Operand, T> read, out T? result)
    {
        result = default;
        var readers = Workbook.SettledReaders;
        var evaluator = readers.BySheet[this].Evaluator;
        var formula = BoundRule(rule);
        if (Waits(formula)) return false;
        foreach (var written in formula.References)
        {
            if (TaintOfRule(readers, ReferenceShift.Wrap(written, rows, columns)) != Tainted.No) return false;
        }
        // What a Reference a function computes reads is met as it is read (ADR-0124).
        readers.Reads.Met = null;
        readers.Reads.MetRefusal = false;
        evaluator.Self = at;
        evaluator.Offset = (rows, columns);
        result = read(evaluator, evaluator.EvaluateResult(formula));
        return readers.Reads.Met is null && !readers.Reads.MetRefusal;
    }

    /// <summary>A rule's Formula with the Defined Names it reads bound, kept until the Workbook changes: every cell of a rule asks (ADR-0832).</summary>
    private Node BoundRule(Judging rule)
    {
        var bound = Workbook.SettledReaders.BySheet[this].Bound;
        if (bound.TryGetValue(rule.Node, out var known)) return known;
        return bound[rule.Node] = DefinedNames.Read(rule.Node).Count == 0 ? rule.Node : WithNames(rule.Formula, default, isRule: true) ?? rule.Node;
    }

    /// <summary>What a rectangle a rule's Formula names taints it with, kept until the Workbook changes: every cell of a rule reads <c>$A$1:$A$9999</c>.</summary>
    private Tainted TaintOfRule(SettledSheets readers, Reference reference)
    {
        // A span an end of which no Sheet has reads no Sheet (ADR-0331 §7).
        IEnumerable<Sheet> targets = reference.IsThreeD ? Workbook.Span(reference.SheetName!, reference.LastSheetName!) ?? []
            : SheetNamed(reference.SheetName) is { } one ? [one] : [];
        var taint = Tainted.No;
        foreach (var target in targets)
        {
            var (reader, _, taints, _) = readers.BySheet[target];
            if (!taints.TryGetValue(reference.Area, out var found)) taints[reference.Area] = found = TaintOfArea(reader, reference.Area);
            taint = Worse(taint, found);
        }
        return taint;
    }

    /// <summary>Every Sheet of a Workbook as its Conditional Formats' Formulas read it, until the Workbook changes.</summary>
    internal sealed class SettledSheets
    {
        public SettledSheets(Workbook workbook)
        {
            foreach (var sheet in workbook.Sheets)
            {
                var reader = new StagedReader(sheet, [], _ => null, [], Reads, null,
                    name => workbook.Find(name) is { } other ? BySheet[other].Reader : null,
                    (first, last) => workbook.Span(first, last) is { } span ? [.. span.Select(s => BySheet[s].Reader)] : null);
                BySheet[sheet] = (reader, new Evaluator(reader, sheet.Culture), [], []);
            }
        }

        public ReadState Reads { get; } = new();

        /// <summary>Each Sheet's reader, with nothing staged; its evaluator; what reading a rectangle of it taints a Formula with; and its rules' Formulas with the Defined Names they read bound (ADR-0832).</summary>
        public Dictionary<Sheet, (StagedReader Reader, Evaluator Evaluator, Dictionary<Area, Tainted> Taints, Dictionary<Node, Node> Bound)> BySheet { get; } = [];
    }

    /// <summary>
    /// What an insertion or deletion does to the rules of this Sheet, and to the Formulas of every other's (ADR-0770 section 4,
    /// ADR-0773 section 6): each Sheet's it changed, as they were.
    /// </summary>
    private List<(Sheet Sheet, SheetRules Rules)> RestructureRules(StructuralEdit edit)
    {
        List<(Sheet, SheetRules)> before = [];
        foreach (var sheet in Workbook.Sheets)
        {
            var rules = sheet.Rules;
            var after = new SheetRules(After(rules.Formats), After(rules.Validations), sheet == this ? rules.Annotations.Moved(edit.Move) : rules.Annotations);
            if (after.IsSameAs(rules)) continue;
            before.Add((sheet, rules));
            Workbook.Collect(sheet, sheet.PutRules(after));

            IReadOnlyList<T> After<T>(IReadOnlyList<T> list) where T : class, IRangedRule<T> => sheet == this
                ? [.. list.Select(rule => RangedRules.Restructured(rule, edit, this)).OfType<T>()]
                : [.. list.Select(rule => rule.Rewritten(r => r.SheetName is { } qualifier && IsThisSheet(qualifier) ? edit.Map(r, this) : r))];
        }
        return before;
    }
}
