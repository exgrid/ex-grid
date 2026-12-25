// Layer 1: the bundled undo stack over a source (tests/cases/source/undo.json, kind "undo"; ADR-0790), run against the
// Script Core. A case makes a source that records in a stack, and takes steps on the two in turn.
import { describe, expect, it } from 'vitest';
import { defined, itemAt } from '../src/must';
import { restoredCells, type GridRestored } from '../src/history/restored';
import { GridUndoStack } from '../src/history/undo-stack';
import type { GridStepOutcome } from '../src/history/grid-history';
import type { QueryColumn } from '../src/query/columns';
import type { GridFilter } from '../src/query/filter';
import type { SortSpec } from '../src/query/sort';
import type { GridChangeBy } from '../src/source/change-batch';
import { GridSource } from '../src/source/grid-source';
import type { CellChangedAt } from '../src/source/cell-change-times';
import { caseFiles, expectRefused, readRange, type RangeText, type Refusal } from './cases';
import { FakeClock } from './fake-clock';
import { filterOf } from './query-values';

/** A row of a case: a new object for every version, as a record is in C#. */
interface Row {
    readonly values: readonly unknown[];
}

type Written = readonly unknown[];

interface Step {
    readonly setColumns?: true;
    readonly setSorts?: readonly SortSpec[];
    readonly setFilter?: GridFilter | null;
    /** The row under this Id, replaced by a new object of these values. */
    readonly replaceRow?: string;
    readonly with?: Written;
    readonly replaceRows?: readonly Written[];
    /** New rows, or the Id of one deleted before, added beside the row under an Id, or at the end where neither is given. */
    readonly insertRows?: readonly Written[] | string;
    readonly before?: string;
    readonly after?: string;
    readonly deleteRows?: readonly string[];
    /** Everything unsaved now is saved, or put back. */
    readonly saved?: true;
    readonly discard?: true;
    readonly asOneStep?: readonly Step[];
    readonly record?: string;
    readonly refuses?: true;
    readonly fails?: true;
    readonly undo?: Outcome;
    readonly redo?: Outcome;
    readonly clear?: true;
    readonly apply?: { readonly added?: readonly Written[]; readonly changed?: readonly Written[]; readonly removedKeys?: readonly string[] };
    readonly replaceAll?: readonly Written[];
    /** The Ids whose rows are the objects already held; the rest are new ones. */
    readonly keeping?: readonly string[];
    readonly by?: GridChangeBy;
    readonly publishGathered?: true;
    readonly advance?: number;
    readonly cellChangedAt?: true;
    readonly mark?: string;
    readonly expect?: Expectation;
    readonly throws?: Refusal;
    readonly saying?: string;
}

type Outcome = 'done' | 'nothing' | { readonly refused: { readonly key?: string; readonly column?: string; readonly message?: string } };

interface Expectation {
    readonly values?: readonly Written[];
    /** Every row is the very object the case began with. */
    readonly same?: true;
    /** Every row is the very object it was at the last `expect`. */
    readonly rowsKept?: true;
    readonly keys?: readonly string[];
    readonly version?: number;
    readonly heard?: number;
    readonly canUndo?: boolean;
    readonly canRedo?: boolean;
    readonly log?: readonly string[];
    readonly told?: readonly (readonly [string, string, boolean, boolean])[];
    readonly restored?: { readonly direction: string; readonly cells: readonly RangeText[]; readonly hidden: boolean; readonly wentFrom?: number } | null;
    readonly restoredKept?: true;
    readonly changedAt?: Readonly<Record<string, Readonly<Record<string, number | null>>>>;
    readonly marked?: readonly string[];
    readonly unsaved?: { readonly added: readonly string[]; readonly changed: readonly string[]; readonly deleted: readonly string[] };
}

interface UndoCase {
    readonly rows: readonly Written[];
    readonly rowKey?: string;
    readonly limit?: number;
    readonly restoreRow?: true;
    readonly trackUnsaved?: true;
    /** Whether the rows, which are no plain objects, are put together by a function of the Consumer's. */
    readonly rebase?: true;
    readonly steps: readonly Step[];
}

type Declared = Pick<QueryColumn<Row>, 'name' | 'type'> & { readonly editable?: true };

const rowOf = (values: Written): Row => Object.freeze({ values: Object.freeze([...values]) });
const idOf = (row: Row): string => String(row.values[0]);

/** A row put back cell by cell, as a Consumer whose rows are no plain objects writes it. */
function restoreRow(now: Row, from: Row, to: Row): Row | undefined {
    const values = [...now.values];
    for (const [at, was] of from.values.entries()) {
        if (was === to.values[at]) continue;
        if (now.values[at] !== was) return undefined;
        values[at] = to.values[at];
    }
    return rowOf(values);
}

/** The user's own cells on top of the server's newest, as a Consumer whose rows are no plain objects writes it. */
const rebase = (mine: Row, base: Row, theirs: Row): Row => rowOf(theirs.values.map((value, at) => (mine.values[at] === base.values[at] ? value : mine.values[at])));

for (const file of caseFiles<UndoCase>('source', 'undo')) {
    const { columns: declared } = file as unknown as { readonly columns: readonly Declared[] };
    const columns: readonly QueryColumn<Row>[] = declared.map(({ name, type }, at) => ({ name, type, value: row => row.values[at] }));
    describe(`source/${file.file}`, () => {
        for (const c of file.cases) {
            it(c.name, () => {
                expect.hasAssertions();
                const rows = c.rows.map(rowOf);
                const clock = new FakeClock();
                const start = clock.now();
                const history = new GridUndoStack(c.limit === undefined ? {} : { limit: c.limit });
                const told: [string, string, boolean, boolean][] = [];
                const log: string[] = [];
                const source = GridSource.from(rows, {
                    clock, history,
                    ...(c.rowKey === undefined ? {} : { rowKey: idOf }),
                    ...(c.restoreRow === undefined ? {} : { restoreRow }),
                    ...(c.trackUnsaved === undefined ? {} : { trackUnsaved: c.rebase === undefined ? true : { rebase } }),
                    onRestored: ({ direction, rows: restored }) => {
                        for (const { before, after } of restored) told.push([direction, idOf(defined(after ?? before, 'the row put back')), history.canUndo, history.canRedo]);
                    },
                });
                let heard = 0;
                source.subscribe(() => { heard += 1; });
                let changedAt: CellChangedAt<Row> | undefined;
                let lastRestored: GridRestored<Row> | undefined;
                let lastWindow: readonly Row[] | undefined;
                // The version last handed over or put back under each Id, which a batch still gathered has not shown yet.
                const handed = new Map(rows.map(row => [idOf(row), row]));
                const hand = (values: Written): Row => {
                    const row = rowOf(values);
                    handed.set(idOf(row), row);
                    return row;
                };
                const held = (id: string): Row => defined(handed.get(id), `the row ${id}`);

                const answers = (outcome: GridStepOutcome | Promise<GridStepOutcome>, expected: Outcome): void => {
                    if ('then' in outcome) throw new Error('A step whose every part answers at once answers at once.');
                    for (const row of source.snapshot().window) handed.set(idOf(row), row);
                    if (typeof expected === 'string') {
                        expect(outcome.kind).toBe(expected);
                        return;
                    }
                    if (outcome.kind !== 'refused') throw new Error(`Expected a refusal, and it was ${outcome.kind}.`);
                    const { key, column, message } = expected.refused;
                    expect(outcome.message, 'the message').toBe(message);
                    expect(outcome.row === undefined ? undefined : idOf(outcome.row as Row), 'the row that refused').toBe(key);
                    expect(outcome.column === undefined || column === undefined ? column : outcome.column, 'the column that refused').toBe(column);
                };

                const check = (expected: Expectation): void => {
                    const state = source.snapshot();
                    if (expected.values !== undefined) expect(state.window.map(row => row.values), 'values').toEqual(expected.values);
                    if (expected.same === true) expect(state.window.every((row, at) => row === rows[at]), 'the rows the case began with').toBe(true);
                    if (expected.rowsKept === true) {
                        const before = defined(lastWindow, 'the rows of the last expect');
                        expect(state.window.length === before.length && state.window.every((row, at) => row === before[at]), 'the rows of the last expect').toBe(true);
                    }
                    if (expected.keys !== undefined) expect(state.window.map(idOf), 'keys').toEqual(expected.keys);
                    if (expected.version !== undefined) expect(state.rowSequenceVersion, 'version').toBe(expected.version);
                    if (expected.canUndo !== undefined) expect(history.canUndo, 'canUndo').toBe(expected.canUndo);
                    if (expected.canRedo !== undefined) expect(history.canRedo, 'canRedo').toBe(expected.canRedo);
                    if (expected.log !== undefined) expect(log, 'log').toEqual(expected.log);
                    if (expected.told !== undefined) expect(told, 'told').toEqual(expected.told);
                    if (expected.restoredKept === true) expect(state.restored, 'restored kept').toBe(defined(lastRestored, 'what was restored'));
                    if (expected.restored === null) expect(state.restored, 'restored').toBeUndefined();
                    else if (expected.restored !== undefined) {
                        const restored = defined(state.restored, 'what was restored');
                        expect(restored.direction, 'direction').toBe(expected.restored.direction);
                        const cells = restoredCells(restored.rows, declared.map(({ editable }, at) => ({ editable: editable === true, value: itemAt(columns, at).value })),
                            state.window, state.windowStart);
                        expect(cells, 'cells').toEqual({ ranges: expected.restored.cells.map(readRange), hidden: expected.restored.hidden });
                        expect(restored.wentFrom, 'wentFrom').toBe(expected.restored.wentFrom);
                    }
                    if (expected.changedAt !== undefined) {
                        const lookup = defined(changedAt, 'the cellChangedAt read');
                        for (const [id, byColumn] of Object.entries(expected.changedAt)) {
                            for (const [column, at] of Object.entries(byColumn)) {
                                const read = lookup(held(id), column);
                                expect(read === undefined ? null : read - start, `changedAt of ${id}, ${column}`).toBe(at);
                            }
                        }
                    }
                    if (expected.marked !== undefined) expect(state.window.filter(row => source.marks.isMarked(row)).map(idOf), 'marked').toEqual(expected.marked);
                    if (expected.unsaved !== undefined) {
                        const { added, changed, deleted } = defined(source.unsaved, 'what is unsaved').current;
                        expect({ added: added.map(idOf), changed: changed.map(({ after }) => idOf(after)), deleted: deleted.map(idOf) }, 'unsaved').toEqual(expected.unsaved);
                    }
                    if (expected.heard !== undefined) expect(heard, 'heard').toBe(expected.heard);
                    lastRestored = state.restored;
                    lastWindow = state.window;
                    heard = 0;
                };

                const take = (step: Step): void => {
                    const by = step.by === undefined ? {} : { by: step.by };
                    if (step.expect !== undefined) check(step.expect);
                    else if (step.setColumns === true) source.setColumns(columns);
                    else if (step.setSorts !== undefined) source.setSorts(step.setSorts);
                    else if (step.setFilter !== undefined) source.setFilter(step.setFilter === null ? undefined : filterOf(step.setFilter));
                    else if (step.replaceRow !== undefined) source.replaceRow(held(step.replaceRow), hand(defined(step.with, 'the replacement')));
                    else if (step.replaceRows !== undefined) {
                        const before = step.replaceRows.map(values => held(String(values[0])));
                        source.replaceRows(step.replaceRows.map((values, at) => ({ before: itemAt(before, at), after: hand(values) })));
                    } else if (step.insertRows !== undefined) {
                        const added = typeof step.insertRows === 'string' ? [held(step.insertRows)] : step.insertRows.map(hand);
                        source.insertRows(added, { before: step.before === undefined ? undefined : held(step.before), after: step.after === undefined ? undefined : held(step.after) });
                    } else if (step.deleteRows !== undefined) source.deleteRows(step.deleteRows.map(held));
                    else if (step.saved === true) {
                        const unsaved = defined(source.unsaved, 'what is unsaved');
                        unsaved.saved(unsaved.current);
                    } else if (step.discard === true) defined(source.unsaved, 'what is unsaved').discard();
                    else if (step.asOneStep !== undefined) {
                        const inside = step.asOneStep;
                        history.asOneStep(() => { for (const each of inside) take(each); });
                    } else if (step.record !== undefined) {
                        const name = step.record;
                        history.record({
                            undo: () => {
                                if (step.fails === true) throw new Error(`${name} cannot be undone now.`);
                                if (step.refuses === true) return { kind: 'refused', message: `${name} is locked.` };
                                log.push(`undo ${name}`);
                                return undefined;
                            },
                            redo: () => { log.push(`redo ${name}`); },
                        });
                    } else if (step.undo !== undefined) answers(history.undo(), step.undo);
                    else if (step.redo !== undefined) answers(history.redo(), step.redo);
                    else if (step.clear === true) history.clear();
                    else if (step.apply !== undefined) {
                        const { added = [], changed = [], removedKeys = [] } = step.apply;
                        source.apply({ added: added.map(hand), changed: changed.map(hand), removedKeys }, by);
                    } else if (step.replaceAll !== undefined) {
                        const kept = new Set(step.keeping);
                        const list = step.replaceAll.map(values => kept.has(String(values[0])) ? held(String(values[0])) : hand(values));
                        // Written empty, the list is the rows kept alone.
                        source.replaceAll(list.length === 0 ? [...kept].map(held) : list, by);
                    } else if (step.publishGathered === true) source.publishGathered();
                    else if (step.advance !== undefined) clock.advance(step.advance);
                    else if (step.cellChangedAt === true) changedAt = source.cellChangedAt;
                    else if (step.mark !== undefined) void source.marks.onMarkIntent({ kind: 'oneRow', row: held(step.mark), marked: true });
                    else throw new Error(`A step of "${c.name}" takes nothing: ${JSON.stringify(step)}.`);
                };

                for (const step of c.steps) {
                    if (step.throws === undefined) {
                        take(step);
                        continue;
                    }
                    let thrown: unknown;
                    try {
                        take(step);
                    } catch (error) { // oxlint-disable-line ex-grid/no-catch -- the refusal the step expects is held to it below
                        thrown = error;
                    }
                    expectRefused(thrown, step.throws, step.saying);
                }
            });
        }
    });
}
