using ExChart.Engine;
using ExChart.Showcases;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>
/// What a pricing capability would hand back as two Data Handles: an American put's lattice, a row a node,
/// and its branches, a row an edge. The Chart Spec names these tables and their columns, never a number.
/// </summary>
public static class LatticeTables
{
    /// <summary>The option the tables price: an American put, at the money, on eight steps.</summary>
    public static readonly OptionTerms Terms = new(Spot: 100, Strike: 100, Rate: 0.05, Volatility: 0.3, Maturity: 1, Put: true, American: true);

    /// <summary>The lattice's steps.</summary>
    public const int Steps = 8;

    /// <summary>The node table: node, step, spot, value, the risk-neutral chance of reaching it, and whether it is exercised early.</summary>
    public static readonly IChartData Nodes = MakeNodes();

    /// <summary>The branch table: each node to the two it moves to.</summary>
    public static readonly IChartData Branches = MakeBranches();

    /// <summary>The host's lookup from a Data Handle to its table; null for a handle it does not know.</summary>
    public static IChartData? Lookup(string handle) => handle switch
    {
        "lattice" => Nodes,
        "branches" => Branches,
        "fx-vols" => Vols,
        "fx-vols-yesterday" => VolsBefore,
        "limit" => Limit,
        "desks" => DeskPnl.Table,
        "outlook" => Outlook.Table,
        "targets" => Targets,
        "news" => News,
        "fills" => Fills,
        "notional" => Notional,
        "countries" => Countries,
        "deposits" => StackedBalances.Table,
        "regions" => Regions,
        "days" => PnlSpread.Table,
        "fails" => SettlementFails.Table,
        "exposures" => SettlementFails.ExposureTable,
        "earned" => DeskHeat.Table,
        "desk-days" => DeskSpread.Table,
        "desk-half-year" => DeskShapes.Table,
        "option-book" => OptionBook.Table,
        "holdings" => BookTree.Table,
        "deals" => MoneyFlows.DealTable,
        "loans" => BranchLending.Table,
        "quotes" => QuotePipeline.Table,
        "staff" => TradingFloor.Table,
        "counterparties" => SwapMarket.Table,
        "swaps" => SwapMarket.SwapTable,
        "open-interest" => OpenInterest.Table,
        "desk-risk" => DeskRisk.Table,
        "desk-exposure" => DeskTargets.Exposures,
        "desk-limits" => DeskTargets.Limits,
        "fund-ratings" => FundRatings.Table,
        "bond-book" => CountryExposures.Table,
        "borders" => CountryExposures.Borders,
        "system-move" => SystemMove.Table,
        "regional-pnl" => RegionalPnl.Table,
        "index" => Prices,
        "orders" => OrderBook.Table,
        "exposure-by-counterparty" => FarValues.Table,
        "fees-by-month" => FeesByMonth.Table,
        "forty-years" => FortyYears.Table,
        _ => null,
    };

    /// <summary>A third table: an FX volatility grid, a row a tenor and delta.</summary>
    public static readonly IChartData Vols = VolSurface.Table();
    public static readonly IChartData VolsBefore = VolSurface.TableBefore();

    /// <summary>A fourth table: a credit limit's use at each month's end, held as a share of it.</summary>
    public static readonly IChartData Limit = global::ExChart.Engine.ChartData.Of(
        ("month", LimitUse.Months.Select(m => m.Date).ToArray()),
        ("used", LimitUse.Months.Select(m => m.Exposure / m.Limit).ToArray()));

    /// <summary>A fifth table: what each year is to bring, a row a year.</summary>
    public static readonly IChartData Targets = global::ExChart.Engine.ChartData.Of(
        ("year", new object?[] { 2025, 2026, 2027 }),
        ("target", new object?[] { 14_000_000m, 16_000_000m, 18_500_000m }));

    /// <summary>A sixth table: what the desk's journal says happened, a row an entry, with the kind it was filed under.</summary>
    public static readonly IChartData News = global::ExChart.Engine.ChartData.Of(
        ("date", new object?[] { new DateOnly(2026, 2, 5), new DateOnly(2026, 3, 19), new DateOnly(2026, 4, 2), new DateOnly(2026, 6, 11), new DateOnly(2026, 6, 24), new DateOnly(2026, 9, 17) }),
        ("kind", new object?[] { "Rates", "Desk", "Rates", "Rates", "Desk", "Rates" }),
        ("headline", new object?[] { "Rate held", "Two traders left", "Auction failed", "Rate cut", "Limit raised", "Rate cut" }),
        ("detail", new object?[]
        {
            "The central bank held at 3.25% against a cut most expected.", null, "The ten-year auction drew bids for 0.9 times its size.", "By 25 basis points, to 3.00%.",
            "From $4M to $5M of VaR, agreed by the risk committee.", "By 25 basis points, to 2.75%.",
        }));

    /// <summary>A seventh table: a morning's fills on 11 June 2026, a row a fill, each with its time and the profit once it was in.</summary>
    public static readonly IChartData Fills = MakeFills();

    /// <summary>An eighth table: what is outstanding, a row a currency and product, in USD billions.</summary>
    public static readonly IChartData Notional = global::ExChart.Engine.ChartData.Of(
        ("currency", new object?[] { "USD", "USD", "USD", "EUR", "EUR", "EUR", "GBP", "GBP", "GBP", "JPY", "JPY", "JPY" }),
        ("product", new object?[] { "Swaps", "Options", "Futures", "Swaps", "Options", "Futures", "Swaps", "Options", "Futures", "Swaps", "Options", "Futures" }),
        ("amount", new object?[] { 820m, 410m, 260m, 640m, 280m, 190m, 310m, 110m, 95m, 280m, 80m, 40m }));

    /// <summary>A ninth table: profit by country, the largest first, as a query that ranks them answers. Two regions have an Other.</summary>
    public static readonly IChartData Countries = global::ExChart.Engine.ChartData.Of(
        ("region", new object?[] { "Europe", "Americas", "Asia", "Europe", "Asia", "Americas", "Europe", "Asia", "Americas", "Europe" }),
        ("country", new object?[] { "Germany", "United States", "Japan", "France", "Singapore", "Canada", "Other", "Other", "Brazil", "Italy" }),
        ("pnl", new object?[] { 8_400_000m, 7_900_000m, 5_200_000m, 4_100_000m, 2_600_000m, 1_800_000m, 1_200_000m, 700_000m, -600_000m, -1_500_000m }));

    /// <summary>An eleventh table: the exposure by region today, a row a region.</summary>
    public static readonly IChartData Regions = global::ExChart.Engine.ChartData.Of(
        ("region", new object?[] { "United States", "Japan", "Europe", "Rest of Asia", "Latin America", "Africa" }),
        ("exposure", new object?[] { 204m, 171m, 92m, 44m, 9m, 6m }));

    private static IChartData MakeFills()
    {
        var open = new DateTime(2026, 6, 11, 9, 0, 0);
        return global::ExChart.Engine.ChartData.Of(
            ("time", Enumerable.Range(0, 70).Select(i => (object?)open.AddSeconds(150 * i + 37 * (i % 4))).ToArray()),
            ("profit", Enumerable.Range(0, 70).Select(i => (object?)Math.Round(900m * i + (decimal)(21_000 * Math.Sin(i / 9.0) + 5_000 * Math.Sin(i * 1.7)) - (i >= 44 ? 26_000 : 0))).ToArray()));
    }

    private static IChartData MakeNodes()
    {
        var (_, nodes) = BinomialLattice.Price(Terms, Steps);
        var dt = Terms.Maturity / Steps;
        var u = Math.Exp(Terms.Volatility * Math.Sqrt(dt));
        var p = (Math.Exp(Terms.Rate * dt) - 1 / u) / (u - 1 / u);
        double Reach(LatticeNode n) => Choose(n.Step, n.Up) * Math.Pow(p, n.Up) * Math.Pow(1 - p, n.Step - n.Up);
        return global::ExChart.Engine.ChartData.Of(
            ("node", nodes.Select(n => n.Key).ToArray()),
            ("step", nodes.Select(n => n.Step).ToArray()),
            ("spot", nodes.Select(n => Math.Round(n.Spot, 2)).ToArray()),
            ("value", nodes.Select(n => Math.Round(n.Value, 2)).ToArray()),
            ("reach", nodes.Select(Reach).ToArray()),
            ("exercised", nodes.Select(n => n.Early ? "early" : "no").ToArray()));
    }

    private static IChartData MakeBranches()
    {
        var from = new List<string>();
        var to = new List<string>();
        for (var i = 0; i < Steps; i++)
            for (var j = 0; j <= i; j++)
            {
                from.Add($"{i}:{j}"); to.Add($"{i + 1}:{j}");
                from.Add($"{i}:{j}"); to.Add($"{i + 1}:{j + 1}");
            }
        return global::ExChart.Engine.ChartData.Of(("from", from.ToArray()), ("to", to.ToArray()));
    }

    private static double Choose(int n, int k)
    {
        double c = 1;
        for (var i = 1; i <= k; i++) c = c * (n - k + i) / i;
        return c;
    }

    /// <summary>The spec an AI would write for the lattice: colour by value, size by reach, the branches as edges.</summary>
    public const string LatticeSpec = """
        {
          "version": 1,
          "title": "American put on an 8-step lattice",
          "axis": { "values": "numbers", "title": "Step" },
          "series": [
            {
              "id": "nodes", "name": "Nodes", "kind": "observation",
              "data": "lattice", "x": "step", "y": "spot", "key": "node", "label": "node",
              "colour": { "column": "value", "scale": "sequential", "title": "Value" },
              "size": { "column": "reach", "title": "Chance of reaching" },
              "tooltip": ["exercised"],
              "edges": { "data": "branches", "from": "from", "to": "to" }
            }
          ],
          "notes": ["Cox–Ross–Rubinstein: S 100, K 100, r 5%, σ 30%, T 1 year."]
        }
        """;

    /// <summary>The spec of a 3D surface: the grid's x, y and z columns, its colours diverging from a centre.</summary>
    public const string SurfaceSpec = """
        {
          "version": 1,
          "title": "EURUSD volatility",
          "surface": {
            "data": "fx-vols", "x": "delta", "y": "tenor", "z": "vol",
            "xTitle": "Delta", "yTitle": "Tenor", "zTitle": "Volatility (%)",
            "centre": 10.5
          },
          "notes": ["Mid quotes; 25C at 5Y has none."]
        }
        """;

    /// <summary>The same surface read flat: lines at the values asked for, over bands of colour (ADR-0948).</summary>
    public const string ContourSpec = """
        {
          "version": 1,
          "title": "EURUSD volatility",
          "surface": {
            "data": "fx-vols", "x": "delta", "y": "tenor", "z": "vol",
            "xTitle": "Delta", "yTitle": "Tenor", "zTitle": "Volatility (%)",
            "flat": true, "contours": [10, 11, 12]
          },
          "notes": ["Mid quotes; 25C at 5Y has none."]
        }
        """;

    /// <summary>The surface against the day before's, another table with rows at the same tenors and deltas, and a limit on it (ADR-0968).</summary>
    public const string ComparedSpec = """
        {
          "version": 1,
          "title": "EURUSD volatility, today and yesterday",
          "surface": {
            "data": "fx-vols", "x": "delta", "y": "tenor", "z": "vol",
            "xTitle": "Delta", "yTitle": "Tenor", "zTitle": "Volatility", "zFormat": "0.00\"%\"",
            "compared": { "data": "fx-vols-yesterday", "column": "vol", "title": "Yesterday" },
            "levels": [{ "value": 12, "name": "Limit", "tone": "negative" }],
            "slices": { "axis": "y", "values": ["1W", "1Y"] }
          }
        }
        """;

    /// <summary>The spec of a limit's use: a share, written in percent by its format, over months written by the axis'.</summary>
    public const string LimitSpec = """
        {
          "version": 1,
          "title": "Limit used",
          "axis": { "values": "dates", "title": "Month end", "format": "mmm yyyy" },
          "series": [
            { "id": "used", "name": "Limit used", "kind": "level", "data": "limit", "x": "month", "y": "used",
              "format": "0.0%" }
          ]
        }
        """;

    /// <summary>The spec of a long table split by desk: a line a desk, and each desk's plan dashed in its own colour.</summary>
    public const string DesksSpec = """
        {
          "version": 1,
          "title": "P&L to date by desk, against plan",
          "axis": { "values": "dates", "title": "Month end", "format": "mmm yyyy" },
          "series": [
            { "id": "pnl", "name": "P&L", "kind": "level", "data": "desks", "x": "month", "y": "pnl",
              "split": "desk", "format": "$#,##0,\"K\"" },
            { "id": "plan", "name": "Plan", "kind": "level", "data": "desks", "x": "month", "y": "plan",
              "split": "desk", "format": "$#,##0,\"K\"" }
          ]
        }
        """;

    /// <summary>What a balance is made of over time: an area a segment, each named at its end, and the total over them.</summary>
    public const string AreasSpec = """
        {
          "version": 1,
          "title": "Deposits by segment, USD bn",
          "axis": { "values": "dates", "title": "Month end", "format": "mmm yyyy" },
          "series": [
            { "id": "deposits", "name": "Deposits", "kind": "level", "data": "deposits", "x": "month", "y": "balance",
              "split": "segment", "stack": "Deposits", "format": "0.0",
              "pointLabels": { "at": ["last"], "text": ["series"] } }
          ],
          "stackLabels": { "at": ["last"] }
        }
        """;

    /// <summary>How the mix moved, whatever the size: the same deposits, each segment's share of the month's total.</summary>
    public const string SharesSpec = """
        {
          "version": 1,
          "title": "Deposits by segment, share of the total",
          "axis": { "values": "dates", "title": "Month end", "format": "mmm yyyy" },
          "series": [
            { "id": "deposits", "name": "Deposits", "kind": "level", "data": "deposits", "x": "month", "y": "balance",
              "split": "segment", "stack": "Deposits", "share": true,
              "pointLabels": { "at": ["last"], "text": ["series", "value"] } }
          ]
        }
        """;

    /// <summary>What the exposure is made of today: a row a slice, so the spec names no x and there is one circle.</summary>
    public const string PieSpec = """
        {
          "version": 1,
          "title": "Exposure by region today, USD m",
          "round": "pie",
          "axis": { "values": "labels" },
          "series": [
            { "id": "exposure", "name": "Exposure", "kind": "amount", "data": "regions", "y": "exposure",
              "split": "region", "stack": "Exposure", "share": true, "format": "#,##0",
              "pointLabels": { "at": ["all"], "text": ["series", "value"] } }
          ],
          "stackLabels": { "at": ["all"] }
        }
        """;

    /// <summary>What each currency's notional is made of: a circle a value of x, the total in its hole.</summary>
    public const string DonutsSpec = """
        {
          "version": 1,
          "title": "Notional by product in each currency, USD bn",
          "round": "donut",
          "axis": { "values": "labels", "title": "Currency" },
          "series": [
            { "id": "notional", "name": "Notional", "kind": "amount", "data": "notional", "x": "currency", "y": "amount",
              "split": "product", "stack": "Notional", "share": true, "format": "#,##0", "pointLabels": { "at": ["all"] } }
          ],
          "stackLabels": { "at": ["all"] }
        }
        """;

    /// <summary>Which causes make up most of the failed settlements: the names in the order of their fails, and the share of them all that is reached.</summary>
    public const string ParetoSpec = """
        {
          "version": 1,
          "title": "Failed settlements of the quarter by cause",
          "axis": { "values": "labels", "title": "Cause", "order": { "most": 8 } },
          "series": [
            { "id": "fails", "name": "Fails", "kind": "amount", "data": "fails", "x": "cause", "y": "fails",
              "cumulative": "Cumulative share" }
          ],
          "referenceLines": [ { "name": "Vital few", "at": 0.8, "axis": "right" } ]
        }
        """;

    /// <summary>The largest exposures by product, from a table with no row where a counterparty has no such trade, which the spec says is a zero.</summary>
    public const string NoRowSpec = """
        {
          "version": 1,
          "title": "Largest exposures by product, USD millions",
          "axis": { "values": "labels", "down": true, "order": { "most": 8 } },
          "series": [
            { "id": "exposure", "name": "Exposure", "kind": "amount", "data": "exposures", "x": "counterparty", "y": "usdm",
              "split": "product", "stack": "Exposure", "noRow": "zero", "format": "#,##0.0" }
          ],
          "stackLabels": { "at": ["all"] }
        }
        """;

    /// <summary>How each desk's days are spread: the spec asks for bins and names no y, for the amount is how many rows each bin holds.</summary>
    public const string BinsSpec = """
        {
          "version": 1,
          "title": "Days of the year by P&L",
          "axis": { "values": "numbers", "title": "Daily P&L", "format": "$#,##0,\"K\"", "bins": { "count": 20 } },
          "series": [
            { "id": "days", "name": "Days", "kind": "amount", "data": "days", "x": "pnl",
              "split": "desk" }
          ]
        }
        """;

    /// <summary>A line a desk, each named and valued at its end, so the chart is read without its legend.</summary>
    public const string LabelsSpec = """
        {
          "version": 1,
          "title": "P&L to date by desk",
          "axis": { "values": "dates", "title": "Month end", "format": "mmm yyyy" },
          "series": [
            { "id": "pnl", "name": "P&L", "kind": "level", "data": "desks", "x": "month", "y": "pnl",
              "split": "desk", "format": "$#,##0,\"K\"",
              "pointLabels": { "at": ["last"], "text": ["series", "value"] } }
          ]
        }
        """;

    /// <summary>A stack a currency from one long table: each product's part says its value where it has room, and each stack what it comes to.</summary>
    public const string StackSpec = """
        {
          "version": 1,
          "title": "Notional by currency, USD bn",
          "axis": { "values": "labels", "title": "Currency", "down": true },
          "series": [
            { "id": "notional", "name": "Notional", "kind": "amount", "data": "notional", "x": "currency", "y": "amount",
              "split": "product", "stack": "Notional", "format": "#,##0", "pointLabels": { "at": ["all"] } }
          ],
          "stackLabels": { "at": ["all"] }
        }
        """;

    /// <summary>Profit by country, each region's countries together though the table ranks them all; one of the two Others is named whole.</summary>
    public const string RegionsSpec = """
        {
          "version": 1,
          "title": "P&L by region and country",
          "axis": { "values": "labels", "title": "Region / Country", "groups": ["region"] },
          "series": [
            { "id": "pnl", "name": "P&L", "kind": "amount", "data": "countries", "x": "country", "y": "pnl",
              "format": "$#,##0,\"K\"" }
          ],
          "eventMarks": [
            { "at": "Asia / Other", "name": "Office opened", "series": "pnl" }
          ]
        }
        """;

    /// <summary>
    /// A year against its target, read from the targets' table, and against a floor nobody holds in a table: the user said it, the
    /// spec writes it, and the Notes say so.
    /// </summary>
    public const string TargetSpec = """
        {
          "version": 1,
          "title": "P&L to date, against target",
          "axis": { "values": "dates", "title": "Month end", "format": "mmm yyyy" },
          "series": [
            { "id": "pnl", "name": "P&L", "kind": "level", "data": "outlook", "x": "month", "y": "pnl",
              "format": "$#,##0,\"K\"", "pointLabels": { "at": ["last"] } }
          ],
          "referenceLines": [
            { "name": "Target", "tone": "positive",
              "at": { "data": "targets", "column": "target", "where": { "column": "year", "equals": "2026" } } },
            { "name": "Floor", "at": 2500000, "tone": "negative" },
            { "name": "Half year", "axis": "positions", "at": "2026-06-30" }
          ]
        }
        """;

    /// <summary>
    /// A year with what happened in it: the journal's entries about rates, a row a mark, and one the user said and no table holds,
    /// which the spec writes and the Notes say it did.
    /// </summary>
    public const string EventsSpec = """
        {
          "version": 1,
          "title": "P&L to date, and what happened",
          "axis": { "values": "dates", "title": "Month end", "format": "mmm yyyy" },
          "series": [
            { "id": "pnl", "name": "P&L", "kind": "level", "data": "outlook", "x": "month", "y": "pnl", "format": "$#,##0,\"K\"" }
          ],
          "eventMarks": [
            { "data": "news", "x": "date", "label": "headline", "text": "detail",
              "where": { "column": "kind", "equals": "Rates" } },
            { "at": "2026-07-31", "name": "Desk moved to London", "series": "pnl",
              "text": "Three days without quotes, while the desk moved." }
          ]
        }
        """;

    /// <summary>Eight desks over a year, which lines would tangle: a row a desk and a cell a month, parted at zero.</summary>
    public const string HeatSpec = """
        {
          "version": 1,
          "title": "P&L by desk and month",
          "axis": { "values": "dates", "title": "Month end", "format": "mmm yyyy" },
          "series": [
            { "id": "pnl", "name": "P&L", "kind": "amount", "data": "earned", "x": "month", "y": "pnl",
              "split": "desk", "format": "$#,##0,\"K\"" }
          ],
          "heatMap": { "centre": 0 }
        }
        """;

    /// <summary>Three thousand days as twelve boxes: every row at a desk is a value of its box, a box a year side by side.</summary>
    public const string BoxSpec = """
        {
          "version": 1,
          "title": "Daily P&L by desk and year, USD thousands",
          "axis": { "values": "labels", "title": "Desk" },
          "series": [
            { "id": "pnl", "name": "Daily P&L", "kind": "distribution", "data": "desk-days", "x": "desk", "y": "pnl",
              "split": "year", "whiskers": [5, 95], "format": "#,##0" }
          ],
          "referenceLines": [{ "name": "Daily loss limit", "at": -100, "tone": "negative" }]
        }
        """;

    /// <summary>Half a year of days a desk, as a violin over its box and every day under it.</summary>
    public const string ViolinSpec = """
        {
          "version": 1,
          "title": "Daily P&L by desk, USD thousands",
          "axis": { "values": "labels", "title": "Desk", "down": true },
          "series": [
            { "id": "pnl", "name": "Daily P&L", "kind": "distribution", "data": "desk-half-year", "x": "desk", "y": "pnl",
              "outline": true, "dots": true, "format": "#,##0" }
          ]
        }
        """;

    /// <summary>A book by asset class and market, its holdings added up in each: as large as its value, coloured by what it made on the day.</summary>
    public const string TreemapSpec = """
        {
          "version": 1,
          "title": "What the book is made of, USD millions",
          "axis": { "values": "labels" },
          "parts": "treemap",
          "series": [
            { "id": "value", "name": "Value", "kind": "part", "data": "holdings",
              "levels": [{ "column": "asset_class", "title": "Asset class" }, { "column": "market", "title": "Market" }],
              "y": "value", "format": "#,##0.0",
              "colour": { "column": "pnl", "scale": "diverging", "centre": 0, "title": "P&L", "adds": true } }
          ]
        }
        """;

    /// <summary>A month's deals, a row each, from the region through the product to the desk.</summary>
    public const string SankeySpec = """
        {
          "version": 1,
          "title": "Where the month's deals went, USD millions",
          "axis": { "values": "labels" },
          "series": [
            { "id": "notional", "name": "Notional", "kind": "flow", "data": "deals",
              "levels": [{ "column": "region", "title": "Region" }, { "column": "product", "title": "Product" }, { "column": "desk", "title": "Desk" }],
              "y": "notional", "format": "#,##0" }
          ]
        }
        """;

    /// <summary>What the branches of a bank have lent one another, a row a loan.</summary>
    public const string ChordSpec = """
        {
          "version": 1,
          "title": "What the branches have lent one another, USD millions",
          "axis": { "values": "labels" },
          "flows": "chord",
          "series": [
            { "id": "lent", "name": "Lent", "kind": "flow", "data": "loans",
              "from": "lender", "to": "borrower", "y": "amount", "split": "lender", "format": "#,##0" }
          ]
        }
        """;

    /// <summary>A quarter's requests for quotes, a row a step and client segment.</summary>
    public const string FunnelSpec = """
        {
          "version": 1,
          "title": "What became of the quarter's requests for quotes",
          "axis": { "values": "labels" },
          "stages": "funnel",
          "series": [
            { "id": "quotes", "name": "Requests", "kind": "stage", "data": "quotes",
              "x": "step", "y": "requests", "split": "segment", "format": "#,##0" }
          ]
        }
        """;

    /// <summary>Who reports to whom, a row a person with the key of the one above in a column.</summary>
    public const string OrganizationSpec = """
        {
          "version": 1,
          "title": "Who reports to whom on the trading floor",
          "axis": { "values": "labels" },
          "series": [
            { "id": "staff", "name": "Staff", "kind": "node", "data": "staff",
              "x": "name", "detail": "role", "key": "id", "under": "manager", "split": "office" }
          ]
        }
        """;

    /// <summary>Who has sold swaps to whom: the names in one table, and the deals that join them in another.</summary>
    public const string NetworkSpec = """
        {
          "version": 1,
          "title": "Who has sold swaps to whom",
          "axis": { "values": "labels" },
          "nodes": "network",
          "directed": true,
          "series": [
            { "id": "names", "name": "Counterparties", "kind": "node", "data": "counterparties",
              "x": "name", "y": "outstanding", "split": "type", "format": "#,##0",
              "edges": { "data": "swaps", "from": "seller", "to": "buyer" } }
          ]
        }
        """;

    /// <summary>Options open by strike from one long table, the puts' bars running the other way from zero.</summary>
    public const string SidesSpec = """
        {
          "version": 1,
          "title": "Options open by strike, in contracts",
          "axis": { "values": "numbers", "title": "Strike", "down": true },
          "series": [
            { "id": "open", "name": "Open interest", "kind": "amount", "data": "open-interest",
              "x": "strike", "y": "contracts", "split": "side", "mirrored": ["Put"], "format": "#,##0" }
          ]
        }
        """;

    /// <summary>A book's trades read on five columns at once, a line each, coloured by a sixth.</summary>
    public const string BookSpec = """
        {
          "version": 1,
          "title": "The option book, USD thousands",
          "axis": { "values": "labels" },
          "series": [
            { "id": "trades", "name": "Trades", "kind": "profile", "data": "option-book", "label": "trade", "key": "trade",
              "columns": [
                { "column": "delta", "title": "Delta", "format": "#,##0" },
                { "column": "gamma", "title": "Gamma", "format": "0.0" },
                { "column": "vega", "title": "Vega", "format": "#,##0" },
                { "column": "days", "title": "Days left", "reversed": true },
                { "column": "rating", "title": "Rating", "names": ["AAA", "AA", "A", "BBB", "BB"], "reversed": true }
              ],
              "colour": { "column": "pnl", "scale": "diverging", "centre": 0, "title": "P&L" } }
          ]
        }
        """;

    /// <summary>Each desk's risk at two year ends: one column holds both, a row each, and the spec says which rows are which end.</summary>
    public const string PairsSpec = """
        {
          "version": 1,
          "title": "99% VaR by desk, USD millions",
          "axis": { "values": "labels", "down": true, "order": {} },
          "series": [
            { "id": "var", "name": "VaR", "kind": "span", "data": "desk-risk", "x": "desk", "y": "var",
              "ends": { "column": "year", "values": ["2025", "2026"] }, "format": "0.0" }
          ],
          "referenceLines": [{ "name": "Desk limit", "at": 5, "tone": "negative" }]
        }
        """;

    /// <summary>Each desk's exposure against its own limit, which stands in another table; the desks in the order of what they have at risk.</summary>
    public const string BulletSpec = """
        {
          "version": 1,
          "title": "Exposure against each desk's limit, USD millions",
          "axis": { "values": "labels", "down": true, "order": {} },
          "series": [
            { "id": "exposure", "name": "Exposure", "kind": "amount", "data": "desk-exposure", "x": "desk", "y": "exposure",
              "target": { "name": "Limit", "data": "desk-limits", "column": "limit" }, "format": "0.0" }
          ]
        }
        """;

    /// <summary>Three funds by six ratings, each the shape of a radar chart, on one scale to five.</summary>
    public const string RadarSpec = """
        {
          "version": 1,
          "title": "Three funds by their ratings, out of five",
          "axis": { "values": "labels" },
          "polar": { "to": 5 },
          "referenceLines": [{ "name": "Asked of every fund", "at": 2, "tone": "negative" }],
          "series": [
            { "id": "score", "name": "Score", "kind": "level", "data": "fund-ratings", "x": "criterion", "y": "score", "split": "fund", "format": "0.0" }
          ]
        }
        """;

    /// <summary>A plan of work: a row a step, with how far it is and what it waits for.</summary>
    public const string TaskSpec = """
        {
          "version": 1,
          "title": "The move to the new risk system",
          "axis": { "values": "dates", "periods": ["1 month", "all"] },
          "eventMarks": [{ "at": "2026-10-26", "name": "Today" }],
          "series": [
            { "id": "steps", "name": "Steps", "kind": "task", "data": "system-move", "task": "step", "from": "start", "to": "end", "milestone": "milestone",
              "done": "progress", "group": "phase", "label": "owner", "key": "key", "after": "after" }
          ]
        }
        """;

    /// <summary>A bond book on a map: each country's change as its colour, and what is held there as a disc.</summary>
    public const string MapSpec = """
        {
          "version": 1,
          "title": "A bond book by country",
          "axis": { "values": "labels" },
          "map": { "outlines": { "data": "borders", "name": "name", "shape": "outline" }, "centre": 0 },
          "series": [
            { "id": "change", "name": "Change in %", "kind": "level", "data": "bond-book", "x": "country", "y": "change", "format": "0.0" },
            { "id": "held", "name": "Held, EUR m", "kind": "amount", "data": "bond-book", "x": "country", "y": "held", "format": "#,##0" }
          ]
        }
        """;

    /// <summary>The same on dials, each as its share of its desk's limit, with a band for what is over.</summary>
    public const string GaugeSpec = """
        {
          "version": 1,
          "title": "How much of its limit each desk uses",
          "axis": { "values": "labels" },
          "gauge": "dials",
          "referenceLines": [{ "name": "Over the limit", "from": 1, "tone": "negative" }],
          "series": [
            { "id": "exposure", "name": "Exposure", "kind": "amount", "data": "desk-exposure", "x": "desk", "y": "exposure",
              "target": { "name": "Limit", "data": "desk-limits", "column": "limit" }, "format": "0.0" }
          ]
        }
        """;

    /// <summary>A morning, fill by fill: the column has times, so the axis does, and the spec asks for nothing. The event stands at its minute.</summary>
    public const string MorningSpec = """
        {
          "version": 1,
          "title": "P&L this morning",
          "axis": { "values": "dates", "title": "Time" },
          "series": [
            { "id": "profit", "name": "P&L", "kind": "level", "data": "fills", "x": "time", "y": "profit",
              "format": "$#,##0,\"K\"" }
          ],
          "eventMarks": [
            { "at": "2026-06-11 10:50", "name": "Rate cut", "tone": "negative", "text": "By 25 basis points, a day earlier than expected." }
          ]
        }
        """;

    /// <summary>A year whose last three months are expected: the column that says so changes the line's pattern there.</summary>
    public const string ForecastSpec = """
        {
          "version": 1,
          "title": "P&L to date, against budget",
          "axis": { "values": "dates", "title": "Month end", "format": "mmm yyyy" },
          "series": [
            { "id": "pnl", "name": "P&L", "kind": "level", "data": "outlook", "x": "month", "y": "pnl",
              "format": "$#,##0,\"K\"", "marker": "circle",
              "forecast": { "column": "scenario", "values": ["Forecast"] } },
            { "id": "budget", "name": "Budget", "kind": "level", "data": "outlook", "x": "month", "y": "budget",
              "format": "$#,##0,\"K\"", "line": "dashed", "colourAs": "pnl" }
          ]
        }
        """;

    /// <summary>A region's P&amp;L, whose bar opens into its desks, and a desk's into its traders: one table, a row a trader.</summary>
    public const string DrillSpec = """
        {
          "version": 1,
          "title": "P&L by region, USD millions",
          "axis": { "values": "labels", "drill": ["desk", "trader"] },
          "series": [
            { "id": "pnl", "name": "P&L", "kind": "amount", "data": "regional-pnl", "x": "region", "y": "pnl", "format": "0.0" }
          ]
        }
        """;

    /// <summary>Two years of an invented index, a row a session.</summary>
    public static readonly IChartData Prices = global::ExChart.Engine.ChartData.Of(
        ("date", IndexSessions.All.Select(s => s.Date).ToArray()), ("open", IndexSessions.All.Select(s => s.Open).ToArray()),
        ("high", IndexSessions.All.Select(s => s.High).ToArray()), ("low", IndexSessions.All.Select(s => s.Low).ToArray()),
        ("close", IndexSessions.All.Select(s => s.Close).ToArray()));

    /// <summary>What a price is read with: the reader computes both, by the methods the notes say, and the spec holds no value of either.</summary>
    public const string IndicatorsSpec = """
        {
          "version": 1,
          "title": "The index, with a 50-day average and an RSI",
          "axis": { "values": "dates", "packed": true },
          "series": [
            { "id": "index", "name": "Index", "kind": "priceRange", "data": "index", "x": "date",
              "open": "open", "high": "high", "low": "low", "close": "close", "format": "#,##0",
              "indicators": [{ "kind": "simpleAverage", "periods": 50 }, { "kind": "rsi" }] }
          ]
        }
        """;

    /// <summary>The same prices as bricks: the spec names the form and its box, and the reader makes every brick.</summary>
    public const string BricksSpec = """
        {
          "version": 1,
          "title": "The index in bricks of 500",
          "axis": { "values": "dates" },
          "series": [
            { "id": "index", "name": "Index", "kind": "priceRange", "data": "index", "x": "date",
              "open": "open", "high": "high", "low": "low", "close": "close", "format": "#,##0",
              "form": { "kind": "renko", "box": 500 } }
          ]
        }
        """;

    /// <summary>An order book as the exchange sends it: the spec names the two sides, and the reader adds each up from its best price.</summary>
    public const string DepthSpec = """
        {
          "version": 1,
          "title": "Coin, market depth",
          "axis": { "values": "numbers", "format": "#,##0" },
          "series": [
            { "id": "bids", "name": "Bids", "kind": "level", "data": "orders", "x": "price", "y": "quantity", "format": "#,##0.0##",
              "depth": { "of": "bids", "within": 0.01, "where": { "column": "side", "equals": "buy" } } },
            { "id": "asks", "name": "Asks", "kind": "level", "data": "orders", "x": "price", "y": "quantity", "format": "#,##0.0##",
              "depth": { "of": "asks", "within": 0.01, "where": { "column": "side", "equals": "sell" } } }
          ]
        }
        """;

    /// <summary>One counterparty far above the others: the spec asks for an Axis Break, and the chart finds where nothing stands.</summary>
    public const string FarSpec = """
        {
          "version": 1,
          "title": "Exposure by counterparty, USD m",
          "axis": { "values": "labels", "title": "Counterparty" },
          "axisBreaks": [{ "axis": "left" }],
          "series": [
            { "id": "exposure", "name": "Exposure", "kind": "amount", "data": "exposure-by-counterparty", "x": "counterparty", "y": "exposure",
              "format": "#,##0", "pointLabels": { "at": ["all"] } }
          ]
        }
        """;

    /// <summary>A bar for each month's last day, and each year said once under its months.</summary>
    public const string MonthsSpec = """
        {
          "version": 1,
          "title": "Fees by month, EUR m",
          "axis": { "values": "dates", "title": "Month", "grouped": true },
          "series": [{ "id": "fees", "name": "Fees", "kind": "amount", "data": "fees-by-month", "x": "month", "y": "fees", "format": "0.0" }]
        }
        """;

    /// <summary>Forty years of an index on a logarithmic axis, over what was traded in a lower panel.</summary>
    public const string RatiosSpec = """
        {
          "version": 1,
          "title": "An index over forty years",
          "axis": { "values": "dates", "title": "Quarter" },
          "yScale": "logarithmic",
          "panelHeights": { "Traded": 0.4 },
          "series": [
            { "id": "index", "name": "Index", "kind": "level", "data": "forty-years", "x": "quarter", "y": "close", "format": "#,##0" },
            { "id": "traded", "name": "Traded, EUR bn", "kind": "amount", "data": "forty-years", "x": "quarter", "y": "traded", "format": "#,##0", "panel": "Traded" }
          ]
        }
        """;

    /// <summary>What the model draws on five months of the index: a retracement and a note at prices the data holds, and a level the user named.</summary>
    public const string MarkedSpec = """
        {
          "version": 1,
          "title": "The index, and what to look at",
          "axis": { "values": "dates", "packed": true, "periods": ["6 months", "all"], "shows": "6 months" },
          "series": [
            { "id": "index", "name": "Index", "kind": "priceRange", "data": "index", "x": "date",
              "open": "open", "high": "high", "low": "low", "close": "close", "format": "#,##0" }
          ],
          "sketches": [
            { "kind": "retracement", "from": { "at": "2025-07-30", "series": "index", "price": "low" },
              "to": { "at": "2025-12-31", "series": "index", "price": "high" } },
            { "kind": "level", "from": { "value": 53000 }, "text": "Stop", "tone": "negative" },
            { "kind": "note", "from": { "at": "2025-12-04", "series": "index", "price": "low" }, "text": "The largest fall", "tone": "negative" }
          ]
        }
        """;

    /// <summary>A spec that writes its numbers in, as a model sometimes tries: refused, with the path and the reason.</summary>
    public const string NumbersSpec = """
        {
          "version": 1,
          "axis": { "values": "numbers" },
          "series": [
            { "id": "nodes", "name": "Nodes", "kind": "observation", "data": "lattice", "x": "step", "y": "spot",
              "values": [100, 109.1, 91.7] }
          ]
        }
        """;
}
