using System.Diagnostics.CodeAnalysis;
using System.Text.RegularExpressions;

namespace ExGrid.Data;

/// <summary>What a <see cref="RowFormula"/> may read by a name.</summary>
public enum RowFormulaColumn
{
    /// <summary>There is no column of that name.</summary>
    None,

    /// <summary>A column of numbers.</summary>
    Number,

    /// <summary>A column of something else.</summary>
    Other,
}

/// <summary>
/// A formula over one row (ADR-0894): <c>+ - * /</c>, a sign, parentheses, plain numbers, and <c>[@name]</c> for the row's
/// value in the column <c>name</c>, in Excel's order of precedence, computed in decimals. It is a Computed Column's formula
/// (ADR-0802) for a grid, whose rows are the Consumer's own objects and not a Snapshot's.
/// </summary>
public sealed partial class RowFormula
{
    private readonly List<FormulaNode> steps;

    private RowFormula(string text, ComputedFormula formula)
    {
        Text = text;
        steps = ComputedFormula.StepsOf(formula.Root);
        Reads = steps.Where(step => step.Column is not null).Select(step => step.Column!.Name).Distinct(StringComparer.Ordinal).ToList().AsReadOnly();
    }

    /// <summary>The formula as it was written, beginning with <c>=</c>.</summary>
    public string Text { get; }

    /// <summary>The columns it reads, each once, in the order it first names them.</summary>
    public IReadOnlyList<string> Reads { get; }

    /// <summary>Reads <paramref name="text"/>, asking <paramref name="columnOf"/> what each name in it is, or answers why
    /// it cannot be read, in a sentence that begins with <c>it</c>.</summary>
    public static bool TryRead(string text, Func<string, RowFormulaColumn> columnOf, [NotNullWhen(true)] out RowFormula? formula,
        [NotNullWhen(false)] out string? reason)
    {
        ArgumentNullException.ThrowIfNull(text);
        ArgumentNullException.ThrowIfNull(columnOf);
        try
        {
            formula = new RowFormula(text, ComputedFormula.Read(text, name => columnOf(name) switch
            {
                RowFormulaColumn.Number => new FormulaColumn(name, SnapshotKind.Decimal, null),
                RowFormulaColumn.None => throw new RefusedException($"it reads column '{name}', which is not there"),
                RowFormulaColumn.Other => throw new RefusedException($"it reads column '{name}', which holds no numbers"),
                var other => throw new ArgumentOutOfRangeException(nameof(columnOf), other, $"Unknown {nameof(RowFormulaColumn)} for column '{name}'."),
            }, says => new RefusedException($"it {says}")));
            reason = null;
            return true;
        }
        catch (RefusedException refused)
        {
            formula = null;
            reason = refused.Message;
            return false;
        }
    }

    /// <summary>What the formula comes to over a row whose value in a column is what <paramref name="valueOf"/> answers,
    /// <see langword="null"/> a Blank: a decimal without trailing zeros; or <see langword="null"/>, where a column it reads is
    /// Blank, it divides by 0, or no decimal holds an answer on the way.</summary>
    public decimal? Over(Func<string, decimal?> valueOf)
    {
        ArgumentNullException.ThrowIfNull(valueOf);
        var values = new Dictionary<string, decimal>(Reads.Count, StringComparer.Ordinal);
        foreach (var name in Reads)
        {
            if (valueOf(name) is not { } value)
                return null;
            values.Add(name, value);
        }
        var stack = new decimal[steps.Count];
        var top = -1;
        try
        {
            foreach (var step in steps)
            {
                switch (step.Step)
                {
                    case FormulaStep.Number:
                        stack[++top] = step.Constant!.Value;
                        break;
                    case FormulaStep.Column:
                        stack[++top] = values[step.Column!.Name];
                        break;
                    case FormulaStep.Negate:
                        stack[top] = -stack[top];
                        break;
                    case FormulaStep.Add:
                        top--;
                        stack[top] += stack[top + 1];
                        break;
                    case FormulaStep.Subtract:
                        top--;
                        stack[top] -= stack[top + 1];
                        break;
                    case FormulaStep.Multiply:
                        top--;
                        stack[top] *= stack[top + 1];
                        break;
                    case FormulaStep.Divide:
                        top--;
                        if (stack[top + 1] == 0m)
                            return null;
                        stack[top] /= stack[top + 1];
                        break;
                    default:
                        throw new InvalidOperationException($"A formula over a row has no step {step.Step}.");
                }
            }
        }
        catch (OverflowException)
        {
            // No decimal holds it: a Blank, as the summary says (ADR-0894 section 2).
            return null;
        }
        return AggregateArithmetic.Canonical(stack[0]);
    }

    /// <summary><paramref name="text"/> with each column it reads written as <paramref name="nameOf"/> answers its name: a
    /// header for a name, or a name for a header.</summary>
    public static string Renamed(string text, Func<string, string> nameOf)
    {
        ArgumentNullException.ThrowIfNull(text);
        ArgumentNullException.ThrowIfNull(nameOf);
        return Reference().Replace(text, match =>
        {
            var written = match.Groups[1].Success ? match.Groups[1].Value : match.Groups[2].Value;
            if (written.Length == 0)
                return match.Value;
            var name = nameOf(Escaped().Replace(written, "$1"));
            return $"[@{string.Concat(name.Select(ch => "[]#'@".Contains(ch) ? "'" + ch : ch.ToString()))}]";
        });
    }

    // A reference as the reader takes one: [@name] or [@[name]], a character it escapes written after a '.
    [GeneratedRegex(@"\[@(?:\[((?:'.|[^\]'])*)\]|((?:'.|[^\]'\[])*))\]", RegexOptions.CultureInvariant | RegexOptions.Singleline)]
    private static partial Regex Reference();

    [GeneratedRegex("'(.)", RegexOptions.CultureInvariant | RegexOptions.Singleline)]
    private static partial Regex Escaped();

    private sealed class RefusedException(string says) : Exception(says);
}
