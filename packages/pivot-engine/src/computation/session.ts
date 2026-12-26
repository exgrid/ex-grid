// A report's computation (ADR-0153): the pass, the cube and the report laid out from it, kept up to date from
// the Change Batches a Snapshot's source applies — each batch folded into the pass, and only the leaves, totals
// and rows it touched written again. Every report it returns is immutable. The C# engine's
// PivotComputationSession.
//
// Cancellation is heard only where the session's own state is whole, so a cancelled computation never costs the
// next its incremental state. Before any of it changes, a cancellation stops the work and nothing is kept.
// Folding the pending batches into the pass changes its working indexes in place: from the first batch folded,
// the work goes on, still yielding between slices, until the cube and the report have followed and the result
// is returned, and a cancellation that lands meanwhile is not heard. A new computation — a new question, a
// batch the pass cannot fold, a Pivot Source's answer — and a report laid out afresh are built aside and adopted
// together at the end, so cancelling one leaves the state before as it was. A result's changes are relative to
// the result returned before it, whenever the cancellations landed.

import type { SnapshotChange } from '@ex-grid/data';
import { PivotAnswer, PivotRefusals, type PivotSourceRefusal } from '../cube/answer';
import { buildCubeSteps, cubeParts, unfilledCube, type CubeBuild, type PivotCube } from '../cube/cube';
import { hiddenPathsName, levelQueryForLayout, queriesEqual, queryForLayout, type PivotLevelWindowInput, type PivotQuery } from '../cube/query';
import { checkCubeHolds } from '../engine';
import { metasUnder } from '../fields/grouped-fields';
import { groupNamed } from '../layout/field-group';
import { fieldMetas, type PivotField } from '../fields/pivot-field';
import { writePivotLayoutJson } from '../layout/layout-json';
import type { PivotItemKey } from '../items/item-key';
import type { PivotFieldPlacement, PivotLayout } from '../layout/pivot-layout';
import { elementAt } from '../must';
import { effectiveLayout, failingItems, itemFilteredPlacements, labelQuestion, todayOf } from '../report/effective-layout';
import type { ResolvedOptions } from '../report/labels';
import { everyItem, noDataPlacements, withNoDataItems } from '../report/no-data-items';
import { readsToday } from '../report/date-filter';
import { failingPaths, hasValueFilters, valueFilterQuestion, valueFilterSteps, withJudged } from '../report/value-filter';
import { ReportBuilder, type PivotReport, type PivotReportRow, type PivotRowKey } from '../report/report';
import { AggregationPass, chunkRows } from '../source/aggregation-pass';
import type { FieldBinding } from '../source/binding';
import {
    queryRefusal, SnapshotPivotSource, snapshotSourceLink, type PivotSource, type SnapshotSourceLink,
} from '../source/pivot-source';
import { Slicer, type CheckedSlicing } from '../source/slicing';
import { ComputationCube } from './cube';
import { ComputationReport } from './report';

// The most Change Batches held for a pass while no Window asks for them; past it the pass is let go.
const pendingBound = 1024;

// The most questions remembered as refused whole past the cap, newest first: a guard on memory, never on the data.
const windowedBound = 16;

/** One complete computation, or the Pivot Source's refusal. */
export interface PivotComputationResult {
    /** The complete, immutable report; `undefined` with a refusal. */
    readonly report: PivotReport | undefined;
    /** Why no report was made. */
    readonly refusal: PivotSourceRefusal | undefined;
    /** Whether the report was laid out afresh — a new question, layout or options, or a computation begun again —
     * so that its rows are to be taken whole rather than as the changes below. */
    readonly isReset: boolean;
    /** The rows the update added, or whose labels changed; none for a report laid out afresh. */
    readonly labelChanges: readonly PivotReportRow[];
    /** The keys of the rows the update took away. */
    readonly removedRows: readonly PivotRowKey[];
    /** Whether the rows' sequence moved from the result returned before. */
    readonly rowSequenceChanged: boolean;
}

/** What a computation is asked: the layout and its options, the cap on leaves, and how it is paced. */
export interface PivotComputationRequest {
    readonly layout: PivotLayout;
    readonly options: ResolvedOptions;
    /** The options written in one form: two that lay a report out alike are equal. */
    readonly optionsKey: string;
    readonly maxLeaves: number;
    /** How the work is paced. */
    readonly slicing: CheckedSlicing;
    /** The request's slices, which its signal cancels: the work built aside runs on them. */
    readonly slicer: Slicer;
    /** Asks a Pivot Source that names no changes again (ADR-0153). */
    readonly refreshData: boolean;
    /** Lays the layout out from the cube held, without the batches pending, where that cube holds it: a layout
     * gesture shows the data it was made on. */
    readonly preferHeld: boolean;
    /** Where the Sibling Windows start, for a Pivot Source that answers Level Aggregates (ADR-0370 section 3): asked
     * once the source refused the question whole past the cap, and from then on for that question. */
    readonly window?: PivotLevelWindowInput;
}

// What a layout's Label and Value Filters hide, judged under one Source Version: the Items each Label Filter hides,
// and, where the layout carries Value Filters, the effective layout they were judged into, which holds for that
// layout alone; or the source's refusal of a question; or `moved`, when two answers came under two versions.
type Judged =
    | { readonly refusal: PivotSourceRefusal }
    | {
        readonly refusal: undefined; readonly key: string; readonly notices: number; readonly sourceVersion: string;
        readonly hidden: ReadonlyMap<string, readonly PivotItemKey[]>; readonly valued: PivotLayout | undefined;
        /** Every Item of each field that shows those with no data (ADR-0885); absent where none does. */
        readonly items: ReadonlyMap<string, readonly PivotItemKey[]> | undefined;
        readonly moved: boolean;
    };

// How many times the Items are judged again because the data moved under the judging, before the report is refused.
const judgingAttempts = 3;

interface Pending {
    readonly change: SnapshotChange;
    readonly bindings: ReadonlyMap<string, FieldBinding>;
}

function refused(refusal: PivotSourceRefusal, reset: boolean): PivotComputationResult {
    return Object.freeze({ report: undefined, refusal, isReset: reset, labelChanges: [], removedRows: [], rowSequenceChanged: false });
}

/** A report's computation over a Pivot Source it does not own. Asked one computation at a time. */
export class PivotComputationSession {
    readonly #source: PivotSource;
    readonly #fields: readonly PivotField[];
    readonly #link: SnapshotSourceLink | undefined;
    readonly #unwatch: (() => void) | undefined;
    #pending: Pending[] = [];
    #pass: AggregationPass | undefined;
    #bindings: ReadonlyMap<string, FieldBinding> | undefined;
    #computation: ComputationCube | undefined;
    // How many times a source that cannot name its changes said its data moved on, and how many of those the
    // cube held was asked after: a held cube older than a notice is not reused.
    #notices = 0;
    #noticesAnswered = 0;
    // The report last returned, and its structure: always laid out from the newest cube the session holds, so
    // the data held and the report shown from it are one.
    #report: PivotReport | undefined;
    #structure: ComputationReport | undefined;
    #layout: string | undefined;
    #options: string | undefined;
    // The Items the report was laid out with where a field shows those with no data (ADR-0885).
    #items: ReadonlyMap<string, readonly PivotItemKey[]> | undefined;
    // The questions without windows that the source refused past the cap, newest first: asked with windows from then on.
    #windowed: PivotQuery[] = [];
    // What the layout's Label Filters hide, as last judged (ADR-0641).
    #judged: Judged | undefined;
    #busy = false;
    #disposed = false;

    /** A computation over `source`, under `fields` — the source's own, or with the Order Keys a report's
     * policies give. */
    constructor(source: PivotSource, fields: readonly PivotField[]) {
        this.#source = source;
        this.#fields = fields;
        if (source instanceof SnapshotPivotSource) {
            const link = snapshotSourceLink(source);
            this.#link = link;
            this.#unwatch = link.watch((change, bindings) => {
                // With no pass held and none being made, the next computation reads the Snapshot whole.
                if (this.#pass === undefined && !this.#busy) return;
                this.#pending.push({ change, bindings });
                // Batches no Window asks for are not held without end: past a bound, the pass they would be
                // folded into is let go, and the next computation reads the Snapshot whole. A guard on memory,
                // never on the data.
                if (!this.#busy && this.#pending.length > pendingBound) {
                    this.#pass = undefined;
                    this.#computation = undefined;
                    this.#pending = [];
                }
            });
        }
    }

    /** The newest cube the session holds — the one the report it last returned was laid out from — or
     * `undefined` before its first result. */
    get heldCube(): PivotCube | undefined {
        return this.#report?.cube;
    }

    /** Computes the newest complete report under the request's layout and options, or the Pivot Source's refusal.
     * Rejects with what a layout the cube cannot lay out throws, an Order Key's failure, and — before the state
     * held changes — the signal's reason once it is aborted. */
    async compute(request: PivotComputationRequest): Promise<PivotComputationResult> {
        if (this.#disposed) throw new Error('Internal: a computation session is used after it was disposed.');
        if (this.#busy) throw new Error('Internal: a computation session is asked one computation at a time.');
        this.#busy = true;
        // Set while the computation held is changed in place: a failure then — never a cancellation, which is
        // not heard there — leaves it half made, and it is dropped.
        const state = { inPlace: false };
        try {
            return await this.#compute(request, changing => {
                state.inPlace = changing;
            });
        } catch (error) {
            if (state.inPlace) this.#drop();
            throw error;
        } finally {
            this.#busy = false;
            // Disposed while it ran: what it made is dropped.
            if (this.#isDisposed()) this.#drop();
        }
    }

    // A layout that carries Label or Value Filters is asked and laid out as its effective layout (ADR-0641): the
    // Items that fail each Label Filter, and the Items or Item paths that fail each Value Filter, are judged here,
    // from answers of their own, and hidden. The report is of the Source Version they were judged under, or they
    // are judged again: an Item the data brought in between is never shown unjudged.
    async #compute(request: PivotComputationRequest, inPlace: (changing: boolean) => void): Promise<PivotComputationResult> {
        const filtered = itemFilteredPlacements(request.layout);
        if (filtered.length === 0 && !hasValueFilters(request.layout) && noDataPlacements(request.layout).length === 0) {
            this.#judged = undefined;
            return this.#computeLaidOut(request, request.layout, inPlace);
        }
        for (let attempt = 0; attempt < judgingAttempts; attempt++) {
            const judged = await this.#judge(request, filtered);
            if (judged.refusal !== undefined) return refused(judged.refusal, true);
            if (judged.moved) continue;
            const laidOut = judged.valued ?? effectiveLayout(request.layout, judged.hidden);
            const result = await this.#computeLaidOut(request, laidOut, inPlace, judged.items);
            if (result.report === undefined || result.report.cube.sourceVersion === judged.sourceVersion) return result;
            // The data moved between the judging and the answer. What was adopted was never returned, so the next
            // result is a whole one.
            this.#judged = undefined;
            this.#drop();
        }
        return refused(Object.freeze({
            kind: 'sourceVersionNotHeld' as const,
            message: `The data changed ${judgingAttempts} times while the report's ${filtered.length === 0 && !hasValueFilters(request.layout) ? 'Items were read' : 'filters were applied'}; ask again.`,
        }), true);
    }

    // What the layout's filters hide, and the Source Version it was judged under. Kept while the filters, the
    // options and the data are the ones it was judged for; where Value Filters are judged, while the layout is.
    async #judge(request: PivotComputationRequest, filtered: readonly PivotFieldPlacement[]): Promise<Judged> {
        const link = this.#link;
        const valued = hasValueFilters(request.layout);
        const shown = noDataPlacements(request.layout);
        const asked = [...filtered, ...shown.filter(p => !filtered.includes(p))];
        // One day for the whole judging: midnight between two fields' answers changes neither.
        const today = todayOf(request.options);
        const key = JSON.stringify([
            request.optionsKey, request.maxLeaves, shown.map(p => p.field), asked.map(p => groupNamed(request.layout.groups, p.field)), filtered.map(p => [p.field, p.labelFilter, p.dateFilter]), filtered.some(p => readsToday(p.dateFilter)) ? today : '', valued ? writePivotLayoutJson(request.layout) : '',
        ]);
        const held = this.#judged;
        if (held !== undefined && held.refusal === undefined && held.key === key && !request.refreshData && held.notices === this.#notices
            && (link === undefined || held.sourceVersion === link.versionOf(link.capture().snapshot))) {
            return held;
        }
        const metas = fieldMetas(this.#fields);
        const hidden = new Map<string, readonly PivotItemKey[]>();
        const items = new Map<string, readonly PivotItemKey[]>();
        const notices = this.#notices;
        let sourceVersion: string | undefined;
        const moved: Judged = { refusal: undefined, key, notices, sourceVersion: '', hidden: new Map(), items: undefined, valued: undefined, moved: true };
        const captured = link?.capture();
        for (const placement of asked) {
            const answer = await this.#ask(request, labelQuestion(placement.field, request.layout.groups, request.maxLeaves), captured);
            if (answer.refusal !== undefined) return { refusal: answer.refusal };
            // The data moved between two answers: nothing is kept, and the caller judges again.
            if (sourceVersion !== undefined && answer.sourceVersion !== sourceVersion) return moved;
            sourceVersion = answer.sourceVersion;
            const axis = elementAt(answer.rows, 0);
            const meta = metasUnder(metas, request.layout.groups, new Set(axis.wholeNumbers ? [axis.field] : [])).get(placement.field);
            if (meta === undefined) throw new Error(`The layout places '${placement.field}', which the source does not declare.`);
            let every: readonly PivotItemKey[] | undefined = axis.items;
            if (shown.includes(placement)) {
                every = everyItem(meta, axis.items, request.maxLeaves);
                if (every === undefined) return { refusal: PivotRefusals.tooManyLeaves(request.maxLeaves) };
                items.set(placement.field, every);
            }
            if (filtered.includes(placement)) hidden.set(placement.field, failingItems(placement, every, meta, request.options, today));
        }
        let working: PivotLayout | undefined;
        if (valued) {
            // Each Value Filter on what the Label Filters and the Value Filters before it left (ADR-0641).
            working = effectiveLayout(request.layout, hidden);
            for (const step of valueFilterSteps(working)) {
                const question = valueFilterQuestion(working, step, request.maxLeaves);
                const answer = await this.#ask(request, question.query, captured);
                if (answer.refusal !== undefined) return { refusal: answer.refusal };
                if (sourceVersion !== undefined && answer.sourceVersion !== sourceVersion) return moved;
                sourceVersion = answer.sourceVersion;
                const cube = await request.slicer.run(buildCubeSteps(question.query, answer, metas));
                working = withJudged(working, step, failingPaths(working, step, cube));
            }
        }
        if (sourceVersion === undefined) throw new Error('Internal: no filter was judged.');
        const judged: Judged = Object.freeze({ refusal: undefined, key, notices, sourceVersion, hidden, items: shown.length === 0 ? undefined : items, valued: working, moved: false });
        this.#judged = judged;
        return judged;
    }

    // One question asked to judge a filter: of the snapshot captured, for a Live Snapshot, or of the source.
    async #ask(request: PivotComputationRequest, query: PivotQuery, captured: ReturnType<SnapshotSourceLink['capture']> | undefined): Promise<PivotAnswer> {
        const source = this.#source;
        const signal = request.slicer.signal;
        if (captured !== undefined) {
            const refusal = queryRefusal(source.fields, source.features, query);
            if (refusal !== undefined) return PivotAnswer.refused(refusal);
            const pass = new AggregationPass(captured.snapshot, captured.bindings, query);
            for (let at = 0; at < pass.rowCount;) {
                const to = Math.min(pass.rowCount, at + chunkRows);
                if (!pass.step(to)) break;
                at = to;
                await request.slicer.step();
            }
            return request.slicer.run(pass.answerSteps(captured.version));
        }
        await request.slicer.step();
        const answer = await source.aggregate(query, signal);
        signal?.throwIfAborted();
        return answer;
    }

    async #computeLaidOut(request: PivotComputationRequest, layout: PivotLayout, inPlace: (changing: boolean) => void,
        items?: ReadonlyMap<string, readonly PivotItemKey[]>): Promise<PivotComputationResult> {
        const { options, maxLeaves, slicing } = request;
        // Where a cancellation is heard: work that changes nothing the session keeps.
        const aside = request.slicer;
        const signal = aside.signal;
        signal?.throwIfAborted();
        const source = this.#source;
        // A source that answers Level Aggregates is asked with the groups the layout shows (ADR-0370 section 3): it
        // answers with the leaves when they fit the cap, and with the groups' cells when they do not.
        const unwindowed = source.features.answersLevels ? levelQueryForLayout(layout, maxLeaves) : queryForLayout(layout, maxLeaves);
        // A source that answers Level Aggregates and refused the question whole past the cap is asked for windows of
        // the sets ordered by a value (ADR-0370 section 3); none is asked while the question fits.
        // Nor for a layout that shows Items with no data, which stand among the siblings a window would leave out (ADR-0885).
        const windowed = items !== undefined || request.window === undefined || !source.features.answersLevels ? undefined : levelQueryForLayout(layout, maxLeaves, request.window);
        const windowable = windowed?.levels?.rows.some(rule => rule.order !== undefined) === true;
        let query = windowable && this.#windowed.some(asked => queriesEqual(asked, unwindowed)) ? windowed : unwindowed;
        const layoutName = writePivotLayoutJson(layout) + hiddenPathsName(layout);
        // Where it is not: the work that carries batches folded in place through to a whole state.
        let whole: Slicer | undefined;
        let cube: PivotCube;
        // A new computation, built aside and adopted with the report.
        let made: { readonly pass: AggregationPass; readonly bindings: ReadonlyMap<string, FieldBinding>; readonly computation: ComputationCube } | undefined;
        let updated = false;
        let answered = false;
        let noticesAsked = this.#noticesAnswered;
        const held = this.#report;
        const link = this.#link;
        if (request.preferHeld && held !== undefined && holdsAsked(held.cube, layout, query)) {
            cube = held.cube;
        } else if (link !== undefined) {
            const refusal = queryRefusal(source.fields, source.features, query);
            if (refusal !== undefined) return refused(refusal, false);
            const captured = link.capture();
            const changes = this.#pending.filter(pending => pending.change.after.version <= captured.snapshot.version);
            const pass = this.#pass;
            const computation = this.#computation;
            let incremental = pass !== undefined && computation !== undefined && held !== undefined && queriesEqual(pass.query, query);
            if (incremental && pass !== undefined && changes.some(pending => pending.change.after.version > pass.snapshot.version)) {
                inPlace(true);
                whole = new Slicer(slicing, undefined);
                for (const { change, bindings } of changes) {
                    if (change.after.version <= pass.snapshot.version) continue;
                    if (!pass.fold(change, bindings)) {
                        // The batch reaches past what the pass read, or the leaves passed the cap: the pass may be
                        // half folded, and is dropped before anything is awaited. The report held is whole and
                        // stays; the question is asked afresh below.
                        this.#pass = undefined;
                        this.#computation = undefined;
                        inPlace(false);
                        incremental = false;
                        break;
                    }
                    this.#bindings = bindings;
                }
                updated = incremental;
            }
            if (updated && pass !== undefined && computation !== undefined && whole !== undefined) {
                cube = await whole.run(computation.update(pass, link.versionOf(pass.snapshot)));
                pass.clearChanges();
            } else if (incremental && held !== undefined) {
                cube = held.cube;
            } else {
                const fresh = new AggregationPass(captured.snapshot, captured.bindings, query, captured.snapshot.recordKey !== undefined);
                for (let at = 0; at < fresh.rowCount;) {
                    const to = Math.min(fresh.rowCount, at + chunkRows);
                    if (!fresh.step(to)) break;
                    at = to;
                    await aside.step();
                }
                const answer = await aside.run(fresh.answerSteps(captured.version));
                if (answer.refusal !== undefined) return refused(answer.refusal, true);
                // The cube the engine makes, and the nodes it made for each leaf, which the computation starts from.
                let build: CubeBuild | undefined;
                cube = await aside.run(buildCubeSteps(query, answer, fieldMetas(this.#fields), undefined, b => {
                    build = b;
                }));
                if (build === undefined) throw new Error('Internal: the cube was made without what its build made.');
                made = { pass: fresh, bindings: captured.bindings, computation: await aside.run(ComputationCube.create(cube, build, fresh)) };
            }
        } else if (!request.refreshData && this.#noticesAnswered === this.#notices && held !== undefined && holdsAsked(held.cube, layout, query)) {
            // A source that cannot name its changes is asked again for a refresh (ADR-0153), and once it says its
            // data moved on (ADR-0370 section 3).
            cube = held.cube;
        } else {
            answered = true;
            noticesAsked = this.#notices;
            // Refresh goes to the server, past the answer a fetching source folds batches into.
            if (request.refreshData) source.refresh?.();
            await aside.step();
            let answer = await source.aggregate(query, signal);
            signal?.throwIfAborted();
            if (answer.refusal?.kind === 'tooManyLeaves' && query === unwindowed && windowable) {
                this.#windowed = [unwindowed, ...this.#windowed.slice(0, windowedBound - 1)];
                query = windowed;
                await aside.step();
                answer = await source.aggregate(query, signal);
                signal?.throwIfAborted();
            }
            if (answer.refusal !== undefined) return refused(answer.refusal, true);
            cube = await aside.run(buildCubeSteps(query, answer, fieldMetas(this.#fields)));
        }
        const relayout = made !== undefined || answered || held === undefined || this.#structure === undefined
            || this.#layout !== layoutName || this.#options !== request.optionsKey || this.#items !== items || (items !== undefined && updated);
        let report: PivotReport;
        let structure: ComputationReport;
        if (relayout) {
            // Laid out afresh, aside: a cancellation drops it, unless the batches it follows were folded in place,
            // which it then completes.
            checkCubeHolds(cube, layout);
            const work = updated && whole !== undefined ? whole : aside;
            let laidOut: PivotCube | undefined = unfilledCube(cube);
            if (items !== undefined) laidOut = await work.run(withNoDataItems(laidOut, layout, items, maxLeaves));
            if (laidOut === undefined) {
                // What was folded in place is dropped: no report was made from it.
                if (updated) this.#drop();
                inPlace(false);
                return refused(PivotRefusals.tooManyLeaves(maxLeaves), true);
            }
            if (!updated) signal?.throwIfAborted();
            structure = new ComputationReport();
            report = await work.run(structure.initialize(new ReportBuilder(laidOut, layout, options, true)));
        } else if (updated && whole !== undefined && this.#structure !== undefined && this.#computation !== undefined) {
            structure = this.#structure;
            report = await whole.run(structure.update(held, cube, this.#computation));
        } else if (this.#structure !== undefined) {
            structure = this.#structure;
            report = held;
        } else {
            throw new Error('Internal: a computation found no report to keep.');
        }

        // Adopted together; nothing below awaits.
        inPlace(false);
        if (made !== undefined) {
            this.#pass = made.pass;
            this.#bindings = made.bindings;
            this.#computation = made.computation;
        }
        const kept = this.#pass;
        if (link !== undefined && kept !== undefined && this.#bindings !== undefined) {
            link.remember(kept.snapshot, this.#bindings);
            this.#pending = this.#pending.filter(pending => pending.change.after.version > kept.snapshot.version);
        }
        this.#report = report;
        this.#structure = structure;
        this.#layout = layoutName;
        this.#items = items;
        this.#noticesAnswered = noticesAsked;
        this.#options = request.optionsKey;
        const changes = updated && !relayout;
        return Object.freeze({
            report,
            refusal: undefined,
            isReset: relayout,
            labelChanges: changes ? Object.freeze([...structure.labelChanges]) : [],
            removedRows: changes ? Object.freeze([...structure.removedRows]) : [],
            rowSequenceChanged: relayout || (updated && structure.rowSequenceChanged),
        });
    }

    #drop(): void {
        this.#judged = undefined;
        this.#windowed = [];
        this.#pass = undefined;
        this.#bindings = undefined;
        this.#computation = undefined;
        this.#report = undefined;
        this.#structure = undefined;
        this.#layout = undefined;
        this.#items = undefined;
        this.#options = undefined;
    }

    /** Tells the session that a source that cannot name its changes said its data moved on: the next
     * computation asks it again rather than lay the held cube out. */
    sourceMoved(): void {
        this.#notices++;
    }

    /** Stops hearing changes and lets the computation go; the Pivot Source stays. */
    dispose(): void {
        if (this.#disposed) return;
        this.#disposed = true;
        this.#unwatch?.();
        this.#pending = [];
        if (!this.#busy) this.#drop();
    }

    // Read through a call: a computation awaits, and the session may be disposed meanwhile.
    #isDisposed(): boolean {
        return this.#disposed;
    }
}

// Whether a cube held answers the question a layout asks: it holds the layout under the same cap, and a cube of
// Sibling Windows was asked for them where this question asks — the same orders, collapse and starts.
function holdsAsked(cube: PivotCube, layout: PivotLayout, query: PivotQuery): boolean {
    return cube.holds(layout) && cube.query.maxLeaves === query.maxLeaves && (cubeParts(cube).windows.size === 0 || queriesEqual(cube.query, query));
}
