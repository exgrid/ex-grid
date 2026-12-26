using System.Text.Json;
using ExGrid.Cells;
using ExGrid.Finding;
using ExGrid.Rows;
using ExGrid.Selection;
using ExGrid.Undo;
using Microsoft.Extensions.Time.Testing;
using Xunit;

namespace ExGrid.Tests.Cases;

/// <summary>
/// The bundled undo stack over a source (<c>tests/cases/source/undo.json</c> and <c>undo-rows.json</c>, kind <c>undo</c>; ADR-0790), run against
/// <see cref="GridUndoStack"/> and <see cref="InMemoryGridSource{TRow}"/>. A case makes a source that records in a stack,
/// and takes steps on the two in turn.
/// </summary>
public class UndoCaseTests
{
    private const string Area = "source";

    /// <summary>A row of a case: a new object for every version, told apart by identity.</summary>
    private sealed class Row(object?[] values)
    {
        public object?[] Values { get; } = values;

        public string Id => (string)Values[0]!;
    }

    public static TheoryData<string, string> Cases() => SharedCases.Of(Area, "undo");

    [Theory, MemberData(nameof(Cases))] // ADR-0790: an undo case holds on the C# core
    public async Task Undo(string file, string name)
    {
        var (document, entry) = SharedCases.Find(Area, file, name);
        var declared = document.GetProperty("columns").EnumerateArray().ToArray();
        var columns = declared
            .Select((column, index) => new ColumnInfo<Row>(
                column.GetProperty("name").GetString()!, QueryCaseTests.Member<ColumnType>(column.GetProperty("type")), row => row.Values[index]))
            .ToArray();
        var restorable = declared
            .Select((column, index) => new RestorableColumn<Row>(column.GetProperty("name").GetString()!, row => row.Values[index], column.TryGetProperty("editable", out _)))
            .ToArray();
        var rows = entry.GetProperty("rows").EnumerateArray().Select(RowOf).ToArray();
        var clock = new FakeTimeProvider();
        var start = clock.GetUtcNow();
        var history = new GridUndoStack(entry.TryGetProperty("limit", out var limit) ? limit.GetInt32() : null);
        var source = entry.TryGetProperty("rowKey", out _) ? GridSource.From<Row>(rows, row => row.Id, clock) : GridSource.From<Row>(rows);
        source.History = history;
        if (entry.TryGetProperty("restoreRow", out _))
            source.RestoreRow = RestoreRow;
        if (entry.TryGetProperty("trackUnsaved", out _))
            source.TrackUnsaved(entry.TryGetProperty("rebase", out _) ? Rebase : null);
        var told = new List<(string, string, bool, bool)>();
        source.RowsRestored += restored =>
        {
            foreach (var (before, after) in restored.Rows)
                told.Add((Name(restored.Direction), (after ?? before)!.Id, history.CanUndo, history.CanRedo));
        };
        var log = new List<string>();
        var heard = 0;
        source.StateChanged += () => heard++;
        CellChangeOf<Row>? changedAt = null;
        GridRestored<Row>? lastRestored = null;
        Row[]? lastWindow = null;
        // The version last handed over or put back under each Id, which a batch still gathered has not shown yet.
        var handed = rows.ToDictionary(row => row.Id);

        foreach (var step in entry.GetProperty("steps").EnumerateArray())
        {
            if (step.TryGetProperty("throws", out var refusal))
            {
                SharedCases.Refused(() => Take(step).GetAwaiter().GetResult(), refusal.GetString()!,
                    step.TryGetProperty("saying", out var saying) ? saying.GetString() : null);
                continue;
            }
            await Take(step);
        }

        Row Hand(JsonElement values)
        {
            var row = RowOf(values);
            handed[row.Id] = row;
            return row;
        }

        void Answers(Task<GridStepOutcome> asked, JsonElement expected)
        {
            Assert.True(asked.IsCompleted, "A step whose every part answers at once answers at once.");
            var outcome = asked.GetAwaiter().GetResult();
            foreach (var row in source.Window)
                handed[row.Id] = row;
            if (expected.ValueKind == JsonValueKind.String)
            {
                Assert.Equal(QueryCaseTests.Member<GridStepResult>(expected), outcome.Result);
                return;
            }
            var refused = expected.GetProperty("refused");
            Assert.Equal(GridStepResult.Refused, outcome.Result);
            Assert.Equal(refused.TryGetProperty("message", out var message) ? message.GetString() : null, outcome.Message);
            Assert.Equal(refused.TryGetProperty("key", out var key) ? key.GetString() : null, (outcome.Row as Row)?.Id);
            if (refused.TryGetProperty("column", out var column))
                Assert.Equal(column.GetString(), outcome.Column);
        }

        void Check(JsonElement expected)
        {
            if (expected.TryGetProperty("values", out var values))
            {
                Assert.Equal(values.EnumerateArray().Select(row => row.EnumerateArray().Select(QueryCaseTests.Value).ToArray()),
                    source.Window.Select(row => row.Values));
            }
            if (expected.TryGetProperty("same", out _))
                Assert.True(source.Window.SequenceEqual(rows, ReferenceEqualityComparer.Instance), "the rows the case began with");
            if (expected.TryGetProperty("rowsKept", out _))
                Assert.True(source.Window.SequenceEqual(lastWindow!, ReferenceEqualityComparer.Instance), "the rows of the last expect");
            if (expected.TryGetProperty("keys", out var keys))
                Assert.Equal(keys.EnumerateArray().Select(key => key.GetString()), source.Window.Select(row => row.Id));
            if (expected.TryGetProperty("version", out var version))
                Assert.Equal(version.GetInt32(), source.RowSequenceVersion);
            if (expected.TryGetProperty("canUndo", out var canUndo))
                Assert.Equal(canUndo.GetBoolean(), history.CanUndo);
            if (expected.TryGetProperty("canRedo", out var canRedo))
                Assert.Equal(canRedo.GetBoolean(), history.CanRedo);
            if (expected.TryGetProperty("log", out var logged))
                Assert.Equal(logged.EnumerateArray().Select(line => line.GetString()), log);
            if (expected.TryGetProperty("told", out var tellings))
            {
                Assert.Equal(tellings.EnumerateArray().Select(one => (one[0].GetString()!, one[1].GetString()!, one[2].GetBoolean(), one[3].GetBoolean())), told);
            }
            if (expected.TryGetProperty("restoredKept", out _))
            {
                Assert.NotNull(lastRestored);
                Assert.Same(lastRestored, source.Restored);
            }
            if (expected.TryGetProperty("restored", out var restored))
            {
                if (restored.ValueKind == JsonValueKind.Null)
                {
                    Assert.Null(source.Restored);
                }
                else
                {
                    var (shown, cells) = (source.Restored!, restored.GetProperty("cells"));
                    Assert.Equal(restored.GetProperty("direction").GetString(), Name(shown.Direction));
                    var found = RestoredCellFinder.Find(shown.Rows, restorable, source.Window, source.WindowStart);
                    Assert.Equal(
                        cells.EnumerateArray().Select(c => (Start: c[0].GetInt32(), Count: c[2].GetInt32(),
                            Columns: string.Join(",", columns.Skip(c[1].GetInt32()).Take(c[3].GetInt32()).Select(column => column.Name)))),
                        found.Runs.Select(run => (run.Start, run.Count, string.Join(",", run.Columns!))));
                    Assert.Equal(restored.GetProperty("hidden").GetBoolean(), found.Hidden);
                    Assert.Equal(restored.TryGetProperty("wentFrom", out var from) ? from.GetInt32() : null, shown.WentFrom);
                }
            }
            if (expected.TryGetProperty("changedAt", out var times))
            {
                foreach (var byId in times.EnumerateObject())
                {
                    foreach (var byColumn in byId.Value.EnumerateObject())
                    {
                        var at = changedAt!(handed[byId.Name], new GridColumn<Row>(byColumn.Name, ColumnType.Text, _ => null));
                        Assert.Equal(byColumn.Value.ValueKind == JsonValueKind.Null ? null : byColumn.Value.GetDouble(), (at - start)?.TotalMilliseconds);
                    }
                }
            }
            if (expected.TryGetProperty("marked", out var marked))
                Assert.Equal(marked.EnumerateArray().Select(id => id.GetString()), source.Window.Where(source.Marks.IsMarked).Select(row => row.Id));
            if (expected.TryGetProperty("unsaved", out var unsaved))
            {
                IEnumerable<string?> Ids(string of) => unsaved.GetProperty(of).EnumerateArray().Select(id => id.GetString());
                var now = source.Unsaved!.Current;
                Assert.Equal(Ids("added"), now.Added.Select(row => row.Id));
                Assert.Equal(Ids("changed"), now.Changed.Select(row => row.After.Id));
                Assert.Equal(Ids("deleted"), now.Deleted.Select(row => row.Id));
            }
            if (expected.TryGetProperty("heard", out var times2))
                Assert.Equal(times2.GetInt32(), heard);
            lastRestored = source.Restored;
            lastWindow = [.. source.Window];
            heard = 0;
        }

        async Task Take(JsonElement step)
        {
            GridChangeBy? by = step.TryGetProperty("by", out var whose) ? QueryCaseTests.Member<GridChangeBy>(whose) : null;
            if (step.TryGetProperty("expect", out var expected))
            {
                Check(expected);
            }
            else if (step.TryGetProperty("setColumns", out _))
            {
                source.OnColumnsChanged(columns);
            }
            else if (step.TryGetProperty("setSorts", out var sorts))
            {
                source.OnSortChanged([.. sorts.EnumerateArray()
                    .Select(sort => new SortSpec(sort.GetProperty("column").GetString()!, QueryCaseTests.Member<SortDirection>(sort.GetProperty("direction"))))]);
            }
            else if (step.TryGetProperty("setFilter", out var filter))
            {
                source.OnFilterChanged(filter.ValueKind == JsonValueKind.Null ? null : QueryCaseTests.FilterOf(filter));
            }
            else if (step.TryGetProperty("replaceRow", out var target))
            {
                source.ReplaceRow(handed[target.GetString()!], Hand(step.GetProperty("with")));
            }
            else if (step.TryGetProperty("replaceRows", out var replaced))
            {
                var before = replaced.EnumerateArray().Select(values => handed[values[0].GetString()!]).ToArray();
                source.ReplaceRows([.. replaced.EnumerateArray().Select((values, at) => new GridReplacedRow<Row>(before[at], Hand(values)))]);
            }
            else if (step.TryGetProperty("insertRows", out var inserted))
            {
                Row[] added = inserted.ValueKind == JsonValueKind.String ? [handed[inserted.GetString()!]] : [.. inserted.EnumerateArray().Select(Hand)];
                if (step.TryGetProperty("before", out var below))
                    source.InsertRowsBefore(added, handed[below.GetString()!]);
                else if (step.TryGetProperty("after", out var above))
                    source.InsertRowsAfter(added, handed[above.GetString()!]);
                else
                    source.InsertRows(added);
            }
            else if (step.TryGetProperty("deleteRows", out var deleted))
            {
                source.DeleteRows([.. deleted.EnumerateArray().Select(id => handed[id.GetString()!])]);
            }
            else if (step.TryGetProperty("saved", out _))
            {
                source.Unsaved!.Saved(source.Unsaved.Current);
            }
            else if (step.TryGetProperty("discard", out _))
            {
                source.Unsaved!.Discard();
            }
            else if (step.TryGetProperty("asOneStep", out var inside))
            {
                await history.AsOneStepAsync(async () =>
                {
                    foreach (var each in inside.EnumerateArray())
                        await Take(each);
                });
            }
            else if (step.TryGetProperty("record", out var recorded))
            {
                var what = recorded.GetString()!;
                history.Record(
                    () =>
                    {
                        if (step.TryGetProperty("fails", out _))
                            throw new InvalidOperationException($"{what} cannot be undone now.");
                        if (step.TryGetProperty("refuses", out _))
                            return Task.FromResult(GridStepOutcome.Refused(message: $"{what} is locked."));
                        log.Add($"undo {what}");
                        return Task.FromResult(GridStepOutcome.Done);
                    },
                    () =>
                    {
                        log.Add($"redo {what}");
                        return Task.FromResult(GridStepOutcome.Done);
                    });
            }
            else if (step.TryGetProperty("undo", out var undone))
            {
                Answers(history.UndoAsync(), undone);
            }
            else if (step.TryGetProperty("redo", out var redone))
            {
                Answers(history.RedoAsync(), redone);
            }
            else if (step.TryGetProperty("clear", out _))
            {
                history.Clear();
            }
            else if (step.TryGetProperty("apply", out var batch))
            {
                IReadOnlyList<Row> Rows(string of) => batch.TryGetProperty(of, out var written) ? [.. written.EnumerateArray().Select(Hand)] : [];
                var made = new GridChangeBatch<Row>(Rows("added"), Rows("changed"),
                    batch.TryGetProperty("removedKeys", out var removed) ? [.. removed.EnumerateArray().Select(key => (object)key.GetString()!)] : []);
                if (by is { } theirs)
                    source.Apply(made, theirs);
                else
                    source.Apply(made);
            }
            else if (step.TryGetProperty("replaceAll", out var list))
            {
                var kept = step.TryGetProperty("keeping", out var keeping) ? keeping.EnumerateArray().Select(id => id.GetString()!).ToList() : [];
                // Written empty, the list is the rows kept alone.
                Row[] all = list.GetArrayLength() == 0
                    ? [.. kept.Select(id => handed[id])]
                    : [.. list.EnumerateArray().Select(values => kept.Contains(values[0].GetString()!) ? handed[values[0].GetString()!] : Hand(values))];
                if (by is { } theirs)
                    source.ReplaceAll(all, theirs);
                else
                    source.ReplaceAll(all);
            }
            else if (step.TryGetProperty("publishGathered", out _))
            {
                source.PublishGathered();
            }
            else if (step.TryGetProperty("advance", out var advance))
            {
                clock.Advance(TimeSpan.FromMilliseconds(advance.GetDouble()));
            }
            else if (step.TryGetProperty("cellChangedAt", out _))
            {
                changedAt = source.CellChangedAt;
            }
            else if (step.TryGetProperty("mark", out var mark))
            {
                await source.Marks.OnMarkIntentAsync(new RowMarkIntent<Row>.OneRow(handed[mark.GetString()!], true));
            }
            else
            {
                throw new InvalidOperationException($"A step of \"{name}\" takes nothing: {step}.");
            }
        }
    }

    private static Row RowOf(JsonElement values) => new([.. values.EnumerateArray().Select(QueryCaseTests.Value)]);

    private static string Name(GridStepDirection direction) => direction == GridStepDirection.Undo ? "undo" : "redo";

    /// <summary>A row put back cell by cell, as a Consumer writes it.</summary>
    private static Row? RestoreRow(Row now, Row from, Row to)
    {
        var values = now.Values.ToArray();
        for (var at = 0; at < values.Length; at++)
        {
            if (Equals(from.Values[at], to.Values[at]))
                continue;
            if (!Equals(now.Values[at], from.Values[at]))
                return null;
            values[at] = to.Values[at];
        }
        return new Row(values);
    }

    /// <summary>The user's own cells on top of the server's newest, as a Consumer writes it.</summary>
    private static Row Rebase(Row mine, Row start, Row theirs)
        => new([.. theirs.Values.Select((value, at) => Equals(mine.Values[at], start.Values[at]) ? value : mine.Values[at])]);
}
