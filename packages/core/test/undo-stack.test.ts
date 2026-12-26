// Layer 1: what of the bundled undo stack needs a platform's own types (ADR-0790): an answer that comes later, the wiring
// to an application's store, a row put back property by property, and what the types refuse and an untyped caller can
// write. The rest is shared with the C# source in tests/cases/source/undo.json.
import { describe, expect, it, vi } from 'vitest';
import type { GridHistory, GridStepRefusal } from '../src/history/grid-history';
import type { GridRestored } from '../src/history/restored';
import { GridUndoStack } from '../src/history/undo-stack';
import { GridSource } from '../src/source/grid-source';
import { itemAt } from '../src/must';

interface Trade {
    readonly id: string;
    readonly qty: number;
    readonly price: number;
    readonly note?: string;
}

const trades: readonly Trade[] = [{ id: 'A', qty: 1, price: 10 }, { id: 'B', qty: 2, price: 20 }];
const columns = [
    { name: 'id', type: 'text', value: (row: Trade) => row.id },
    { name: 'qty', type: 'number', value: (row: Trade) => row.qty },
    { name: 'price', type: 'number', value: (row: Trade) => row.price },
] as const;

function keyed(history: GridUndoStack, options: Partial<Parameters<typeof GridSource.from<Trade>>[1]> = {}): ReturnType<typeof GridSource.from<Trade>> {
    const source = GridSource.from(trades, { rowKey: row => row.id, history, ...options });
    source.setColumns(columns);
    return source;
}

function edit(source: ReturnType<typeof GridSource.from<Trade>>, at: number, change: Partial<Trade>): void {
    const row = itemAt(source.snapshot().window, at);
    source.replaceRow(row, { ...row, ...change });
}

/** A step whose undo and redo wait to be answered. */
function later(history: GridUndoStack): { readonly asked: string[]; answer(value?: GridStepRefusal): Promise<void>; fail(error: Error): Promise<void> } {
    const asked: string[] = [];
    let settle: { resolve(value: GridStepRefusal | undefined): void; reject(error: Error): void } | undefined;
    const ask = (which: string): Promise<GridStepRefusal | undefined> => {
        asked.push(which);
        return new Promise<GridStepRefusal | undefined>((resolve, reject) => { settle = { resolve, reject }; });
    };
    history.record({ undo: () => ask('undo'), redo: () => ask('redo') });
    const waiting = (): NonNullable<typeof settle> => {
        if (settle === undefined) throw new Error('Nothing is waiting for an answer.');
        return settle;
    };
    return {
        asked,
        answer: async value => { waiting().resolve(value); await settled(); },
        fail: async error => { waiting().reject(error); await settled(); },
    };
}

/** Every promise already settled has told its listeners. */
const settled = (): Promise<void> => new Promise(resolve => { setTimeout(resolve, 0); });

describe('A step whose answer comes later (ADR-0790 section 5)', () => {
    it('ADR-0790: it is out of the stack while it is waited for, and can be redone once it is answered', async () => {
        const history = new GridUndoStack();
        const server = later(history);
        const outcome = history.undo();
        expect(outcome).toBeInstanceOf(Promise);
        expect([history.canUndo, history.canRedo]).toEqual([false, false]);
        await server.answer();
        expect(await outcome).toEqual({ kind: 'done' });
        expect([history.canUndo, history.canRedo]).toEqual([false, true]);
        const again = history.redo();
        await server.answer();
        expect(await again).toEqual({ kind: 'done' });
        expect(server.asked).toEqual(['undo', 'redo']);
        expect([history.canUndo, history.canRedo]).toEqual([true, false]);
    });

    it('ADR-0790: an undo asked while one is out takes the step before it, once that one is answered', async () => {
        const history = new GridUndoStack();
        const source = keyed(history);
        edit(source, 0, { qty: 5 });
        const server = later(history);
        const first = history.undo();
        const second = history.undo();
        await settled();
        expect(itemAt(source.snapshot().window, 0).qty).toBe(5);
        await server.answer();
        expect([await first, await second]).toEqual([{ kind: 'done' }, { kind: 'done' }]);
        expect(itemAt(source.snapshot().window, 0)).toBe(trades[0]);
    });

    it('ADR-0790: a server that refuses the step has the rows it was made with put back, its words are answered, and the step is dropped', async () => {
        const history = new GridUndoStack();
        const told = vi.fn<(restored: GridRestored<Trade>) => void>();
        const source = keyed(history, { onRestored: told });
        let server: ReturnType<typeof later> | undefined;
        history.asOneStep(() => {
            server = later(history);
            edit(source, 0, { qty: 5 });
        });
        const outcome = history.undo();
        expect(itemAt(source.snapshot().window, 0).qty).toBe(1);
        await server?.answer({ kind: 'refused', column: 'qty', message: 'Trade A is settled.' });
        expect(await outcome).toEqual({ kind: 'refused', column: 'qty', message: 'Trade A is settled.' });
        expect(itemAt(source.snapshot().window, 0).qty).toBe(5);
        expect([history.canUndo, history.canRedo]).toEqual([false, false]);
        expect(told).not.toHaveBeenCalled();
    });

    it('ADR-0790: one that fails is the caller\'s failure, and the step stays to be tried again', async () => {
        const history = new GridUndoStack();
        const server = later(history);
        const outcome = history.undo();
        await Promise.all([expect(outcome).rejects.toThrow('offline'), server.fail(new Error('offline'))]);
        expect([history.canUndo, history.canRedo]).toEqual([true, false]);
        const again = history.undo();
        await server.answer();
        expect(await again).toEqual({ kind: 'done' });
    });

    it('ADR-0790: what the user writes while an undo is out stands, and empties what could be redone', async () => {
        const history = new GridUndoStack();
        const source = keyed(history);
        const server = later(history);
        const outcome = history.undo();
        edit(source, 1, { qty: 9 });
        await server.answer();
        expect(await outcome).toEqual({ kind: 'done' });
        expect([history.canUndo, history.canRedo]).toEqual([true, false]);
        expect(history.undo()).toEqual({ kind: 'done' });
        expect(source.snapshot().window).toEqual(trades);
    });

    it('ADR-0790: a redo stands below what was written while it was out', async () => {
        const history = new GridUndoStack();
        const source = keyed(history);
        const server = later(history);
        const undone = history.undo();
        await server.answer();
        await undone;
        const redone = history.redo();
        edit(source, 1, { qty: 9 });
        await server.answer();
        await redone;
        expect(history.undo()).toEqual({ kind: 'done' });
        expect(source.snapshot().window).toEqual(trades);
        const last = history.undo();
        await server.answer();
        expect(await last).toEqual({ kind: 'done' });
        expect(server.asked).toEqual(['undo', 'redo', 'undo']);
        expect(history.canUndo).toBe(false);
    });

    it('ADR-0790: a stack cleared while a step is out does not get it back', async () => {
        const history = new GridUndoStack();
        const server = later(history);
        const outcome = history.undo();
        history.clear();
        later(history);
        history.clear();
        await server.answer();
        await outcome;
        expect([history.canUndo, history.canRedo]).toEqual([false, false]);
    });

    it('ADR-0790: a step stays open until its promise settles, and nothing is undone meanwhile', async () => {
        const history = new GridUndoStack();
        const source = keyed(history);
        let letGo: (() => void) | undefined;
        const written = history.asOneStep(async () => {
            edit(source, 0, { qty: 5 });
            await new Promise<void>(resolve => { letGo = resolve; });
            edit(source, 1, { qty: 6 });
        });
        expect(history.canUndo).toBe(false);
        expect(history.undo()).toEqual({ kind: 'nothing' });
        letGo?.();
        await written;
        await settled();
        expect(history.undo()).toEqual({ kind: 'done' });
        expect(source.snapshot().window).toEqual(trades);
        expect(history.canUndo).toBe(false);
    });

    it('ADR-0790: a write that fails part of the way leaves what it wrote as a step', () => {
        const history = new GridUndoStack();
        const source = keyed(history);
        expect(() => history.asOneStep(() => {
            edit(source, 0, { qty: 5 });
            throw new Error('the second row failed');
        })).toThrow('the second row failed');
        expect(history.undo()).toEqual({ kind: 'done' });
        expect(source.snapshot().window).toEqual(trades);
    });
});

describe('The stack\'s listeners (ADR-0790 section 5)', () => {
    it('ADR-0790: they hear each move of what can be undone, and no more once they stop', () => {
        const history = new GridUndoStack();
        const source = keyed(history);
        const heard: string[] = [];
        // As React's useSyncExternalStore is handed it: the function alone.
        const { subscribe } = history;
        const stop = subscribe(() => { heard.push(`${String(history.canUndo)} ${String(history.canRedo)}`); });
        edit(source, 0, { qty: 5 });
        void history.undo();
        history.asOneStep(() => undefined);
        void history.redo();
        stop();
        void history.undo();
        expect(heard).toEqual(['true false', 'false true', 'true false']);
    });

    it('ADR-0790: they hear a step that waits begin and end', async () => {
        const history = new GridUndoStack();
        keyed(history);
        history.record({ undo: () => undefined, redo: () => undefined });
        const heard: boolean[] = [];
        history.subscribe(() => { heard.push(history.canUndo); });
        let written: Promise<void> | undefined;
        // The outer one ends at once, and the step is still being made by the inner one.
        history.asOneStep(() => { written = history.asOneStep(() => Promise.resolve()); });
        expect(heard).toEqual([false]);
        await written;
        await settled();
        expect(heard).toEqual([false, true]);
    });

    it('ADR-0790: a step taken inside a step being taken is refused by name', () => {
        const history = new GridUndoStack();
        history.record({ undo: () => { void history.undo(); }, redo: () => undefined });
        expect(() => history.undo()).toThrow('takes no other inside it');
        expect(history.canUndo).toBe(true);
    });
});

describe('A row put back over a newer version of it (ADR-0790 section 6)', () => {
    it('ADR-0790: a plain object is put back property by property, keeping what a live change wrote beside it', () => {
        const history = new GridUndoStack();
        const source = keyed(history);
        edit(source, 0, { qty: 5, note: 'checked' });
        source.apply({ changed: [{ id: 'A', qty: 5, note: 'checked', price: 11 }] });
        source.publishGathered();
        expect(history.undo()).toEqual({ kind: 'done' });
        expect(source.snapshot().window[0]).toStrictEqual({ id: 'A', qty: 1, price: 11 });
        expect(history.redo()).toEqual({ kind: 'done' });
        expect(source.snapshot().window[0]).toStrictEqual({ id: 'A', qty: 5, price: 11, note: 'checked' });
    });

    it('ADR-0790, ADR-0858: a deleted row that live data moved comes back with the user\'s own on the new price, and undone further nothing of it is unsaved', () => {
        const history = new GridUndoStack();
        const source = GridSource.from<{ readonly id: string; readonly qty: number; readonly price: number }>([{ id: 'A', qty: 1, price: 10 }, { id: 'B', qty: 2, price: 20 }],
            { rowKey: row => row.id, history, trackUnsaved: true });
        source.setColumns([{ name: 'qty', type: 'number', value: row => row.qty }, { name: 'price', type: 'number', value: row => row.price }]);
        const held = itemAt(source.snapshot().window, 0);
        source.replaceRow(held, { ...held, qty: 5 });
        source.deleteRows([itemAt(source.snapshot().window, 0)]);
        source.apply({ changed: [{ id: 'A', qty: 1, price: 11 }] });
        source.publishGathered();
        expect(history.undo()).toEqual({ kind: 'done' });
        expect(source.snapshot().window[0]).toStrictEqual({ id: 'A', qty: 5, price: 11 });
        expect(source.unsaved.current.changed).toStrictEqual([{ before: { id: 'A', qty: 1, price: 11 }, after: { id: 'A', qty: 5, price: 11 }, overtaken: true }]);
        expect(history.undo()).toEqual({ kind: 'done' });
        expect(source.snapshot().window[0]).toStrictEqual({ id: 'A', qty: 1, price: 11 });
        expect(source.unsaved.current.count).toBe(0);
    });

    it('ADR-0790: a row of a class is not taken apart, so the step over it is refused', () => {
        class Row {
            readonly id: string;
            readonly qty: number;
            constructor(id: string, qty: number) { this.id = id; this.qty = qty; }
        }
        const history = new GridUndoStack();
        const source = GridSource.from([new Row('A', 1)], { rowKey: row => row.id, history });
        source.setColumns([{ name: 'qty', type: 'number', value: row => row.qty }]);
        source.replaceRow(itemAt(source.snapshot().window, 0), new Row('A', 5));
        const live = new Row('A', 5);
        source.apply({ changed: [live] });
        source.publishGathered();
        expect(history.undo()).toEqual({ kind: 'refused', row: live });
    });

    it('ADR-0790: a restoreRow that answers the row it was given is refused by name', () => {
        const history = new GridUndoStack();
        const source = keyed(history, { restoreRow: now => now });
        edit(source, 0, { qty: 5 });
        source.apply({ changed: [{ id: 'A', qty: 5, price: 11 }] });
        source.publishGathered();
        expect(() => history.undo()).toThrow('restoreRow answered the row it was given');
        expect(history.canUndo).toBe(true);
    });
});

describe('An application whose store owns the rows (ADR-0790 section 4)', () => {
    it('ADR-0790: a store\'s own history is a history, its rows go to the source with whose they are, and the source says what came back', async () => {
        // What redux-undo and zundo keep: the lists there were, the one there is, and the ones undone.
        const store = {
            past: [] as (readonly Trade[])[], present: trades, future: [] as (readonly Trade[])[], by: undefined as 'user' | 'undo' | 'redo' | undefined,
            listeners: new Set<() => void>(),
            set(next: Partial<Pick<typeof this, 'past' | 'present' | 'future' | 'by'>>): void {
                Object.assign(this, next);
                for (const listener of this.listeners) listener();
            },
        };
        const history: GridHistory = {
            get canUndo() { return store.past.length > 0; },
            get canRedo() { return store.future.length > 0; },
            undo: () => {
                store.set({ past: store.past.slice(0, -1), present: itemAt(store.past, store.past.length - 1), future: [store.present, ...store.future], by: 'undo' });
                return { kind: 'done' };
            },
            redo: () => {
                store.set({ past: [...store.past, store.present], present: itemAt(store.future, 0), future: store.future.slice(1), by: 'redo' });
                return { kind: 'done' };
            },
        };
        const source = GridSource.from(store.present, { rowKey: row => row.id });
        source.setColumns(columns);
        store.listeners.add(() => { source.replaceAll(store.present, store.by === undefined ? {} : { by: store.by }); });
        store.set({ past: [store.present], present: [{ id: 'A', qty: 7, price: 10 }, itemAt(trades, 1)], by: 'user' });
        expect(source.snapshot().window[0]).toBe(store.present[0]);
        expect(source.snapshot().restored).toBeUndefined();
        expect(await history.undo()).toEqual({ kind: 'done' });
        expect(source.snapshot().restored).toEqual({ direction: 'undo', rows: [{ before: { id: 'A', qty: 7, price: 10 }, after: trades[0] }] });
        expect(source.snapshot().window[0]).toBe(trades[0]);
    });
});

describe('What an untyped caller can write (ADR-0790)', () => {
    it('ADR-0790: a source is given a GridUndoStack, and a store\'s history is sent to the grid', () => {
        const store = { canUndo: false, canRedo: false, undo: () => ({ kind: 'nothing' }), redo: () => ({ kind: 'nothing' }) };
        expect(() => GridSource.from(trades, { history: store as unknown as GridUndoStack })).toThrow('A source records in a GridUndoStack');
    });

    it.each([0, -1, 1.5, Number.NaN])('ADR-0790: a limit of %s is refused', limit => {
        expect(() => new GridUndoStack({ limit })).toThrow(RangeError);
    });

    it('ADR-0790: a change by somebody the source does not know is refused before anything is taken in', () => {
        const source = keyed(new GridUndoStack());
        expect(() => { source.replaceAll([], { by: 'me' as 'user' }); }).toThrow("by 'user', 'undo' or 'redo'");
        expect(source.snapshot().window).toEqual(trades);
    });
});
