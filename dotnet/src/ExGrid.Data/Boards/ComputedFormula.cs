using System.Globalization;
using System.Numerics;

namespace ExGrid.Data;

/// <summary>A column a formula reads: one the input declares, or one computed before it, with what its own formula
/// says.</summary>
internal sealed record FormulaColumn(string Name, SnapshotKind Kind, ComputedFormula? Formula);

/// <summary>One step of a formula, taken after its operands'. <see cref="Ratio"/> is the place of a division's answer
/// in the formula outside it.</summary>
internal enum FormulaStep
{
    Number,
    Column,
    Ratio,
    Negate,
    Add,
    Subtract,
    Multiply,
    Divide,
}

/// <summary>A part of a formula.</summary>
internal sealed class FormulaNode(FormulaStep step, params FormulaNode[] operands)
{
    public static readonly FormulaNode RatiosPlace = new(FormulaStep.Ratio);

    public FormulaStep Step { get; } = step;

    public FormulaNode[] Operands { get; } = operands;

    /// <summary>A number as it was written.</summary>
    public string Text { get; init; } = "";

    /// <summary>The column a <see cref="FormulaStep.Column"/> reads.</summary>
    public FormulaColumn? Column { get; init; }

    /// <summary>Whether a column is among what it reads.</summary>
    public bool Reads { get; init; }

    /// <summary>Its value where it reads none and a decimal holds it.</summary>
    public decimal? Constant { get; init; }

    public FormulaRatio? Ratio { get; init; }
}

/// <summary>A formula that divides by a column: one such division with only numbers outside it — what is above it, what
/// is below it, and the formula with the division's answer in its place — or, in <see cref="Does"/>, why that is not so,
/// said of the column.</summary>
internal sealed record FormulaRatio(FormulaNode? Above, FormulaNode? Below, FormulaNode? Outside, string? Does)
{
    public static readonly FormulaRatio TwoDivisions = new(null, null, null, "has more than one division by a column");
    public static readonly FormulaRatio ColumnAdded = new(null, null, null, "adds a column to a ratio");
    public static readonly FormulaRatio ColumnMultiplied = new(null, null, null, "multiplies a ratio by a column");
}

/// <summary>
/// The formula of a Computed Column (ADR-0802), read as <c>@ex-grid/data</c>'s <c>readFormula</c> reads it: Excel's, over
/// one row. <c>[@pnl]</c> is this row's <c>pnl</c>; <c>+ - * /</c>, a sign, parentheses and plain numbers, in Excel's
/// order of precedence, and nothing else. What a total of the column is follows from the formula's shape, so that is read
/// here too. Every refusal is one sentence, the Script Core's own; <c>tests/cases/data/computed-column.json</c> holds both
/// readers to it.
/// </summary>
internal sealed class ComputedFormula
{
    private ComputedFormula(FormulaNode root)
    {
        Root = root;
        InDoubles = StepsOf(root).Exists(step => step.Column?.Kind == SnapshotKind.Double);
        DividesBy = DivisorsOf(root).AsReadOnly();
    }

    public FormulaNode Root { get; }

    /// <summary>Whether a double is among the columns it reads, which makes its answer one.</summary>
    public bool InDoubles { get; }

    /// <summary>Its ratio, where it divides by a column, itself or through one it reads.</summary>
    public FormulaRatio? Ratio => Root.Ratio;

    /// <summary>The columns it divides by, as it names them and then as the ratios it reads do; empty for an amount.</summary>
    public IReadOnlyList<string> DividesBy { get; }

    /// <summary>Reads <paramref name="text"/>. <paramref name="column"/> answers a name with the column it is, or throws
    /// the refusal of one that cannot be read there; <paramref name="refused"/> makes the exception of a refusal from what
    /// it says of the column, <c>reads no column</c> for one that reads none.</summary>
    public static ComputedFormula Read(string text, Func<string, FormulaColumn> column, Func<string, Exception> refused)
        => new(new Reader(text, column, refused).Read());

    /// <summary>A formula's parts in the order they are taken, each after its operands. Walked without a call for each
    /// level, since a sum of a thousand terms is a thousand deep.</summary>
    public static List<FormulaNode> StepsOf(FormulaNode root)
    {
        var steps = new List<FormulaNode>();
        var left = new Stack<FormulaNode>([root]);
        while (left.TryPop(out var node))
        {
            steps.Add(node);
            foreach (var operand in node.Operands)
                left.Push(operand);
        }
        steps.Reverse();
        return steps;
    }

    private static List<string> DivisorsOf(FormulaNode root)
    {
        var names = new List<string>();
        var left = new Stack<FormulaNode>([root]);
        while (left.TryPop(out var node))
        {
            if (node.Column?.Formula is { } read)
            {
                foreach (var name in read.DividesBy)
                    Take(name);
            }
            else if (node.Step == FormulaStep.Divide)
            {
                foreach (var below in StepsOf(node.Operands[1]))
                {
                    if (below.Column is { } column)
                        Take(column.Name);
                }
            }
            for (var i = node.Operands.Length - 1; i >= 0; i--)
                left.Push(node.Operands[i]);
        }
        return names;

        void Take(string name)
        {
            if (!names.Contains(name))
                names.Add(name);
        }
    }

    private static FormulaNode Operation(FormulaStep step, FormulaNode left, FormulaNode right) => new(step, left, right)
    {
        Reads = left.Reads || right.Reads,
        Constant = left.Constant is { } a && right.Constant is { } b ? ConstantOf(step, a, b) : null,
        Ratio = RatioOf(step, left, right),
    };

    private static decimal? ConstantOf(FormulaStep step, decimal left, decimal right)
    {
        try
        {
            return step switch
            {
                FormulaStep.Add => left + right,
                FormulaStep.Subtract => left - right,
                FormulaStep.Multiply => left * right,
                // The reader refuses a division by a number that is 0 before it makes one.
                FormulaStep.Divide => left / right,
                _ => throw new InvalidOperationException($"{step} is no operation."),
            };
        }
        catch (OverflowException)
        {
            // No decimal holds it, which is part of what Constant says; the first row that computes it is refused by name.
            return null;
        }
    }

    // What total an operation's answer has (ADR-0802): a ratio's own where it holds one division by columns, with only
    // numbers outside it.
    private static FormulaRatio? RatioOf(FormulaStep step, FormulaNode left, FormulaNode right)
    {
        if (step == FormulaStep.Divide && right.Reads)
            return left.Ratio is null && right.Ratio is null ? new FormulaRatio(left, right, FormulaNode.RatiosPlace, null) : FormulaRatio.TwoDivisions;
        if (left.Ratio is not null && right.Ratio is not null)
            return FormulaRatio.TwoDivisions;
        if ((left.Ratio ?? right.Ratio) is not { Outside: { } outside } ratio)
            return left.Ratio ?? right.Ratio;
        if (left.Ratio is null ? left.Reads : right.Reads)
            return step == FormulaStep.Multiply ? FormulaRatio.ColumnMultiplied : FormulaRatio.ColumnAdded;
        return ratio with { Outside = left.Ratio is null ? Operation(step, left, outside) : Operation(step, outside, right) };
    }

    private sealed class Reader(string text, Func<string, FormulaColumn> column, Func<string, Exception> refused)
    {
        // Excel's own limit on levels of nesting, which also bounds how deep the reader calls itself.
        private const int Deepest = 64;
        private const int MostPlaces = 28;

        private static readonly BigInteger Beyond = BigInteger.One << 96;

        private int at = 1;
        private int open;

        public FormulaNode Read()
        {
            if (!text.StartsWith('='))
                throw refused("is written as a formula, beginning with '='");
            var root = Sum();
            if (Next() != '\0' || at < text.Length)
                throw Unread(at);
            return root.Reads ? root : throw refused("reads no column");
        }

        private char CharAt(int index) => index < text.Length ? text[index] : '\0';

        // The character the reader stands at, past any space; NUL at the end.
        private char Next()
        {
            while (CharAt(at) is ' ' or '\t' or '\r' or '\n')
                at++;
            return CharAt(at);
        }

        private FormulaNode Sum()
        {
            var left = Product();
            while (Next() is '+' or '-')
            {
                var step = text[at++] == '+' ? FormulaStep.Add : FormulaStep.Subtract;
                left = Operation(step, left, Product());
            }
            return left;
        }

        private FormulaNode Product()
        {
            var left = Signed();
            while (Next() is '*' or '/')
            {
                var step = text[at++] == '*' ? FormulaStep.Multiply : FormulaStep.Divide;
                var right = Signed();
                if (step == FormulaStep.Divide && right.Constant == 0m)
                    throw refused("divides by 0");
                left = Operation(step, left, right);
            }
            return left;
        }

        // A sign binds tighter than any operation, as Excel's does: -[@a]*[@b] is (-a)*b.
        private FormulaNode Signed()
        {
            var negative = false;
            while (Next() is '+' or '-')
                negative ^= text[at++] == '-';
            var of = Operand();
            if (!negative)
                return of;
            return new FormulaNode(FormulaStep.Negate, of)
            {
                Reads = of.Reads,
                Constant = -of.Constant,
                Ratio = of.Ratio is { Outside: { } outside } ratio ? ratio with { Outside = new FormulaNode(FormulaStep.Negate, outside) } : of.Ratio,
            };
        }

        private FormulaNode Operand()
        {
            var ch = Next();
            if (ch == '(')
                return Parenthesis();
            if (ch == '[')
            {
                var (name, ofRow) = Reference();
                if (!ofRow)
                    throw Whole(name);
                var read = column(name);
                return new FormulaNode(FormulaStep.Column) { Column = read, Reads = true, Ratio = read.Formula?.Ratio };
            }
            if (char.IsAsciiDigit(ch) || (ch == '.' && char.IsAsciiDigit(CharAt(at + 1))))
                return Number();
            var word = WordAt(at);
            if (word.Length == 0)
                throw Unread(at);
            var from = at;
            at += word.Length;
            var after = Next();
            if (after == '(')
                throw refused($"calls {word.ToUpperInvariant()}; a computed column adds, subtracts, multiplies and divides. A sheet view takes Excel's functions");
            // trades[pnl], a column of a table by name, is the whole of it, as [pnl] is.
            if (after == '[' && Reference() is { OfRow: false } whole)
                throw Whole(whole.Name);
            throw Unread(from);
        }

        private Exception Whole(string name)
        {
            var escaped = string.Concat(name.Select(ch => "[]#'@".Contains(ch) ? "'" + ch : ch.ToString()));
            return refused($"reads the whole of column '{name}'; a computed column reads its own row, [@{escaped}]");
        }

        private FormulaNode Parenthesis()
        {
            if (open == Deepest)
                throw Unread(at);
            open++;
            at++;
            var inside = Sum();
            var close = Next();
            if (at == text.Length)
                throw refused("has a parenthesis that is not closed");
            if (close != ')')
                throw Unread(at);
            at++;
            open--;
            return inside;
        }

        private FormulaNode Number()
        {
            var end = at;
            while (char.IsAsciiDigit(CharAt(end)))
                end++;
            var whole = text.AsSpan(at, end - at).TrimStart('0');
            var places = ReadOnlySpan<char>.Empty;
            if (CharAt(end) == '.')
            {
                var point = end++;
                while (char.IsAsciiDigit(CharAt(end)))
                    end++;
                places = text.AsSpan(point + 1, end - point - 1).TrimEnd('0');
            }
            var written = text[at..end];
            // A number no decimal holds exactly is refused, never rounded to one that is not the one written.
            if (places.Length > MostPlaces || whole.Length + places.Length > MostPlaces + 1
                || BigInteger.Parse($"0{whole}{places}", CultureInfo.InvariantCulture) >= Beyond)
                throw Unread(at, written);
            at = end;
            return new FormulaNode(FormulaStep.Number)
            {
                Text = written,
                Constant = decimal.Parse($"0{whole}.{places}", NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture),
            };
        }

        // [@name] or [@[name]], this row's value, or [name], the whole column; in a name [ ] # ' and @ are written after a '.
        private (string Name, bool OfRow) Reference()
        {
            var from = at++;
            var ofRow = CharAt(at) == '@';
            if (ofRow)
                at++;
            var nested = CharAt(at) == '[';
            if (nested)
                at++;
            var name = new System.Text.StringBuilder();
            while (CharAt(at) != ']')
            {
                if (at >= text.Length)
                    throw Unread(from);
                var ch = text[at];
                if (ch == '\'')
                {
                    if (CharAt(at + 1) is not ('[' or ']' or '#' or '\'' or '@'))
                        throw Unread(at);
                    name.Append(text[at + 1]);
                    at += 2;
                }
                else
                {
                    if (ch is '[' or '#' or '@')
                        throw Unread(at);
                    name.Append(ch);
                    at++;
                }
            }
            if (name.Length == 0)
                throw Unread(at);
            at++;
            if (nested)
            {
                if (CharAt(at) != ']')
                    throw Unread(at == text.Length ? from : at);
                at++;
            }
            return (name.ToString(), ofRow);
        }

        // The word that begins at the index, a function's name as Excel spells one, or empty where none does.
        private string WordAt(int from)
        {
            if (!char.IsAsciiLetter(CharAt(from)) && CharAt(from) != '_')
                return "";
            var end = from + 1;
            while (char.IsAsciiLetterOrDigit(CharAt(end)) || CharAt(end) is '_' or '.')
                end++;
            return text[from..end];
        }

        // What stands at the index cannot be read there, its place counted from 1 with the '='.
        private Exception Unread(int index, string? what = null)
        {
            var place = string.Create(CultureInfo.InvariantCulture, $"cannot be read at character {index + 1}");
            if (index >= text.Length)
                return refused($"{place}: its formula ends there");
            what ??= WordAt(index);
            if (what.Length == 0)
                what = char.IsHighSurrogate(text[index]) && char.IsLowSurrogate(CharAt(index + 1)) ? text.Substring(index, 2) : text[index].ToString();
            return refused($"{place}: '{what}'");
        }
    }
}
