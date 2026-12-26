// The Grid Source a Blazor ExGrid hands its Script Core (ADR-0350 sections 7 and 16): .NET's own source, the
// Consumer's IGridSource, seen from the browser. Its state is what .NET last sent, the same object until it
// sends another, and what the grid tells a source crosses to .NET in the order the grid tells it. A Sort or Filter
// the grid asks for is its state's at once, loading, until .NET sends a state taken after it, as a FetchingSource's
// is: what reads the query next never reads the one before it (the spine's sixth rule). The source stays the
// Consumer's: it sorts, filters and answers in .NET, and the grid neither holds nor executes.

import {
    engineFilterOf, readGridQueryJson, RowHeights, RowMarkCounts, type DistinctValues, type GridFilter, type GridFindAllPage, type GridFindAllRequest, type GridFindRequest, type GridFindResult, type GridRowFit, type GridRowFitTerms, type GridRowsReading, type GridSource,
    type GridSourceState, type GridRestoredRun, type GridStepDirection, type GridSummaryRequest, type GridSummaryResult, type QueryColumn, type RowKey, type RowHeightRun, type RowKeyOf, type RowRange, type SortSpec,
} from '@ex-grid/core';
import { nextTask } from '../../shared/src/in-slices';
import { LostCall } from './input-numbers';
import { filterText, sortsText } from './wire-query';
import type { BlazorRow, ColumnSet, RowSet, WireRow } from './wire-rows';
import { valueOf } from './wire-values';

/** What the bridge asks of the .NET object a Blazor ExGrid hands it: Blazor's `DotNetObjectReference`. */
export interface DotNetHandle {
    invokeMethodAsync(method: string, ...args: readonly unknown[]): Promise<unknown>;
}

/** The source's state as .NET sends it, numbered `seq` in the order .NET sends what carries rows. `query` is the
 * Sort and Filter in force, as the C# core's `GridViewStateJson.WriteQuery` writes them. */
export interface WireState {
    readonly seq: number;
    /** The columns' number the window's rows were read by. */
    readonly cv: number;
    readonly window: readonly WireRow[];
    readonly windowStart: number;
    readonly totalCount: number | null;
    readonly loading: boolean;
    /** Whether the last answer the source asked for failed; left out where it did not. */
    readonly failed?: true;
    readonly rowSequenceVersion: number;
    readonly query: string;
    /** The last Sort or Filter this source asked .NET for that `query` has taken in, by the source's own count. */
    readonly asked: number;
    /** .NET's clock as it wrote the message, in milliseconds since the epoch, where its rows carry change times
     * (ADR-0068): the browser reads them on its own clock by the difference. */
    readonly now?: number;
    /** The Row Marks' counts as .NET's marks answer them, where the grid has Row Marks (ADR-0043): `null` while they
     * are not known, and the grid claims nothing then. */
    readonly markCounts?: WireMarkCounts | null;
    /** The row of the key the grid holds, where .NET's Window holds it past the rows sent, at its place in the result
     * (ADR-0440 section 5). */
    readonly beyond?: readonly { readonly at: number; readonly row: WireRow }[];
    /** The Pinned Rows the grid asked for that the rows sent do not hold, each at its place in the result, where .NET's
     * source has them (ADR-0600). */
    readonly pinned?: readonly { readonly at: number; readonly row: WireRow }[];
    /** The groups that reach the rows sent, where .NET's source says so (`IGroupSpansSource`, ADR-0711), with the row of
     * each that starts before them. */
    readonly groupSpans?: {
        readonly levels: number;
        readonly spans: readonly { readonly at: number; readonly through: number; readonly row?: WireRow }[];
    };
    /** The cells the last undo or redo put back, where .NET's source says so (`IRestoringSource`, ADR-0790): sent once
     * for each step, with the Window the cells stand in. */
    readonly restored?: { readonly direction: GridStepDirection; readonly runs: readonly GridRestoredRun[]; readonly hidden: boolean; readonly wentFrom?: number };
    /** Which heights of its own .NET's source names for the result's rows (`IRowHeightsSource`, ADR-0870), by the version
     * they were sent under; absent where every row stands at the grid's. */
    readonly heights?: number;
    /** Those heights, in the first state under their version: three numbers a run, the rows between it and the run before,
     * how many rows it holds, and their height. */
    readonly rowHeights?: readonly number[];
    /** The Row Panels .NET's source has open (`IRowPanelsSource`, ADR-0876), by their version as `heights` are; absent for
     * none. */
    readonly panels?: number;
    /** Their heights, in the first state under their version, written as `rowHeights` are. */
    readonly panelHeights?: readonly number[];
}

/** Row Marks' counts, as .NET's `RowMarkCounts` holds them. */
export interface WireMarkCounts {
    readonly markedInResult: number;
    readonly rowsInResult: number;
    readonly markedOutsideResult: number;
}

/** What .NET says of its source once, when the grid is attached: whether it names its rows by a Row Key, and
 * whether it vouches that no Window holds a row twice (ADR-0140, ADR-0141). */
export interface WireSourceTraits {
    /** Which of the component's sources this is, counted from 1: what it asks of .NET names it, so .NET answers
     * a source the Consumer has since replaced with nothing it would act on. */
    readonly generation: number;
    readonly rowKey: boolean;
    readonly vouchesDistinctRows: boolean;
    /** Whether the source answers a Find step (`IGridSource.CanFind`, ADR-0055): where it does not, Ctrl+F is refused. */
    readonly finds: boolean;
    /** Whether the source lists every match (`IGridSource.CanFindAll` beside `CanFind`, ADR-0470): where it does not,
     * the find panel offers no Find All. */
    readonly findsAll?: boolean;
    /** Whether the source answers a Selection Summary (`IGridSource.CanSummarize`, ADR-0130). */
    readonly summarizes?: boolean;
    /** Whether the source hands Pinned Rows wherever its Window stands (`IPinnedRowsSource`, ADR-0600): where it does
     * not, the grid refuses Pinned Rows by name. */
    readonly pinsRows?: boolean;
    /** Whether the source's rows grow to show their wrapped cells whole (`IRowFitSource`, ADR-0872): where it does not, a
     * row keeps the height it had, and shows the lines that holds. */
    readonly fitsRows?: boolean;
}

/** What .NET counts the lines of the wrapped columns by (ADR-0872): the terms as the grid hands them, with each glyph's
 * regular and bold width beside its code point, since a measured font holds hundreds of them. */
interface WireRowFit extends Pick<GridRowFitTerms, 'rowHeightPx' | 'linePitchPx' | 'linesInRow' | 'columns'> {
    readonly text: Omit<GridRowFitTerms['text'], 'glyphWidths'>;
    readonly boldText: Omit<GridRowFitTerms['text'], 'glyphWidths'>;
    readonly glyphs: readonly (readonly [codePoint: number, regularPx: number, boldPx: number])[];
}

function rowFitOf({ text: { glyphWidths, ...text }, boldText: { glyphWidths: boldWidths, ...boldText }, ...rest }: GridRowFitTerms): WireRowFit {
    return {
        ...rest, text, boldText,
        glyphs: Object.entries(glyphWidths).map(([point, regularPx]) => {
            const boldPx = boldWidths[Number(point)];
            if (boldPx === undefined) throw new Error(`Internal: the font's glyph ${point} was measured at the regular weight and not at the bold one.`);
            return [Number(point), regularPx, boldPx];
        }),
    };
}

/** A Find step asked of .NET's source, the one numbered `generation` (ADR-0055). */
export type FindOf = (generation: number, request: GridFindRequest, signal: AbortSignal) => Promise<GridFindResult>;

/** A page of a Find All asked of .NET's source, the one numbered `generation` (ADR-0470). */
export type FindAllOf = (generation: number, request: GridFindAllRequest, signal: AbortSignal) => Promise<GridFindAllPage>;

/** A Selection Summary asked of .NET's source, the one numbered `generation`, or of the component's `OnSummarize` where
 * `generation` is undefined (ADR-0130). */
export type SummarizeOf = (generation: number | undefined, request: GridSummaryRequest, signal: AbortSignal) => Promise<GridSummaryResult>;

/** A part of the rows .NET answered a question with (ADR-0980), of the `of` it answered in all: whole rows in a message that
 * carries rows, numbered `seq`, or for a copy the values of its columns alone. */
type RowsPart = { readonly cv: number; readonly of: number } & (
    | { readonly seq: number; readonly rows: readonly WireRow[]; readonly cells?: undefined }
    | { readonly rows?: undefined; readonly cells: readonly unknown[] });

let requests = 0;

/** The Sort or Filter of a request, as it stands in the state. */
type Query = Partial<Pick<GridSourceState<BlazorRow>, 'sorts' | 'filter'>>;

/** .NET's Grid Source, read in the browser. */
export class DotNetSource implements GridSource<BlazorRow> {
    readonly #dotnet: DotNetHandle;
    readonly #rows: RowSet;
    readonly #columns: ColumnSet;
    readonly #listeners = new Set<() => void>();
    /** Which of the component's sources this is, as .NET counts them. */
    readonly generation: number;
    #state: GridSourceState<BlazorRow>;
    // The state as .NET last sent it, and the Sorts and Filters asked for since, numbered by #queries, that it has not
    // yet taken in, in the order asked.
    #sent: GridSourceState<BlazorRow>;
    #queries = 0;
    #requests: { readonly asked: number; readonly query: Query }[] = [];
    readonly rowKey?: RowKeyOf<BlazorRow>;
    readonly vouchesDistinctRows: boolean;
    /** A Find step, answered by .NET's source where it searches: the core refuses Ctrl+F where this is absent. */
    readonly find?: (request: GridFindRequest, signal: AbortSignal) => Promise<GridFindResult>;
    /** A page of a Find All, answered by .NET's source where it lists every match (ADR-0470). */
    readonly findAll?: (request: GridFindAllRequest, signal: AbortSignal) => Promise<GridFindAllPage>;
    /** A Selection Summary, answered by .NET's source where it summarises: none is asked where this is absent. */
    readonly summarize?: (request: GridSummaryRequest, signal: AbortSignal) => Promise<GridSummaryResult>;
    #markCounts: RowMarkCounts | undefined;
    #heights: SentHeights | undefined;
    #panels: SentHeights | undefined;
    /** Tells .NET the Pinned Rows the grid holds, where .NET's source hands them (ADR-0600): the core refuses Pinned
     * Rows where this is absent. */
    readonly setPinnedRows?: (leading: number, trailing: number) => void;
    /** Tells .NET what the wrapped columns' lines are counted by, where .NET's source fits its rows (ADR-0872). */
    readonly setRowFit?: (fit: GridRowFit<BlazorRow> | undefined) => void;
    // The Focus's position, the rows the grid last asked for, and the position .NET was last told (ADR-0051).
    #position: number | undefined;
    #range: RowRange | undefined;
    #positionTold: number | undefined;
    #stopped = false;

    constructor(dotnet: DotNetHandle, rows: RowSet, columns: ColumnSet, traits: WireSourceTraits, find: FindOf, summarize?: SummarizeOf, findAll?: FindAllOf) {
        this.#dotnet = dotnet;
        this.#rows = rows;
        this.#columns = columns;
        this.generation = traits.generation;
        this.vouchesDistinctRows = traits.vouchesDistinctRows;
        if (traits.rowKey) this.rowKey = keyOf;
        if (traits.finds) this.find = (request, signal) => find(this.generation, request, signal);
        if (traits.findsAll === true) {
            if (!traits.finds || findAll === undefined) throw new TypeError('Internal: .NET said its source lists every match, and nothing here asks it, or it does not find.');
            this.findAll = (request, signal) => findAll(this.generation, request, signal);
        }
        if (traits.summarizes === true) {
            if (summarize === undefined) throw new TypeError('Internal: .NET said its source summarises, and nothing here asks it.');
            this.summarize = (request, signal) => summarize(this.generation, request, signal);
        }
        if (traits.pinsRows === true) {
            this.setPinnedRows = (leading, trailing) => {
                void this.#dotnet.invokeMethodAsync('SetPinnedRows', this.generation, leading, trailing);
            };
        }
        if (traits.fitsRows === true) {
            this.setRowFit = fit => {
                // A grid that goes lets its source go: .NET, which let go of the grid, has done so already.
                if (this.#stopped) return;
                void this.#dotnet.invokeMethodAsync('SetRowFit', this.generation, fit === undefined ? null : rowFitOf(fit.terms));
            };
        }
        this.#sent = Object.freeze({
            window: Object.freeze([]), windowStart: 0, totalCount: undefined, loading: true, rowSequenceVersion: 0, sorts: Object.freeze([]), filter: undefined,
        });
        this.#state = this.#sent;
    }

    /** Tells .NET nothing more of the grid: it has let go of the bridge. */
    stop(): void {
        this.#stopped = true;
    }

    /** Takes the state .NET sent, and tells everyone who listens. */
    take(state: WireState): void {
        // .NET sends columns before any state read by them, and with one when they change.
        if (state.cv !== this.#columns.version) throw new Error(`Internal: .NET sent rows read by columns ${state.cv}, and the grid has columns ${this.#columns.version}.`);
        const query = readGridQueryJson(state.query);
        // A new object for each step .NET says, and the same one in every state until the next (ADR-0790).
        const restored = state.restored === undefined ? this.#sent.restored : Object.freeze({
            direction: state.restored.direction, rows: Object.freeze([]),
            cells: Object.freeze({ runs: Object.freeze(state.restored.runs), hidden: state.restored.hidden }),
            ...(state.restored.wentFrom === undefined ? {} : { wentFrom: state.restored.wentFrom }),
        });
        const filter = engineFilterOf(query.filter, name => this.#columns.columns.find(column => column.name === name));
        // The browser's clock less .NET's, read as the message is taken in: change times .NET read cross onto this one.
        const clockOffset = state.now === undefined ? 0 : performance.timeOrigin + performance.now() - state.now;
        const counts = state.markCounts;
        this.#markCounts = counts === undefined || counts === null ? undefined : new RowMarkCounts(counts);
        // The rows past the slice are read in the same message as the slice, so each row is one object whichever it is in.
        const beyond = state.beyond ?? []; // oxlint-disable-line ex-grid/no-stand-in-default -- .NET sends none while the grid holds no row past the rows sent
        const pinned = state.pinned ?? []; // oxlint-disable-line ex-grid/no-stand-in-default -- .NET sends none where no Pinned Row lies past the rows sent
        const groups = state.groupSpans;
        const heads = groups === undefined ? [] : groups.spans.flatMap(({ at, row }) => (row === undefined ? [] : [{ at, row }]));
        const read = this.#rows.readState([...state.window, ...[...beyond, ...pinned, ...heads].map(held => held.row)], state.seq, this.#columns, clockOffset);
        const past = (held: { readonly at: number }, i: number): { readonly position: number; readonly row: BlazorRow } => {
            const row = read[state.window.length + i];
            if (row === undefined) throw new Error('Internal: a row sent past the slice was not read.');
            return Object.freeze({ position: held.at, row });
        };
        const headRows = new Map(heads.map((held, i) => [held.at, past(held, beyond.length + pinned.length + i)]));
        if (!Number.isInteger(state.asked) || state.asked > this.#queries) throw new Error(`Internal: .NET took in query ${String(state.asked)}, and the grid asked for ${this.#queries}.`);
        this.#requests = this.#requests.filter(request => request.asked > state.asked);
        this.#sent = Object.freeze({
            window: Object.freeze(read.slice(0, state.window.length)),
            ...(beyond.length === 0 ? {} : { beyond: Object.freeze(beyond.map((held, i) => past(held, i))) }),
            ...(pinned.length === 0 ? {} : { pinned: Object.freeze(pinned.map((held, i) => past(held, beyond.length + i))) }),
            ...(groups === undefined ? {} : {
                groupSpans: Object.freeze({
                    levels: groups.levels,
                    spans: Object.freeze(groups.spans.map(({ at, through }) => {
                        const head = headRows.get(at);
                        return Object.freeze({ position: at, through, ...(head === undefined ? {} : { row: head.row }) });
                    })),
                }),
            }),
            ...this.#heightsOf(state),
            ...this.#panelsOf(state),
            windowStart: state.windowStart,
            totalCount: state.totalCount === null ? undefined : state.totalCount,
            loading: state.loading,
            ...(state.failed === undefined ? {} : { lastError: new Error('The source\'s last answer failed: .NET has the error.') }),
            rowSequenceVersion: state.rowSequenceVersion,
            sorts: query.sorts,
            filter,
            ...(restored === undefined ? {} : { restored }),
        });
        this.#publish();
    }

    // The heights a state was read under: the ones it carries, or the ones held under the version it names.
    #heightsOf({ heights, rowHeights }: WireState): { readonly rowHeights?: RowHeights } {
        if (heights === undefined) return {};
        this.#heights = sentHeights(this.#heights, heights, rowHeights);
        return { rowHeights: this.#heights.value };
    }

    // The Row Panels open as it was read, the same way (ADR-0876).
    #panelsOf({ panels, panelHeights }: WireState): { readonly rowPanelHeights?: RowHeights } {
        if (panels === undefined) return {};
        this.#panels = sentHeights(this.#panels, panels, panelHeights);
        return { rowPanelHeights: this.#panels.value };
    }

    // The state as .NET sent it, with the Sorts and Filters asked for since laid over its own, and told to everyone who
    // listens.
    #publish(): void {
        this.#state = this.#requests.length === 0 ? this.#sent : Object.freeze({
            ...this.#sent,
            ...this.#requests.reduce<Query>((held, request) => ({ ...held, ...request.query }), {}),
            loading: true,
        });
        // A listener that stops listening while it is told does not stop the others hearing.
        for (const listener of Array.from(this.#listeners)) listener();
    }

    // Asks .NET for a Sort or Filter, and holds it as the state's until a state .NET took after it arrives. One that
    // never crossed, refused as it was made, holds nothing; one lost on the way (ADR-0240 section 11), or that .NET
    // failed, lets go, and those asked around it stand.
    #ask(query: Query, method: string, text: string): void {
        // Held before it is asked: on WebAssembly .NET takes the call, and may send the state that answers it, before
        // the call returns.
        const asked = this.#queries + 1;
        this.#queries = asked;
        const request = Object.freeze({ asked, query: Object.freeze(query) });
        this.#requests.push(request);
        this.#publish();
        const letGo = (): void => {
            if (!this.#requests.includes(request)) return;
            this.#requests = this.#requests.filter(each => each !== request);
            this.#publish();
        };
        let answer: Promise<unknown>;
        try {
            answer = this.#dotnet.invokeMethodAsync(method, this.generation, text, asked);
        } catch (error) {
            this.#queries = asked - 1;
            letGo();
            throw error;
        }
        // oxlint-disable-next-line ex-grid/no-catch -- a request .NET failed is let go, and the failure rethrown, where the host hears it
        void answer.then(answered => { if (answered instanceof LostCall) letGo(); }, (error: unknown) => {
            letGo();
            throw error;
        });
    }

    /** The Row Marks' counts .NET sent with the state it last sent, or `undefined` where they are not known. */
    get markCounts(): RowMarkCounts | undefined {
        return this.#markCounts;
    }

    subscribe(listener: () => void): () => void {
        this.#listeners.add(listener);
        return () => { this.#listeners.delete(listener); };
    }

    snapshot(): GridSourceState<BlazorRow> {
        return this.#state;
    }

    /** The columns are the Blazor ExGrid's own, which it hands its source in .NET whenever they change, with the
     * values .NET reads of each row there: the browser's copies have nothing to add. */
    setColumns(columns: readonly QueryColumn<BlazorRow>[]): void {
        const declared = this.#columns.columns;
        if (columns.length !== declared.length || columns.some((column, i) => column.name !== declared[i]?.name)) {
            throw new Error('Internal: the grid told its source other columns than the Blazor ExGrid declared.');
        }
    }

    /** Tells .NET the row the key an open edit follows names, by the id it sent it under, or none: .NET then sends that
     * row past the slice wherever its Window holds it (ADR-0440 section 5). */
    holdKey(key: RowKey | undefined): void {
        if (key === undefined) {
            void this.#dotnet.invokeMethodAsync('HoldRow', this.generation, null);
            return;
        }
        const { window, beyond } = this.#state;
        const row = [...window, ...(beyond ?? []).map(held => held.row)].find(held => keyOf(held) === key); // oxlint-disable-line ex-grid/no-stand-in-default -- none past the slice is none to look among
        if (row === undefined) throw new Error('Internal: the grid holds a key no row .NET sent names.');
        void this.#dotnet.invokeMethodAsync('HoldRow', this.generation, row.id);
    }

    /** Keeps where the Focus stands, and tells .NET while that is outside the rows the grid asked for: .NET then sends that
     * row past the slice wherever its Window holds it (ADR-0051's section of 2026-12-25). A Focus moved among the rows asked
     * for, as an arrow held down moves it, tells .NET nothing. */
    holdPosition(position: number | undefined): void {
        this.#position = position;
        // A grid that has asked for no rows yet shows the ones .NET sent it first.
        this.#tellPosition(this.#positionPast(this.#range === undefined ? { start: this.#sent.windowStart, count: this.#sent.window.length } : this.#range));
    }

    #positionPast({ start, count }: RowRange): number | undefined {
        const position = this.#position;
        return position === undefined || (position >= start && position < start + count) ? undefined : position;
    }

    #tellPosition(position: number | undefined): void {
        // A grid that goes lets its source go: .NET, which let go of the grid, has done so already.
        if (this.#positionTold === position || this.#stopped) return;
        this.#positionTold = position;
        void this.#dotnet.invokeMethodAsync('HoldPosition', this.generation, position === undefined ? null : position);
    }

    setSorts(sorts: readonly SortSpec[]): void {
        this.#ask({ sorts: Object.freeze(sorts.map(sort => Object.freeze({ ...sort }))) }, 'SetSorts', sortsText(sorts));
    }

    setFilter(filter: GridFilter | undefined): void {
        this.#ask({ filter }, 'SetFilter', filterText(filter));
    }

    async needRange(range: RowRange): Promise<void> {
        this.#range = range;
        // Told before the range that leaves the Focus's row out, so the state that answers it names the row. Asked for
        // again, the row stays held until the Focus moves: a state sent before the answer still needs it.
        const past = this.#positionPast(range);
        if (past !== undefined) this.#tellPosition(past);
        await this.#dotnet.invokeMethodAsync('NeedRange', this.generation, range.start, range.count);
    }

    // Rows .NET read by columns it has since replaced are not the grid's rows: they are taken in and given up, and
    // the question is asked again of the columns the grid now has. Rows read by columns not yet here wait for them.
    // So what the grid shows never depends on which of the two messages crossed first (the spine's sixth rule).
    // A reader that names its columns, as a copy does, is sent the values of those and nothing else (ADR-0980).
    async rows(range: RowRange, signal: AbortSignal, reading?: GridRowsReading): Promise<readonly BlazorRow[]> {
        for (;;) {
            const rows = await this.#rowsOnce(range, signal, reading);
            if (rows !== undefined) return rows;
        }
    }

    // One question for rows, which .NET answers a part at a time (ADR-0980): it writes no more of them into one message than it
    // can send, and between two parts the browser paints and hears the user, and so does .NET where it runs in the browser too.
    // `undefined` where the columns moved meanwhile.
    async #rowsOnce({ start, count }: RowRange, signal: AbortSignal, reading: GridRowsReading | undefined): Promise<readonly BlazorRow[] | undefined> {
        const version = this.#columns.version;
        const asked = reading?.columns?.map(name => this.#columns.indexNamed(name));
        const copied = asked === undefined ? undefined : this.#rows.copied(asked, this.#columns);
        const whole: BlazorRow[] = [];
        return this.#asking(signal, async id => {
            let answer = await this.#dotnet.invokeMethodAsync('Rows', this.generation, id, start, count, asked === undefined ? null : asked, version);
            for (;;) {
                const part = answerOf(answer) as RowsPart; // oxlint-disable-line typescript/no-unsafe-type-assertion -- the shape ScriptRows writes; RowSet and CopiedCells check each member they read
                await this.#columns.reached(part.cv, signal);
                // Read by the places it was asked of, a copy's part is of the columns the question was asked under, or of none.
                if (signal.aborted || part.cv !== this.#columns.version || (part.cells !== undefined && part.cv !== version)) {
                    if (part.rows !== undefined) this.#rows.discard(part.rows, part.seq);
                    signal.throwIfAborted();
                    this.#callOff(id);
                    return undefined;
                }
                const before = copied === undefined ? whole.length : copied.rows.length;
                if (part.rows !== undefined) for (const row of this.#rows.read(part.rows, part.seq, this.#columns)) whole.push(row);
                else if (copied !== undefined) copied.take(part.cells);
                const rows = copied === undefined ? whole : copied.rows;
                reading?.onProgress?.(rows.length);
                if (rows.length >= part.of) return Object.freeze(rows);
                if (rows.length === before) throw new Error(`Internal: .NET sent ${rows.length} rows of ${part.of} and then none.`);
                await nextTask();
                signal.throwIfAborted();
                answer = await this.#dotnet.invokeMethodAsync('MoreRows', id);
            }
        });
    }

    async distinctValues(column: string, signal: AbortSignal): Promise<DistinctValues> {
        for (;;) {
            const answer = await this.#asked(signal, id => this.#dotnet.invokeMethodAsync('DistinctValues', this.generation, id, column));
            const cv: unknown = Reflect.get(answer, 'cv');
            if (typeof cv !== 'number') throw new TypeError('.NET answered distinct values without the columns it read them by.');
            await this.#columns.reached(cv, signal);
            signal.throwIfAborted();
            if (cv !== this.#columns.version) continue;
            const kind: unknown = Reflect.get(answer, 'kind');
            // The columns that left this one out are the grid's now, and its next pass closes the column's panel,
            // which gives the question up: no answer is made up for a column .NET no longer declares.
            if (kind === 'gone') {
                if (this.#columns.columns.some(declared => declared.name === column)) {
                    throw new Error(`Internal: .NET answered column '${column}' gone under columns that declare it.`);
                }
                await givenUp(signal);
            }
            if (kind === 'tooMany') return Object.freeze({ kind: 'tooMany' });
            if (kind !== 'values') throw new TypeError(`.NET answered distinct values of the kind ${String(kind)}.`);
            const wire: unknown = Reflect.get(answer, 'values');
            const texts: unknown = Reflect.get(answer, 'texts');
            if (!Array.isArray(wire)) throw new TypeError('.NET answered distinct values without their values.');
            const values = Object.freeze(wire.map(valueOf));
            if (Array.isArray(texts)) this.#columns.holdColumnTexts(column, values, texts);
            return Object.freeze({ kind: 'values', values });
        }
    }

    // A question .NET answers later: given up, it is called off in .NET too. What an answer that still arrives
    // carries is the caller's to give up.
    async #asked(signal: AbortSignal, ask: (id: number) => Promise<unknown>): Promise<object> {
        return this.#asking(signal, async id => answerOf(await ask(id)));
    }

    // The whole of one question, however many calls it is asked and answered in, called off in .NET as `signal` gives up.
    async #asking<Answer>(signal: AbortSignal, ask: (id: number) => Promise<Answer>): Promise<Answer> {
        signal.throwIfAborted();
        requests += 1;
        const id = requests;
        const callOff = (): void => { this.#callOff(id); };
        signal.addEventListener('abort', callOff, { once: true });
        try {
            return await ask(id);
        } finally {
            signal.removeEventListener('abort', callOff);
        }
    }

    #callOff(id: number): void {
        void this.#dotnet.invokeMethodAsync('Cancel', id);
    }
}

/** Settles only as `signal` gives up, with its reason. */
async function givenUp(signal: AbortSignal): Promise<never> {
    await new Promise<void>(resolve => {
        if (signal.aborted) resolve();
        signal.addEventListener('abort', () => { resolve(); }, { once: true });
    });
    signal.throwIfAborted();
    throw new Error('Internal: a signal that gave up says it did not.');
}

/** An answer .NET wrote as JSON text. */
function answerOf(answer: unknown): object {
    if (typeof answer !== 'string') throw new TypeError('.NET answered the source\'s question with something other than JSON text.');
    const read: unknown = JSON.parse(answer);
    if (typeof read !== 'object' || read === null) throw new TypeError('.NET answered the source\'s question with no answer.');
    return read;
}

/** The runs .NET wrote as three numbers each: the rows between a run and the one before, its rows, and their height. */
function* runsOf(numbers: readonly number[]): Generator<RowHeightRun> {
    if (numbers.length % 3 !== 0) throw new Error(`Internal: .NET sent ${numbers.length} numbers for the row heights, not three a run.`);
    let end = 0;
    for (let at = 0; at < numbers.length; at += 3) {
        const [gap, count, heightPx] = numbers.slice(at, at + 3);
        if (gap === undefined || count === undefined || heightPx === undefined) throw new Error('Internal: a run of row heights is short of a number.');
        yield { row: end + gap, count, heightPx };
        end += gap + count;
    }
}

/** Heights .NET sent once, by the version it names them by after. */
interface SentHeights {
    readonly version: number;
    readonly value: RowHeights;
}

// The heights a state names by `version`: the ones it carries, or the ones held under it.
function sentHeights(held: SentHeights | undefined, version: number, numbers: readonly number[] | undefined): SentHeights {
    if (numbers !== undefined) return { version, value: RowHeights.of(runsOf(numbers)) };
    if (held?.version !== version) throw new Error(`Internal: .NET named the row heights ${version}, and the grid holds ${String(held?.version)}.`);
    return held;
}

function keyOf(row: BlazorRow): string | number | bigint {
    if (row.key === undefined) throw new Error(`Internal: row ${row.id} came from a source with a Row Key without one.`);
    return row.key;
}
