using System.Globalization;
using System.Numerics;
using ExGrid.Data.Storage;

namespace ExGrid.Data;

/// <summary>
/// A Computed Column (ADR-0802): a column a Board Input computes from its own by a formula over the row, once, over a
/// whole Snapshot, when the input is bound (<see cref="BoardInput.WithComputed"/>). Decimals and integers are computed
/// as <see cref="decimal"/>, never as doubles; a row with no answer is a Blank; and a ratio's total is the division of
/// its sums (<see cref="RatioOfSums"/>).
/// </summary>
public sealed class ComputedColumn
{
    private readonly string input;
    private readonly ComputedFormula reading;

    private ComputedColumn(string input, string name, string formula, ComputedFormula reading)
    {
        this.input = input;
        this.reading = reading;
        Name = name;
        Formula = formula;
        Kind = reading.InDoubles ? SnapshotKind.Double : SnapshotKind.Decimal;
        NoRatioOfSums = reading.Ratio is { } ratio ? ratio.Does : "divides by no column";
    }

    /// <summary>The column's name, one of the input's from here on.</summary>
    public string Name { get; }

    /// <summary>Its formula as it was written, beginning with <c>=</c>.</summary>
    public string Formula { get; }

    /// <summary>The kind its formula gives it: <see cref="SnapshotKind.Decimal"/>, or <see cref="SnapshotKind.Double"/>
    /// where a double is among the columns it reads.</summary>
    public SnapshotKind Kind { get; }

    /// <summary>Whether its formula divides by a column, itself or through one it reads: a ratio, whose rows are never
    /// summed.</summary>
    public bool IsRatio => reading.Ratio is not null;

    /// <summary>The columns it divides by, in order; empty for one that is no ratio.</summary>
    public IReadOnlyList<string> DividesBy => reading.DividesBy;

    /// <summary>Why its ratio of sums has no one meaning, said of the column (<c>adds a column to a ratio</c>), or
    /// <see langword="null"/> where <see cref="RatioOfSums"/> answers.</summary>
    public string? NoRatioOfSums { get; }

    /// <summary>
    /// A ratio's total over <paramref name="rows"/> of <paramref name="snapshot"/>, which holds the input's Computed
    /// Columns: what is above the division, summed, by what is below it, summed over the same rows. A row in which either
    /// side is Blank is in neither sum; one whose divisor is 0 is in both.
    /// </summary>
    /// <returns>A <see cref="decimal"/> without trailing zeros, or a <see cref="double"/>, as <see cref="Kind"/> says; and
    /// <see langword="null"/>, a Blank, where the divisor sums to 0 or no finite number, or no decimal, holds the
    /// answer.</returns>
    /// <exception cref="InvalidOperationException"><see cref="NoRatioOfSums"/> says that it has none.</exception>
    /// <exception cref="ArgumentException">The Snapshot does not hold a row, or a column the formula reads.</exception>
    public object? RatioOfSums(Snapshot snapshot, IEnumerable<SnapshotRow> rows)
    {
        ArgumentNullException.ThrowIfNull(snapshot);
        ArgumentNullException.ThrowIfNull(rows);
        if (reading.Ratio is not { Above: { } above, Below: { } below, Outside: { } outside })
            throw new InvalidOperationException($"Column '{Name}' {NoRatioOfSums}, so it has no ratio of sums.");
        FormulaOperand Operand(FormulaColumn column) => FormulaOperand.Of(snapshot, column);
        return Kind == SnapshotKind.Double
            ? DoubleRatio(snapshot, rows, new DoublePart(above, Operand), new DoublePart(below, Operand), outside)
            : ExactRatio(snapshot, rows, new ExactPart(above, Operand), new ExactPart(below, Operand), outside);
    }

    /// <summary>The Computed Columns of an input, read in order: each reads the input's <paramref name="columns"/> and those
    /// before it. <paramref name="refused"/> makes the exception of a refusal, from the column's place in the list, the
    /// member of it that was refused and the message.</summary>
    internal static ComputedColumn[] Read(string input, IReadOnlyList<DataShapeColumn> columns, IReadOnlyList<(string Name, string Formula)> list,
        Func<int, string, string, Exception> refused)
    {
        var readable = columns.ToDictionary(c => c.Name, c => new FormulaColumn(c.Name, c.Kind, null), StringComparer.Ordinal);
        var names = new HashSet<string>(StringComparer.Ordinal);
        for (var i = 0; i < list.Count; i++)
        {
            var name = list[i].Name;
            if (string.IsNullOrEmpty(name))
                throw refused(i, "name", $"A computed column of input '{input}' has no name.");
            if (readable.ContainsKey(name))
                throw refused(i, "name", $"Input '{input}' computes column '{name}', which it also declares.");
            if (!names.Add(name))
                throw refused(i, "name", $"Input '{input}' computes column '{name}' twice.");
        }
        var computed = new ComputedColumn[list.Count];
        for (var i = 0; i < list.Count; i++)
        {
            var (name, formula) = list[i];
            var at = i;
            Exception Says(string what) => refused(at, "formula", $"Column '{name}' {what}.");
            var reading = ComputedFormula.Read(formula, reads =>
            {
                if (!readable.TryGetValue(reads, out var column))
                {
                    if (reads == name)
                        throw Says("reads itself");
                    if (names.Contains(reads))
                        throw Says($"reads column '{reads}', which is computed after it; write '{reads}' first");
                    throw Says($"reads column '{reads}', which input '{input}' does not declare");
                }
                if (column.Kind is not (SnapshotKind.Decimal or SnapshotKind.Double or SnapshotKind.Integer))
                    throw Says($"reads column '{reads}', which is {(column.Kind == SnapshotKind.Text ? "" : "a ")}{BoardInput.NameOf(column.Kind)}; a formula computes over numbers");
                return column;
            }, Says);
            computed[i] = new ComputedColumn(input, name, formula, reading);
            readable.Add(name, new FormulaColumn(name, computed[i].Kind, reading));
        }
        return computed;
    }

    /// <summary><paramref name="snapshot"/> with <paramref name="columns"/> computed over every row it holds. The caller has
    /// checked that it holds every column they read, of its kind, and none of theirs.</summary>
    internal static ComputedSnapshot Compute(Snapshot snapshot, ComputedColumn[] columns)
    {
        var operands = new Dictionary<string, FormulaOperand>(StringComparer.Ordinal);
        var added = new List<(string Name, SnapshotKind Kind, ColumnData[] Slices, TextStore? Store, int Texts)>();
        var blanks = new List<ComputedBlanks>();
        foreach (var column in columns)
        {
            var (operand, count) = column.Over(snapshot, c => operands.TryGetValue(c.Name, out var made) ? made : FormulaOperand.Of(snapshot, c));
            operands.Add(column.Name, operand);
            added.Add((column.Name, column.Kind, operand.Slices, null, 0));
            blanks.Add(count);
        }
        return new ComputedSnapshot(added.Count == 0 ? snapshot : snapshot.With(added), blanks.AsReadOnly());
    }

    private (FormulaOperand Operand, ComputedBlanks Blanks) Over(Snapshot snapshot, Func<FormulaColumn, FormulaOperand> operand)
    {
        FormulaPart part = Kind == SnapshotKind.Double ? new DoublePart(reading.Root, operand) : new ExactPart(reading.Root, operand);
        ColumnWriter writer = Kind == SnapshotKind.Double ? new DoubleColumnWriter() : new DecimalColumnWriter();
        var slices = new ColumnData[snapshot.Segments.Length];
        var reasons = new FormulaOutcome[]?[slices.Length];
        Span<int> bits = stackalloc int[4];
        int missing = 0, zero = 0, infinite = 0;
        try
        {
            for (var s = 0; s < slices.Length; s++)
            {
                var length = snapshot.Segments[s].Length;
                var removed = snapshot.Removals[s]?.Bitmap();
                part.Enter(s);
                writer.Begin(length, length);
                for (var o = 0; o < length; o++)
                {
                    // A row this version does not hold is computed for no one, and is no Blank of its own.
                    if (removed is not null && Bits.Get(removed, o))
                    {
                        writer.AddBlank();
                        continue;
                    }
                    var outcome = part.At(o);
                    if (outcome == FormulaOutcome.Answered)
                    {
                        if (part is ExactPart exact)
                            ((DecimalColumnWriter)writer).Add(exact.Value, bits);
                        else
                            ((DoubleColumnWriter)writer).Add(((DoublePart)part).Value);
                        continue;
                    }
                    writer.AddBlank();
                    (reasons[s] ??= new FormulaOutcome[length])[o] = outcome;
                    switch (outcome)
                    {
                        case FormulaOutcome.MissingValue: missing++; break;
                        case FormulaOutcome.ZeroDivisor: zero++; break;
                        default: infinite++; break;
                    }
                }
                slices[s] = writer.Seal();
            }
        }
        catch (OverflowException)
        {
            throw TooWide(snapshot, part);
        }
        return (new FormulaOperand(slices, reasons), new ComputedBlanks(Name, missing, zero, infinite));
    }

    // The first row, in the order the Snapshot holds them, whose answer is wider than a decimal: rows a Change Batch wrote
    // are stored after the ones they stand among. A formula that comes to so much is wrong, and the row shows where.
    private BoardRefusedException TooWide(Snapshot snapshot, FormulaPart part)
    {
        var rows = snapshot.Rows;
        var slice = -1;
        for (var i = 0; i < rows.Count; i++)
        {
            var row = rows[i];
            if (row.Slice != slice)
                part.Enter(slice = row.Slice);
            try
            {
                part.At(row.Offset);
            }
            catch (OverflowException)
            {
                return new BoardRefusedException(input, string.Create(CultureInfo.InvariantCulture,
                    $"Input '{input}', row {i + 1:N0}: column '{Name}' comes to more than a decimal holds."));
            }
        }
        throw new InvalidOperationException($"Column '{Name}' overflowed in no row the Snapshot holds.");
    }

    private object? ExactRatio(Snapshot snapshot, IEnumerable<SnapshotRow> rows, ExactPart above, ExactPart below, FormulaNode outside)
    {
        // Sums of any width, so that no digit of one depends on the order its rows came in.
        var over = new WholeSum();
        var under = new WholeSum();
        try
        {
            foreach (var _ in Summed(snapshot, rows, above, below))
            {
                over.Add(above.Value);
                under.Add(below.Value);
            }
        }
        catch (OverflowException)
        {
            throw TooWide(snapshot, new ExactPart(reading.Root, column => FormulaOperand.Of(snapshot, column)));
        }
        var (numerator, divisor) = (over.AtMostPlaces(), under.AtMostPlaces());
        if (divisor.IsZero || !DecimalMath.TryRatio(numerator, divisor, out var quotient))
            return null;
        var figure = new ExactPart(outside, static _ => throw new InvalidOperationException("Only numbers stand outside a ratio.")) { Ratio = quotient };
        try
        {
            return figure.At(0) == FormulaOutcome.Answered ? DecimalMath.Canonical(figure.Value) : null;
        }
        catch (OverflowException)
        {
            // A total no decimal holds is a Blank, as the member says; a grid asks for it while it draws.
            return null;
        }
    }

    private static object? DoubleRatio(Snapshot snapshot, IEnumerable<SnapshotRow> rows, DoublePart above, DoublePart below, FormulaNode outside)
    {
        AggregateSum over = default, under = default;
        var first = true;
        foreach (var _ in Summed(snapshot, rows, above, below))
        {
            AggregateArithmetic.Add(ref over, above.Value, first);
            AggregateArithmetic.Add(ref under, below.Value, first);
            first = false;
        }
        AggregateArithmetic.Finish(ref over);
        AggregateArithmetic.Finish(ref under);
        var quotient = over.Double / under.Double;
        if (!double.IsFinite(over.Double) || !double.IsFinite(under.Double) || under.Double == 0 || !double.IsFinite(quotient))
            return null;
        var figure = new DoublePart(outside, static _ => throw new InvalidOperationException("Only numbers stand outside a ratio.")) { Ratio = quotient };
        return figure.At(0) == FormulaOutcome.Answered ? figure.Value : null;
    }

    // Each row in which neither side is Blank, both sides computed.
    private static IEnumerable<SnapshotRow> Summed(Snapshot snapshot, IEnumerable<SnapshotRow> rows, FormulaPart above, FormulaPart below)
    {
        var slice = -1;
        foreach (var row in rows)
        {
            if (!snapshot.Holds(row))
                throw new ArgumentException($"This version of the Snapshot does not hold the row {row}.", nameof(rows));
            if (row.Slice != slice)
            {
                slice = row.Slice;
                above.Enter(slice);
                below.Enter(slice);
            }
            // A Blank on either side leaves the row out before the other is computed, as it leaves the row's own answer Blank.
            if (above.BlankAt(row.Offset) == FormulaOutcome.Answered && below.At(row.Offset) == FormulaOutcome.Answered
                && above.At(row.Offset) == FormulaOutcome.Answered)
                yield return row;
        }
    }

    /// <summary>A sum of decimals held whole, one part for each number of places: 2^31 rows of 96 bits each never fill an
    /// <see cref="Int128"/>.</summary>
    private sealed class WholeSum
    {
        private readonly Int128[] byPlaces = new Int128[29];
        private readonly int[] bits = new int[4];

        public void Add(decimal value)
        {
            DecimalMath.Split(value, bits, out var low64, out var high32, out var scale, out var negative);
            var magnitude = (Int128)new UInt128(high32, low64);
            byPlaces[scale] += negative ? -magnitude : magnitude;
        }

        public BigInteger AtMostPlaces()
        {
            var sum = BigInteger.Zero;
            foreach (var part in byPlaces)
                sum = sum * 10 + (BigInteger)part;
            return sum;
        }
    }
}

/// <summary>A Snapshot with an input's Computed Columns, and what its rows with no answer lack
/// (<see cref="BoardInput.WithComputed"/>).</summary>
public sealed class ComputedSnapshot
{
    internal ComputedSnapshot(Snapshot snapshot, IReadOnlyList<ComputedBlanks> blanks)
    {
        Snapshot = snapshot;
        Blanks = blanks;
    }

    /// <summary>The rows, version and Record Key of the Snapshot it was computed over, with its columns, shared, and the
    /// Computed Columns after them.</summary>
    public Snapshot Snapshot { get; }

    /// <summary>One for each Computed Column, in order.</summary>
    public IReadOnlyList<ComputedBlanks> Blanks { get; }
}

/// <summary>How many rows of a Computed Column are Blank, and why (ADR-0802). Each is counted once, by the first reason
/// met.</summary>
public sealed class ComputedBlanks
{
    internal ComputedBlanks(string column, int missingValue, int zeroDivisor, int notFinite)
    {
        Column = column;
        MissingValue = missingValue;
        ZeroDivisor = zeroDivisor;
        NotFinite = notFinite;
    }

    /// <summary>The column's name.</summary>
    public string Column { get; }

    /// <summary>The rows that are Blank, whatever the reason.</summary>
    public int Count => MissingValue + ZeroDivisor + NotFinite;

    /// <summary>Those in which a column it reads holds no value.</summary>
    public int MissingValue { get; }

    /// <summary>Those in which it divides by 0.</summary>
    public int ZeroDivisor { get; }

    /// <summary>Those whose answer in doubles is no finite number.</summary>
    public int NotFinite { get; }
}
