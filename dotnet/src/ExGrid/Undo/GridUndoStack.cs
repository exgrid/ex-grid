namespace ExGrid.Undo;

/// <summary>
/// The bundled undo stack (ADR-0790). Hand the same object to the source's <see cref="InMemoryGridSource{TRow}.History"/>,
/// which records the user's writes in it, and to the grid's <c>History</c>, which asks it on Ctrl+Z, Ctrl+Y and
/// Ctrl+Shift+Z.
///
/// <para>A step is one gesture, however many rows it wrote. A new step empties what could be redone. Live data is no
/// step.</para>
///
/// <para>The Consumer makes it and owns it, one for a circuit: it is one stack for whatever the Consumer hands it to, so a
/// row added by a dialog and a cell edited in the grid are undone in the order they happened. It is used on the context
/// its grids render on, without locks, as a source is (ADR-0018).</para>
/// </summary>
public sealed class GridUndoStack : IGridHistory
{
    private readonly int _limit;
    private readonly List<IReadOnlyList<IStepPart>> _undo = [];
    private readonly List<IReadOnlyList<IStepPart>> _redo = [];
    // The step being recorded, and how many AsOneStep it is inside.
    private List<IStepPart>? _open;
    private int _depth;
    // True in the flow of a part being taken, across what it awaits: what it writes is no step.
    private readonly AsyncLocal<bool> _taking = new();
    // The step last asked for, which the next one waits for; and how many times the stack was written to or emptied.
    private Task _last = Task.CompletedTask;
    private int _written;
    private int _cleared;
    // What the listeners were last told can be undone and redone.
    private (bool, bool) _said;

    /// <summary>An empty stack.</summary>
    /// <param name="limit">The most steps it holds, the oldest dropped past it. Every step unless given, as ExSheet holds
    /// them.</param>
    /// <exception cref="ArgumentOutOfRangeException"><paramref name="limit"/> is less than 1.</exception>
    public GridUndoStack(int? limit = null)
    {
        if (limit < 1)
            throw new ArgumentOutOfRangeException(nameof(limit), limit, "An undo stack holds at least 1 step (ADR-0790).");
        _limit = limit ?? int.MaxValue;
    }

    /// <summary>Whether there is a step to undo. False while a step is still being made.</summary>
    public bool CanUndo => _undo.Count > 0 && _depth == 0;

    /// <summary>Whether there is a step to redo. False while a step is still being made.</summary>
    public bool CanRedo => _redo.Count > 0 && _depth == 0;

    /// <summary>Raised on every change to what can be undone and redone: for a button outside the grid.</summary>
    public event Action? Changed;

    /// <summary>
    /// Undoes the last step: everything it wrote, or nothing of it. One that cannot be taken back, a row it wrote having
    /// been changed since, is refused by the row and the column that stopped it, and dropped, so the next undo reaches the
    /// step before. One that fails leaves the stack, and what it had taken back, as they were.
    ///
    /// <para>Asked again while a step waits for its answer, it takes the step before once that one is done, so two presses
    /// undo two steps however fast.</para>
    /// </summary>
    /// <exception cref="InvalidOperationException">Asked by a step as it is undone or redone.</exception>
    public Task<GridStepOutcome> UndoAsync() => Ask(GridStepDirection.Undo);

    /// <summary>Does again the step last undone, under the same rules.</summary>
    /// <exception cref="InvalidOperationException">Asked by a step as it is undone or redone.</exception>
    public Task<GridStepOutcome> RedoAsync() => Ask(GridStepDirection.Redo);

    /// <summary>
    /// Records a step of the Consumer's own, already done: something done outside the grid's source, a row added by a
    /// dialog say. Inside <see cref="AsOneStepAsync"/> it joins the step being made. What a step writes as it is undone or
    /// redone is not recorded.
    /// </summary>
    /// <param name="undo">Takes it back.</param>
    /// <param name="redo">Does it again.</param>
    public void Record(Action undo, Action redo)
    {
        ArgumentNullException.ThrowIfNull(undo);
        ArgumentNullException.ThrowIfNull(redo);
        RecordPart(new OwnPart(direction =>
        {
            (direction == GridStepDirection.Undo ? undo : redo)();
            return Task.FromResult(GridStepOutcome.Done);
        }));
    }

    /// <summary>Records a step whose two halves are waited for: an edit a server holds, say, undone by asking the
    /// server.</summary>
    /// <param name="undo">Takes it back.</param>
    /// <param name="redo">Does it again.</param>
    public void Record(Func<Task> undo, Func<Task> redo)
    {
        ArgumentNullException.ThrowIfNull(undo);
        ArgumentNullException.ThrowIfNull(redo);
        RecordPart(new OwnPart(async direction =>
        {
            await (direction == GridStepDirection.Undo ? undo : redo)();
            return GridStepOutcome.Done;
        }));
    }

    /// <summary>Records a step whose two halves may be refused, by a server that checks what the step would write over: one
    /// that answers <see cref="GridStepOutcome.Refused"/> has done nothing, and is dropped.</summary>
    /// <param name="undo">Takes it back.</param>
    /// <param name="redo">Does it again.</param>
    public void Record(Func<Task<GridStepOutcome>> undo, Func<Task<GridStepOutcome>> redo)
    {
        ArgumentNullException.ThrowIfNull(undo);
        ArgumentNullException.ThrowIfNull(redo);
        RecordPart(new OwnPart(direction => (direction == GridStepDirection.Undo ? undo : redo)()));
    }

    /// <summary>
    /// Runs <paramref name="write"/>; everything recorded meanwhile is one step. Inside another, it is part of that one.
    /// One that fails leaves what was written as a step, since those rows were written; one that writes nothing makes no
    /// step.
    /// </summary>
    /// <param name="write">The write, run once.</param>
    public void AsOneStep(Action write)
    {
        ArgumentNullException.ThrowIfNull(write);
        if (_taking.Value)
        {
            write();
            return;
        }
        _depth++;
        try
        {
            write();
        }
        finally
        {
            Close();
        }
    }

    /// <summary>
    /// Runs <paramref name="write"/>; everything recorded until it completes is one step, as in
    /// <see cref="AsOneStep"/>.
    /// </summary>
    /// <param name="write">The write, run once.</param>
    public Task AsOneStepAsync(Func<Task> write)
    {
        ArgumentNullException.ThrowIfNull(write);
        if (_taking.Value)
            return write();
        _depth++;
        Task answer;
        try
        {
            answer = write();
        }
        catch
        {
            Close();
            throw;
        }
        if (answer.IsCompleted)
        {
            Close();
            return answer;
        }
        // Told only of a step still being made: a button that went disabled and back within one call would drop the
        // keyboard that is on it.
        TellMoved();
        return CloseAfterAsync(answer);
    }

    /// <summary>Forgets every step, for a page that shows other data.</summary>
    public void Clear()
    {
        if (_undo.Count == 0 && _redo.Count == 0 && _open is null)
            return;
        _cleared++;
        _undo.Clear();
        _redo.Clear();
        _open?.Clear();
        Tell();
    }

    /// <summary>Whether what is written now is a step of the user's, and not one being undone or redone.</summary>
    internal bool Records => !_taking.Value;

    /// <summary>The parts of the step being made, for a source that adds to its own.</summary>
    internal IReadOnlyList<IStepPart> OpenParts => _open ?? (IReadOnlyList<IStepPart>)[];

    /// <summary>Records a part of a step: of the one being made, or a step by itself.</summary>
    internal void RecordPart(IStepPart part)
    {
        if (_taking.Value)
            return;
        if (_depth > 0)
        {
            (_open ??= []).Add(part);
            return;
        }
        Push([part]);
    }

    private void Push(IReadOnlyList<IStepPart> step)
    {
        foreach (var part in step)
            part.Sealed();
        _undo.Add(step);
        _written++;
        if (_undo.Count > _limit)
            _undo.RemoveAt(0);
        _redo.Clear();
        Tell();
    }

    private async Task CloseAfterAsync(Task answer)
    {
        try
        {
            await answer;
        }
        finally
        {
            Close();
        }
    }

    private void Close()
    {
        _depth--;
        if (_depth == 0)
        {
            var made = _open;
            _open = null;
            if (made is { Count: > 0 })
            {
                Push(made);
                return;
            }
        }
        TellMoved();
    }

    // Told only where the answer moved since the listeners were last told: a step of no write is not heard.
    private void TellMoved()
    {
        if ((CanUndo, CanRedo) != _said)
            Tell();
    }

    private void Tell()
    {
        _said = (CanUndo, CanRedo);
        Changed?.Invoke();
    }

    private Task<GridStepOutcome> Ask(GridStepDirection direction)
    {
        // It would wait for itself.
        if (_taking.Value)
            throw new InvalidOperationException("A step is being undone or redone, and takes no other inside it (ADR-0790).");
        var asked = _last.IsCompleted ? TakeAsync(direction) : AfterAsync(_last, direction);
        _last = asked;
        return asked;
    }

    private async Task<GridStepOutcome> AfterAsync(Task before, GridStepDirection direction)
    {
        // The one who asked for the step before hears its failure; this one waits for its end alone.
        await before.ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing | ConfigureAwaitOptions.ContinueOnCapturedContext);
        return await TakeAsync(direction);
    }

    private async Task<GridStepOutcome> TakeAsync(GridStepDirection direction)
    {
        var (from, to) = direction == GridStepDirection.Undo ? (_undo, _redo) : (_redo, _undo);
        if (from.Count == 0 || _depth > 0)
            return GridStepOutcome.Nothing;
        var step = from[^1];
        IReadOnlyList<IStepPart> parts = direction == GridStepDirection.Undo ? [.. step.Reverse()] : step;
        // Every part that can say so before anything is done is asked first: most refusals then write nothing at all.
        var refusal = parts.Select(part => Within(() => part.Check(direction))).FirstOrDefault(said => said is not null);
        // Out of the stack while it is taken, so what is written meanwhile stands above where it was.
        from.RemoveAt(from.Count - 1);
        var place = from.Count;
        var (written, cleared) = (_written, _cleared);
        var after = new List<Action>();
        if (refusal is null)
        {
            try
            {
                var taking = TakePartsAsync(parts, direction, after);
                if (!taking.IsCompleted)
                    Tell();
                refusal = await taking;
            }
            catch
            {
                // As it was: the step back in its place, unless what was written meanwhile emptied what could be redone.
                if (_cleared == cleared && (direction == GridStepDirection.Undo || _written == written))
                    from.Insert(Math.Min(place, from.Count), step);
                Tell();
                throw;
            }
        }
        // A write made while the step was out came after it, and empties what could be redone, as any write does.
        if (refusal is null && _cleared == cleared)
        {
            if (direction == GridStepDirection.Redo)
            {
                to.Insert(Math.Max(0, to.Count - (_written - written)), step);
                if (to.Count > _limit)
                    to.RemoveAt(0);
            }
            else if (_written == written)
            {
                to.Add(step);
            }
        }
        Tell();
        if (refusal is not null)
            return refusal;
        foreach (var told in after)
            told();
        return GridStepOutcome.Done;
    }

    // The parts in turn, each waited for. One that refuses or fails has those before it put back, last first: a step is
    // taken whole or not at all.
    private async Task<GridStepOutcome?> TakePartsAsync(IReadOnlyList<IStepPart> parts, GridStepDirection direction, List<Action> after)
    {
        for (var at = 0; at < parts.Count; at++)
        {
            PartTaken taken;
            try
            {
                taken = await Within(() => parts[at].TakeAsync(direction, puttingBack: false));
            }
            catch
            {
                await PutBackAsync(parts, at - 1, direction);
                throw;
            }
            if (taken.Refusal is { } refusal)
            {
                await PutBackAsync(parts, at - 1, direction);
                return refusal;
            }
            if (taken.After is { } told)
                after.Add(told);
        }
        return null;
    }

    // The parts up to `last` put back, last first. One that cannot be leaves the step half taken, which is said.
    private async Task PutBackAsync(IReadOnlyList<IStepPart> parts, int last, GridStepDirection taken)
    {
        var back = taken == GridStepDirection.Undo ? GridStepDirection.Redo : GridStepDirection.Undo;
        for (var at = last; at >= 0; at--)
        {
            var put = await Within(() => parts[at].TakeAsync(back, puttingBack: true));
            if (put.Refusal is not null)
            {
                throw new InvalidOperationException(
                    "A step was refused or failed part of the way, and what it had already done could not be put back (ADR-0790).");
            }
        }
    }

    // Set for the flow `run` starts, which keeps it across what it awaits, and not for the one that called.
    private T Within<T>(Func<T> run)
    {
        _taking.Value = true;
        try
        {
            return run();
        }
        finally
        {
            _taking.Value = false;
        }
    }

    // A step of the Consumer's own.
    private sealed class OwnPart(Func<GridStepDirection, Task<GridStepOutcome>> take) : IStepPart
    {
        public async ValueTask<PartTaken> TakeAsync(GridStepDirection direction, bool puttingBack)
        {
            var outcome = await take(direction);
            return new PartTaken(outcome.Result == GridStepResult.Refused ? outcome : null);
        }
    }
}
