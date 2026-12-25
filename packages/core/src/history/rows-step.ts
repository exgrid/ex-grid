// What one step wrote to a source's rows, and what undoing or redoing it would write (ADR-0790 sections 5 and 6): rows
// replaced, and rows of the user's own added and deleted (ADR-0858). Worked out whole before any of it is done.

import type { GridReplacedRow } from '../finding/replace';
import type { QueryColumn } from '../query/columns';
import type { GridStepDirection, GridStepRefusal } from './grid-history';
import { columnInTheWay, sameCell, type GridRestored, type GridRestoredRow } from './restored';
import type { PartTaken, StepPart } from './undo-stack';
import { defined, itemAt } from '../must';

/** Neighbouring rows added or deleted together, with the row that stood on either side, by which they go back. */
export interface RowRun<Row> {
    readonly rows: readonly Row[];
    readonly after: Row | undefined;
    readonly before: Row | undefined;
}

/** One write of a step's. */
export type RowsWrite<Row> =
    | { readonly kind: 'replaced'; readonly pairs: readonly GridReplacedRow<Row>[] }
    | { readonly kind: 'added' | 'deleted'; readonly runs: readonly RowRun<Row>[] };

/** What is read of the source a step is worked out over. A row's name is its Row Key, or without one the row itself. */
export interface StepRows<Row> {
    readonly columns: readonly QueryColumn<Row>[];
    readonly keyed: boolean;
    nameOf(row: Row): unknown;
    /** The row held under a name; `undefined` where none is. */
    heldUnder(name: unknown): Row | undefined;
    /** The names of the rows held, in the source's own order. */
    names(): readonly unknown[];
    /** `now` with what differs between `from` and `to` as `to` has it; `undefined` where that cannot be done. */
    putBack(now: Row, from: Row, to: Row): Row | undefined;
    /** A row that comes back, as it is now: what live data made of it while it was out, where the source knows. */
    broughtBack(row: Row): Row;
}

/** A row a step touches: what the source holds of it, and what it is to hold; `undefined` where it is not there. */
export interface StepRow<Row> {
    readonly name: unknown;
    readonly before: Row | undefined;
    readonly after: Row | undefined;
}

/** What a step does to a source's rows. */
export interface StepPlan<Row> {
    readonly rows: readonly StepRow<Row>[];
    /** The names in the order the step leaves them; `undefined` where it adds and takes out none. */
    readonly names: readonly unknown[] | undefined;
    /** Whether rows go in, so that the order is more than the one held with rows taken out. */
    readonly placed: boolean;
    /** The step's writes as the other direction takes them: the rows as they really stand and stood. */
    readonly writes: readonly RowsWrite<Row>[];
    readonly restored: GridRestored<Row>;
}

/** The runs `picked` makes in an order, by the names of both. */
export function runsOf<Row>(names: readonly unknown[], picked: ReadonlySet<unknown>, rowOf: (name: unknown) => Row): readonly RowRun<Row>[] {
    const runs: { readonly rows: Row[]; readonly after: Row | undefined; before: Row | undefined }[] = [];
    let open: typeof runs[number] | undefined;
    for (const [at, name] of names.entries()) {
        if (!picked.has(name)) {
            if (open !== undefined) open.before = rowOf(name);
            open = undefined;
            continue;
        }
        if (open === undefined) {
            open = { rows: [], after: at === 0 ? undefined : rowOf(itemAt(names, at - 1)), before: undefined };
            runs.push(open);
        }
        open.rows.push(rowOf(name));
    }
    return runs;
}

/** What undoing or redoing `writes` would do, or why it cannot be done: a row the step names stands otherwise than the step
 * left it, and nothing can put the two together. */
export function planStep<Row>(source: StepRows<Row>, writes: readonly RowsWrite<Row>[], direction: GridStepDirection): StepPlan<Row> | GridStepRefusal {
    const undo = direction === 'undo';
    const draft = new StepDraft(source);
    const taken: RowsWrite<Row>[] = [];
    for (const write of undo ? writes.toReversed() : writes) {
        const done = write.kind === 'replaced' ? draft.replace(write.pairs, undo)
            : (write.kind === 'added') === undo ? draft.takeOut(write) : draft.bringBack(write);
        if (done.kind === 'refused') return done;
        taken.push(done);
    }
    return draft.planned(direction, undo ? taken.toReversed() : taken);
}

/** A source's rows as a step is making them. */
class StepDraft<Row> {
    readonly #source: StepRows<Row>;
    readonly #rows = new Map<unknown, { readonly before: Row | undefined; after: Row | undefined }>();
    // Without a Row Key, the name of a row under each object the step puts in its place.
    readonly #named = new Map<Row, unknown>();
    #names: readonly unknown[] | undefined;
    readonly #placed = new Set<unknown>();

    constructor(source: StepRows<Row>) {
        this.#source = source;
    }

    replace(pairs: readonly GridReplacedRow<Row>[], undo: boolean): RowsWrite<Row> | GridStepRefusal {
        const taken: GridReplacedRow<Row>[] = [];
        for (const pair of undo ? pairs.toReversed() : pairs) {
            const [from, to] = undo ? [pair.after, pair.before] : [pair.before, pair.after];
            const name = this.#nameOf(from);
            const now = this.#now(name);
            if (now === undefined) return refusal();
            const put = now === from ? to : this.#source.putBack(now, from, to);
            if (put === undefined) return refusal(now, columnInTheWay(this.#source.columns, now, from, to));
            this.#set(name, put);
            taken.push(undo ? { before: put, after: now } : { before: now, after: put });
        }
        return { kind: 'replaced', pairs: undo ? taken.toReversed() : taken };
    }

    takeOut({ kind, runs }: Extract<RowsWrite<Row>, { readonly runs: unknown }>): RowsWrite<Row> | GridStepRefusal {
        const gone = new Set<unknown>();
        for (const from of runs.flatMap(run => run.rows)) {
            const name = this.#nameOf(from);
            const now = this.#now(name);
            if (now === undefined) return refusal();
            // Taken out only as the step left it: a cell another has changed since would go unseen with the row.
            const other = now === from ? undefined
                : this.#source.columns.find(({ queryable, value }) => queryable !== false && !sameCell(value(now), value(from)));
            if (other !== undefined) return refusal(now, other.name);
            gone.add(name);
        }
        const names = this.#order();
        const taken = runsOf(names, gone, name => defined(this.#now(name), 'a row of the order'));
        this.#names = names.filter(name => !gone.has(name));
        for (const name of gone) this.#set(name, undefined);
        return { kind, runs: taken };
    }

    bringBack({ kind, runs }: Extract<RowsWrite<Row>, { readonly runs: unknown }>): RowsWrite<Row> | GridStepRefusal {
        const back = new Map<unknown, Row>();
        for (const row of runs.flatMap(run => run.rows)) {
            const name = this.#nameOf(row);
            const now = this.#now(name);
            if (now !== undefined) return refusal(now);
            back.set(name, this.#source.broughtBack(row));
        }
        const names = this.#order();
        const sides = new Set(runs.flatMap(({ after, before }) => [after, before]).flatMap(row => row === undefined ? [] : [this.#nameOf(row)]));
        const at = new Map<unknown, number>();
        for (const [index, name] of names.entries()) if (sides.has(name)) at.set(name, index);
        const placeOf = (row: Row | undefined): number | undefined => row === undefined ? undefined : at.get(this.#nameOf(row));
        // After the row they stood after, or where that one has gone since before the one they stood before. Where both have,
        // rows that stood first come first, and any others last.
        const coming = new Map<number, unknown[]>();
        for (const { rows, after, before } of runs) {
            const above = placeOf(after);
            const below = placeOf(before);
            const place = above !== undefined ? above + 1 : below !== undefined ? below : after === undefined ? 0 : names.length;
            const here = coming.get(place);
            const own = rows.map(row => this.#nameOf(row));
            if (here === undefined) coming.set(place, own);
            else here.push(...own);
        }
        const next: unknown[] = [];
        for (let index = 0; index <= names.length; index += 1) {
            const here = coming.get(index);
            if (here !== undefined) for (const name of here) next.push(name);
            if (index < names.length) next.push(names[index]);
        }
        for (const [name, row] of back) {
            this.#set(name, row);
            this.#placed.add(name);
        }
        this.#names = next;
        return { kind, runs: runsOf(next, new Set(back.keys()), name => defined(this.#now(name), 'a row of the order')) };
    }

    planned(direction: GridStepDirection, writes: readonly RowsWrite<Row>[]): StepPlan<Row> {
        const rows: StepRow<Row>[] = [];
        const restored: GridRestoredRow<Row>[] = [];
        for (const [name, { before, after }] of this.#rows) {
            // Taken out and put in elsewhere as it was: a row moved, which is shown whole.
            if (before === after && after !== undefined && this.#placed.has(name)) restored.push({ after });
            if (before === after) continue;
            rows.push({ name, before, after });
            restored.push({ ...(before === undefined ? {} : { before }), ...(after === undefined ? {} : { after }) });
        }
        return {
            rows, writes, names: this.#names, placed: this.#placed.size > 0,
            restored: Object.freeze({ direction, rows: Object.freeze(restored) }),
        };
    }

    #nameOf(row: Row): unknown {
        return this.#source.keyed || !this.#named.has(row) ? this.#source.nameOf(row) : this.#named.get(row);
    }

    #now(name: unknown): Row | undefined {
        const planned = this.#rows.get(name);
        return planned === undefined ? this.#source.heldUnder(name) : planned.after;
    }

    #set(name: unknown, row: Row | undefined): void {
        const planned = this.#rows.get(name);
        if (planned === undefined) this.#rows.set(name, { before: this.#source.heldUnder(name), after: row });
        else planned.after = row;
        if (!this.#source.keyed && row !== undefined) this.#named.set(row, name);
    }

    #order(): readonly unknown[] {
        this.#names ??= this.#source.names();
        return this.#names;
    }
}

function refusal(row?: unknown, column?: string): GridStepRefusal {
    return Object.freeze({ kind: 'refused', ...(row === undefined ? {} : { row }), ...(column === undefined ? {} : { column }) });
}

/** What a {@link RowsPart} asks of the source it belongs to. */
export interface StepHost<Row> {
    plan(writes: readonly RowsWrite<Row>[], direction: GridStepDirection): StepPlan<Row> | GridStepRefusal;
    /** Writes it, saying what it restores where it is a step and not one put back. */
    take(plan: StepPlan<Row>, puttingBack: boolean): void;
    told(restored: GridRestored<Row>): void;
}

/** The rows one source wrote in one step, as the undo stack holds them (ADR-0790 section 5). */
export class RowsPart<Row> implements StepPart {
    /** The source. */
    readonly owner: object;
    readonly #host: StepHost<Row>;
    #writes: RowsWrite<Row>[] = [];
    // The pairs being gathered, the last write while it is one of rows replaced, and where the pair that ends in a row stands
    // among them: a row written twice in one step is one pair. Let go at a row added or deleted, and once the step is made.
    #pairs: GridReplacedRow<Row>[] | undefined;
    readonly #endingIn = new Map<Row, number>();

    constructor(owner: object, host: StepHost<Row>) {
        this.owner = owner;
        this.#host = host;
    }

    add(write: RowsWrite<Row>): void {
        if (write.kind !== 'replaced') {
            this.sealed();
            this.#writes.push(write);
            return;
        }
        if (this.#pairs === undefined) {
            this.#pairs = [];
            this.#writes.push({ kind: 'replaced', pairs: this.#pairs });
        }
        for (const { before, after } of write.pairs) {
            const at = this.#endingIn.get(before);
            if (at === undefined) {
                this.#endingIn.set(after, this.#pairs.length);
                this.#pairs.push({ before, after });
                continue;
            }
            this.#endingIn.delete(before);
            this.#endingIn.set(after, at);
            this.#pairs[at] = { before: itemAt(this.#pairs, at).before, after };
        }
    }

    sealed(): void {
        this.#pairs = undefined;
        this.#endingIn.clear();
    }

    check(direction: GridStepDirection): GridStepRefusal | undefined {
        const plan = this.#host.plan(this.#writes, direction);
        return 'kind' in plan ? plan : undefined;
    }

    take(direction: GridStepDirection, puttingBack: boolean): PartTaken {
        // Planned again as it is taken: a part taken before it may have written to this source, or been waited for while
        // a live change arrived.
        const plan = this.#host.plan(this.#writes, direction);
        if ('kind' in plan) return plan;
        this.#host.take(plan, puttingBack);
        this.#writes = [...plan.writes];
        return () => { this.#host.told(plan.restored); };
    }
}
