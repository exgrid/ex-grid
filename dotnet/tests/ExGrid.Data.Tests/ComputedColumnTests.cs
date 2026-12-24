using ExGrid.Data;
using ExGrid.Data.Storage;
using Xunit;
using static ExGrid.Data.Tests.Fixtures;

namespace ExGrid.Data.Tests;

/// <summary>What the shared cases do not reach of Computed Columns (ADR-0802): the Snapshot they are added to as ExGrid.Data
/// stores one, in segments a Change Batch adds to and masks.</summary>
public class ComputedColumnTests
{
    private static readonly SnapshotTuning Small = new(SegmentShift: 4);

    private static readonly DataShapeColumn[] Declared = [new("Id", SnapshotKind.Integer), new("Notional", SnapshotKind.Decimal), new("Price", SnapshotKind.Double)];

    private static BoardInput Input(params (string Name, string Formula)[] computed) => new("trades", Declared, computed);

    [Fact] // ADR-0802: the Snapshot gains the columns and shares the rest: rows, version, Record Key, records and values
    public void The_columns_are_added_and_the_others_shared()
    {
        var builder = Trades(Small);
        var snapshot = builder.Build(Trades(100)).Apply(builder.Batch(added: [Make(100)], changed: [Make(20) with { Notional = 7.5m }], removedKeys: [23L])).After;

        var computed = Input(("Half", "=[@Notional]/2")).WithComputed(snapshot).Snapshot;

        Assert.Equal(snapshot.Version, computed.Version);
        Assert.Equal("Id", computed.RecordKey!.Name);
        Assert.Equal(snapshot.Rows, computed.Rows);
        Assert.Equal(["Id", "Desk", "Notional", "Price", "When", "Live", "Half"], computed.Columns.Select(c => c.Name));
        for (var s = 0; s < snapshot.SliceCount; s++)
        {
            for (var c = 0; c < snapshot.Columns.Count; c++)
                Assert.Same(snapshot.Segments[s].Columns[c], computed.Segments[s].Columns[c]);
        }
        Assert.Same(snapshot.RecordAt(snapshot.Rows[40]), computed.RecordAt(computed.Rows[40]));
        // The host's Snapshot stays as it was, and its column reads the same column of the one that gained some.
        Assert.False(snapshot.TryGetColumn("Half", out _));
        Assert.Equal(7.5m, computed.ValueAt(computed.Rows[20], snapshot["Notional"]));
        Assert.Throws<ArgumentException>(() => snapshot.ValueAt(snapshot.Rows[20], computed["Half"]));
    }

    [Fact] // ADR-0802: each row's answer is its own, in every segment, whichever scale the segment holds its decimals at
    public void Every_segment_is_computed()
    {
        var builder = Trades(Small);
        var snapshot = builder.Build(Trades(200)).Apply(builder.Batch(added: [Make(201)], changed: [Make(50) with { Notional = 0.123456789m }], removedKeys: [51L])).After;

        var computed = Input(("Half", "=[@Notional]/2"), ("Less", "=[@Half]-[@Id]"), ("Valued", "=[@Notional]*[@Price]")).WithComputed(snapshot);

        foreach (var row in snapshot.Rows)
        {
            var (id, notional, price) = ((long)snapshot.ValueAt(row, snapshot["Id"])!, (decimal?)snapshot.ValueAt(row, snapshot["Notional"]), (double?)snapshot.ValueAt(row, snapshot["Price"]));
            Assert.Equal(notional / 2, computed.Snapshot.ValueAt(row, computed.Snapshot["Half"]));
            Assert.Equal((notional / 2) - id, computed.Snapshot.ValueAt(row, computed.Snapshot["Less"]));
            Assert.Equal((double?)notional * price, computed.Snapshot.ValueAt(row, computed.Snapshot["Valued"]));
        }
        // A row the version no longer holds is no Blank of its own.
        var blank = snapshot.Rows.Count(row => snapshot.IsBlank(row, snapshot["Notional"]));
        Assert.Equal((blank, blank, 0, 0), (computed.Blanks[0].Count, computed.Blanks[0].MissingValue, computed.Blanks[0].ZeroDivisor, computed.Blanks[0].NotFinite));
        Assert.Equal("Half", computed.Blanks[0].Column);
    }

    [Fact] // ADR-0802: an answer too wide is refused by the first row in the Snapshot's order, not in its storage's
    public void The_first_row_too_wide_is_named_whatever_segment_holds_it()
    {
        var builder = Trades(Small);
        var wide = Make(0) with { Notional = decimal.MaxValue };
        var snapshot = builder.Build([.. Trades(100).Select(t => t.Id == 90 ? wide with { Id = 90 } : t)])
            .Apply(builder.Batch(changed: [wide with { Id = 33 }], removedKeys: [2L])).After;

        var refused = Assert.Throws<BoardRefusedException>(() => Input(("Twice", "=[@Notional]*2")).WithComputed(snapshot));

        Assert.Equal("Input 'trades', row 33: column 'Twice' comes to more than a decimal holds.", refused.Message);
        // The same rows without the ones too wide compute: a row no longer held is computed for no one.
        var after = snapshot.Apply(builder.Batch(removedKeys: [33L, 90L])).After;
        Assert.Equal(97, Input(("Twice", "=[@Notional]*2")).WithComputed(after).Snapshot.RowCount);
    }

    [Fact] // ADR-0802: a ratio of sums takes rows from any slice in any order, and refuses one the Snapshot does not hold
    public void A_ratio_of_sums_reads_rows_across_slices()
    {
        var builder = Trades(Small);
        var snapshot = builder.Build(Trades(100)).Apply(builder.Batch(removedKeys: [23L])).After;
        var input = Input(("Each", "=[@Notional]/[@Id]"));
        var computed = input.WithComputed(snapshot).Snapshot;
        SnapshotRow[] rows = [.. computed.Rows.Where((_, i) => i % 3 == 0)];
        var held = rows.Where(row => !snapshot.IsBlank(row, snapshot["Notional"])).ToArray();
        var expected = held.Sum(row => (decimal)snapshot.ValueAt(row, snapshot["Notional"])!) / held.Sum(row => (long)snapshot.ValueAt(row, snapshot["Id"])!);

        Assert.Equal(expected, input.Computed[0].RatioOfSums(computed, rows));
        Assert.Equal(expected, input.Computed[0].RatioOfSums(computed, rows.Reverse()));
        Assert.Throws<ArgumentException>(() => input.Computed[0].RatioOfSums(computed, [new SnapshotRow(1, 7)]));
    }

    [Fact] // ADR-0802: a column with no ratio of sums says why rather than answer with one
    public void A_column_without_a_ratio_of_sums_refuses_it()
    {
        var input = Input(("Twice", "=[@Notional]*2"));
        var computed = input.WithComputed(Trades(Small).Build(Trades(3))).Snapshot;

        Assert.Equal("Column 'Twice' divides by no column, so it has no ratio of sums.",
            Assert.Throws<InvalidOperationException>(() => input.Computed[0].RatioOfSums(computed, computed.Rows)).Message);
    }

    [Fact] // ADR-0802: an input that computes nothing hands the Snapshot back, and one made in code refuses as a declaration does
    public void An_input_made_in_code_reads_its_formulas()
    {
        var snapshot = Trades(Small).Build(Trades(3));
        Assert.Same(snapshot, new BoardInput("trades", Declared).WithComputed(snapshot).Snapshot);
        Assert.Empty(new BoardInput("trades", Declared).Computed);

        var refused = Assert.Throws<ArgumentException>(() => Input(("Twice", "=[@Notionl]*2")));
        Assert.StartsWith("Column 'Twice' reads column 'Notionl', which input 'trades' does not declare.", refused.Message, StringComparison.Ordinal);
        Assert.Same(Input(("Twice", "=[@Notional]*2")) is var input ? input.Computed[0] : null, input.Shape.Columns[3].Computed);
        Assert.All(input.Columns, column => Assert.Null(column.Computed));
    }

    [Fact] // ADR-0802: a sum of thousands of terms is read and computed without a call for each
    public void A_long_formula_is_computed()
    {
        var input = Input(("Long", "=" + string.Join("+", Enumerable.Repeat("[@Id]", 50_000))));
        var computed = input.WithComputed(Trades(Small).Build(Trades(3))).Snapshot;
        Assert.Equal(100_000m, computed.ValueAt(computed.Rows[2], computed["Long"]));
    }
}
