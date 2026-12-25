using ExGrid.Data;

namespace ExPivot.Engine;

/// <summary>
/// <c>PivotSource.From(records, fields)</c>: the bundled source over records in memory read through
/// untyped accessors, and the reference implementation (ADR-0066). The records are read once, on
/// the first question and in slices, into a Snapshot (<see cref="RecordColumns{TRecord}"/>), and
/// every question is answered from it by the engine's rules (ADR-0060), as
/// <see cref="SnapshotPivotSource"/> answers. The records behind a cell carry the values the
/// accessors read, and the records themselves.
///
/// <para>Its Source Version is fixed for the instance: the records are one state of the data, and
/// a new list is a new source. It works in slices (<see cref="PivotSlicing"/>).</para>
/// </summary>
internal sealed class RecordPivotSource<TRecord> : PivotSource
{
    private readonly IReadOnlyList<TRecord> _records;
    private readonly PivotField<TRecord>[] _fields;
    private readonly PivotSlicing _slicing;
    private readonly Lock _gate = new();
    private Task<(Snapshot Snapshot, Dictionary<string, FieldBinding> Bindings)>? _data;

    public RecordPivotSource(IReadOnlyList<TRecord> records, IReadOnlyList<PivotField<TRecord>> fields, PivotSlicing slicing)
    {
        ArgumentNullException.ThrowIfNull(records);
        Declared(fields);
        _fields = [.. fields];
        _records = records;
        _slicing = slicing ?? throw new ArgumentNullException(nameof(slicing));
        SourceVersion = Guid.NewGuid().ToString("N");
    }

    /// <summary>The one state of the data this source answers under.</summary>
    public string SourceVersion { get; }

    public override IReadOnlyList<PivotField> Fields => _fields;

    public override PivotSourceFeatures Features => PivotSourceFeatures.All;

    public override async ValueTask<PivotAnswer> AggregateAsync(PivotQuery query, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(query);
        cancellationToken.ThrowIfCancellationRequested();
        if (Refusal(query) is { } refusal)
            return PivotAnswer.Refused(refusal);
        var (snapshot, bindings) = await DataAsync(cancellationToken).ConfigureAwait(false);
        var pass = new AggregationPass(snapshot, bindings, query, keepRows: false, _slicing.RowsRead);
        // The answer is assembled in the slices the pass goes on in (PV-40).
        var slicer = Slicer.Of(_slicing, cancellationToken);
        await slicer.PassAsync(pass.RowCount, pass.Step).ConfigureAwait(false);
        await pass.CompleteAsync(slicer).ConfigureAwait(false);
        var answer = await pass.AnswerAsync(SourceVersion, slicer).ConfigureAwait(false);
        // Past the cap, a question with levels is answered with the cells it shows (ADR-0370 section 3).
        if (pass.Refusal is { Kind: PivotSourceRefusalKind.TooManyLeaves } && query.Levels is not null)
            answer = await PivotLevelAnswers.AnswerAsync(snapshot, bindings, query, _slicing.RowsRead, SourceVersion, slicer).ConfigureAwait(false);
        return answer;
    }

    /// <summary>The same answer, in one pass on the calling thread — for the engine's own
    /// synchronous entry points.</summary>
    public PivotAnswer Aggregate(PivotQuery query)
    {
        if (Refusal(query) is { } refusal)
            return PivotAnswer.Refused(refusal);
        var (snapshot, bindings) = Data();
        var pass = new AggregationPass(snapshot, bindings, query, keepRows: false, null);
        pass.Step(0, pass.RowCount);
        pass.Complete();
        var answer = pass.Answer(SourceVersion);
        if (pass.Refusal is { Kind: PivotSourceRefusalKind.TooManyLeaves } && query.Levels is not null)
            answer = Slicer.Run(PivotLevelAnswers.AnswerAsync(snapshot, bindings, query, null, SourceVersion, Slicer.Unsliced));
        return answer;
    }

    public override async ValueTask<PivotItemPage> ItemsAsync(PivotItemsQuery query, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(query);
        cancellationToken.ThrowIfCancellationRequested();
        if (Refusal(query) is { } refusal)
            return PivotItemPage.Refused(refusal);
        if (query.SourceVersion != SourceVersion)
            return PivotItemPage.Refused(PivotSourceRefusal.SourceVersionNotHeld(query.SourceVersion));
        var (snapshot, bindings) = await DataAsync(cancellationToken).ConfigureAwait(false);
        var pass = new ItemsPass(snapshot, FieldBinding.Under(bindings, query.Group is { } group ? [group] : [])[query.Field], _slicing.RowsRead);
        await Slicer.Of(_slicing, cancellationToken).PassAsync(pass.RowCount, pass.Step).ConfigureAwait(false);
        return pass.Page(query, SourceVersion);
    }

    public override async ValueTask<PivotItemCounts> ItemCountsAsync(CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();
        var (snapshot, bindings) = await DataAsync(cancellationToken).ConfigureAwait(false);
        var slicer = Slicer.Of(_slicing, cancellationToken);
        var counts = new Dictionary<string, int>(_fields.Length, StringComparer.Ordinal);
        foreach (var field in _fields)
        {
            var pass = new ItemsPass(snapshot, bindings[field.Name], _slicing.RowsRead);
            await slicer.PassAsync(pass.RowCount, pass.Step).ConfigureAwait(false);
            counts.Add(field.Name, pass.Count());
        }
        return new PivotItemCounts(SourceVersion, counts);
    }

    /// <summary>Every Item of a field over all the records, first spellings kept, in its groups where
    /// <paramref name="groups"/> name it (ADR-0783) — for the engine's own synchronous entry points.</summary>
    public FieldItems AllItems(string field, IReadOnlyList<PivotFieldGroup> groups)
    {
        var (snapshot, bindings) = Data();
        var pass = new ItemsPass(snapshot, FieldBinding.Under(bindings, groups.Named(field) is { } group ? [group] : [])[field], null);
        return pass.Step(0, pass.RowCount) ? new(pass.Keys(), pass.WholeNumbers, null) : new([], false, pass.Refusal);
    }

    public override async ValueTask<PivotDetailPage> DetailsAsync(PivotDetailsQuery query, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(query);
        cancellationToken.ThrowIfCancellationRequested();
        if (Refusal(query) is { } refusal)
            return PivotDetailPage.Refused(refusal);
        if (query.SourceVersion != SourceVersion)
            return PivotDetailPage.Refused(PivotSourceRefusal.SourceVersionNotHeld(query.SourceVersion));
        var (snapshot, bindings) = await DataAsync(cancellationToken).ConfigureAwait(false);
        var pass = new DetailsPass(snapshot, bindings, query, _slicing.RowsRead);
        await Slicer.Of(_slicing, cancellationToken).PassAsync(pass.RowCount, pass.Step).ConfigureAwait(false);
        var records = new PivotDetailRecord[pass.Matches.Count];
        var values = new object?[_fields.Length];
        for (var i = 0; i < records.Length; i++)
        {
            // The records are the Snapshot's rows, in order: a row's position is its record's index.
            var record = _records[pass.Matches[i].Position];
            for (var f = 0; f < _fields.Length; f++)
                values[f] = _fields[f].Value(record);
            records[i] = new PivotDetailRecord(values, record);
        }
        return new PivotDetailPage(SourceVersion, _fields, query.Start, pass.Total, records);
    }

    /// <summary>The records behind a cell, all of them, on the calling thread, whatever the
    /// question's version — for the engine's own synchronous entry points, which hand it the
    /// records they mean.</summary>
    public IReadOnlyList<TRecord> RecordsBehind(PivotDetailsQuery query)
    {
        if (Refusal(query) is { } refusal)
            throw new InvalidOperationException(refusal.Message);
        var (snapshot, bindings) = Data();
        var pass = new DetailsPass(snapshot, bindings, query, null);
        pass.Step(0, pass.RowCount);
        return [.. pass.Matches.Select(match => _records[match.Position])];
    }

    /// <summary>Nothing to refresh: the records are one state of the data, and a new list is a
    /// new source (ADR-0066).</summary>
    public override ValueTask RefreshAsync(CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();
        return ValueTask.CompletedTask;
    }

    // The Snapshot, read in slices on the first question. A question cancelled while it is read
    // stops waiting for it, and the read carries on for the next question; a read that failed —
    // an accessor that threw — fails every question, naming the row and the field.
    private async ValueTask<(Snapshot, Dictionary<string, FieldBinding>)> DataAsync(CancellationToken cancellationToken)
    {
        Task<(Snapshot Snapshot, Dictionary<string, FieldBinding> Bindings)> data;
        lock (_gate)
            data = _data ??= RecordColumns<TRecord>.BuildAsync(_records, _fields, _slicing);
        return await data.WaitAsync(cancellationToken).ConfigureAwait(false);
    }

    private (Snapshot, Dictionary<string, FieldBinding>) Data()
    {
        lock (_gate)
        {
            if (_data is { IsCompletedSuccessfully: true } done)
                return done.Result;
            var built = RecordColumns<TRecord>.Build(_records, _fields);
            _data = Task.FromResult(built);
            return built;
        }
    }
}
