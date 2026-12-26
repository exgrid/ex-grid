namespace ExGrid.Docs.Examples.Board;

using ExBoard;
using ExGrid.Data;

/// <summary>A <c>draw_board</c> call that draws on its chart, and lets the user: a stop the user named, how far the fund came, and where it turned.</summary>
public static class DrawnBoard
{
    public const string Call = """
        {"board": {"version": 1, "title": "Fund, 24 December",
          "inputs": {"nav": {"columns": [{"name": "day", "type": "date"}, {"name": "nav", "type": "double"}]}},
          "views": [{"id": "nav", "title": "Net asset value", "chart": {"version": 1,
            "axis": {"values": "dates"},
            "series": [{"id": "nav", "name": "NAV", "kind": "level", "data": "nav", "x": "day", "y": "nav", "fromZero": false, "format": "0.00"}],
            "sketches": [
              {"kind": "level", "from": {"value": 98.5}, "text": "Stop", "tone": "negative"},
              {"kind": "measure", "from": {"at": "2026-10-12", "series": "nav"}, "to": {"at": "2026-11-19", "series": "nav"}},
              {"kind": "note", "from": {"at": "2026-11-20", "series": "nav"}, "text": "Rates decision"}]}}],
          "layout": [{"views": ["nav"], "height": 380}]},
         "data": {"nav": "h-7e40"}}
        """;

    // The table behind the handle: the fund's value on each of sixty weekdays, up until the note's day and down after it.
    private static readonly Snapshot Nav = BuildNav();

    private static Snapshot BuildNav()
    {
        var builder = new SnapshotColumnsBuilder();
        var (day, nav) = (builder.Date("day"), builder.Double("nav"));
        var value = 100_000;
        var date = new DateOnly(2026, 10, 1);
        for (var i = 0; i < 60; date = date.AddDays(1))
        {
            if (date.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday)
                continue;
            day.Append(date);
            nav.Append(value / 1_000d);
            value += (i < 35 ? 150 : -95) + (i * i * 37 % 401) - 200;
            i++;
        }
        return builder.Build();
    }

    /// <summary>What the tool answers the model, given what the user has drawn since on the Board of the same call: its figures end with all that is drawn, and before
    /// them it says how much of that is the user's; or one sentence naming the path and the reason.</summary>
    public static BoardSpecAnswer Answer(string call, BoardDiff? drawn = null) =>
        BoardSpec.Answer(call, handle => handle == "h-7e40" ? Nav : null, new BoardAnswerOptions { Diff = drawn });
}
