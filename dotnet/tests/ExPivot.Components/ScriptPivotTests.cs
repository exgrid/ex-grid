using System.Globalization;
using System.Text.Json;
using Bunit;
using ExGrid.Selection;
using ExPivot.Components.Tests.Support;
using ExPivot.Engine;
using Microsoft.AspNetCore.Components;
using Microsoft.JSInterop;
using Xunit;

namespace ExPivot.Components.Tests;

/// <summary>
/// ADR-0370 sections 1 and 10: Blazor's ExPivot over the Script Core. The Consumer's <c>Label</c>, a .NET function,
/// crosses as the words it answers for each id the module names, and only when they changed; the records of a value
/// cell double clicked in the browser reach the Consumer's <c>OnShowDetails</c> in .NET, asked of the source the
/// report was computed from, and records no handler takes are answered so, for the browser to open them itself.
/// </summary>
public class ScriptPivotTests : BunitContext
{
    private static readonly string[] LabelIds = ["row-labels", "grand-total", "copy", "caption-max", "summarize-by"];

    private readonly BunitJSModuleInterop _module;
    private readonly BunitJSModuleInterop _pivot;

    // The words that cross depend on the UI culture (PV-33): every test runs under en-US unless it says otherwise.
    private readonly CultureInfo _uiCulture = CultureInfo.CurrentUICulture;

    public ScriptPivotTests()
    {
        CultureInfo.CurrentUICulture = CultureInfo.GetCultureInfo("en-US");
        _module = JSInterop.SetupModule(invocation => invocation.Identifier == "import");
        _module.Setup<string?>("stamp").SetResult(global::ExPivot.Components.ScriptCoreAsset.Stamp);
        _module.Setup<string[]>("labelIds").SetResult(LabelIds);
        _pivot = _module.SetupModule("attach", _ => true);
        _pivot.SetupVoid("update", _ => true).SetVoidResult();
    }

    protected override void Dispose(bool disposing)
    {
        CultureInfo.CurrentUICulture = _uiCulture;
        base.Dispose(disposing);
    }

    private IRenderedComponent<global::ExPivot.Components.ExPivot> Pivot(PivotSource source, Action<ComponentParameterCollectionBuilder<global::ExPivot.Components.ExPivot>>? more = null)
        => Render<global::ExPivot.Components.ExPivot>(ps =>
        {
            ps.Add(p => p.Source, source);
            more?.Invoke(ps);
        });

    private DotNetObjectReference<global::ExPivot.Components.ScriptBridge> Bridge()
        => Assert.IsType<DotNetObjectReference<global::ExPivot.Components.ScriptBridge>>(Assert.Single(_module.Invocations["attach"]).Arguments[1]);

    private static JsonElement Parsed(object? json)
    {
        using var document = JsonDocument.Parse(Assert.IsType<string>(json));
        return document.RootElement.Clone();
    }

    private static async Task<JsonElement> GrandTotalDetails(PivotSource source, int generation, params IReadOnlyList<PivotFieldItem>[] hiddenPaths)
    {
        var version = (await source.AggregateAsync(new PivotQuery(), Xunit.TestContext.Current.CancellationToken)).SourceVersion;
        return Payload(generation, new PivotDetailsQuery(version, start: 0, count: 100) { HiddenPaths = hiddenPaths });
    }

    private static JsonElement Payload(int generation, PivotDetailsQuery query) => Parsed(JsonSerializer.Serialize(new
    {
        generation,
        title = "Details: Grand Total",
        rowItems = Array.Empty<object>(),
        columnItems = Array.Empty<object>(),
        valueField = "Sum of Amount",
        query = PivotJson.Write(query),
    }));

    [Fact] // A11Y-20's note of 2026-10-30: the element the script mounts on is Busy and says it is mounting until the script attaches, and a refused script's says neither
    public void A11Y20_the_mount_is_busy_until_the_script_attaches_and_a_refused_one_is_not()
    {
        var stamp = _module.Setup<string?>("stamp");
        var cut = Pivot(SalesData.Bundled());

        var mount = cut.Find("[data-ex-mounting='pivot']");
        Assert.Equal("true", mount.GetAttribute("aria-busy"));

        stamp.SetResult(new string('0', 64));

        cut.WaitForAssertion(() => Assert.Single(cut.FindAll("[data-ex-notice='script']")));
        Assert.Empty(cut.FindAll("[data-ex-mounting]"));
        Assert.Empty(cut.FindAll("[aria-busy]"));
    }

    [Fact] // ADR-0123, ERR-10: a script whose load the circuit calls off, as it does one it has waited a minute for, is refused as one that does not load is, never left busy and silent
    public void ADR0123_a_script_whose_load_the_circuit_calls_off_is_refused_and_said()
    {
        var stamp = _module.Setup<string?>("stamp");
        var cut = Pivot(SalesData.Bundled());

        stamp.SetException(new TaskCanceledException("The import took longer than the circuit waits."));

        cut.WaitForAssertion(() => Assert.Single(cut.FindAll("[data-ex-notice='script']")));
        Assert.Empty(cut.FindAll("[aria-busy]"));
        Assert.Empty(_module.Invocations["attach"]);
    }

    [Fact] // ADR-0060, ADR-0370 section 10: the attach carries the Consumer's word for each id the module names, and none it does not answer
    public void ADR0370_the_attach_carries_the_words_Label_answers()
    {
        Pivot(SalesData.Bundled(), ps => ps.Add(p => p.Label, id => id == "row-labels" ? "行ラベル" : null));

        var words = Parsed(Assert.Single(_module.Invocations["attach"]).Arguments[2]).GetProperty("words");
        Assert.Equal([("row-labels", "行ラベル")], words.EnumerateObject().Select(word => (word.Name, word.Value.GetString())));
    }

    [Fact] // PV-33 / ADR-0060's note of 2026-10-14: under an en-GB UI culture the English is the United Kingdom edition's where it differs, the Consumer's word still wins, and under another UI culture nothing crosses
    public void PV33_an_en_GB_UI_culture_paints_the_United_Kingdom_editions_words()
    {
        var before = CultureInfo.CurrentUICulture;
        try
        {
            CultureInfo.CurrentUICulture = CultureInfo.GetCultureInfo("en-GB");
            Pivot(SalesData.Bundled());
            Pivot(SalesData.Bundled(), ps => ps.Add(p => p.Label, id => id == "caption-max" ? "Highest {0}" : null));
            CultureInfo.CurrentUICulture = CultureInfo.GetCultureInfo("en-US");
            Pivot(SalesData.Bundled());

            var words = _module.Invocations["attach"].Select(attach => Parsed(attach.Arguments[2]).GetProperty("words")).ToList();
            Assert.Equal([("caption-max", "Max. of {0}"), ("summarize-by", "Summarise value field by")], Words(words[0]));
            Assert.Equal([("caption-max", "Highest {0}"), ("summarize-by", "Summarise value field by")], Words(words[1]));
            Assert.Equal(JsonValueKind.Null, words[2].ValueKind);
        }
        finally
        {
            CultureInfo.CurrentUICulture = before;
        }

        static (string, string?)[] Words(JsonElement words) => [.. words.EnumerateObject().Select(word => (word.Name, word.Value.GetString()))];
    }

    [Fact] // ADR-0016, ADR-0030: the report's Cell Metrics and a Wrapper's cascaded widths cross to the browser, where its grids and label columns are sized by them
    public void ADR0016_cell_metrics_and_a_wrappers_widths_cross_to_the_pivot()
    {
        var metrics = new global::ExGrid.Columns.CellTextMetrics(9, 7, 3, 8);
        var defaults = new global::ExGrid.GridPresentationDefaults(10.4, 8.0, 4.95, 14, global::ExGrid.GridDensity.Standard);
        Render<CascadingValue<global::ExGrid.GridPresentationDefaults>>(ps => ps
            .Add(c => c.Value, defaults)
            .AddChildContent<global::ExPivot.Components.ExPivot>(pivot => pivot
                .Add(p => p.Source, SalesData.Bundled())
                .Add(p => p.CellMetrics, metrics)));

        var options = Parsed(Assert.Single(_module.Invocations["attach"]).Arguments[2]).GetProperty("options");
        Assert.Equal(7, options.GetProperty("cellMetrics").GetProperty("digitWidthPx").GetDouble());
        Assert.Equal(8, options.GetProperty("cellMetrics").GetProperty("cellHorizontalPaddingPx").GetDouble());
        Assert.Equal("standard", options.GetProperty("presentationDefaults").GetProperty("density").GetString());
        Assert.Equal(14, options.GetProperty("presentationDefaults").GetProperty("fontSizePx").GetDouble());
    }

    [Fact] // ADR-0123 / ERR-11: the stylesheets the Chrome brings cross with the options, whose notices the browser's pivot renders beside its own
    public void ERR11_the_stylesheets_the_Chrome_and_its_grid_Chrome_bring_cross_to_the_pivot()
    {
        Pivot(SalesData.Bundled(), ps => ps.Add(p => p.Chrome, new BringsOne()));

        var stylesheets = Parsed(Assert.Single(_module.Invocations["attach"]).Arguments[2]).GetProperty("options").GetProperty("stylesheets");
        Assert.Equal([("acme-pivot.css", BringsOne.Stamp), ("acme-grid.css", BringsOne.Stamp)],
            stylesheets.EnumerateArray().Select(sheet => (sheet.GetProperty("name").GetString(), sheet.GetProperty("stamp").GetString())));
    }

    /// <summary>A Wrapper's Pivot Chrome, bringing a stylesheet of its own and dressing the report grid with a Chrome
    /// that brings another, as MudPivotChrome brings mud-ex-pivot.css and its MudGridChrome mud-ex-grid.css; it fills no
    /// slot with Razor.</summary>
    private sealed class BringsOne : global::ExPivot.Chrome.IPivotChrome
    {
        internal const string Stamp = "0f1e2d3c4b5a69788796a5b4c3d2e1f00f1e2d3c4b5a69788796a5b4c3d2e1f0";

        public IReadOnlyList<global::ExGrid.Chrome.ChromeStylesheet> Stylesheets { get; } = [new("acme-pivot.css", Stamp)];

        public global::ExGrid.Chrome.IGridChrome GridChrome(Func<string, string?> commandLabel) => new GridBringsOne();
    }

    private sealed class GridBringsOne : global::ExGrid.Chrome.IGridChrome
    {
        public IReadOnlyList<global::ExGrid.Chrome.ChromeStylesheet> Stylesheets { get; } = [new("acme-grid.css", BringsOne.Stamp)];

    }

    [Fact] // ADR-0060, ADR-0370 section 10: a label whose answers change crosses again though its delegate is the same, and one whose answers stay the same does not
    public void ADR0370_words_cross_again_only_when_the_answers_changed()
    {
        var japanese = false;
        Func<string, string?> label = id => japanese ? PivotWords.JapaneseFor(id) : null;
        var cut = Pivot(SalesData.Bundled(), ps => ps.Add(p => p.Label, label));

        cut.Render(ps => ps.Add(p => p.Label, label));
        Assert.Empty(_pivot.Invocations["update"]);

        japanese = true;
        cut.Render(ps => ps.Add(p => p.Label, label));
        var update = Parsed(Assert.Single(_pivot.Invocations["update"]).Arguments[0]);
        Assert.Equal("行ラベル", update.GetProperty("words").GetProperty("row-labels").GetString());
    }

    [Fact] // ADR-0059, ADR-0063: records the browser hands .NET reach the Consumer's handler, asked of the source the report was computed from
    public async Task ADR0059_records_reach_the_handler_asked_of_the_reports_source()
    {
        var source = SalesData.Bundled();
        PivotDetails? taken = null;
        var cut = Pivot(source, ps => ps.Add(p => p.OnShowDetails, (PivotDetails details) => taken = details));

        var payload = await GrandTotalDetails(source, generation: 1);
        var heard = await cut.InvokeAsync(() => Bridge().Value.Heard("showDetails", payload));

        Assert.True(heard);
        Assert.NotNull(taken);
        Assert.Equal("Details: Grand Total", taken!.Title);
        var page = await taken.DetailsAsync(0, 100, Xunit.TestContext.Current.CancellationToken);
        Assert.Equal(SalesData.Records.Length, page.Total);
    }

    [Fact] // ADR-0641: the records a handler pages leave out what a Value Filter on an inner field hides, as the report does
    public async Task ADR0641_the_records_leave_out_the_item_paths_a_value_filter_hides()
    {
        var source = SalesData.Bundled();
        PivotDetails? taken = null;
        var cut = Pivot(source, ps => ps.Add(p => p.OnShowDetails, (PivotDetails details) => taken = details));

        // Top 1 of Product under each Region by Amount leaves these out, as the question the browser makes names them.
        IReadOnlyList<PivotFieldItem> Path(string region, string product) => [new("Region", PivotItemKey.Text(region)), new("Product", PivotItemKey.Text(product))];
        var payload = await GrandTotalDetails(source, generation: 1, Path("East", "Pears"), Path("West", "Plums"));
        Assert.True(await cut.InvokeAsync(() => Bridge().Value.Heard("showDetails", payload)));

        var page = await taken!.DetailsAsync(0, 100, Xunit.TestContext.Current.CancellationToken);
        Assert.Equal(SalesData.Records.Where(sale => sale is not ({ Region: "East", Product: "Pears" } or { Region: "West", Product: "Plums" })), page.Records.Select(record => record.Record));
    }

    [Fact] // ADR-0783: the records a handler pages are those of the cell's groups
    public async Task ADR0783_the_records_are_those_of_the_groups_a_cell_names()
    {
        var source = SalesData.Bundled();
        PivotDetails? taken = null;
        var cut = Pivot(source, ps => ps.Add(p => p.OnShowDetails, (PivotDetails details) => taken = details));
        var version = (await source.AggregateAsync(new PivotQuery(), Xunit.TestContext.Current.CancellationToken)).SourceVersion;
        var query = new PivotDetailsQuery(version, rowItems: [new("Amount (50)", PivotItemKey.Number(50))]) { Groups = [new PivotRangeGroup("Amount", 50, name: "Amount (50)")] };

        await cut.InvokeAsync(() => Bridge().Value.Heard("showDetails", Payload(1, query)));

        var page = await taken!.DetailsAsync(0, 100, Xunit.TestContext.Current.CancellationToken);
        Assert.False(page.IsRefused);
        Assert.Equal(SalesData.Records.Where(sale => sale.Amount is >= 50 and < 100), page.Records.Select(record => record.Record));
    }

    [Fact] // ADR-0059, spine rule 6: records whose handler was let go before they arrived are answered as not taken, and the browser opens them
    public async Task ADR0059_records_no_handler_takes_are_answered_as_not_taken()
    {
        var source = SalesData.Bundled();
        var calls = 0;
        var cut = Pivot(source, ps => ps.Add(p => p.OnShowDetails, (PivotDetails _) => calls++));
        cut.Render(ps => ps.Add(p => p.OnShowDetails, default(EventCallback<PivotDetails>)));

        var payload = await GrandTotalDetails(source, generation: 1);
        var heard = await cut.InvokeAsync(() => Bridge().Value.Heard("showDetails", payload));

        Assert.False(heard);
        Assert.Equal(0, calls);
    }

    [Fact] // ADR-0201's note of 2026-10-27, ADR-0370 section 1: the report's Selection the browser reports reaches the handler as a GridSelection, and none as Empty
    public async Task ADR0370_the_reports_selection_reaches_the_handler_as_a_GridSelection()
    {
        var heard = new List<GridSelection>();
        var cut = Pivot(SalesData.Bundled(), ps => ps.Add(p => p.SelectionChanged, (GridSelection selection) => heard.Add(selection)));
        Assert.Contains("selectionChanged", Parsed(Assert.Single(_module.Invocations["attach"]).Arguments[2])
            .GetProperty("options").GetProperty("hears").EnumerateArray().Select(kind => kind.GetString()));

        var two = Parsed("""{"ranges":[{"topRow":1,"leftColumn":1,"rowCount":2,"columnCount":1},{"topRow":4,"leftColumn":2,"rowCount":1,"columnCount":1}],"focus":{"row":4,"column":2},"focusRangeIndex":1}""");
        var none = Parsed("""{"ranges":[],"focus":null,"focusRangeIndex":0}""");
        await cut.InvokeAsync(() => Bridge().Value.Heard("selectionChanged", two));
        await cut.InvokeAsync(() => Bridge().Value.Heard("selectionChanged", none));

        Assert.Equal(2, heard.Count);
        Assert.Equal([new SelectionRange(1, 1, 2, 1), new SelectionRange(4, 2, 1, 1)], heard[0].Ranges);
        Assert.Equal(new CellPosition(4, 2), heard[0].Focus);
        Assert.Equal(new SelectionRange(4, 2, 1, 1), heard[0].FocusRange);
        Assert.Same(GridSelection.Empty, heard[1]);
    }

    [Fact] // ADR-0123, ERR-9: the script is imported by the host's fingerprinted address where it knows one, else by the plain one with the shipped file's version
    public void ERR9_the_script_is_imported_by_an_address_that_moves_with_its_content()
    {
        Pivot(SalesData.Bundled());
        AddAsset("_content/ExPivot/vmw8r6y1tt/ex-pivot.min.js", "_content/ExPivot/ex-pivot.min.js");
        Pivot(SalesData.Bundled());

        Assert.Equal(["./_content/ExPivot/ex-pivot.min.js?v=" + global::ExPivot.Components.ScriptCoreAsset.Version, "./_content/ExPivot/vmw8r6y1tt/ex-pivot.min.js"],
            JSInterop.Invocations["import"].Select(import => import.Arguments[0]));
    }

    [Fact] // ADR-0370 section 1, spine rule 6: events are handed one at a time in the order raised; one .NET cannot read and one whose handler throws fail the component in their turn, and the one after them is handed still
    public async Task ADR0370_the_pivots_events_are_handed_one_at_a_time_and_a_failed_one_holds_up_none_after_it()
    {
        var holding = new TaskCompletionSource();
        var failures = new List<string>();
        var heard = new List<bool>();
        var cut = Pivot(SalesData.Bundled(), ps => ps.Add(p => p.ShowFieldListChanged, async (bool shown) =>
        {
            heard.Add(shown);
            if (heard.Count == 1)
                await holding.Task;
            // The renderer answers the failure raised last.
            if (Renderer.UnhandledException.IsCompleted)
                failures.Add((await Renderer.UnhandledException).Message);
            if (heard.Count == 2)
                throw new InvalidOperationException("The handler failed.");
        }));
        Task Raise(string kind, string payload) => cut.InvokeAsync(() => Bridge().Value.Heard(kind, Parsed(payload)));

        var first = Raise("showFieldListChanged", "true");
        await Raise("noSuchEvent", "null");
        await Raise("showFieldListChanged", "false");
        await Raise("showFieldListChanged", "true");
        Assert.Single(heard);
        Assert.False(first.IsCompleted);
        Assert.False(Renderer.UnhandledException.IsCompleted);

        holding.SetResult();
        await first;
        Assert.Equal([true, false, true], heard);
        Assert.Equal(["Internal: the Script Core raised an event of the kind 'noSuchEvent'.", "The handler failed."], failures);
    }

    [Fact] // ADR-0370 section 1, spine rule 6: an event still waiting for its turn when the pivot is disposed is handed to nobody
    public async Task ADR0370_an_event_waiting_as_the_pivot_is_disposed_is_handed_to_nobody()
    {
        _pivot.SetupVoid("dispose", _ => true).SetVoidResult();
        var holding = new TaskCompletionSource();
        var heard = new List<bool>();
        var cut = Pivot(SalesData.Bundled(), ps => ps.Add(p => p.ShowFieldListChanged, async (bool shown) =>
        {
            heard.Add(shown);
            await holding.Task;
        }));
        Task Raise(string kind, string payload) => cut.InvokeAsync(() => Bridge().Value.Heard(kind, Parsed(payload)));
        var first = Raise("showFieldListChanged", "true");
        await Raise("showFieldListChanged", "false");

        await DisposeComponentsAsync();
        holding.SetResult();
        await first;

        Assert.Equal([true], heard);
        Assert.False(Renderer.UnhandledException.IsCompleted);
    }

    /// <summary>A held call's arguments as a browser without CompressionStream hands them over: their JSON as it is.</summary>
    private sealed class Plain(byte[] text) : IJSStreamReference
    {
        public long Length => text.LongLength;
        public ValueTask<Stream> OpenReadStreamAsync(long maxAllowedSize = 512000, CancellationToken cancellationToken = default) =>
            Length > maxAllowedSize ? throw new ArgumentOutOfRangeException(nameof(maxAllowedSize)) : ValueTask.FromResult<Stream>(new MemoryStream(text, writable: false));
        public ValueTask DisposeAsync() => ValueTask.CompletedTask;
        public ValueTask<TValue> InvokeAsync<TValue>(string identifier, object?[]? args) => throw new NotSupportedException();
        public ValueTask<TValue> InvokeAsync<TValue>(string identifier, CancellationToken cancellationToken, object?[]? args) => throw new NotSupportedException();
    }

    [Fact] // ADR-0005 (as amended 2026-10-20), spine rule 6: a Selection too large for a circuit's message is taken as a stream, and reaches the handler before the one raised after it
    public async Task ADR0005_a_held_selection_reaches_the_handler_before_the_one_after_it()
    {
        var take = _pivot.Setup<IJSStreamReference>("take", _ => true);
        var heard = new List<GridSelection>();
        var cut = Pivot(SalesData.Bundled(), ps => ps.Add(p => p.SelectionChanged, (GridSelection selection) => heard.Add(selection)));
        var ranges = string.Join(",", Enumerable.Range(0, 2_000).Select(row => $$"""{"topRow":{{row * 2}},"leftColumn":1,"rowCount":1,"columnCount":1}"""));
        var arguments = System.Text.Encoding.UTF8.GetBytes($$"""["selectionChanged",{"ranges":[{{ranges}}],"focus":{"row":0,"column":1},"focusRangeIndex":0}]""");
        var crossed = Parsed($$"""{"held":3,"bytes":{{arguments.Length}}}""");
        var none = Parsed("""{"ranges":[],"focus":null,"focusRangeIndex":0}""");

        Task large = Task.CompletedTask, after = Task.CompletedTask;
        await cut.InvokeAsync(() =>
        {
            large = Bridge().Value.Held("Heard", crossed);
            after = Bridge().Value.Heard("selectionChanged", none);
        });
        Assert.Empty(heard);
        take.SetResult(new Plain(arguments));
        await large.WaitAsync(TimeSpan.FromSeconds(10), Xunit.TestContext.Current.CancellationToken);
        await after.WaitAsync(TimeSpan.FromSeconds(10), Xunit.TestContext.Current.CancellationToken);

        Assert.Equal([2_000, 0], heard.Select(selection => selection.Ranges.Count));
    }

    // An answer that names Items of a field with an Order Key: the line of their keys, and the answer after it.
    private static (JsonElement Keys, string Answer) KeysAndAnswer(string text)
    {
        var at = text.IndexOf('\n');
        Assert.True(at > 0, "The answer came with no line of keys.");
        return (Parsed(text[..at]), text[(at + 1)..]);
    }

    [Fact] // ADR-0370 section 1, ADR-0067: a question the source fails crosses in the source's own words, which the browser shows as the reason
    public async Task ADR0370_a_question_the_source_fails_crosses_in_its_own_words()
    {
        var source = new LiveSource { Fails = new InvalidOperationException("The warehouse is out of reach.") };
        Pivot(source);

        var answer = await Bridge().Value.Aggregate(1, 1, PivotJson.Write(new PivotQuery(rows: [new PivotQueryField("Region")])));

        Assert.Equal("The warehouse is out of reach.", Parsed(answer).GetProperty("failed").GetString());
    }

    [Fact] // ADR-0451 (2026-12-24): a question the browser called off is answered: its report source asks the next once this one has ended, and .NET 10 answers a call that ended cancelled with nothing
    public async Task ADR0451_a_question_the_browser_called_off_is_answered()
    {
        var source = new LiveSource { AnswersAtOnce = false };
        Pivot(source);
        var bridge = Bridge().Value;

        var asked = bridge.Aggregate(1, 7, PivotJson.Write(new PivotQuery(rows: [new PivotQueryField("Region")])));
        Assert.False(asked.IsCompleted);
        await bridge.Cancel(7);

        Assert.True(Parsed(await asked).TryGetProperty("failed", out _));
        Assert.Empty(source.Open);
    }

    [Fact] // ADR-0451 (2026-12-24): a Refresh the source gave up itself has failed, and is answered so: every question after it waits for its answer
    public async Task ADR0451_a_refresh_the_source_gave_up_is_answered_as_failed()
    {
        Pivot(new LiveSource(canRefresh: true) { GivesUpRefresh = true });

        var refreshed = Bridge().Value.Refresh(1);

        var failed = await Assert.ThrowsAsync<InvalidOperationException>(() => refreshed);
        Assert.Equal("The warehouse did not answer in time.", failed.Message);
        // Failed, and never cancelled, which .NET 10 answers the browser with nothing.
        Assert.Equal(TaskStatus.Faulted, refreshed.Status);
    }

    [Fact] // ADR-0067, ADR-0370 section 1: the change a Refresh the browser asked says is the browser's own, which asks again once it is done; one said after it crosses
    public async Task ADR0067_the_change_a_refresh_says_is_not_passed_on()
    {
        _pivot.SetupVoid("changed", _ => true).SetVoidResult();
        var source = new LiveSource(canRefresh: true);
        var cut = Pivot(source);

        await Bridge().Value.Refresh(1);

        Assert.Equal(1, source.Refreshes);
        Assert.Empty(_pivot.Invocations["changed"]);
        source.Notify("v2");
        cut.WaitForAssertion(() => Assert.Single(_pivot.Invocations["changed"]));
    }

    private sealed record Deal(long Id, string Desk, decimal Amount);

    private static PivotFields<Deal> Deals(bool keyed = false) => PivotFields.Of<Deal>()
        .Key("Id", d => d.Id)
        .Text("Desk", d => d.Desk, orderKey: keyed ? text => text : null)
        .Number("Amount", d => d.Amount);

    [Fact] // ADR-0370 section 3 (note of 2026-10-30): a batch the bundled source applies crosses as what it removed and added, and its notice is not told again
    public void ADR0370_a_batch_the_bundled_source_applies_crosses_as_what_it_changed()
    {
        _pivot.SetupVoid("changed", _ => true).SetVoidResult();
        var fields = Deals();
        var source = PivotSource.From([new Deal(1, "Rates", 10m)], fields);
        var cut = Pivot(source);

        source.Apply(fields.Batch(changed: [new Deal(1, "Rates", 12m)]));

        cut.WaitForAssertion(() => Assert.Single(_pivot.Invocations["changed"]));
        var told = PivotJson.ReadServerChangeBatch(Assert.IsType<string>(_pivot.Invocations["changed"][0].Arguments[1]));
        Assert.Equal(source.SourceVersion, told.To);
        var amount = told.Fields.ToList().FindIndex(field => field.Name == "Amount");
        Assert.Equal(12m, Assert.Single(told.Added).Values[amount]);
        Assert.Equal(10m, Assert.Single(told.Removed).Values[amount]);
    }

    [Fact] // ADR-0370 section 3, ADR-0412: a source with an Order Key is told by its notice alone, since a batch may bring an Item whose key no answer carried
    public void ADR0370_a_source_with_an_order_key_is_told_by_its_notice()
    {
        _pivot.SetupVoid("changed", _ => true).SetVoidResult();
        var fields = Deals(keyed: true);
        var source = PivotSource.From([new Deal(1, "Rates", 10m)], fields);
        var cut = Pivot(source);

        source.Apply(fields.Batch(added: [new Deal(2, "FX", 5m)]));

        cut.WaitForAssertion(() => Assert.Single(_pivot.Invocations["changed"]));
        Assert.Equal(source.SourceVersion, PivotJson.ReadSourceChanged(Assert.IsType<string>(_pivot.Invocations["changed"][0].Arguments[1])).SourceVersion);
    }

    [Fact] // ADR-0412: an answer that names no Item of a field with an Order Key crosses as it is
    public async Task ADR0412_an_answer_naming_no_keyed_field_crosses_as_it_is()
    {
        var source = PivotSource.From(SalesData.Records, [
            new PivotField<Sale>("Region", PivotFieldType.Text, s => s.Region) { OrderKey = item => (string)item },
            .. SalesData.Fields.Skip(1),
        ]);
        Pivot(source);

        var answer = await Bridge().Value.Aggregate(1, 1, PivotJson.Write(new PivotQuery(rows: [new PivotQueryField("Product")])));

        Assert.DoesNotContain('\n', answer);
        Assert.False(PivotJson.ReadAnswer(answer).IsRefused);
    }

    [Fact] // ADR-0412: a date Item hands the Order Key its DateTime, as .NET's engine hands it
    public async Task ADR0412_a_date_item_hands_the_order_key_its_datetime()
    {
        var day = new DateTime(2026, 10, 28, 9, 30, 0).AddTicks(7);
        var source = PivotSource.From(SalesData.Records, [
            new PivotField<Sale>("Day", PivotFieldType.Date, _ => day) { OrderKey = item => ((DateTime)item).Ticks },
            .. SalesData.Fields,
        ]);
        Pivot(source);

        var (answered, _) = KeysAndAnswer(await Bridge().Value.Aggregate(1, 1, PivotJson.Write(new PivotQuery(rows: [new PivotQueryField("Day")]))));

        var item = Assert.Single(Assert.Single(answered.GetProperty("orderKeys").EnumerateArray()).GetProperty("items").EnumerateArray());
        Assert.Equal(day.Ticks.ToString(System.Globalization.CultureInfo.InvariantCulture), item[1].GetProperty("bigint").GetString());
    }

    [Fact] // ADR-0783 (PV-73), ADR-0412: the groups of a field are no Items its Order Key was given for, so none is asked for their keys
    public async Task ADR0783_the_groups_of_a_field_with_an_order_key_cross_without_keys()
    {
        var source = PivotSource.From(SalesData.Records, [
            new PivotField<Sale>("Day", PivotFieldType.Date, _ => new DateTime(2026, 10, 28)) { OrderKey = item => ((DateTime)item).Ticks },
            .. SalesData.Fields,
        ]);
        Pivot(source);
        var month = new PivotDateGroup("Day", PivotDateUnit.Month);

        var answer = await Bridge().Value.Aggregate(1, 1, PivotJson.Write(new PivotQuery(rows: [new PivotQueryField("Day")]) { Groups = [month] }));
        var page = await Bridge().Value.Items(1, 2, PivotJson.Write(new PivotItemsQuery("Day", PivotJson.ReadAnswer(answer).SourceVersion, max: 10) { Group = month }));

        Assert.DoesNotContain('\n', answer);
        Assert.DoesNotContain('\n', page);
        Assert.Equal([PivotItemKey.Number(10)], PivotJson.ReadItemPage(page).Items);
    }

    [Fact] // ADR-0412: a field's Order Key, a .NET function, crosses as the key of each Item an answer names, as the browser compares it
    public async Task ADR0412_an_order_key_crosses_as_each_answered_items_key()
    {
        var regionRank = new Dictionary<string, int> { ["West"] = 1, ["North"] = 2 };
        var source = PivotSource.From(SalesData.Records, [
            new PivotField<Sale>("Region", PivotFieldType.Text, s => s.Region)
            {
                // East has no key; West and North are ranked.
                OrderKey = item => regionRank.TryGetValue((string)item, out var rank) ? rank : null,
            },
            new PivotField<Sale>("Product", PivotFieldType.Text, s => s.Product)
            {
                OrderKey = item => (string)item == "Plums" ? throw new InvalidOperationException("No rank for Plums.") : new Version(1, ((string)item).Length),
            },
            .. SalesData.Fields.Skip(2),
        ]);
        Pivot(source);
        var fields = Parsed(Assert.Single(_module.Invocations["attach"]).Arguments[2]).GetProperty("source").GetProperty("fields");
        Assert.Equal([true, true, false], fields.EnumerateArray().Take(3).Select(field => field.GetProperty("orderKey").GetBoolean()));

        var query = PivotJson.Write(new PivotQuery(rows: [new PivotQueryField("Region")], columns: [new PivotQueryField("Product")]));
        var (answered, answer) = KeysAndAnswer(await Bridge().Value.Aggregate(1, 1, query));

        Assert.False(PivotJson.ReadAnswer(answer).IsRefused);
        var keys = answered.GetProperty("orderKeys").EnumerateArray().ToDictionary(
            field => field.GetProperty("field").GetString()!,
            field => field.GetProperty("items").EnumerateArray().ToDictionary(item => item[0].GetProperty("value").GetString()!, item => item[1]));
        // The Blank Region is ordered by no key, and is not listed.
        Assert.Equal(["East", "North", "West"], keys["Region"].Keys.Order());
        Assert.Equal(JsonValueKind.Null, keys["Region"]["East"].ValueKind);
        Assert.Equal("1", keys["Region"]["West"].GetProperty("bigint").GetString());
        Assert.Equal("System.Int32", keys["Region"]["West"].GetProperty("type").GetString());
        // A key that throws is raised only if the browser orders by it; one the browser cannot order as .NET does is refused by name.
        Assert.Equal("No rank for Plums.", keys["Product"]["Plums"].GetProperty("threw").GetString());
        Assert.Contains("a key of type Version", keys["Product"]["Apples"].GetProperty("refused").GetString());
    }

    [Fact] // ADR-0412: a key crosses as a whole number that orders as .NET's CompareTo orders its type, exactly
    public async Task ADR0412_keys_of_each_ordered_type_cross_in_their_order()
    {
        object[] keys = [-1.5m, 0.1m, 2m, DateTime.MinValue.AddTicks(7), new DateOnly(2026, 10, 28), TimeSpan.FromTicks(-3), ulong.MaxValue, 'b',
            new Guid("00000000-0000-0000-0000-0000000000ff"), DayOfWeek.Friday, 0.1, true, "Wide"];
        var named = keys.Select((key, at) => (Name: $"K{at}", Key: key)).ToArray();
        var source = PivotSource.From(SalesData.Records, [
            .. named.Select(entry => new PivotField<Sale>(entry.Name, PivotFieldType.Text, s => s.Region) { OrderKey = _ => (IComparable)entry.Key }),
            .. SalesData.Fields.Skip(2),
        ]);
        Pivot(source);

        var query = PivotJson.Write(new PivotQuery(rows: [.. named.Select(entry => new PivotQueryField(entry.Name))]));
        var (answered, _) = KeysAndAnswer(await Bridge().Value.Aggregate(1, 1, query));

        var crossed = answered.GetProperty("orderKeys").EnumerateArray().Select(field => field.GetProperty("items")[0][1]).ToArray();
        Assert.Equal(["-15000000000000000000000000000", "1000000000000000000000000000", "20000000000000000000000000000", "7", "739916", "-3",
            "18446744073709551615", "98", "255", "5"], crossed.Take(10).Select(key => key.GetProperty("bigint").GetString()));
        Assert.Equal("0.1", crossed[10].GetProperty("number").GetString());
        Assert.True(crossed[11].GetProperty("boolean").GetBoolean());
        Assert.Equal("Wide", crossed[12].GetProperty("text").GetString());
    }

    [Fact] // ADR-0451, spine rule 6: a pivot disposed as it attached refuses what the browser's pivot asks only once that pivot was told to stop
    public async Task ADR0451_a_pivot_disposed_as_it_attached_refuses_its_questions_only_after_the_stop()
    {
        // As ExBoard's Shape did in the Upstream Watch's red of 2026-12-12: a refusal that reaches a pivot not yet told
        // it was stopped is its source failing, said on the page and raised there.
        var attaching = new LateAttach();
        _module.AddInvocationHandler(attaching);
        Pivot(SalesData.Bundled());
        var bridge = Bridge();

        await DisposeComponentsAsync();
        var asked = bridge.Value.Aggregate(1, 1, PivotJson.Write(new PivotQuery(rows: [new PivotQueryField("Region")])));

        Assert.False(asked.IsCompleted);
        var pivot = new StoppedPivot(() => asked.IsCompleted);
        attaching.SetResult(pivot);
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => asked);
        // The browser's pivot was told to stop before the question was answered.
        Assert.Equal([("dispose", false)], pivot.Invoked);
        Assert.False(Renderer.UnhandledException.IsCompleted);
    }

    // An attach the browser answers only when the test says, which bUnit's own setup of a module does not allow.
    private sealed class LateAttach() : JSRuntimeInvocationHandlerBase<IJSObjectReference>(invocation => invocation.Identifier == "attach", isCatchAllHandler: false)
    {
        public void SetResult(IJSObjectReference pivot) => SetResultBase(pivot);
    }

    // The browser's pivot as a test hands it back from a late attach: what it was told, and whether the question had
    // been answered by then.
    private sealed class StoppedPivot(Func<bool> answered) : IJSObjectReference
    {
        public List<(string Identifier, bool Answered)> Invoked { get; } = [];

        // BL0016 (net11.0) reads this fake's own answer as a JS interop call to guard: there is no browser here.
#pragma warning disable BL0016
        public ValueTask<TValue> InvokeAsync<TValue>(string identifier, object?[]? args) => Told<TValue>(identifier);

        public ValueTask<TValue> InvokeAsync<TValue>(string identifier, CancellationToken cancellationToken, object?[]? args) => Told<TValue>(identifier);
#pragma warning restore BL0016

        private ValueTask<TValue> Told<TValue>(string identifier)
        {
            Invoked.Add((identifier, answered()));
            return ValueTask.FromResult(default(TValue)!);
        }

        public ValueTask DisposeAsync() => ValueTask.CompletedTask;
    }

    [Fact] // ADR-0620: the report's name crosses as the Consumer set it
    public void ADR0620_the_reports_name_crosses_as_set()
    {
        Pivot(SalesData.Bundled(), ps => ps.Add(p => p.AriaLabel, "Sales by region"));

        var options = Parsed(Assert.Single(_module.Invocations["attach"]).Arguments[2]).GetProperty("options");
        Assert.Equal("Sales by region", options.GetProperty("ariaLabel").GetString());
    }

    [Fact] // ADR-1021 (VZ-86): a height that follows the rows is ExGrid's alone, and the pivot refuses it by name
    public void ADR1021_a_height_that_follows_the_rows_is_refused_by_name() =>
        Assert.Contains("ExGrid's ViewportHeight alone takes it (ADR-1021)", Assert.ThrowsAny<InvalidOperationException>(() =>
            Pivot(SalesData.Bundled(), ps => ps.Add(p => p.ViewportHeight, global::ExGrid.ViewportSize.Rows))).Message, StringComparison.Ordinal);

    [Fact] // ADR-0511: the pivot tells its Script Core the culture by the name that carries a Consumer's own conventions
    public void ADR0511_the_locale_carries_the_cultures_own_conventions()
    {
        var culture = global::ExGrid.Data.HeldCultures.With(CultureInfo.GetCultureInfo("de-CH"), new() { Number = new() { Group = "'" } });
        Pivot(SalesData.Bundled(), ps => ps.Add(p => p.Culture, culture));

        var options = Parsed(Assert.Single(_module.Invocations["attach"]).Arguments[2]).GetProperty("options");
        Assert.Equal("de-CH-x-exgrid-pmrg45ln-mjsxeir2-pmrgo4tp-ovyceorc-e4rh27i", options.GetProperty("locale").GetString());
    }

    [Fact] // ADR-0784
    public async Task The_Field_Lists_place_reaches_the_browser_in_either_order_and_when_it_leaves()
    {
        _pivot.SetupVoid("placeFieldList", _ => true).SetVoidResult();
        var place = new PivotFieldListPlace();
        var source = PivotSource.From(SalesData.Records, SalesData.Fields);

        // The place first, then the pivot, which says it was given one as it attaches.
        var list = Render<ExPivotFieldList>(ps => ps.Add(p => p.Place, place));
        var pivot = Pivot(source, ps => ps.Add(p => p.FieldListPlace, place));
        pivot.WaitForAssertion(() => Assert.Single(_pivot.Invocations["placeFieldList"]));
        Assert.True(Parsed(Assert.Single(_module.Invocations["attach"]).Arguments[2]).GetProperty("options").GetProperty("fieldListPlaced").GetBoolean());
        Assert.NotNull(_pivot.Invocations["placeFieldList"][0].Arguments[0]);

        // A second component takes the place over before the first is gone, whose going then says nothing.
        var again = Render<ExPivotFieldList>(ps => ps.Add(p => p.Place, place));
        pivot.WaitForAssertion(() => Assert.Equal(2, _pivot.Invocations["placeFieldList"].Count));
        await list.InvokeAsync(list.Instance.Dispose);
        await again.InvokeAsync(again.Instance.Dispose);
        pivot.WaitForAssertion(() => Assert.Equal(3, _pivot.Invocations["placeFieldList"].Count));
        Assert.Null(_pivot.Invocations["placeFieldList"][2].Arguments[0]);

        // Without a place, the browser is told to stand it beside the report again.
        pivot.Render(ps => ps.Add(p => p.FieldListPlace, null));
        pivot.WaitForAssertion(() => Assert.False(Parsed(_pivot.Invocations["update"][^1].Arguments[0]).GetProperty("options").TryGetProperty("fieldListPlaced", out _)));
    }

    [Fact] // ADR-0886
    public async Task ADR0886_a_print_and_a_picture_cross_with_their_options()
    {
        _pivot.Setup<string?>("print", _ => true).SetResult(null);
        _pivot.Setup<string>("picture", _ => true).SetResult("""{"picture":3}""");
        _pivot.Setup<IJSStreamReference>("takePicture", 3).SetResult(new Png([137, 80, 78, 71]));
        var cut = Pivot(SalesData.Bundled());

        await cut.InvokeAsync(() => cut.Instance.PrintAsync(new() { Title = "Sales", Paper = PivotPaper.Letter, Orientation = PivotPaperOrientation.Portrait }));
        var print = Parsed(Assert.Single(_pivot.Invocations["print"]).Arguments[0]);
        Assert.Equal(("Sales", "letter", "portrait"), (print.GetProperty("title").GetString(), print.GetProperty("paper").GetString(), print.GetProperty("orientation").GetString()));

        Assert.Equal([137, 80, 78, 71], await cut.InvokeAsync(() => cut.Instance.PictureAsync(new() { Scale = 2 })));
        Assert.Equal(2, Parsed(Assert.Single(_pivot.Invocations["picture"]).Arguments[0]).GetProperty("scale").GetDouble());
    }

    [Fact] // ADR-0886: neither is handed over cut or empty
    public async Task ADR0886_a_report_or_a_picture_refused_in_the_browser_is_thrown_by_name()
    {
        _pivot.Setup<string?>("print", _ => true).SetResult("""{"refused":"table","message":"Too many Leaves.","kind":"sourceRefused"}""");
        _pivot.Setup<string>("picture", _ => true).SetResult("""{"refused":"picture","message":"Too tall."}""");
        var cut = Pivot(SalesData.Bundled());

        var table = await Assert.ThrowsAsync<PivotTableException>(() => cut.InvokeAsync(() => cut.Instance.PrintAsync()));
        Assert.Equal(("Too many Leaves.", PivotReportRefusalKind.SourceRefused), (table.Message, table.Refusal?.Kind));
        var picture = await Assert.ThrowsAsync<PivotPictureException>(() => cut.InvokeAsync(() => cut.Instance.PictureAsync()));
        Assert.Equal("Too tall.", picture.Message);
        await Assert.ThrowsAsync<ArgumentOutOfRangeException>(() => cut.InvokeAsync(() => cut.Instance.PictureAsync(new() { Scale = 0 })));
    }

    [Fact] // ADR-0888
    public void ADR0888_the_custom_aggregations_offered_cross_as_the_data_they_are()
    {
        Pivot(SalesData.Bundled(), ps => ps.Add(p => p.CustomAggregations,
        [
            new("Average price", PivotExpression.Sum("Amount") / PivotExpression.Sum("Units")) { Fields = ["Amount"], NumberFormat = "0.00" },
            new("Range", PivotExpression.Max() - PivotExpression.Min()),
        ]));
        var options = Parsed(Assert.Single(_module.Invocations["attach"]).Arguments[2]).GetProperty("options");
        Assert.Equal(
            """[{"name":"Average price","expression":{"divide":[{"sum":"Amount"},{"sum":"Units"}]},"fields":["Amount"],"numberFormat":"0.00"},{"name":"Range","expression":{"subtract":["max","min"]}}]""",
            options.GetProperty("customAggregations").GetRawText());
    }

    [Fact] // ADR-0910 (PV-109)
    public void ADR0910_the_field_lists_folders_cross_in_their_order_and_with_the_folders_in_them()
    {
        Pivot(SalesData.Bundled(), ps => ps.Add(p => p.FieldFolders,
        [
            new("Trade", "Units") { Open = true, Folders = [new("Where", "Region")] },
        ]));
        var options = Parsed(Assert.Single(_module.Invocations["attach"]).Arguments[2]).GetProperty("options");
        Assert.Equal(
            """[{"name":"Trade","fields":["Units"],"folders":[{"name":"Where","fields":["Region"],"folders":[],"open":false}],"open":true}]""",
            options.GetProperty("fieldFolders").GetRawText());
    }

    [Fact] // ADR-0887
    public async Task ADR0887_saved_reports_cross_with_their_layouts_and_what_the_user_asks_comes_back()
    {
        var saved = new List<PivotSavedReport>();
        var deleted = new List<string>();
        // Changed in place, as a component keeps a list: the next render still tells the browser.
        var reports = new List<PivotSavedReport> { new("By region", new() { Rows = [new("Region")] }) };
        var cut = Pivot(SalesData.Bundled(), ps => ps.Add(p => p.SavedReports, reports).Add(p => p.OnSaveReport, saved.Add).Add(p => p.OnDeleteReport, deleted.Add));
        var options = Parsed(Assert.Single(_module.Invocations["attach"]).Arguments[2]).GetProperty("options");
        var sent = Assert.Single(options.GetProperty("savedReports").EnumerateArray());
        Assert.Equal(("By region", PivotLayoutJson.Write(reports[0].Layout)), (sent.GetProperty("name").GetString(), sent.GetProperty("layout").GetString()));
        Assert.Superset(new HashSet<string?> { "saveReport", "deleteReport" }, options.GetProperty("hears").EnumerateArray().Select(kind => kind.GetString()).ToHashSet());

        var layout = PivotLayoutJson.Write(new PivotLayout { Rows = [new("Country")] });
        await cut.InvokeAsync(() => Bridge().Value.Heard("saveReport", System.Text.Json.JsonSerializer.SerializeToElement(new { name = "Mine", layout })));
        await cut.InvokeAsync(() => Bridge().Value.Heard("deleteReport", System.Text.Json.JsonSerializer.SerializeToElement("By region")));
        cut.WaitForAssertion(() => Assert.Equal("By region", Assert.Single(deleted)));
        Assert.Equal("Mine", Assert.Single(saved).Name);
        Assert.Equal(layout, PivotLayoutJson.Write(saved[0].Layout));

        reports.Add(saved[0]);
        cut.Render();
        cut.WaitForAssertion(() => Assert.Equal(2, Parsed(_pivot.Invocations["update"][^1].Arguments[0]).GetProperty("options").GetProperty("savedReports").GetArrayLength()));
    }

    private sealed class Png(byte[] bytes) : IJSStreamReference
    {
        public long Length => bytes.Length;
        public ValueTask<Stream> OpenReadStreamAsync(long maxAllowedSize = 512000, CancellationToken cancellationToken = default) => new(new MemoryStream(bytes));
        public ValueTask DisposeAsync() => ValueTask.CompletedTask;
    }
}
