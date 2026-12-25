using Xunit;
using ExGrid.Cells;
using ExGrid.Columns;
using ExGrid.Rows;

namespace ExGrid.Tests;

/// <summary>What a source that tracks keeps of the user's own writes, what a save, a discard and live data do to it, and
/// which cells it marks (ADR-0858 section 5): what <c>unsaved-changes.test.ts</c> judges of the Script Core's.</summary>
public class UnsavedChangesTests
{
    private sealed record Order(string Id, string Book = "Rates", int Price = 1);

    private static readonly GridColumn<Order>[] Columns =
    [
        new("Id", ColumnType.Text, o => o.Id),
        new("Book", ColumnType.Text, o => o.Book),
        new("Price", ColumnType.Number, o => o.Price),
    ];

    private static Order Rebase(Order mine, Order start, Order theirs) => theirs with
    {
        Book = mine.Book == start.Book ? theirs.Book : mine.Book,
        Price = mine.Price == start.Price ? theirs.Price : mine.Price,
    };

    private static InMemoryGridSource<Order> Source(string ids = "abcd", Func<Order, Order, Order, Order>? rebase = null)
    {
        var source = GridSource.From([.. ids.Select(id => new Order(id.ToString()))], row => row.Id);
        source.OnColumnsChanged([.. Columns.Select(column => column.Info)]);
        source.GatherInterval = TimeSpan.Zero;
        source.TrackUnsaved(rebase ?? Rebase);
        return source;
    }

    private static string Ids(InMemoryGridSource<Order> source) => string.Concat(source.Window.Select(row => row.Id));
    private static Order Under(InMemoryGridSource<Order> source, string id) => source.Window.Single(row => row.Id == id);
    private static void Edit(InMemoryGridSource<Order> source, string id, Func<Order, Order> change) =>
        source.ReplaceRow(Under(source, id), change(Under(source, id)));
    private static void Remove(InMemoryGridSource<Order> source, string ids) =>
        source.DeleteRows([.. ids.Select(id => Under(source, id.ToString()))]);
    private static string Brief(InMemoryGridSource<Order> source)
    {
        var now = source.Unsaved!.Current;
        return $"+{string.Concat(now.Added.Select(r => r.Id))} ~{string.Concat(now.Changed.Select(r => r.After.Id))} " +
            $"-{string.Concat(now.Deleted.Select(r => r.Id))} !{string.Concat(now.Lost.Select(r => r.Id))}";
    }

    private static string Marks(InMemoryGridSource<Order> source, string id) => string.Join(',', Columns
        .Where(column => source.Unsaved!.CellState(Under(source, id), column) == CellState.Modified).Select(column => column.Name));

    [Fact] // ADR-0858: ED-85
    public void The_rows_added_changed_and_deleted_are_told_each_once_with_the_version_loaded()
    {
        var source = Source();
        Edit(source, "a", o => o with { Price = 2 });
        Edit(source, "a", o => o with { Price = 3 });
        source.InsertRowsBefore([new Order("n")], Under(source, "b"));
        Edit(source, "n", o => o with { Book = "FX" });
        Remove(source, "c");
        Edit(source, "b", o => o with { Price = 2 });
        Edit(source, "b", o => o with { Price = 1 });
        source.InsertRows([new Order("m")]);
        Remove(source, "m");

        Assert.Equal("+n ~a -c !", Brief(source));
        Assert.Equal(3, source.Unsaved!.Current.Count);
        Assert.Equal(new UnsavedRow<Order>(new Order("a"), new Order("a", Price: 3), false), Assert.Single(source.Unsaved.Current.Changed));
        Assert.Same(source.Unsaved.Current, source.Unsaved.Current);
    }

    [Fact] // ADR-0858: ED-86
    public void The_cells_whose_value_is_another_are_marked_until_they_are_saved()
    {
        var source = Source();
        Edit(source, "a", o => o with { Price = 2 });
        source.InsertRows([new Order("n")]);
        Assert.Equal(["Price", "", "Id,Book,Price"], [Marks(source, "a"), Marks(source, "b"), Marks(source, "n")]);

        var before = source.Unsaved!.CellState;
        source.Unsaved.Saved(source.Unsaved.Current);
        Assert.Equal(["", ""], [Marks(source, "a"), Marks(source, "n")]);
        Assert.NotSame(before, source.Unsaved.CellState);
    }

    [Fact] // ADR-0858: ED-87
    public void What_the_user_does_while_a_save_is_under_way_stays_unsaved()
    {
        var source = Source();
        Edit(source, "a", o => o with { Price = 2 });
        Edit(source, "b", o => o with { Price = 2 });
        source.InsertRows([new Order("n"), new Order("m")]);
        Remove(source, "c");
        var taken = source.Unsaved!.Current;
        Edit(source, "a", o => o with { Price = 5 });
        Edit(source, "b", o => o with { Price = 1 });
        Edit(source, "n", o => o with { Price = 7 });
        Remove(source, "m");
        source.InsertRows([new Order("c", "FX")]);

        source.Unsaved.Saved(taken);

        Assert.Equal("+c ~abn -m !", Brief(source));
        Assert.Equal([(2, 5), (2, 1), (1, 7)], source.Unsaved.Current.Changed.Select(row => (row.Before.Price, row.After.Price)));
    }

    [Fact] // ADR-0858: ED-88
    public void Discard_puts_every_row_back_where_it_stood_as_one_change()
    {
        var source = Source("abcdef");
        var loaded = source.Window.ToArray();
        Remove(source, "b");
        Remove(source, "cf");
        Edit(source, "d", o => o with { Price = 9 });
        source.InsertRowsBefore([new Order("n")], Under(source, "a"));
        Remove(source, "a");
        var heard = 0;
        source.StateChanged += () => heard++;

        source.Unsaved!.Discard();

        Assert.Equal("abcdef", Ids(source));
        Assert.All(source.Window.Zip(loaded), pair => Assert.Same(pair.Second, pair.First));
        Assert.Equal(1, heard);
        Assert.Equal(0, source.Unsaved.Current.Count);
    }

    [Fact] // ADR-0858: ED-89
    public void A_live_change_keeps_the_users_own_values_on_top_and_is_not_unsaved_itself()
    {
        var source = Source();
        Edit(source, "a", o => o with { Book = "FX" });
        var taken = source.Unsaved!.Current;
        source.Apply(new GridChangeBatch<Order>(changed: [new Order("a", Price: 50), new Order("b", Price: 60)]));

        Assert.Equal(new Order("a", "FX", 50), Under(source, "a"));
        Assert.Equal("Book", Marks(source, "a"));
        Assert.Equal(new UnsavedRow<Order>(new Order("a", Price: 50), new Order("a", "FX", 50), true), Assert.Single(source.Unsaved.Current.Changed));

        source.Unsaved.Saved(taken);
        Assert.Equal((0, ""), (source.Unsaved.Current.Count, Marks(source, "a")));
    }

    [Fact] // ADR-0858: ED-89
    public void A_save_come_back_over_the_live_connection_first_leaves_nothing_unsaved()
    {
        var source = Source();
        Edit(source, "a", o => o with { Book = "FX" });
        source.InsertRows([new Order("n")]);
        Remove(source, "b");
        var taken = source.Unsaved!.Current;
        var heard = 0;
        source.Unsaved.Changed += () => heard++;
        source.Apply(new GridChangeBatch<Order>([new Order("n")], [new Order("a", "FX")], ["b"]));
        Assert.Equal((0, 1), (source.Unsaved.Current.Count, heard));
        source.Unsaved.Saved(taken);
        Assert.Equal(("+ ~ - !", "acdn", ""), (Brief(source), Ids(source), Marks(source, "n")));
    }

    [Fact] // ADR-0858: ED-89
    public void A_live_deletion_loses_the_users_change_aloud_and_a_row_the_user_deleted_stays_deleted()
    {
        var source = Source();
        Remove(source, "b");
        Edit(source, "c", o => o with { Price = 2 });
        source.Apply(new GridChangeBatch<Order>(changed: [new Order("b", Price: 8)], removedKeys: ["c"]));
        Assert.Equal(("ad", "+ ~ -b !c"), (Ids(source), Brief(source)));
        source.Unsaved!.Discard();
        Assert.Equal(("abd", "+ ~ - !"), (Ids(source), Brief(source)));
        Assert.Equal(8, Under(source, "b").Price);
    }

    [Fact] // ADR-0858: ED-89
    public void A_whole_new_list_is_the_servers_with_the_users_changes_on_top()
    {
        var source = Source();
        Edit(source, "a", o => o with { Book = "FX" });
        Remove(source, "b");
        source.InsertRowsAfter([new Order("n"), new Order("m")], Under(source, "c"));
        Edit(source, "d", o => o with { Price = 3 });
        source.ReplaceAll([new Order("z"), new Order("c"), new Order("b"), new Order("a", Price: 50)]);
        Assert.Equal(("zcnma", "+nm ~a -b !d"), (Ids(source), Brief(source)));
        Assert.Equal(new Order("a", "FX", 50), Under(source, "a"));
    }

    [Fact] // ADR-0858: ED-89
    public void Without_a_function_to_put_them_together_a_live_change_that_meets_the_users_is_refused_and_nothing_moves()
    {
        var source = GridSource.From([new Order("a"), new Order("b")], row => row.Id);
        source.OnColumnsChanged([.. Columns.Select(column => column.Info)]);
        source.GatherInterval = TimeSpan.Zero;
        source.TrackUnsaved();
        Edit(source, "a", o => o with { Book = "FX" });
        Assert.Throws<InvalidOperationException>(() => source.Apply(new GridChangeBatch<Order>(changed: [new Order("b", Price: 9), new Order("a", Price: 50)])));
        Assert.Equal((1, "+ ~a - !"), (Under(source, "b").Price, Brief(source)));
        source.Apply(new GridChangeBatch<Order>(changed: [new Order("b", Price: 9), new Order("a", "FX")]));
        Assert.Equal((9, "+ ~ - !"), (Under(source, "b").Price, Brief(source)));
    }

    [Fact] // ADR-0858: ED-85
    public void A_source_without_a_Row_Key_refuses_to_track_and_one_that_tracks_is_not_asked_twice()
    {
        Assert.Throws<InvalidOperationException>(() => GridSource.From([new Order("a")]).TrackUnsaved());
        Assert.Throws<InvalidOperationException>(() => Source().TrackUnsaved());
    }

    private sealed record Account(string Id, string? Under, int Amount = 0);

    [Fact] // ADR-0858, ADR-0861: ED-85
    public void In_a_tree_a_parent_is_marked_by_its_own_cells_and_a_live_row_under_a_parent_deleted_is_refused_with_nothing_moved()
    {
        var source = GridSource.From(
            [new Account("A", null), new Account("B", "A", 1), new Account("C", "A", 2), new Account("D", null, 5)],
            new GridRowTree<Account>(row => row.Under) { ParentRow = node => node.Row with { Amount = node.Leaves.Sum(leaf => leaf.Amount) } }, row => row.Id);
        GridColumn<Account> amount = new("Amount", ColumnType.Number, row => row.Amount);
        source.OnColumnsChanged([new GridColumn<Account>("Id", ColumnType.Text, row => row.Id).Info, amount.Info]);
        source.GatherInterval = TimeSpan.Zero;
        var unsaved = source.TrackUnsaved((mine, _, _) => mine);
        string Shown() => string.Concat(source.Window.Select(row => row.Id)) + $" ~{unsaved.Current.Changed.Count} -{unsaved.Current.Deleted.Count}";
        source.ReplaceRow(source.Window[1], new Account("B", "A", 10));
        Assert.Equal((12, CellState.Normal, CellState.Modified),
            (source.Window[0].Amount, unsaved.CellState(source.Window[0], amount), unsaved.CellState(source.Window[1], amount)));
        source.DeleteRows([.. source.Window.Take(3)]);
        Assert.Equal("D ~0 -3", Shown());
        Assert.Contains("ADR-0861", Assert.ThrowsAny<Exception>(() => source.Apply(new GridChangeBatch<Account>(added: [new Account("E", "A", 3)]))).Message, StringComparison.Ordinal);
        Assert.Equal("D ~0 -3", Shown());
        unsaved.Discard();
        Assert.Equal(("ABCD ~0 -0", 3), (Shown(), source.Window[0].Amount));
    }
}
