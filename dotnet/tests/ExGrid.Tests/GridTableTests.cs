using System.Text;
using ExGrid.Columns;
using ExGrid.Data;
using ExGrid.Rows;
using Xunit;

namespace ExGrid.Tests;

/// <summary>
/// The Export Table of a grid (ADR-1004 §1): what of its columns, Header Groups and Row Kinds a file takes, and a source's
/// whole result read for it, or refused by name. What a file then holds is the shared cases' (<c>tests/cases/export</c>). The
/// Script Core's are <c>packages/core/test/grid-table.test.ts</c>.
/// </summary>
public class GridTableTests
{
    private static readonly GridColumn<Trade>[] Columns =
    [
        GridColumn<Trade>.MarkColumn(),
        new("Book", ColumnType.Text, trade => trade.Book),
        new("Notional", ColumnType.Number, trade => trade.Amount, header: "Notional (EUR)", format: value => $"€{value}"),
        GridColumn<Trade>.ActionColumn("Open", [new GridAction("open", "Open")]),
    ];

    private static readonly Trade[] Trades = [new("Rates", 30), new("Credit"), new("Rates", 10)];

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static async Task<string[]> Csv(ExportTable<Trade> table, ExportCsvValues values = ExportCsvValues.Value)
    {
        var stream = new MemoryStream();
        await ExportCsv.WriteAsync(table, stream, new ExportCsvOptions { Values = values, ByteOrderMark = false }, Token);
        return Encoding.UTF8.GetString(stream.ToArray()).Split("\r\n")[..^1];
    }

    /// <summary>A server answered by hand: no delays, no clock.</summary>
    private sealed class Server
    {
        public List<(GridQuery Query, TaskCompletionSource<GridPage<Trade>> Answer)> Calls { get; } = [];

        public FetchingGridSource<Trade> Source { get; }

        public Server()
        {
            Source = GridSource.Fetch<Trade>((query, _) =>
            {
                Calls.Add((query, new TaskCompletionSource<GridPage<Trade>>()));
                return new ValueTask<GridPage<Trade>>(Calls[^1].Answer.Task);
            }, readAheadRows: 0);
            Source.FetchFailed += _ => { };
            Source.OnColumnsChanged([.. GridTableTests.Columns.Select(column => column.Info)]);
        }

        public void Answer(int call, IReadOnlyList<Trade> rows, int total) => Calls[call].Answer.SetResult(new GridPage<Trade>(rows, 0, total));
    }

    [Fact] // ADR-1004 §1: the columns in their order under the grid's headers, without the Mark Column and an Action Column
    public async Task A_grid_s_columns_are_the_file_s()
    {
        var table = GridTable.Of(Trades, Columns);
        Assert.Equal([("Book", "Book"), ("Notional", "Notional (EUR)")], table.Columns.Select(column => (column.Name, column.Header)));
        Assert.Equal(["Book,Notional (EUR)", "Rates,30", "Credit,", "Rates,10"], await Csv(table));
        Assert.Equal(["Book,Notional (EUR)", "Rates,€30", "Credit,", "Rates,€10"], await Csv(table, ExportCsvValues.Text));
        Assert.Equal(["Notional (EUR),Book", "30,Rates"], await Csv(GridTable.Of(Trades[..1], [.. Columns.Reverse()])));
    }

    [Fact] // ADR-1004 §1: Header Groups are lines above the headers, the highest first, each over those of its columns the file holds
    public void Header_groups_are_lines_above_the_headers()
    {
        var table = GridTable.Of(Trades, Columns,
            [new HeaderGroup("Trade", ["Book", "Notional", "Open"], tier: 2), new HeaderGroup("Figures", ["Notional"]), new HeaderGroup("Actions", ["Open"]), new HeaderGroup("", ["Book"])]);
        Assert.Equal([[new ExportHeader("Trade", 0, 2)], [new ExportHeader("Figures", 1, 1)]], table.HeaderTiers);
        Assert.Empty(GridTable.Of(Trades, Columns).HeaderTiers);
    }

    [Fact] // ADR-1004 §1: what the grid would refuse is refused, before a source is asked for a row
    public async Task What_the_grid_would_refuse_is_refused()
    {
        Assert.Contains("'Apart'", Assert.Throws<ArgumentException>(() => GridTable.Of(Trades, Columns, [new HeaderGroup("Apart", ["Mark", "Notional"])])).Message);
        Assert.Contains("'Gone'", Assert.Throws<ArgumentException>(() => GridTable.Of(Trades, Columns, [new HeaderGroup("Group", ["Gone"])])).Message);
        Assert.Contains("'Book'", Assert.Throws<ArgumentException>(() => GridTable.Of(Trades, [.. Columns, Columns[1]])).Message);

        var server = new Server();
        server.Answer(0, Trades[..1], 3);
        await Assert.ThrowsAsync<ArgumentException>(async () => await GridTable.ReadAsync(server.Source, [.. Columns, Columns[1]], cancellationToken: Token));
        Assert.Single(server.Calls);
    }

    [Fact] // ADR-1004 §1: a group's and a total's row stand out, a detail's does not
    public void A_group_s_and_a_total_s_row_stand_out()
    {
        var table = GridTable.Of(Trades, Columns, rowKind: trade => trade.Amount switch { null => RowKind.Total, 30 => RowKind.Group, _ => RowKind.Detail });
        Assert.Equal([true, true, false], Trades.Select(table.Emphasised!));
        Assert.Null(GridTable.Of(Trades, Columns).Emphasised);
    }

    [Fact] // ADR-1004 §1: a source in memory hands over its result, as sorted and filtered
    public async Task A_source_in_memory_hands_over_its_result()
    {
        var source = GridSource.From(Trades);
        source.OnColumnsChanged([.. Columns.Select(column => column.Info)]);
        source.OnSortChanged([new SortSpec("Notional", SortDirection.Ascending)]);
        source.OnFilterChanged(TradeColumns.FilterOn("Book", new FilterClause(FilterOperator.Equals, "Rates")));
        Assert.Equal(["Book,Notional (EUR)", "Rates,10", "Rates,30"], await Csv(await GridTable.ReadAsync(source, Columns, cancellationToken: Token)));
    }

    [Fact] // ADR-1004 §1: a fetching source is asked for every row in one request, and one past the last, never for the Window alone
    public async Task A_fetching_source_is_asked_for_every_row_at_once()
    {
        var server = new Server();
        server.Answer(0, Trades[..1], 3);
        var reading = GridTable.ReadAsync(server.Source, Columns, cancellationToken: Token);
        Assert.Equal(new RowRange(0, 4), server.Calls[1].Query.Range);
        server.Answer(1, Trades, 3);
        Assert.Equal(["Book,Notional (EUR)", "Rates,30", "Credit,", "Rates,10"], await Csv(await reading));
        Assert.Equal(2, server.Calls.Count);
    }

    [Fact] // ADR-1004 §1: a Window that holds the whole result is not asked for again
    public async Task A_window_that_holds_everything_is_not_asked_for_again()
    {
        var server = new Server();
        server.Answer(0, Trades, 3);
        Assert.Equal(3, (await GridTable.ReadAsync(server.Source, Columns, cancellationToken: Token)).Rows.Count);
        Assert.Single(server.Calls);
    }

    [Fact] // ADR-1004 §1: an answer in flight is waited for, so the Filter just set is the file's
    public async Task An_answer_in_flight_is_waited_for()
    {
        var server = new Server();
        server.Answer(0, Trades, 3);
        server.Source.OnFilterChanged(TradeColumns.FilterOn("Book", new FilterClause(FilterOperator.Equals, "Credit")));
        var reading = GridTable.ReadAsync(server.Source, Columns, cancellationToken: Token);
        Assert.False(reading.IsCompleted);
        server.Answer(1, Trades[1..2], 1);
        Assert.Equal(["Book,Notional (EUR)", "Credit,"], await Csv(await reading));
    }

    [Fact] // ADR-1004 §5: a result that grew or shrank under the read is refused, and so is a source whose last answer failed
    public async Task A_result_that_moved_under_the_read_is_refused()
    {
        async Task<ExportException> Answering(Trade[] rows, int total)
        {
            var server = new Server();
            server.Answer(0, Trades[..1], 3);
            var reading = GridTable.ReadAsync(server.Source, Columns, cancellationToken: Token);
            server.Answer(1, rows, total);
            return await Assert.ThrowsAsync<ExportException>(async () => await reading);
        }
        var grown = await Answering([.. Trades, Trades[0]], 6);
        Assert.Equal((ExportRefusal.Source, "The source answered more than the 3 rows its result had when it was asked."), (grown.Refusal, grown.Message));
        Assert.Equal("The source answered 2 of the 3 rows its result had when it was asked.", (await Answering(Trades[..2], 2)).Message);

        var failing = new Server();
        failing.Calls[0].Answer.SetException(new IOException("gone"));
        var failed = await Assert.ThrowsAsync<ExportException>(async () => await GridTable.ReadAsync(failing.Source, Columns, cancellationToken: Token));
        Assert.Equal((ExportRefusal.Source, "The source's last answer failed, so there is no result to write."), (failed.Refusal, failed.Message));
    }

    [Fact] // ADR-1004 §6: a read cancelled while it waits, or while the server answers, is given up
    public async Task A_read_is_cancelled()
    {
        var server = new Server();
        using var waiting = CancellationTokenSource.CreateLinkedTokenSource(Token);
        var first = GridTable.ReadAsync(server.Source, Columns, cancellationToken: waiting.Token);
        await waiting.CancelAsync();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(async () => await first);

        server.Answer(0, Trades[..1], 3);
        using var asking = CancellationTokenSource.CreateLinkedTokenSource(Token);
        var second = GridTable.ReadAsync(server.Source, Columns, cancellationToken: asking.Token);
        await asking.CancelAsync();
        server.Answer(1, Trades, 3);
        await Assert.ThrowsAnyAsync<OperationCanceledException>(async () => await second);
    }
}
