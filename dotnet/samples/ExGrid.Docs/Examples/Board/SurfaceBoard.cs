namespace ExGrid.Docs.Examples.Board;

using ExBoard;
using ExGrid.Data;

/// <summary>A <c>draw_board</c> call that draws a volatility surface for the currency pair selected in a grid beside it, and under them a
/// book's P&amp;L by two moves at once as a contour map.</summary>
public static class SurfaceBoard
{
    public const string Call = """
        {"board": {"version": 1, "title": "Options, 26 December",
          "inputs": {
            "pairs": {"columns": [{"name": "pair", "type": "text"}, {"name": "atm", "type": "decimal"}, {"name": "vega", "type": "decimal"}]},
            "vols": {"columns": [{"name": "pair", "type": "text"}, {"name": "tenor", "type": "text"}, {"name": "delta", "type": "text"}, {"name": "vol", "type": "decimal"}]},
            "moves": {"columns": [{"name": "equity", "type": "integer"}, {"name": "rates", "type": "integer"}, {"name": "pnl", "type": "decimal"}]}},
          "views": [
            {"id": "pairs", "title": "Currency pairs", "grid": {"data": "pairs",
              "columns": [{"column": "pair", "header": "Pair", "width": 90}, {"column": "atm", "header": "1Y ATM", "format": "0.00", "width": 100},
                {"column": "vega", "header": "Vega", "format": "#,##0", "width": 90}]}},
            {"id": "smile", "title": "Volatility by tenor and delta", "chart": {"version": 1,
              "surface": {"data": "vols", "x": "tenor", "y": "delta", "z": "vol", "xTitle": "Tenor", "yTitle": "Delta", "zTitle": "Volatility", "zFormat": "0.00"}}},
            {"id": "stress", "title": "P&L by a move in equities and in rates", "chart": {"version": 1,
              "surface": {"data": "moves", "x": "equity", "y": "rates", "z": "pnl", "xTitle": "Equities, %", "yTitle": "Rates, bp", "zTitle": "P&L", "zFormat": "#,##0", "centre": 0, "flat": true}}}],
          "layout": [{"views": ["pairs", "smile"], "widths": [2, 4], "height": 380}, {"views": ["stress"], "height": 340}],
          "links": [{"from": "pairs", "to": ["smile"], "on": ["pair"]}]},
         "data": {"pairs": "h-7e30", "vols": "h-7e31", "moves": "h-7e32"}}
        """;

    // What a pair's quotes are made from, in hundredths of a point: its level, its slope from puts to calls, its curve, and its rise along the tenors.
    private static readonly (string Pair, int Level, int Skew, int Curve, int Rise, int Vega)[] Quoted =
        [("EURUSD", 720, 6, 9, 9, 184_000), ("USDJPY", 960, -16, 11, -6, -92_000), ("GBPUSD", 810, -9, 10, 12, 61_000), ("AUDUSD", 1_040, -12, 12, 5, 47_000)];
    private static readonly string[] Tenors = ["1W", "1M", "3M", "6M", "1Y", "2Y"];
    private static readonly string[] Deltas = ["10P", "25P", "ATM", "25C", "10C"];

    // The tables behind the handles: a row a pair, a row a pair, tenor and delta, and a row a pair of moves.
    private static readonly Snapshot Pairs = BuildPairs();
    private static readonly Snapshot Vols = BuildVols();
    private static readonly Snapshot Moves = BuildMoves();

    private static decimal Vol(int level, int skew, int curve, int rise, int tenor, int delta) =>
        (level + (skew * (delta - 2) * (tenor + 2)) + (curve * (delta - 2) * (delta - 2) * 2) + (rise * tenor * 3)) / 100m;

    private static Snapshot BuildPairs()
    {
        var builder = new SnapshotColumnsBuilder();
        var (pair, atm, vega) = (builder.Text("pair"), builder.Decimal("atm"), builder.Decimal("vega"));
        foreach (var one in Quoted)
        {
            pair.Append(one.Pair);
            atm.Append(Vol(one.Level, one.Skew, one.Curve, one.Rise, 4, 2));
            vega.Append(one.Vega);
        }
        return builder.Build();
    }

    private static Snapshot BuildVols()
    {
        var builder = new SnapshotColumnsBuilder();
        var (pair, tenor, delta, vol) = (builder.Text("pair"), builder.Text("tenor"), builder.Text("delta"), builder.Decimal("vol"));
        foreach (var one in Quoted)
        {
            for (var i = 0; i < Tenors.Length * Deltas.Length; i++)
            {
                var (t, d) = (i / Deltas.Length, i % Deltas.Length);
                pair.Append(one.Pair);
                tenor.Append(Tenors[t]);
                delta.Append(Deltas[d]);
                vol.Append(Vol(one.Level, one.Skew, one.Curve, one.Rise, t, d));
            }
        }
        return builder.Build();
    }

    // Short options on equities and long a bond: it loses either way in equities, and as rates rise.
    private static Snapshot BuildMoves()
    {
        var builder = new SnapshotColumnsBuilder();
        var (equity, rates, pnl) = (builder.Integer("equity"), builder.Integer("rates"), builder.Decimal("pnl"));
        for (var e = -20; e <= 20; e += 5)
        {
            for (var r = -100; r <= 100; r += 25)
            {
                equity.Append(e);
                rates.Append(r);
                pnl.Append(60_000 + (2_000 * e) - (900 * e * e) - (1_800 * r) + (20 * e * r));
            }
        }
        return builder.Build();
    }

    /// <summary>What the tool answers the model: the Board said in words, the surface that waits for a pair and why, and where the other is
    /// lowest and highest; or one sentence naming the path and the reason.</summary>
    public static BoardSpecAnswer Answer(string call) => BoardSpec.Answer(call, handle => handle switch { "h-7e30" => Pairs, "h-7e31" => Vols, "h-7e32" => Moves, _ => null });
}
