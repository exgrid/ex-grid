using ExGrid.Data;
using ExGrid.Finding;
using ExGrid.Rows;
using ExGrid.Undo;
using Microsoft.Extensions.Time.Testing;
using Xunit;

namespace ExGrid.Tests;

/// <summary>
/// A tree in <c>GridSource.From</c> (ADR-0861): rows under the row their parent key names, what is open held by the source, and a
/// parent's figures made of what the Filter left under it. The Script Core's counterpart is
/// <c>packages/core/test/row-tree.test.ts</c>, which makes the same rows and says the same of them.
/// </summary>
public class RowTreeTests
{
    private sealed record Account(string Id, string? Under, string Name, decimal? Amount = null);

    // Assets (Cash (Yen 30, Dollars 10), Loans 5), Income (Fees 7).
    private static Account[] Accounts() =>
    [
        new("A", null, "Assets"), new("I", null, "Income"), new("C", "A", "Cash"), new("L", "A", "Loans", 5),
        new("Y", "C", "Yen", 30), new("F", "I", "Fees", 7), new("D", "C", "Dollars", 10),
    ];

    private static readonly GridColumn<Account> Name = new("Name", ColumnType.Text, row => row.Name);
    private static readonly GridColumn<Account> Amount = new("Amount", ColumnType.Number, row => row.Amount);

    private static Account RolledUp(GridTreeNode<Account> node) => node.Row with { Amount = node.Aggregate(Aggregation.Sum, row => row.Amount).Exact };

    private static GridRowTree<Account> Plain() => new(row => row.Under);

    private static GridRowTree<Account> Totalled() => new(row => row.Under) { ParentRow = RolledUp };

    private static InMemoryGridSource<Account> SourceOf(
        GridRowTree<Account>? tree = null, Account[]? rows = null, Func<IReadOnlyList<Account>, IReadOnlyList<Account>>? trailing = null)
    {
        var source = GridSource.From(rows ?? Accounts(), tree ?? Plain(), row => row.Id, trailing, new FakeTimeProvider());
        source.OnColumnsChanged([Name.Info, Amount.Info]);
        source.GatherInterval = TimeSpan.Zero;
        return source;
    }

    private static string Ids(InMemoryGridSource<Account> source) => string.Concat(source.Window.Select(row => row.Id));

    private static Account RowOf(InMemoryGridSource<Account> source, string id) => source.Window.Single(row => row.Id == id);

    private static GridFilter Named(string value) => TradeColumns.FilterOn("Name", new FilterClause(FilterOperator.Equals, value));

    private static GridChangeBatch<Account> Changed(params Account[] rows) => new(changed: rows);

    private static GridChangeBatch<Account> Added(params Account[] rows) => new(added: rows);

    private static GridChangeBatch<Account> Removed(params object[] keys) => new(removedKeys: keys);

    [Fact] // ADR-0861: each row stands under the one its parent key names, siblings in the source's order
    public void Rows_stand_under_their_parents()
    {
        var source = SourceOf();
        Assert.Equal("ACYDLIF", Ids(source));
        Assert.Equal([0, 1, 2, 2, 1, 0, 1], source.Window.Select(source.Tree!.DepthOf));
        Assert.Equal([true, true, null, null, null, true, null], source.Window.Select(source.Tree.IsOpen));
        Assert.Equal(7, source.TotalCount);
    }

    [Fact] // ADR-0861, ADR-0710: a closed row's rows are out of the Window, and what is open outlives a Sort and a Filter
    public void What_is_open_outlives_a_sort_and_a_filter()
    {
        var source = SourceOf();
        var before = source.RowSequenceVersion;
        source.Tree!.SetOpen(RowOf(source, "C"), false);
        Assert.Equal(("ACLIF", before + 1), (Ids(source), source.RowSequenceVersion));
        source.Tree.SetOpen(RowOf(source, "C"), false);
        Assert.Equal(before + 1, source.RowSequenceVersion);
        source.OnSortChanged([new SortSpec("Name", SortDirection.Descending)]);
        Assert.Equal("IFALC", Ids(source));
        source.OnFilterChanged(Named("Fees"));
        source.OnFilterChanged(null);
        Assert.Equal("IFALC", Ids(source));
        source.Tree.SetOpen(RowOf(source, "C"), true);
        Assert.Equal("IFALCYD", Ids(source));
    }

    [Fact] // ADR-0861: OpenLevels opens so many, at first and later, and OpenTo opens what a row stands under
    public void Levels_open_and_a_row_is_opened_to()
    {
        var source = SourceOf(new(row => row.Under) { OpenLevels = 0 });
        Assert.Equal("AI", Ids(source));
        source.Tree!.OpenLevels(1);
        Assert.Equal("ACLIF", Ids(source));
        source.Tree.OpenLevels(0);
        source.Tree.OpenTo("D");
        Assert.Equal("ACYDLI", Ids(source));
        Assert.Contains("no row under the Row Key '?'", Assert.Throws<ArgumentException>(() => source.Tree.OpenTo("?")).Message);
        Assert.Throws<ArgumentOutOfRangeException>(() => source.Tree.OpenLevels(-1));
        Assert.Contains("not one this source holds", Assert.Throws<ArgumentException>(() => source.Tree.SetOpen(new("Z", null, ""), true)).Message);
    }

    [Fact] // ADR-0861, ADR-0711: the open rows say how far they reach, and how deep the tree is
    public void Open_rows_say_how_far_they_reach()
    {
        var spans = SourceOf().GroupSpans!;
        Assert.Equal(2, spans.Levels);
        Assert.Equal([new(0, 4), new(1, 3), new(5, 6)], spans.Spans);
        Assert.Null(SourceOf(new(row => row.Under) { HoldParentRows = false }).GroupSpans);
    }

    [Fact] // ADR-0861: a row that matches is shown under all its parents, and nothing else is
    public void A_match_is_shown_under_its_parents()
    {
        var source = SourceOf();
        source.OnFilterChanged(Named("Yen"));
        Assert.Equal("ACY", Ids(source));
        source.OnFilterChanged(Named("Cash"));
        Assert.Equal("AC", Ids(source));
        // Nothing stands under it now, so it has no toggle.
        Assert.Null(source.Tree!.IsOpen(RowOf(source, "C")));
    }

    [Fact] // ADR-0861: Branches keeps every row under a match too, and the trailing rows are of those
    public void Branches_keep_what_stands_under_a_match()
    {
        var source = SourceOf(new(row => row.Under) { FilterKeeps = GridTreeFilter.Branches, ParentRow = RolledUp }, trailing: left => [new("T", null, "Total", left.Count)]);
        source.OnFilterChanged(Named("Cash"));
        Assert.Equal("ACYDT", Ids(source));
        Assert.Equal((40m, 3m), (RowOf(source, "A").Amount, RowOf(source, "T").Amount));
    }

    [Fact] // ADR-0861: a parent shown only for its place counts nothing of its own
    public void Figures_are_of_the_rows_the_filter_left()
    {
        var source = SourceOf(
            new(row => row.Under) { ParentRow = node => node.Row with { Amount = node.Aggregate(Aggregation.Sum, row => row.Amount, GridTreeRows.All).Exact } },
            [new("A", null, "Assets", 100), new("Y", "A", "Yen", 30), new("D", "A", "Dollars", 10)]);
        Assert.Equal(140m, RowOf(source, "A").Amount);
        source.OnFilterChanged(Named("Yen"));
        Assert.Equal(30m, RowOf(source, "A").Amount);
    }

    [Fact] // ADR-0861, ADR-0130: ParentRow answers the row shown, over the rows with no children, whether open or not
    public void Parents_show_the_figures_under_them()
    {
        var source = SourceOf(Totalled());
        Assert.Equal([45m, 40m, 30m, 10m, 5m, 7m, 7m], source.Window.Select(row => row.Amount));
        source.Tree!.OpenLevels(0);
        Assert.Equal([45m, 7m], source.Window.Select(row => row.Amount));
    }

    [Fact] // ADR-0861: siblings are ordered by the Sort read from the rows as shown, those it calls equal in the source's order
    public void Siblings_are_sorted_as_shown()
    {
        var source = SourceOf(Totalled());
        source.OnSortChanged([new SortSpec("Amount", SortDirection.Ascending)]);
        Assert.Equal("IFALCDY", Ids(source));
        var level = SourceOf(rows: [new("B", null, "same"), new("A", null, "same")]);
        level.OnSortChanged([new SortSpec("Name", SortDirection.Descending)]);
        Assert.Equal("BA", Ids(level));
    }

    [Fact] // ADR-0861: NodeOf names the row held under a made one, and an edit built on the made one is refused
    public void An_edit_is_built_on_the_row_held()
    {
        var source = SourceOf(Totalled());
        var shown = RowOf(source, "C");
        var node = source.Tree!.NodeOf(shown)!;
        Assert.Equal((null, 1, true), (node.Row.Amount, node.Depth, node.IsOpen));
        Assert.Equal(["C", "Y", "D"], node.Rows.Select(row => row.Id));
        Assert.Equal(["Y", "D"], node.Leaves.Select(row => row.Id));
        Assert.Contains("Tree.NodeOf(row).Row", Assert.Throws<ArgumentException>(() => source.ReplaceRow(shown, shown with { Name = "Money" })).Message);
        source.ReplaceRow(node.Row, node.Row with { Name = "Money" });
        Assert.Equal(("Money", 40m), (RowOf(source, "C").Name, RowOf(source, "C").Amount));
        Assert.Null(source.Tree.NodeOf(new("Z", null, "")));
    }

    [Fact] // ADR-0861: what ParentRow answers is a new row under the same key, or is refused by name
    public void A_made_row_keeps_its_key_and_is_new()
    {
        Assert.Contains("keeps its key", Assert.Throws<InvalidOperationException>(() => SourceOf(new(row => row.Under) { ParentRow = node => node.Row with { Id = "other" } })).Message);
        var one = new Account("A", null, "once");
        var source = SourceOf(new(row => row.Under) { ParentRow = node => node.Row.Id == "A" ? one : node.Row });
        Assert.Contains("an instance it had answered before", Assert.Throws<InvalidOperationException>(() => source.Tree!.SetOpen(RowOf(source, "A"), false)).Message);
        // And nothing of the refused gesture was taken.
        Assert.True(source.Tree!.IsOpen(RowOf(source, "A")));
    }

    [Fact] // ADR-0861, ADR-0003: only the parents over a changed row are made again
    public void Only_the_parents_over_a_change_are_made_again()
    {
        var source = SourceOf(Totalled());
        var (cash, income, before) = (RowOf(source, "C"), RowOf(source, "I"), source.RowSequenceVersion);
        source.Apply(Changed(new Account("Y", "C", "Yen", 31)));
        Assert.NotSame(cash, RowOf(source, "C"));
        Assert.Same(income, RowOf(source, "I"));
        Assert.Equal((46m, before), (RowOf(source, "A").Amount, source.RowSequenceVersion));
    }

    [Fact] // ADR-0861, ADR-0141: a row added or moved goes under its parent, and one that would leave no tree refuses the whole batch
    public void A_batch_that_leaves_no_tree_is_refused_whole()
    {
        var source = SourceOf();
        source.Apply(Added(new Account("E", "L", "Euro", 1)));
        Assert.Equal("ACYDLEIF", Ids(source));
        source.Apply(Changed(new Account("C", "I", "Cash")));
        Assert.Equal("ALEICYDF", Ids(source));
        Assert.Contains("'G' stands under '?', and no row has that key", Assert.Throws<ArgumentException>(() => source.Apply(Added(new Account("G", "?", "Lost")))).Message);
        Assert.Contains("stands under itself", Assert.Throws<ArgumentException>(() => source.Apply(Changed(new Account("I", "Y", "Income")))).Message);
        Assert.Contains("'E' stands under 'L'", Assert.Throws<ArgumentException>(() => source.Apply(Removed("L"))).Message);
        Assert.Equal("ALEICYDF", Ids(source));
        source.Apply(Removed("L", "E"));
        Assert.Equal("AICYDF", Ids(source));
        source.ReplaceAll([new("A", null, "Assets"), new("Y", "A", "Yen", 1)]);
        Assert.Equal("AY", Ids(source));
    }

    [Fact] // ADR-0861: a closed row whose last child goes, or whose first comes, is heard, since its toggle does
    public void A_toggle_that_comes_or_goes_is_heard()
    {
        var source = SourceOf(new(row => row.Under) { OpenLevels = 0 });
        var heard = 0;
        source.StateChanged += () => heard++;
        var (income, before) = (RowOf(source, "I"), source.RowSequenceVersion);
        source.Apply(Removed("F"));
        Assert.Same(income, RowOf(source, "I"));
        Assert.Equal((1, null, before), (heard, source.Tree!.IsOpen(income), source.RowSequenceVersion));
        source.Apply(Added(new Account("F", "I", "Fees", 7)));
        Assert.Equal((2, false), (heard, source.Tree.IsOpen(income)));
    }

    [Fact] // ADR-0861: a change to a parent shown only for its place is shown, and one inside a closed row is not heard
    public void A_change_is_heard_where_it_shows()
    {
        var source = SourceOf();
        source.OnFilterChanged(Named("Yen"));
        source.Apply(Changed(new Account("A", null, "Assets, all")));
        Assert.Equal("Assets, all", RowOf(source, "A").Name);
        source.OnFilterChanged(null);
        source.Tree!.OpenLevels(0);
        var heard = 0;
        source.StateChanged += () => heard++;
        source.Apply(Changed(new Account("Y", "C", "Yen", 31)));
        Assert.Equal(0, heard);
    }

    [Fact] // ADR-0861: opening a row puts out nothing a live change has gathered
    public void Opening_publishes_nothing_gathered()
    {
        var source = SourceOf(new(row => row.Under) { OpenLevels = 0 });
        source.GatherInterval = TimeSpan.FromSeconds(1);
        source.Apply(Added(new Account("X", null, "Extra")));
        source.Apply(Added(new Account("Z", "A", "Later")));
        source.Tree!.SetOpen(RowOf(source, "A"), true);
        Assert.Equal("ACLIX", Ids(source));
        source.PublishGathered();
        Assert.Equal("ACLZIX", Ids(source));
    }

    [Fact] // ADR-0861: a row that says it has children draws a closed toggle before they are in hand, and shows them once they are
    public void Children_are_brought_when_asked_for()
    {
        var source = SourceOf(new(row => row.Under) { HasChildren = row => row.Id == "L" });
        var loans = RowOf(source, "L");
        Assert.False(source.Tree!.IsOpen(loans));
        source.Tree.SetOpen(loans, true);
        Assert.Equal((true, "ACYDLIF"), (source.Tree.IsOpen(loans), Ids(source)));
        source.Apply(Added(new Account("E", "L", "Euro", 1)));
        Assert.Equal("ACYDLEIF", Ids(source));
    }

    [Fact] // ADR-0861, ADR-0141: under the Change Highlight the tree answers for the Query committed, not the publication before it
    public void The_tree_answers_for_the_query_committed()
    {
        var source = SourceOf();
        Assert.NotNull(source.CellChangedAt);
        source.GatherInterval = TimeSpan.FromSeconds(1);
        source.Apply(Changed(new Account("Y", "C", "Yen", 31)));
        source.Apply(Changed(new Account("D", "C", "Dollars", 11)));
        source.OnFilterChanged(Named("Cash"));
        Assert.Equal(("AC", null), (Ids(source), source.Tree!.IsOpen(RowOf(source, "C"))));
    }

    [Fact] // ADR-0861: a chain as deep as the data is a tree too
    public void A_chain_as_deep_as_the_data_is_a_tree()
    {
        var deep = Enumerable.Range(0, 20_000).Select(i => new Account($"{i}", i == 0 ? null : $"{i - 1}", "link", 1)).Reverse().ToArray();
        var source = SourceOf(new(row => row.Under) { OpenLevels = 1 }, deep);
        Assert.Equal(2, source.TotalCount);
        source.Tree!.OpenTo("300");
        Assert.Equal((301, 19_999), (source.TotalCount, source.GroupSpans!.Levels));
    }

    [Fact] // ADR-0861: a missing parent, a ring and an option of no kind are refused by name
    public void Refusals()
    {
        Assert.Contains("'A' stands under 'B', and no row has that key", Assert.Throws<ArgumentException>(() => SourceOf(rows: [new("A", "B", "")])).Message);
        Assert.Contains("stands under itself", Assert.Throws<ArgumentException>(() => SourceOf(rows: [new("A", "B", ""), new("B", "A", "")])).Message);
        Assert.Throws<ArgumentOutOfRangeException>(() => SourceOf(new(row => row.Under) { FilterKeeps = (GridTreeFilter)7 }));
        Assert.Throws<ArgumentOutOfRangeException>(() => SourceOf(new(row => row.Under) { OpenLevels = -1 }));
        Assert.Null(GridSource.From(Accounts()).Tree);
    }

    [Fact] // ADR-0861, ADR-0332: a Replace All writes a parent's own value on the row held, and never a figure of the rows under it
    public void Replace_all_never_writes_a_figure()
    {
        var source = SourceOf(Totalled(), [new("A", null, "40 accounts"), new("Y", "A", "Yen", 40)]);
        var answer = source.Replace(
            new() { Text = "40", Replacement = "41", Columns = ["Name", "Amount"], EditableColumns = ["Name", "Amount"], RowSequenceVersion = source.RowSequenceVersion },
            (row, column, text) => GridReplaceWrite<Account>.To(column == "Name" ? row with { Name = text } : row with { Amount = decimal.Parse(text) }));
        Assert.Equal(
            [("A", null, "41 accounts", null), ("Y", 40m, "Yen", 41m)],
            answer.Changes.Select(change => (change.Before.Id, change.Before.Amount, change.After.Name, change.After.Amount)));
        Assert.Equal(41m, RowOf(source, "A").Amount);
    }

    [Fact] // ADR-0858, ADR-0861: a parent shown with its figures stands for the row held
    public void Rows_go_beside_a_parent_shown_and_it_is_deleted_with_the_rows_under_it()
    {
        var rows = Accounts();
        var source = SourceOf(Totalled(), rows);
        var cash = RowOf(source, "C");
        source.InsertRowsBefore([new("N", "A", "New", 1)], cash);
        Assert.Equal("ANCYDLIF", Ids(source));
        var branch = source.OwnRowsAt([new RowRange(2, 3)], source.RowSequenceVersion);
        Assert.Equal([rows[2], rows[4], rows[6]], branch);
        Assert.Same(rows[2], branch[0]);
        // A parent without the rows under it would leave no tree, and the row held beside the row shown is one row twice.
        Assert.Contains("ADR-0861", Assert.Throws<ArgumentException>(() => source.DeleteRows([cash])).Message, StringComparison.Ordinal);
        Assert.Contains("deleted twice", Assert.Throws<ArgumentException>(() => source.DeleteRows([cash, .. branch])).Message, StringComparison.Ordinal);
        Assert.Equal("ANCYDLIF", Ids(source));
        source.DeleteRows([RowOf(source, "C"), RowOf(source, "Y"), RowOf(source, "D")]);
        Assert.Equal("ANLIF", Ids(source));
        Assert.Equal(6, RowOf(source, "A").Amount);
    }

    private static (InMemoryGridSource<Account> Source, GridUndoStack History) Undoable(GridRowTree<Account>? tree = null)
    {
        var history = new GridUndoStack();
        var source = SourceOf(tree);
        source.History = history;
        return (source, history);
    }

    [Fact] // ADR-0790 section 5: a branch taken out comes back whole, each row under its parent and where it stood
    public async Task A_branch_taken_out_comes_back_whole()
    {
        var (source, history) = Undoable(Totalled());
        source.DeleteRows([RowOf(source, "C"), RowOf(source, "D"), RowOf(source, "Y")]);
        Assert.Equal(("ALIF", 5m), (Ids(source), RowOf(source, "A").Amount));
        Assert.Equal(GridStepOutcome.Done, await history.UndoAsync());
        Assert.Equal(("ACYDLIF", 45m), (Ids(source), RowOf(source, "A").Amount));
        // The rows held come back, never the ones ParentRow made of them.
        Assert.Null(source.Tree!.NodeOf(RowOf(source, "C"))!.Row.Amount);
        Assert.Equal(GridStepOutcome.Done, await history.RedoAsync());
        Assert.Equal("ALIF", Ids(source));
    }

    [Fact] // ADR-0790 section 6: a row that a live change has put another under since is not taken out from over it
    public async Task A_row_with_a_live_row_under_it_is_not_taken_out()
    {
        var (source, history) = Undoable();
        source.InsertRows([new("P", "I", "Pensions")]);
        source.Apply(Added(new Account("Q", "P", "Of the state", 3)));
        Assert.Equal(GridStepOutcome.Refused(RowOf(source, "Q")), await history.UndoAsync());
        Assert.Equal("ACYDLIFPQ", Ids(source));
        Assert.False(history.CanUndo);
    }

    [Fact] // ADR-0790 section 6: a row whose parent a live change has taken away since does not come back alone
    public async Task A_row_whose_parent_has_gone_does_not_come_back()
    {
        var (source, history) = Undoable();
        source.DeleteRows([RowOf(source, "F")]);
        source.Apply(Removed("I"));
        Assert.Equal(GridStepOutcome.Refused(), await history.UndoAsync());
        Assert.Equal("ACYDL", Ids(source));
    }

    [Fact] // ADR-0790 section 6: an edit that moved a row under another is undone, and is refused once its parent has gone
    public async Task An_edit_that_moved_a_row_is_undone()
    {
        var (source, history) = Undoable();
        var loans = RowOf(source, "L");
        source.ReplaceRow(loans, loans with { Under = "I" });
        Assert.Equal("ACYDILF", Ids(source));
        await history.UndoAsync();
        Assert.Equal("ACYDLIF", Ids(source));
        await history.RedoAsync();
        source.Apply(Removed("A", "C", "Y", "D"));
        Assert.Equal(GridStepOutcome.Refused(RowOf(source, "L")), await history.UndoAsync());
        Assert.Equal("ILF", Ids(source));
    }
}
