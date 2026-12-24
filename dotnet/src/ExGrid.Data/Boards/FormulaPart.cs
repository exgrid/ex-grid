using System.Globalization;
using ExGrid.Data.Storage;

namespace ExGrid.Data;

/// <summary>What computing a row comes to: an answer, or why there is none.</summary>
internal enum FormulaOutcome : byte
{
    Answered,
    MissingValue,
    ZeroDivisor,
    NotFinite,
}

/// <summary>A column as a formula reads it: its values in each slice, and, for one computed before, why each of its Blanks
/// is one.</summary>
internal sealed class FormulaOperand(ColumnData[] slices, FormulaOutcome[]?[]? reasons)
{
    public ColumnData[] Slices { get; } = slices;

    public FormulaOutcome[]?[]? Reasons { get; } = reasons;

    /// <summary>The column of <paramref name="snapshot"/> that a formula reads as <paramref name="column"/>.</summary>
    public static FormulaOperand Of(Snapshot snapshot, FormulaColumn column)
    {
        if (!snapshot.TryGetColumn(column.Name, out var held))
            throw new ArgumentException($"The Snapshot has no column named '{column.Name}', which the formula reads.", nameof(snapshot));
        if (held.Kind != column.Kind)
            throw new ArgumentException($"The column '{column.Name}' is {held.Kind}, and the formula reads it as {column.Kind}.", nameof(snapshot));
        return new FormulaOperand(Array.ConvertAll(snapshot.Segments, segment => segment.Columns[held.Ordinal]), null);
    }
}

/// <summary>
/// A formula, or one side of its division, ready to compute rows a slice at a time (ADR-0802): a row in which a column it
/// reads is Blank has no answer, whatever the rest comes to, and otherwise its steps are taken in order until one has none.
/// The steps are a list worked over a stack, never a call for each part of the formula.
/// </summary>
internal abstract class FormulaPart
{
    private readonly FormulaOperand[] operands;
    private readonly FormulaOutcome[]?[] reasons;

    protected FormulaPart(FormulaNode root, Func<FormulaColumn, FormulaOperand> operand)
    {
        var nodes = ComputedFormula.StepsOf(root);
        var read = new List<FormulaColumn>();
        Steps = new Step[nodes.Count];
        for (var i = 0; i < Steps.Length; i++)
        {
            var node = nodes[i];
            var at = -1;
            if (node.Column is { } column && (at = read.IndexOf(column)) < 0)
            {
                at = read.Count;
                read.Add(column);
            }
            Steps[i] = new Step(node.Step, at, node.Constant ?? 0m, node.Step == FormulaStep.Number
                ? double.Parse(node.Text, NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture) : 0);
        }
        operands = [.. read.Select(operand)];
        reasons = new FormulaOutcome[]?[operands.Length];
        Data = new ColumnData[operands.Length];
    }

    protected Step[] Steps { get; }

    /// <summary>The slice's values of each column the formula reads.</summary>
    protected ColumnData[] Data { get; }

    /// <summary>Turns to the rows of slice <paramref name="slice"/>.</summary>
    public void Enter(int slice)
    {
        for (var i = 0; i < operands.Length; i++)
        {
            Data[i] = operands[i].Slices[slice];
            reasons[i] = operands[i].Reasons?[slice];
        }
    }

    /// <summary>Computes the row at <paramref name="offset"/> of the slice into the part's value, and says whether it has
    /// one.</summary>
    /// <exception cref="OverflowException">A decimal does not hold it.</exception>
    public FormulaOutcome At(int offset)
    {
        var blank = BlankAt(offset);
        return blank == FormulaOutcome.Answered ? Compute(offset) : blank;
    }

    /// <summary>Why a column the part reads is Blank at <paramref name="offset"/>, the first of them as the formula has
    /// them; <see cref="FormulaOutcome.Answered"/> where none is.</summary>
    public FormulaOutcome BlankAt(int offset)
    {
        for (var i = 0; i < Data.Length; i++)
        {
            if (Data[i].IsBlank(offset))
                return reasons[i] is { } why ? why[offset] : FormulaOutcome.MissingValue;
        }
        return FormulaOutcome.Answered;
    }

    protected abstract FormulaOutcome Compute(int offset);

    /// <summary>One step: a number in both kinds of arithmetic, a column by its place in <see cref="Data"/>, or an
    /// operation over what the steps before it left.</summary>
    protected readonly record struct Step(FormulaStep Kind, int Column, decimal Exact, double Double);
}

/// <summary>A formula over decimals and integers, computed as <see cref="decimal"/>.</summary>
internal sealed class ExactPart(FormulaNode root, Func<FormulaColumn, FormulaOperand> operand) : FormulaPart(root, operand)
{
    private decimal[] stack = [];

    /// <summary>What the last row came to.</summary>
    public decimal Value => stack[0];

    /// <summary>The division's answer, for the formula outside one.</summary>
    public decimal Ratio { get; init; }

    protected override FormulaOutcome Compute(int offset)
    {
        if (stack.Length == 0)
            stack = new decimal[Steps.Length];
        var top = -1;
        foreach (ref readonly var step in Steps.AsSpan())
        {
            switch (step.Kind)
            {
                case FormulaStep.Number:
                    stack[++top] = step.Exact;
                    break;
                case FormulaStep.Column:
                    stack[++top] = Data[step.Column] switch
                    {
                        // Its trailing zeros may stay: a decimal's answer is the same value with them.
                        DecimalData { Scaled: { } scaled } data => DecimalMath.AtScale(scaled[offset], data.Scale),
                        DecimalData data => data.Exact![offset],
                        IntegerData data => data.Values[offset],
                        _ => throw new InvalidOperationException("A formula over decimals reads a column of another kind."),
                    };
                    break;
                case FormulaStep.Ratio:
                    stack[++top] = Ratio;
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
                        return FormulaOutcome.ZeroDivisor;
                    stack[top] /= stack[top + 1];
                    break;
                default:
                    throw new InvalidOperationException($"Unknown step {step.Kind}.");
            }
        }
        return FormulaOutcome.Answered;
    }
}

/// <summary>A formula a double is among: every number it reads as a double, and every step in doubles. A number or an
/// answer that is not finite, on the way too, leaves the row with none: 1 over an infinity is 0 in doubles, and no
/// figure.</summary>
internal sealed class DoublePart(FormulaNode root, Func<FormulaColumn, FormulaOperand> operand) : FormulaPart(root, operand)
{
    private double[] stack = [];

    /// <summary>What the last row came to.</summary>
    public double Value => stack[0];

    /// <summary>The division's answer, for the formula outside one.</summary>
    public double Ratio { get; init; }

    protected override FormulaOutcome Compute(int offset)
    {
        if (stack.Length == 0)
            stack = new double[Steps.Length];
        var top = -1;
        foreach (ref readonly var step in Steps.AsSpan())
        {
            switch (step.Kind)
            {
                case FormulaStep.Number:
                    stack[++top] = step.Double;
                    break;
                case FormulaStep.Column:
                    stack[++top] = Data[step.Column] switch
                    {
                        DoubleData data => data.Values[offset],
                        IntegerData data => data.Values[offset],
                        // Without its trailing zeros, whose division could move the double's last bit.
                        DecimalData data => (double)data.ValueAt(offset),
                        _ => throw new InvalidOperationException("A formula over doubles reads a column of another kind."),
                    };
                    break;
                case FormulaStep.Ratio:
                    stack[++top] = Ratio;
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
                    if (stack[top + 1] == 0)
                        return FormulaOutcome.ZeroDivisor;
                    stack[top] /= stack[top + 1];
                    break;
                default:
                    throw new InvalidOperationException($"Unknown step {step.Kind}.");
            }
            if (!double.IsFinite(stack[top]))
                return FormulaOutcome.NotFinite;
        }
        return FormulaOutcome.Answered;
    }
}
