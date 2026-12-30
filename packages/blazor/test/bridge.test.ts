// @vitest-environment happy-dom
// The bridge's own tests (ADR-0350 section 13): what crosses between .NET and the Script Core. What the grid
// paints and decides is the core's, tested there; here, that .NET's values arrive as the values it held, that a
// row sent again unchanged is the same row (ADR-0003), that a row the browser let go is let go in .NET only once
// .NET has not sent it again, and that what the grid tells its source and its Consumer reaches .NET in order.
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { Temporal } from 'temporal-polyfill';
import { GridPointedAt } from '@ex-grid/core';
import { attach, latestOnly, loadScripts, type BlazorGrid, type WireAttach, type WireOptions } from '../src/blazor-grid';
import { ScriptFunctionError, type LoadedScriptFunction, type WireScript } from '../src/script-functions';
import { DotNetSource, type DotNetHandle, type WireState } from '../src/dotnet-source';
import { ColumnSet, RowSet, type BlazorRow, type RowCollector, type WireColumn, type WireRow } from '../src/wire-rows';
import { awaitPointingScope, holdPointingScope, type PagePointingScope } from '../src/pointing-scopes';
import { operandOf } from '../src/wire-query';
import { valueKey, valueOf } from '../src/wire-values';
import { WriteGate, type Sent } from '../src/write-gate';
import { InputNumbers } from '../src/input-numbers';
import type { WireCellMetrics } from '../src/wire-metrics';

/** What .NET answers an edit, a paste or a fill it took, refused or kept from being written (ADR-0380, ED-34). */
const takenAnswer = '{"taken":true}';
const refusedAnswer = (sentence: string): string => JSON.stringify({ refused: sentence });
const cancelledAnswer = '{"cancelled":true}';

/** Whether a call is an edit, a paste or a fill, which .NET answers with its outcome. */
function isWrite(method: string, args: readonly unknown[]): boolean {
    return method === 'Heard' && (args[0] === 'edit' || args[0] === 'paste' || args[0] === 'fill');
}

/** .NET, as the bridge calls it: every call recorded, and answered by `answer` where the test gives one; an edit, a
 * paste or a fill is taken unless it says otherwise. */
class FakeDotNet implements DotNetHandle {
    readonly calls: { readonly method: string; readonly args: readonly unknown[] }[] = [];
    answer: (method: string, args: readonly unknown[]) => unknown = (method, args) => (isWrite(method, args) ? takenAnswer : null);

    /** The numbers the numbered calls crossed under, in the order they crossed (ADR-0240 section 11). */
    readonly numbers: number[] = [];

    /** Whether the connection is down: a call is sent and never ends, as Blazor's does not (ADR-0240 section 11). */
    down = false;

    invokeMethodAsync(method: string, ...args: readonly unknown[]): Promise<unknown> {
        if (this.down) return new Promise(() => undefined);
        // A numbered call is recorded as the call it carries, which .NET makes in its turn.
        if (method === 'Call') {
            const [number, carried, carriedArgs] = args;
            if (typeof number !== 'number' || typeof carried !== 'string' || !Array.isArray(carriedArgs)) throw new Error(`A numbered call as ${JSON.stringify(args)}.`);
            this.numbers.push(number);
            return this.invokeMethodAsync(carried, ...(carriedArgs as readonly unknown[]));
        }
        this.calls.push({ method, args });
        return Promise.resolve(this.answer(method, args));
    }

    heard(kind: string): readonly unknown[] {
        return this.calls.filter(call => call.method === 'Heard' && call.args[0] === kind).map(call => call.args[1]);
    }
}

/** A collector the test drives: `collect` says the browser collected a row. */
class FakeCollector implements RowCollector {
    readonly #rows: { readonly row: WeakRef<BlazorRow>; readonly held: number }[] = [];
    #collected: (held: number) => void = held => { throw new Error(`Row object ${held} collected before the collector was made.`); };

    make = (collected: (held: number) => void): RowCollector => {
        this.#collected = collected;
        return this;
    };

    register(row: BlazorRow, held: number): void {
        this.#rows.push({ row: new WeakRef(row), held });
    }

    /** Hands `see` every row registered and not yet collected. */
    each(see: (row: BlazorRow) => void): void {
        for (const held of this.#rows) {
            const row = held.row.deref();
            if (row !== undefined) see(row);
        }
    }

    collect(row: BlazorRow): void {
        const at = this.#rows.findIndex(held => held.row.deref() === row);
        if (at < 0) throw new Error('The row was never registered.');
        const [registered] = this.#rows.splice(at, 1);
        if (registered === undefined) throw new Error('The row was never registered.');
        this.#collected(registered.held);
    }
}

const book: WireColumn = {
    name: 'Book', type: 'text', header: 'Book', width: { px: 120, minPx: 40, maxPx: 400 }, editable: true, align: 'auto', headerAlign: 'auto',
    filterUi: 'condition', dateType: 'dateTime', queryable: true, format: null,
};
const notional: WireColumn = { ...book, name: 'Notional', header: 'Notional', type: 'number', format: 'N2 en-GB', editable: false };

const options = (overrides: Partial<WireOptions> = {}): WireOptions => ({
    columns: [book, notional], columnsVersion: 1, locale: 'en-GB', viewportHeight: 240, viewportWidth: 600, hideColumnMenu: true, hears: [], ...overrides,
});

const query = '{"version":1,"sorts":[],"range":{"start":0,"count":1}}';

const state = (seq: number, window: readonly WireRow[], overrides: Partial<WireState> = {}): WireState => ({
    seq, cv: 1, window, windowStart: 0, totalCount: window.length, loading: false, rowSequenceVersion: 0, query, asked: 0, ...overrides,
});

const rates: WireRow = { i: 1, c: ['Rates', 1500], t: [null, '1,500.00'] };
const credit: WireRow = { i: 2, c: ['Credit', 2500], t: [null, '2,500.00'] };

const wrapped: WireColumn = { ...book, width: { px: 117, minPx: 40, maxPx: 400 }, wrap: {} };

// Every character ten pixels wide, and twenty where it is bold.
const tenPx: WireCellMetrics = {
    wideWidthPx: 10, digitWidthPx: 10, narrowWidthPx: 10, fullWidthPx: 14, otherWidthPx: 10, cellHorizontalPaddingPx: 8,
    boldWideWidthPx: 20, boldDigitWidthPx: 20, boldNarrowWidthPx: 20, boldOtherWidthPx: 20,
};

const attached: BlazorGrid[] = [];

const noFind = (): never => { throw new Error('No Find step is asked here.'); };

function sourceOf(dotnet: FakeDotNet): DotNetSource {
    const columns = new ColumnSet();
    columns.take([book, notional], 1);
    return new DotNetSource(dotnet, new RowSet(new FakeCollector().make, () => { throw new Error('Nothing is collected here.'); }), columns,
        { generation: 1, rowKey: false, vouchesDistinctRows: false, finds: false }, noFind);
}

function mount(
    init: Partial<WireAttach> = {}, dotnet = new FakeDotNet(), collector = new FakeCollector(), scripts: Readonly<Record<string, LoadedScriptFunction>> = {},
): { root: HTMLElement; grid: BlazorGrid } {
    const root = document.createElement('div');
    // As the component renders it until the script has attached (A11Y-20's note of 2026-10-30).
    root.setAttribute('data-ex-mounting', 'grid');
    root.setAttribute('aria-busy', 'true');
    document.body.append(root);
    const functionOf = (script: WireScript): LoadedScriptFunction => {
        const f = scripts[script.export];
        if (f === undefined) throw new Error(`The test loaded no ${script.export}.`);
        return f;
    };
    const grid = attach(root, dotnet, JSON.stringify({
        options: options(), source: { generation: 1, rowKey: false, vouchesDistinctRows: false, finds: false }, state: state(1, [rates, credit]), ...init,
    }), collector.make, functionOf);
    attached.push(grid);
    return { root, grid };
}

afterEach(() => {
    for (const grid of attached.splice(0)) grid.dispose();
    document.body.replaceChildren();
});

describe('the mount', () => {
    it('A11Y-20: the attach lifts the mark the component put on the element it mounts on, and the grid stands there', () => {
        const { root } = mount();
        expect([root.hasAttribute('data-ex-mounting'), root.hasAttribute('aria-busy'), root.classList.contains('ex-grid')]).toEqual([false, false, true]);
    });
});

describe('the input journal (ADR-0451)', () => {
    it('ADR-0451: the root keeps its numbers\' journal while the grid stands, for a failed layer-3 test to print', () => {
        const { root, grid } = mount();
        const journal: unknown = Reflect.get(root, Symbol.for('ex-grid.input-journal'));
        expect(typeof journal).toBe('function');
        grid.dispose();
        attached.splice(attached.indexOf(grid), 1);
        expect(Reflect.get(root, Symbol.for('ex-grid.input-journal'))).toBeUndefined();
    });
});

describe('values', () => {
    it('ADR-0350 section 16: a DateTimeOffset shows in the offset it holds and compares as the instant it names', () => {
        const nine = valueOf({ $: 'o', v: '638000000000000000', m: 540 });
        const utc = valueOf({ $: 'o', v: String(638_000_000_000_000_000n - 540n * 600_000_000n), m: 0 });
        expect(Reflect.get(nine as object, 'offset')).toBe('+09:00');
        expect(Reflect.get(nine as object, 'epochNanoseconds')).toBe(Reflect.get(utc as object, 'epochNanoseconds'));
        // The same instant at another offset shows another text, so it is another value to a format.
        expect(valueKey(nine)).not.toBe(valueKey(utc));
    });

    it('ADR-0207: a DateTimeOffset .NET sent, chosen in a filter\'s value list, reaches .NET as the value it sent', () => {
        expect(operandOf(valueOf({ $: 'o', v: '638000000000000000', m: 540 }))).toEqual({ type: 'dateTimeOffset', ticks: 638_000_000_000_000_000n, offsetMinutes: 540 });
        expect(operandOf(valueOf({ $: 'o', v: '638000000000000000', m: -210 }))).toEqual({ type: 'dateTimeOffset', ticks: 638_000_000_000_000_000n, offsetMinutes: -210 });
    });
});

describe('dates', () => {
    const tradeDate: WireColumn = { ...book, name: 'TradeDate', header: 'Trade date', type: 'date', dateType: 'dateOnly', editable: false };

    afterEach(() => { vi.unstubAllGlobals(); });

    it('ADR-0350 section 16: a grid whose filter offers dates is drawn in a browser without Temporal, as Safari before 27.3', () => {
        vi.stubGlobal('Temporal', undefined);
        const { root } = mount({
            options: options({ columns: [book, tradeDate], hideColumnMenu: false }),
            state: state(1, [{ i: 1, c: ['Rates', { $: 'd', v: '639275328000000000' }], t: [null, null] }]),
        });
        expect([...root.querySelectorAll('.ex-row .ex-cell')].map(cell => cell.textContent)).toEqual(['Rates', '2026-10-14']);
    });

    it('ADR-0350 section 16: the browser\'s Temporal is never read, so every browser answers alike', () => {
        vi.stubGlobal('Temporal', new Proxy({}, { get: () => { throw new Error('The browser\'s Temporal was read.'); } }));
        expect(() => mount({ options: options({ columns: [book, tradeDate], hideColumnMenu: false }), state: state(1, []) })).not.toThrow();
    });
});

describe('rows', () => {
    it('ADR-0003: a row sent again with the same values is the same object, and one whose values changed is a new one', () => {
        const columns = new ColumnSet();
        columns.take([book, notional], 1);
        const rows = new RowSet(new FakeCollector().make, () => { throw new Error('Nothing is collected here.'); });
        const [first] = rows.read([rates], 1, columns);
        const [again] = rows.read([rates], 2, columns);
        const [changed] = rows.read([{ ...rates, c: ['Rates', 1600], t: [null, '1,600.00'] }], 3, columns);
        expect(again).toBe(first);
        expect(changed).not.toBe(first);
        expect(changed?.id).toBe(1);
    });

    it('a row is let go to .NET once no object of it is left, with the last message the bridge read', async () => {
        const columns = new ColumnSet();
        columns.take([book, notional], 1);
        const collector = new FakeCollector();
        const released: { readonly ids: readonly number[]; readonly seen: number }[] = [];
        const rows = new RowSet(collector.make, (ids, seen) => { released.push({ ids, seen }); });
        const [first] = rows.read([rates], 1, columns);
        const [changed] = rows.read([{ ...rates, c: ['Rates', 1600], t: [null, '1,600.00'] }], 2, columns);
        if (first === undefined || changed === undefined) throw new Error('Both rows were read.');
        collector.collect(first);
        await Promise.resolve();
        // The changed row still names the id, so .NET keeps it.
        expect(released).toEqual([]);
        collector.collect(changed);
        await Promise.resolve();
        expect(released).toEqual([{ ids: [1], seen: 2 }]);
    });

    it('ADR-0006: a formatted column shows .NET\'s text of each value, and refuses two texts for one value', () => {
        const columns = new ColumnSet();
        columns.take([book, notional], 1);
        const rows = new RowSet(new FakeCollector().make, () => { throw new Error('Nothing is collected here.'); });
        rows.read([rates], 1, columns);
        const format = columns.columns[1]?.format;
        expect(format?.(1500)).toBe('1,500.00');
        expect(() => rows.read([{ i: 3, c: ['FX', 1500], t: [null, '1,500.0'] }], 2, columns)).toThrow(/formats one value two ways/);
    });

    it('ADR-0020 (note of 2026-12-10): an Action Column .NET says withholds reads which actions each row carries from the row', () => {
        const open: WireColumn = {
            ...book, name: 'Open', header: '', editable: false, queryable: false,
            actions: [{ name: 'open', label: 'Open' }, { name: 'close', label: 'Close' }], withholds: true,
        };
        const columns = new ColumnSet();
        columns.take([book, notional, open], 1);
        const rows = new RowSet(new FakeCollector().make, () => { throw new Error('Nothing is collected here.'); });
        const [all, some] = rows.readState([
            { i: 1, c: ['Rates', 1500, null], t: [null, '1,500.00', null] }, { i: 2, c: ['', null, null], t: [null, null, null], w: [null, null, [1]] },
        ], 1, columns);
        const column = columns.columns[2];
        const actions = column?.actions;
        if (column === undefined || actions === undefined || all === undefined || some === undefined) throw new Error('The column and its rows were read.');
        const carried = (row: BlazorRow | undefined): unknown[] => {
            if (row === undefined) throw new Error('The row was read.');
            return actions.map(action => column.actionAvailable?.(row, action));
        };
        // A row that came with nothing withheld carries every action.
        expect(carried(all)).toEqual([true, true]);
        expect(carried(some)).toEqual([true, false]);
        // What a row withholds is part of what it paints: sent again with another answer, it is another object.
        const [same] = rows.readState([{ i: 2, w: [null, null, [1]] }], 2, columns);
        expect(same).toBe(some);
        const [none] = rows.readState([{ i: 2, w: [null, null, [0, 1]] }], 3, columns);
        expect(none).not.toBe(some);
        expect(carried(none)).toEqual([false, false]);
        expect(() => rows.readState([{ i: 3, c: ['FX', null, null], t: [null, null, null], w: [[0]] }], 4, columns)).toThrow(/sent 1 withheld actions for 3 columns/);
        // A column that does not say so asks nothing of its rows.
        const plain = new ColumnSet();
        const { withholds: _, ...declared } = open;
        plain.take([book, notional, declared], 1);
        expect(plain.columns[2]?.actionAvailable).toBeUndefined();
    });

    it('ADR-0016: a column declared again unchanged is the object it was, and one moved to another place is not', () => {
        const columns = new ColumnSet();
        columns.take([book, notional], 1);
        const [bookColumn, notionalColumn] = columns.columns;
        columns.take([book, notional], 1);
        expect(columns.columns[0]).toBe(bookColumn);
        columns.take([notional, book], 2);
        expect(columns.columns[0]).not.toBe(notionalColumn);
    });
});

describe('rows let go', () => {
    it('ADR-0350 section 7: a row is let go only up to the last message before which every message was taken in', async () => {
        const columns = new ColumnSet();
        columns.take([book, notional], 1);
        const collector = new FakeCollector();
        const released: { readonly ids: readonly number[]; readonly seen: number }[] = [];
        const rows = new RowSet(collector.make, (ids, seen) => { released.push({ ids, seen }); });
        // Message 2 crosses before message 1.
        const [early] = rows.read([rates], 2, columns);
        if (early === undefined) throw new Error('The row was read.');
        collector.collect(early);
        await Promise.resolve();
        expect(released).toEqual([{ ids: [1], seen: 0 }]);
        rows.read([credit], 1, columns);
        const [again] = rows.read([rates], 3, columns);
        if (again === undefined) throw new Error('The row was read.');
        collector.collect(again);
        await Promise.resolve();
        expect(released.at(-1)).toEqual({ ids: [1], seen: 3 });
    });

    it('ADR-0350 section 7: the rows of an answer given up are let go, but not one the grid still holds', async () => {
        const columns = new ColumnSet();
        columns.take([book, notional], 1);
        const released: { readonly ids: readonly number[]; readonly seen: number }[] = [];
        const rows = new RowSet(new FakeCollector().make, (ids, seen) => { released.push({ ids, seen }); });
        const held = rows.read([rates], 1, columns);
        rows.discard([rates, credit], 2);
        await Promise.resolve();
        expect(released).toEqual([{ ids: [2], seen: 2 }]);
        expect(held).toHaveLength(1);
    });

    it('ADR-0350 section 15: a state names a row whose values an earlier state carried by its id, until .NET answers it let the row go', async () => {
        const columns = new ColumnSet();
        columns.take([book, notional], 1);
        const collector = new FakeCollector();
        const released: { readonly ids: readonly number[]; readonly seen: number }[] = [];
        const rows = new RowSet(collector.make, (ids, seen) => { released.push({ ids, seen }); });
        const [first] = rows.readState([rates], 1, columns);
        const [named] = rows.readState([{ i: 1 }], 2, columns);
        expect(named).toBe(first);
        if (named === undefined) throw new Error('The row was read.');
        collector.collect(named);
        await Promise.resolve();
        expect(released).toEqual([{ ids: [1], seen: 2 }]);
        // .NET kept the row, since a state it sent after the bridge let go names it: its values are still held.
        rows.released([]);
        const [again] = rows.readState([{ i: 1, s: ['stale', 'normal'] }], 3, columns);
        expect(again?.cells).toEqual(['Rates', 1500]);
        expect(again?.states).toEqual(['stale', 'normal']);
        rows.released([1]);
        expect(() => rows.readState([{ i: 1 }], 4, columns)).toThrow(/no state the bridge holds carried its values/);
    });

    it('ADR-0350 section 15: a row named by its id is refused outside a state, and under columns other than read its values', () => {
        const columns = new ColumnSet();
        columns.take([book, notional], 1);
        const rows = new RowSet(new FakeCollector().make, () => { throw new Error('Nothing is collected here.'); });
        // An answer may cross before a state sent ahead of it, so its rows never seed a state's.
        rows.read([rates], 1, columns);
        expect(() => rows.readState([{ i: 1 }], 2, columns)).toThrow(/no state the bridge holds carried its values/);
        expect(() => rows.read([{ i: 1 }], 3, columns)).toThrow(/by its id outside a state/);
        rows.readState([rates], 4, columns);
        columns.take([book, { ...notional, format: 'N0 en-GB' }], 2);
        expect(() => rows.readState([{ i: 1 }], 5, columns)).toThrow(/its values were read by columns 1/);
    });

    it('ADR-0006: a column whose format .NET changed takes its new texts, and the old ones are gone', () => {
        const columns = new ColumnSet();
        columns.take([book, notional], 1);
        const rows = new RowSet(new FakeCollector().make, () => { throw new Error('Nothing is collected here.'); });
        rows.read([rates], 1, columns);
        columns.take([book, { ...notional, format: 'N0 en-GB' }], 2);
        rows.read([{ ...rates, t: [null, '1,500'] }], 2, columns);
        expect(columns.columns[1]?.format?.(1500)).toBe('1,500');
    });

    it('ADR-0440 section 5: the key an edit holds is told to .NET by its row, and the row sent past the slice stands at its place', () => {
        const dotnet = new FakeDotNet();
        const columns = new ColumnSet();
        columns.take([book, notional], 1);
        const source = new DotNetSource(dotnet, new RowSet(new FakeCollector().make, () => { /* collected rows are not this test's */ }), columns,
            { generation: 1, rowKey: true, vouchesDistinctRows: false, finds: false }, noFind);
        source.take(state(1, [{ ...rates, k: 'R' }], { totalCount: 50, beyond: [{ at: 40, row: { ...credit, k: 'C' } }] }));

        const beyond = source.snapshot().beyond;
        expect(beyond?.map(held => [held.position, held.row.cells])).toEqual([[40, ['Credit', 2500]]]);
        source.holdKey('C');
        source.holdKey(undefined);
        expect(dotnet.calls.filter(call => call.method === 'HoldRow').map(call => call.args)).toEqual([[1, 2], [1, null]]);
    });

    it('ADR-0051 / DC-21b: the Focus\'s position is told to .NET once the rows asked for leave it out, ahead of them, and not for a move among them', async () => {
        const dotnet = new FakeDotNet();
        const source = sourceOf(dotnet);
        const told = (): unknown[] => dotnet.calls.filter(call => ['HoldPosition', 'NeedRange'].includes(call.method)).map(call => [call.method, ...call.args.slice(1)]);
        await source.needRange({ start: 0, count: 20 });
        source.holdPosition(2);
        source.holdPosition(3);
        expect(told()).toEqual([['NeedRange', 0, 20]]);
        await source.needRange({ start: 400, count: 20 });
        await source.needRange({ start: 800, count: 20 });
        expect(told().slice(1)).toEqual([['HoldPosition', 3], ['NeedRange', 400, 20], ['NeedRange', 800, 20]]);

        // Back at the row it stays held, for a state already on its way without it, until the Focus moves.
        await source.needRange({ start: 0, count: 20 });
        source.holdPosition(4);
        expect(told().slice(4)).toEqual([['NeedRange', 0, 20], ['HoldPosition', null]]);

        // Placed on a row outside the ones asked for, it is told at once.
        source.holdPosition(900);
        source.holdPosition(undefined);
        source.holdPosition(901);
        source.stop();
        source.holdPosition(undefined);
        expect(told().slice(6)).toEqual([['HoldPosition', 900], ['HoldPosition', null], ['HoldPosition', 901]]);
    });

    it('ADR-0876: the Row Panels .NET has open come as its row heights do, beside them and under a version of their own', () => {
        const source = sourceOf(new FakeDotNet());
        source.take(state(1, [rates], { totalCount: 50, heights: 1, rowHeights: [2, 2, 60], panels: 2, panelHeights: [4, 1, 120] }));
        expect(source.snapshot().rowPanelHeights?.runs()).toEqual([{ row: 4, count: 1, heightPx: 120 }]);
        expect(source.snapshot().rowHeights?.runs()).toEqual([{ row: 2, count: 2, heightPx: 60 }]);
        source.take(state(2, [credit], { totalCount: 50, heights: 1 }));
        expect(source.snapshot().rowPanelHeights).toBeUndefined();
        expect(() => { source.take(state(3, [credit], { totalCount: 50, panels: 5 })); }).toThrow('row heights 5');
    });

    it('ADR-0870: the heights .NET sends once stand under every state that names their version, and one that names others without them is refused', () => {
        const source = sourceOf(new FakeDotNet());
        source.take(state(1, [rates], { totalCount: 50, heights: 1, rowHeights: [2, 2, 60, 10, 1, 33.5] }));
        const heights = source.snapshot().rowHeights;
        expect(heights?.runs()).toEqual([{ row: 2, count: 2, heightPx: 60 }, { row: 14, count: 1, heightPx: 33.5 }]);

        source.take(state(2, [credit], { totalCount: 50, heights: 1 }));
        expect(source.snapshot().rowHeights).toBe(heights);
        expect(() => { source.take(state(3, [credit], { totalCount: 50, heights: 2 })); }).toThrow('row heights 2');

        source.take(state(4, [credit], { totalCount: 50 }));
        expect(source.snapshot().rowHeights).toBeUndefined();
    });

    it('ADR-0872: .NET is told what the wrapped columns are laid out by, in the shape its ScriptRowFit reads, and nothing once it has let the grid go', () => {
        const dotnet = new FakeDotNet();
        const cellMetrics: WireCellMetrics = { ...tenPx, glyphWidths: { measuredAtPx: 7, glyphs: [['i', 1, 1.5]] }, fontSizePx: 14 };
        const wired = options({ columns: [wrapped, { ...wrapped, name: 'Note', wrap: { maxLines: 2 } }, notional], cellMetrics });
        const rows = [{ i: 1, c: ['Rates', 'a', 1500], t: [null, null, '1,500.00'] }];
        const { grid } = mount({ options: wired, source: { generation: 3, rowKey: false, vouchesDistinctRows: false, finds: false, fitsRows: true }, state: state(1, rows) }, dotnet);
        const told = (): readonly (readonly unknown[])[] => dotnet.calls.filter(call => call.method === 'SetRowFit').map(call => call.args);

        const widths = { wideWidthPx: 10, digitWidthPx: 10, narrowWidthPx: 10, fullWidthPx: 14, otherWidthPx: 10, cellHorizontalPaddingPx: 8 };
        const bold = { wideWidthPx: 20, digitWidthPx: 20, narrowWidthPx: 20, fullWidthPx: 20, otherWidthPx: 20, cellHorizontalPaddingPx: 8 };
        expect(told()).toEqual([[3, {
            rowHeightPx: 28, linePitchPx: 20, linesInRow: 1, columns: [{ column: 'Book', roomPx: 100 }, { column: 'Note', roomPx: 100, maxLines: 2 }],
            text: widths, boldText: bold, glyphs: [[105, 2, 3]],
        }]]);

        // The parameters handed again as they were lay nothing out anew; columns that wrap no more say so.
        grid.update(JSON.stringify({ options: wired }));
        expect(told()).toHaveLength(1);
        grid.update(JSON.stringify({ options: options({ columnsVersion: 2, cellMetrics }), state: state(2, [rates], { cv: 2 }) }));
        expect(told().slice(1)).toEqual([[3, null]]);

        grid.update(JSON.stringify({ options: { ...wired, columnsVersion: 3 }, state: state(3, rows, { cv: 3 }) }));
        expect(told()).toHaveLength(3);
        attached.splice(attached.indexOf(grid), 1);
        grid.dispose();
        expect(told()).toHaveLength(3);
    });

    it('ADR-0878: a column .NET shows repeats once in is painted so: two dates .NET sent apart are one value, and figures of one text are two', () => {
        const once = { ...book, repeatsOnce: true } as const;
        const { root } = mount({
            options: options({ columns: [{ ...once, name: 'AsOf', type: 'date' }, { ...once, name: 'Rate', type: 'number', format: 'N2 en-GB' }] }),
            state: state(1, [1.234, 1.234, 1.2341].map((rate, at) => ({ i: at + 1, c: [{ $: 'd', v: '639029952000000000' }, rate], t: [null, '1.23'] }))),
        });
        const shown = [1, 2].map(column => Array.from(root.querySelectorAll(`.ex-row > [aria-colindex="${column}"]`), cell => cell.textContent));
        expect(shown.map(texts => texts.map(text => text !== ''))).toEqual([[true, false, false], [true, false, true]]);
    });

    it('ADR-0872: a .NET source that does not fit its rows is told nothing, and its wrapped cells show the lines their rows hold', () => {
        const dotnet = new FakeDotNet();
        const { root } = mount({
            options: options({ columns: [{ ...book, wrap: {} }, notional], cellMetrics: tenPx }),
            state: state(1, [{ ...rates, c: ['one line and another line', 1500] }], { heights: 1, rowHeights: [0, 1, 48] }),
        }, dotnet);
        expect(dotnet.calls.filter(call => call.method === 'SetRowFit')).toEqual([]);
        expect(root.querySelector('.ex-wrapped')?.textContent.split('\n')).toHaveLength(2);
    });

    it('the spine\'s sixth rule: rows read by columns .NET has since replaced are asked for again', async () => {
        const dotnet = new FakeDotNet();
        const columns = new ColumnSet();
        columns.take([book, notional], 1);
        const source = new DotNetSource(dotnet, new RowSet(new FakeCollector().make, () => { /* collected rows are not this test's */ }), columns,
            { generation: 1, rowKey: false, vouchesDistinctRows: false, finds: false }, noFind);
        let asked = 0;
        dotnet.answer = method => {
            if (method !== 'Rows') return null;
            asked += 1;
            // The first answer was read by the columns before the second declaration.
            return asked === 1 ? JSON.stringify({ seq: 1, cv: 1, of: 1, rows: [rates] }) : JSON.stringify({ seq: 2, cv: 2, of: 1, rows: [{ i: 1, c: ['Rates'] }] });
        };
        const answered = source.rows({ start: 0, count: 1 }, new AbortController().signal);
        columns.take([book], 2);
        const [row] = await answered;
        expect(asked).toBe(2);
        expect(row?.cells).toEqual(['Rates']);
    });
});

describe('texts', () => {
    it('ADR-0006: a text is kept while a row that holds its value is, and goes with the last of them', () => {
        const columns = new ColumnSet();
        columns.take([book, notional], 1);
        const collector = new FakeCollector();
        const rows = new RowSet(collector.make, () => { /* the ids let go are not this test's */ });
        const [first] = rows.read([rates, credit], 1, columns);
        const [again] = rows.read([{ ...rates, i: 3 }], 2, columns);
        if (first === undefined || again === undefined) throw new Error('The rows were read.');
        expect(columns.textCount('Notional')).toBe(2);
        collector.collect(first);
        // Row 3 holds 1500 still.
        expect(columns.columns[1]?.format?.(1500)).toBe('1,500.00');
        collector.collect(again);
        expect(columns.textCount('Notional')).toBe(1);
        expect(() => columns.columns[1]?.format?.(1500)).toThrow(/no row it holds/);
    });

    it('ADR-0006: a column\'s value list holds its texts until the next list of that column', () => {
        const columns = new ColumnSet();
        columns.take([book, notional], 1);
        columns.holdColumnTexts('Notional', [1, 2], ['1.00', '2.00']);
        columns.holdColumnTexts('Notional', [2, 3], ['2.00', '3.00']);
        expect(columns.textCount('Notional')).toBe(2);
        expect(columns.columns[1]?.format?.(3)).toBe('3.00');
    });
});

function gate(): { readonly gate: WriteGate<string, number>; readonly taken: Sent<string, number>[] } {
    const taken: Sent<string, number>[] = [];
    return { gate: new WriteGate<string, number>(message => { taken.push(message); }), taken };
}

describe('writes of the user\'s own', () => {
    it('ADR-0142 D1 / ADR-0240: what .NET sends while it handles a write is taken in once it is handled, every state in its order', async () => {
        const { gate: held, taken } = gate();
        const settle: (() => void)[] = [];
        const handling = held.handling(new Promise<void>(resolve => { settle.push(resolve); }));
        held.receive({ state: 1 });
        held.receive({ state: 2 });
        held.receive({ update: 'columns' });
        held.receive({ state: 3 });
        held.receive({ state: 4 });
        expect(taken).toEqual([]);
        settle[0]?.();
        await handling;
        // A Window replaced by the next is still one the source held: a row command whose row it lacked lost it.
        expect(taken).toEqual([{ state: 1 }, { state: 2 }, { update: 'columns' }, { state: 3 }, { state: 4 }]);
        held.receive({ state: 5 });
        expect(taken.at(-1)).toEqual({ state: 5 });
    });

    it('ADR-0142 D1: two writes handled at once hold what .NET sends until both are', async () => {
        const { gate: held, taken } = gate();
        const settle: (() => void)[] = [];
        const first = held.handling(new Promise<void>(resolve => { settle.push(resolve); }));
        const second = held.handling(new Promise<void>(resolve => { settle.push(resolve); }));
        held.receive({ state: 1 });
        settle[0]?.();
        await first;
        expect(taken).toEqual([]);
        settle[1]?.();
        await second;
        expect(taken).toEqual([{ state: 1 }]);
    });

    it('ADR-0350 section 7: a grid disposed lets nothing go to .NET and takes nothing in', async () => {
        const collector = new FakeCollector();
        const dotnet = new FakeDotNet();
        const { grid } = mount({}, dotnet, collector);
        const read: BlazorRow[] = [];
        collector.each(row => { read.push(row); });
        grid.dispose();
        attached.splice(attached.indexOf(grid), 1);
        for (const row of read) collector.collect(row);
        await Promise.resolve();
        expect(dotnet.calls.filter(call => call.method === 'Release')).toEqual([]);
    });
});

describe('questions', () => {
    it('the spine\'s sixth rule: rows read by columns not yet here wait for them, and are not asked again', async () => {
        const dotnet = new FakeDotNet();
        const columns = new ColumnSet();
        columns.take([book, notional], 1);
        const source = new DotNetSource(dotnet, new RowSet(new FakeCollector().make, () => { /* collected rows are not this test's */ }), columns,
            { generation: 1, rowKey: false, vouchesDistinctRows: false, finds: false }, noFind);
        dotnet.answer = method => (method === 'Rows' ? JSON.stringify({ seq: 1, cv: 2, of: 1, rows: [{ i: 1, c: ['Rates'] }] }) : null);
        const answered = source.rows({ start: 0, count: 1 }, new AbortController().signal);
        await new Promise(resolve => { setTimeout(resolve, 0); });
        columns.take([book], 2);
        const [row] = await answered;
        expect(dotnet.calls.filter(call => call.method === 'Rows')).toHaveLength(1);
        expect(row?.cells).toEqual(['Rates']);
    });

    it('ADR-0009: a column .NET answers gone is asked of no more, and its question ends as the panel gives it up', async () => {
        const dotnet = new FakeDotNet();
        const columns = new ColumnSet();
        columns.take([book, notional], 1);
        const source = new DotNetSource(dotnet, new RowSet(new FakeCollector().make, () => { /* collected rows are not this test's */ }), columns,
            { generation: 1, rowKey: false, vouchesDistinctRows: false, finds: false }, noFind);
        dotnet.answer = method => (method === 'DistinctValues' ? JSON.stringify({ cv: 2, kind: 'gone' }) : null);
        const asked = new AbortController();
        const values = source.distinctValues('Notional', asked.signal);
        columns.take([book], 2);
        await new Promise(resolve => { setTimeout(resolve, 0); });
        asked.abort(new Error('The panel closed.'));
        await expect(values).rejects.toThrow(/panel closed/);
        expect(dotnet.calls.filter(call => call.method === 'DistinctValues')).toHaveLength(1);
    });

    it('ADR-0207: a filter\'s number is the decimal the C# core writes, and one a decimal cannot hold is refused', () => {
        expect(operandOf(1500.1)).toEqual({ type: 'decimal', value: { mantissa: 15001n, scale: 1 } });
        expect(operandOf(1e21)).toEqual({ type: 'decimal', value: { mantissa: 10n ** 21n, scale: 0 } });
        expect(operandOf(-1.5e-7)).toEqual({ type: 'decimal', value: { mantissa: -15n, scale: 8 } });
        expect(operandOf(0)).toEqual({ type: 'decimal', value: { mantissa: 0n, scale: 0 } });
        expect(() => operandOf(1e-30)).toThrow(/too small/);
        expect(() => operandOf(1e30)).toThrow(/outside the range/);
        expect(operandOf(2n ** 70n)).toEqual({ type: 'decimal', value: { mantissa: 2n ** 70n, scale: 0 } });
        expect(operandOf(2n ** 62n)).toEqual({ type: 'int64', value: 2n ** 62n });
        expect(() => operandOf(2n ** 100n)).toThrow(/outside the range/);
    });
});

describe('the grid', () => {
    it('ADR-0350 section 7: the grid is drawn on the component\'s element, from .NET\'s columns and its source\'s count', () => {
        const { root } = mount();
        expect(root.querySelector(':scope > .ex-scroller > .ex-spacer > .ex-table')?.getAttribute('role')).toBe('grid');
        expect([...root.querySelectorAll('.ex-header-cell')].map(cell => cell.textContent)).toEqual(['Book', 'Notional']);
        expect(root.querySelector('.ex-table')?.getAttribute('aria-rowcount')).toBe('3');
    });

    it('ADR-0350 section 7: a state .NET sends is the source\'s next snapshot, read by the grid', async () => {
        const { root, grid } = mount();
        grid.state(JSON.stringify(state(2, [rates, credit, { i: 3, c: ['FX', 10], t: [null, '10.00'] }])));
        await Promise.resolve();
        expect(root.querySelector('.ex-table')?.getAttribute('aria-rowcount')).toBe('4');
    });

    it('ADR-0500: the header display .NET names is the one the grid draws, and an update changes it on the grid that stands', async () => {
        const { root, grid } = mount({ options: options({ hideColumnMenu: false, headerDisplay: 'compact' }) });
        const display = (): string | null | undefined => root.querySelector('.ex-header')?.getAttribute('data-ex-header-display');
        const body = root.querySelector('.ex-scroller');
        expect(display()).toBe('compact');
        grid.update(JSON.stringify({
            options: options({ hideColumnMenu: false, headerDisplay: 'standard' }), source: { generation: 1, rowKey: false, vouchesDistinctRows: false, finds: false },
            state: state(2, [rates, credit]),
        }));
        await Promise.resolve();
        expect([display(), body !== null && root.querySelector('.ex-scroller') === body]).toEqual([null, true]);
    });

    it('ADR-1030: a column .NET declares without its menu has no ▾, an Action and the Mark Column among them, and the others keep theirs', () => {
        const { root } = mount({
            options: options({
                hideColumnMenu: false,
                columns: [
                    { ...book, hideColumnMenu: true }, notional,
                    { ...book, name: 'Open', header: '', editable: false, queryable: false, actions: [{ name: 'open', label: 'Open' }], hideColumnMenu: true },
                    { ...book, name: 'Day', type: 'date', hideColumnMenu: true },
                ],
            }),
            state: state(1, []),
        });
        expect([...root.querySelectorAll('.ex-header-cell')].map(cell => cell.querySelector('.ex-menu-button') !== null)).toEqual([false, true, false, false]);
        const columns = new ColumnSet();
        columns.take([{ ...book, name: 'Mark', header: '', editable: false, queryable: false, mark: true, hideColumnMenu: true }, book], 1);
        expect(columns.columns.map(column => column.hideColumnMenu)).toEqual([true, undefined]);
    });

    it('ADR-0620, A11Y-26: the name .NET sends names the grid, an update renames it, and none leaves the Chrome\'s words', async () => {
        const { root, grid } = mount({ options: options({ ariaLabel: 'Rates' }) });
        const named = root.querySelector('.ex-table')?.getAttribute('aria-label');
        grid.update(JSON.stringify({
            options: options({ ariaLabel: 'Rates, London' }), source: { generation: 1, rowKey: false, vouchesDistinctRows: false, finds: false },
            state: state(2, [rates, credit]),
        }));
        await Promise.resolve();
        const renamed = root.querySelector('.ex-table')?.getAttribute('aria-label');
        const unnamed = mount();
        expect([named, renamed, unnamed.root.querySelector('.ex-table')?.getAttribute('aria-label')]).toEqual(['Rates', 'Rates, London', 'Grid']);
    });

    it('ADR-0710, ADR-0801: a row\'s toggle is called by the name that came with the row, and follows the name a row named by its id brings', async () => {
        const { root, grid } = mount({ options: options({ rowToggleColumn: 'Book' }), state: state(1, [{ ...rates, e: true, l: 'Rates, Ann' }, credit]) });
        const names = (): (string | null)[] => [...root.querySelectorAll('.ex-row-toggle')].map(toggle => toggle.getAttribute('aria-label'));
        await Promise.resolve();
        expect(names()).toEqual(['Collapse Rates, Ann']);
        grid.state(JSON.stringify(state(2, [{ i: 1, e: true, l: 'Rates, Bob' }, { i: 2 }])));
        await Promise.resolve();
        expect(names()).toEqual(['Collapse Rates, Bob']);
        grid.state(JSON.stringify(state(3, [{ i: 1, e: true }, { i: 2 }])));
        await Promise.resolve();
        expect(names()).toEqual(['Collapse Rates']);
    });

    it('ADR-0142: another source .NET sends replaces the one the grid reads, with its own state', async () => {
        const { root, grid } = mount();
        grid.update(JSON.stringify({
            options: options(), source: { generation: 2, rowKey: false, vouchesDistinctRows: false, finds: false }, state: state(2, [{ i: 3, c: ['FX', 10], t: [null, '10.00'] }]),
        }));
        await Promise.resolve();
        expect(root.querySelector('.ex-table')?.getAttribute('aria-rowcount')).toBe('2');
    });

    it('ADR-0001: a sort and a filter the grid applies reach .NET as the C# core\'s query text', () => {
        const dotnet = new FakeDotNet();
        const source = sourceOf(dotnet);
        source.setSorts([{ column: 'Book', direction: 'descending' }]);
        source.setFilter({ columns: { Book: { clauses: [{ operator: 'equals', value: 'Rates' }] } } });
        expect(dotnet.calls.map(call => [call.method, call.args[0], call.args[1]])).toEqual([
            ['SetSorts', 1, '{"version":1,"range":{"start":0,"count":1},"sorts":[{"column":"Book","direction":"Descending"}]}'],
            ['SetFilter', 1, '{"version":1,"range":{"start":0,"count":1},"sorts":[],"filter":{"columns":{"Book":{"combinator":"And","clauses":'
                + '[{"operator":"Equals","value":{"type":"String","value":"Rates"}}]}}}}'],
        ]);
    });

    it('ADR-0001: a sort and a filter asked for are the source\'s at once, loading, until .NET sends a state taken after them', () => {
        const source = sourceOf(new FakeDotNet());
        source.take(state(1, [rates, credit]));
        let told = 0;
        source.subscribe(() => { told += 1; });
        const sorts = [{ column: 'Book', direction: 'descending' }] as const;
        const filter = { columns: { Book: { clauses: [{ operator: 'equals', value: 'Rates' }] } } } as const;
        source.setSorts(sorts);
        source.setFilter(filter);
        expect(told).toBe(2);
        expect(source.snapshot()).toMatchObject({ sorts, filter, loading: true, window: [{ id: 1 }, { id: 2 }] });
        // A state .NET sent once it took the sort in, and before the filter, is .NET's sort and the filter asked for.
        const sorted = '{"version":1,"sorts":[{"column":"Book","direction":"Descending"}],"range":{"start":0,"count":1}}';
        source.take(state(2, [credit], { asked: 1, query: sorted }));
        expect(source.snapshot()).toMatchObject({ sorts, filter, loading: true, window: [{ id: 2 }] });
        // Once it took both, the state is .NET's own, whatever its source made of them.
        source.take(state(3, [rates], { asked: 2 }));
        expect(source.snapshot()).toMatchObject({ sorts: [], filter: undefined, loading: false, window: [{ id: 1 }] });
        expect(() => { source.take(state(4, [rates], { asked: 3 })); }).toThrow('Internal: .NET took in query 3, and the grid asked for 2.');
    });

    it('FL-48 / ADR-0859: a fetch that failed in .NET is a failure of the source\'s here, until an answer lands', () => {
        const source = sourceOf(new FakeDotNet());
        source.take(state(1, []));
        expect(source.snapshot().lastError).toBeUndefined();
        source.take(state(2, [], { failed: true }));
        expect(source.snapshot().lastError).toBeInstanceOf(Error);
        source.take(state(3, [rates]));
        expect(source.snapshot().lastError).toBeUndefined();
    });

    it('ADR-0001: a sort .NET answers before the call returns, as WebAssembly does, is taken in as answered', () => {
        const dotnet = new FakeDotNet();
        const source = sourceOf(dotnet);
        source.take(state(1, [rates, credit]));
        dotnet.answer = method => {
            if (method === 'SetSorts') source.take(state(2, [credit, rates], { asked: 1, query: '{"version":1,"sorts":[{"column":"Book","direction":"Ascending"}],"range":{"start":0,"count":1}}' }));
            return null;
        };
        source.setSorts([{ column: 'Book', direction: 'ascending' }]);
        expect(source.snapshot()).toMatchObject({ sorts: [{ column: 'Book', direction: 'ascending' }], loading: false, window: [{ id: 2 }, { id: 1 }] });
    });

    it('ADR-0240: a filter lost on the way lets go of the query asked for, and the state is .NET\'s again', async () => {
        const dotnet = new FakeDotNet();
        dotnet.down = true;
        const numbers = new InputNumbers(dotnet);
        const columns = new ColumnSet();
        columns.take([book, notional], 1);
        const source = new DotNetSource(numbers.calls(new Set(['SetSorts', 'SetFilter']), dotnet), new RowSet(new FakeCollector().make, () => { throw new Error('Nothing is collected here.'); }),
            columns, { generation: 1, rowKey: false, vouchesDistinctRows: false, finds: false }, noFind);
        source.take(state(1, [rates]));
        const sorts = [{ column: 'Book', direction: 'descending' }] as const;
        source.setSorts(sorts);
        source.setFilter({ columns: { Book: { clauses: [{ operator: 'equals', value: 'Credit' }] } } });
        expect(source.snapshot().loading).toBe(true);
        // The filter is lost; the sort, which may have arrived, still stands as asked until .NET says.
        numbers.lose([2], 'Lost.');
        await Promise.resolve();
        await Promise.resolve();
        expect(source.snapshot()).toMatchObject({ sorts, filter: undefined, loading: true });
        numbers.lose([1], 'Lost.');
        await Promise.resolve();
        await Promise.resolve();
        expect(source.snapshot()).toMatchObject({ sorts: [], filter: undefined, loading: false });
    });

    it('ADR-0005: rows asked for past the Window are .NET\'s answer, and a question given up is called off there', async () => {
        const dotnet = new FakeDotNet();
        const answers: ((value: unknown) => void)[] = [];
        dotnet.answer = method => (method === 'Rows' ? new Promise(resolve => { answers.push(resolve); }) : null);
        const source = sourceOf(dotnet);
        const asked = new AbortController();
        const rows = source.rows({ start: 0, count: 2 }, asked.signal);
        asked.abort(new Error('Given up.'));
        for (const answer of answers) answer(JSON.stringify({ seq: 2, cv: 1, of: 2, rows: [rates, credit] }));
        await expect(rows).rejects.toThrow(/Given up/);
        const cancel = dotnet.calls.find(call => call.method === 'Cancel');
        const ask = dotnet.calls.find(call => call.method === 'Rows');
        expect(cancel?.args[0]).toBe(ask?.args[1]);
    });
});

describe('a Pointing Scope held in the page (ADR-0430)', () => {
    // A member a failed test leaves would stand in the page's next Scope of its name.
    const leaving: (() => void)[] = [];
    afterEach(() => { for (const leave of leaving.splice(0)) leave(); });

    it('a grid joins the Scope once a Sheet of it brings it, registers its declaration, and reads each row as the table\'s row .NET sent', async () => {
        const pointedAt = new GridPointedAt<BlazorRow>(() => Promise.resolve());
        const registered: { readonly declaration: string; readonly table: string; readonly tableColumns: Readonly<Record<string, string>>; readonly tableRow: (row: BlazorRow) => readonly unknown[] }[] = [];
        const scope: PagePointingScope = {
            registerGrid: <TRow>(declaration: string, table: string, tableColumns: Readonly<Record<string, string>>, tableRow: (row: TRow) => readonly unknown[]) => {
                // The one grid of this test registers rows of its own type.
                registered.push({ declaration, table, tableColumns, tableRow: tableRow as (row: BlazorRow) => readonly unknown[] });
                return pointedAt as unknown as GridPointedAt<TRow>;
            },
        };
        const collector = new FakeCollector();
        const { root } = mount({
            options: options({ pointedAt: { scope: 'page-scope', declaration: 'page-scope-1', table: 'Books', tableColumns: { Book: 'Name' } } }),
            state: state(1, [{ ...rates, p: ['Rates', 1500] }, { ...credit, p: ['Credit', 2500] }]),
        }, new FakeDotNet(), collector);
        expect(registered).toEqual([]);

        leaving.push(holdPointingScope('page-scope', () => scope).release);
        expect(registered.map(({ declaration, table, tableColumns }) => ({ declaration, table, tableColumns })))
            .toEqual([{ declaration: 'page-scope-1', table: 'Books', tableColumns: { Book: 'Name' } }]);
        const [{ tableRow } = { tableRow: undefined }] = registered;
        const tables: (readonly unknown[] | undefined)[] = [];
        collector.each(row => { tables.push(tableRow?.(row)); });
        expect(tables).toEqual([['Rates', 1500], ['Credit', 2500]]);

        // The declaration is the grid's: the Scope points at it, and the grid shows it.
        pointedAt.isPointedAt = true;
        await Promise.resolve();
        expect(root.classList.contains('ex-pointed-at')).toBe(true);
    });

    it('a grid that fails as it joins fails the Sheet that brought the Scope, and neither holds it; the other grids join', () => {
        const joined: string[] = [];
        const scope: PagePointingScope = {
            registerGrid: <TRow>(declaration: string) => {
                if (declaration === 'failing-1') throw new TypeError('refused');
                joined.push(declaration);
                return new GridPointedAt<TRow>(() => Promise.resolve());
            },
        };
        const failing = awaitPointingScope('failing', given => { given.registerGrid('failing-1', 'Books', {}, () => []); });
        leaving.push(failing, awaitPointingScope('failing', given => { given.registerGrid('failing-2', 'Books', {}, () => []); }));

        expect(() => holdPointingScope('failing', () => scope)).toThrow('refused');
        expect(joined).toEqual(['failing-2']);

        // The failed grid and the Sheet hold nothing: with the other grid gone, the name is a new Scope.
        failing();
        leaving.splice(0).forEach(leave => { leave(); });
        let made = 0;
        leaving.push(holdPointingScope('failing', () => { made += 1; return scope; }).release);
        expect(made).toBe(1);
    });
});

describe('search', () => {
    it('FL-22 / ADR-0852: the box and the handle hand the Search to .NET inside the Filter', () => {
        const dotnet = new FakeDotNet();
        const { root, grid } = mount({ options: { ...options(), showSearchBox: true } }, dotnet);
        grid.search(' rates  5 ');
        const asked = dotnet.calls.filter(call => call.method === 'SetFilter').at(-1)?.args.find(arg => typeof arg === 'string' && arg.includes('search'));
        expect(JSON.parse(String(asked))).toMatchObject({ version: 2, filter: { search: { text: 'rates  5', columns: ['Book', 'Notional'] } } });
        expect(root.querySelector('.ex-search-box input')).not.toBeNull();
    });
});

describe('keyboard', () => {
    it('DC-61 / ADR-0070: a control the grid holds the keyboard for is handed it, and the keyboard comes back from it', () => {
        const { root, grid } = mount();
        const close = document.createElement('button');
        document.body.append(close);
        grid.focus();

        grid.handKeyboardTo(close, false);
        expect(document.activeElement).toBe(close);
        grid.returnKeyboard(close);
        expect(root.contains(document.activeElement)).toBe(true);
    });

    it('DC-61 / ADR-0070: a control a render removed before the request landed arrives as null, and the keyboard stays', () => {
        const { root, grid } = mount();
        grid.focus();
        const holder = document.activeElement;

        grid.handKeyboardTo(null, false);
        expect(document.activeElement).toBe(holder);
        expect(root.contains(holder)).toBe(true);
    });
});

// A press on the rows and a key where the keyboard is, as the browser lands them (the core's harness does the same).
function press(root: HTMLElement, x: number, y: number): void {
    const viewport = root.querySelector('.ex-viewport');
    if (viewport === null) throw new Error('The grid draws no viewport.');
    for (const name of ['mousedown', 'mouseup']) {
        const event = new MouseEvent(name, { bubbles: true, cancelable: true, button: 0, buttons: name === 'mouseup' ? 0 : 1 });
        Object.defineProperty(event, 'offsetX', { value: x });
        Object.defineProperty(event, 'offsetY', { value: y });
        viewport.dispatchEvent(event);
        if (name === 'mousedown' && !event.defaultPrevented) root.querySelector<HTMLElement>('.ex-scroller')?.focus();
    }
}

function type(text: string): void {
    for (const character of text) {
        const target = document.activeElement;
        if (target === null) throw new Error('Nothing holds the keyboard.');
        const event = new KeyboardEvent('keydown', { key: character, bubbles: true, cancelable: true });
        target.dispatchEvent(event);
        if (!event.defaultPrevented && target instanceof HTMLInputElement && !target.readOnly) {
            target.setRangeText(character, target.selectionStart ?? 0, target.selectionEnd ?? 0, 'end'); // oxlint-disable-line ex-grid/no-stand-in-default -- a text input that takes text has a selection
            target.dispatchEvent(new InputEvent('input', { bubbles: true, data: character, inputType: 'insertText' }));
        }
    }
}

function key(name: string, init: KeyboardEventInit = {}): void {
    const target = document.activeElement;
    if (target === null) throw new Error('Nothing holds the keyboard.');
    target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }));
}

const turns = async (): Promise<void> => {
    for (let i = 0; i < 6; i++) await new Promise(resolve => { setTimeout(resolve, 0); });
};

const editorOf = (root: HTMLElement): HTMLInputElement | null => root.querySelector<HTMLInputElement>('input.ex-editor');

// A pointer event on the viewport where the grid reads it: offsets in the viewport's own pixels.
function pointer(root: HTMLElement, name: string, x: number, y: number): void {
    const event = new MouseEvent(name, { bubbles: true, cancelable: true, button: 0, buttons: name === 'mouseup' ? 0 : 1 });
    Object.defineProperty(event, 'offsetX', { value: x });
    Object.defineProperty(event, 'offsetY', { value: y });
    const viewport = root.querySelector('.ex-viewport');
    if (viewport === null) throw new Error('The grid drew no viewport.');
    viewport.dispatchEvent(event);
}

// Book's first cell, then its handle (7 px at its bottom-right, Book being 120 px wide) dragged one row down.
async function fillDown(root: HTMLElement): Promise<void> {
    pointer(root, 'mousedown', 10, 5);
    pointer(root, 'mouseup', 10, 5);
    await turns();
    pointer(root, 'mousedown', 120, 24);
    pointer(root, 'mousemove', 10, 29);
    pointer(root, 'mouseup', 10, 29);
    await turns();
}

const lastRanges = (dotnet: FakeDotNet): unknown => Reflect.get(dotnet.heard('selectionChanged').at(-1) as object, 'ranges');

describe('fills (ADR-0050 item 5)', () => {
    it('ADR-0050 item 5 / ADR-0380: a fill reaches .NET as its source, target, direction and order, and once taken the Selection holds both', async () => {
        const dotnet = new FakeDotNet();
        const { root } = mount({
            options: options({ rowHeight: 24, showFillHandle: true, hears: ['fill', 'selectionChanged'] }), state: state(1, [rates, credit], { rowSequenceVersion: 4 }),
        }, dotnet);
        await turns();
        await fillDown(root);
        expect(dotnet.heard('fill')).toEqual([{
            answer: 1, source: { topRow: 0, leftColumn: 0, rowCount: 1, columnCount: 1 }, target: { topRow: 1, leftColumn: 0, rowCount: 1, columnCount: 1 },
            direction: 'down', rowSequenceVersion: 4,
        }]);
        expect(lastRanges(dotnet)).toEqual([{ topRow: 0, leftColumn: 0, rowCount: 2, columnCount: 1 }]);
    });

    it('DC-27 / ADR-0380 section 5: a fill .NET refuses leaves the Selection on the source', async () => {
        const dotnet = new FakeDotNet();
        dotnet.answer = (method, args) => (method === 'Heard' && args[0] === 'fill' ? refusedAnswer('') : null);
        const { root } = mount({ options: options({ rowHeight: 24, showFillHandle: true, hears: ['fill', 'selectionChanged'] }) }, dotnet);
        await turns();
        await fillDown(root);
        expect(dotnet.heard('fill')).toHaveLength(1);
        expect(root.hasAttribute('data-ex-pending-commit')).toBe(false);
        expect(lastRanges(dotnet)).toEqual([{ topRow: 0, leftColumn: 0, rowCount: 1, columnCount: 1 }]);
    });
});

// ED-34: an Escape while .NET hears the edit waits for .NET to say whether it came in time, and says which happened.
async function escapedEdit(outcome: string): Promise<{ readonly root: HTMLElement; readonly dotnet: FakeDotNet }> {
    const dotnet = new FakeDotNet();
    const answers: ((json: string) => void)[] = [];
    dotnet.answer = (method, args) => (isWrite(method, args) ? new Promise(resolve => { answers.push(resolve); }) : null);
    const { root } = mount({ options: options({ rowHeight: 24, hears: ['edit'] }) }, dotnet);
    await turns();
    press(root, 10, 5);
    type('Delta');
    key('Enter');
    await turns();
    key('Escape');
    await turns();
    expect(dotnet.calls.filter(call => call.method === 'CancelAnswer').map(call => call.args)).toEqual([[1]]);
    expect([root.hasAttribute('data-ex-pending-commit'), editorOf(root)?.readOnly]).toEqual([true, true]);
    answers[0]?.(outcome);
    await turns();
    return { root, dotnet };
}

describe('answers .NET gives later (ADR-0380 section 5)', () => {
    const validated: WireColumn = { ...book, validates: true };

    it('ED-35: a column .NET validates asks .NET by number, and its Reject holds the editor with the text', async () => {
        const dotnet = new FakeDotNet();
        const verdicts: ((json: string) => void)[] = [];
        dotnet.answer = method => (method === 'Validate' ? new Promise(resolve => { verdicts.push(resolve); }) : null);
        const { root } = mount({ options: options({ columns: [validated, notional], rowHeight: 24, hears: ['edit'] }) }, dotnet);
        await turns();
        press(root, 10, 5);
        type('Delta');
        key('Enter');
        await turns();
        expect(dotnet.calls.filter(call => call.method === 'Validate').map(call => call.args)).toEqual([[1, 1, 1, 'Book', 'Delta']]);
        expect(root.hasAttribute('data-ex-pending-commit')).toBe(true);

        verdicts[0]?.('{"kind":"reject","message":"Not a book we trade."}');
        await turns();
        expect(dotnet.heard('edit')).toEqual([]);
        expect([editorOf(root)?.value, editorOf(root)?.getAttribute('aria-invalid')]).toEqual(['Delta', 'true']);
    });

    it('ED-34: Escape while .NET judges calls that answer off there, and the editor stays with the text', async () => {
        const dotnet = new FakeDotNet();
        dotnet.answer = method => (method === 'Validate' ? new Promise(() => { /* .NET never answers: the user cancels */ }) : null);
        const { root } = mount({ options: options({ columns: [validated, notional], rowHeight: 24, hears: ['edit'] }) }, dotnet);
        await turns();
        press(root, 10, 5);
        type('Delta');
        key('Enter');
        key('Escape');
        await turns();
        expect(dotnet.calls.filter(call => call.method === 'CancelAnswer').map(call => call.args)).toEqual([[1]]);
        expect(root.hasAttribute('data-ex-pending-commit')).toBe(false);
        expect(editorOf(root)?.value).toBe('Delta');
    });

    it('ED-65: a row\'s choices are asked of .NET as its edit opens, and the choice written crosses with what it reads as', async () => {
        const dotnet = new FakeDotNet();
        dotnet.answer = (method, args) => (method === 'Choices' ? '["Rates","Repo"]' : isWrite(method, args) ? takenAnswer : null);
        const { root } = mount({ options: options({ columns: [{ ...book, editor: { kind: 'choice' } }, notional], rowHeight: 24, hears: ['edit'] }) }, dotnet);
        await turns();
        press(root, 10, 5);
        type('re');
        key('Enter');
        await turns();
        expect(dotnet.calls.filter(call => call.method === 'Choices').map(call => call.args)).toEqual([[1, 1, 'Book']]);
        expect(dotnet.heard('edit')).toMatchObject([{ column: 'Book', value: 'Repo', read: { value: 'Repo' } }]);
        expect(editorOf(root)).toBeNull();
    });

    it('ADR-0850: a number read crosses as its text, never as a JSON number', async () => {
        const dotnet = new FakeDotNet();
        const { root } = mount({
            options: options({ columns: [book, { ...notional, format: null, editable: true, editor: { kind: 'number' } }], rowHeight: 24, hears: ['edit'] }),
            state: state(1, [{ i: 1, c: ['Rates', 1500] }]),
        }, dotnet);
        await turns();
        press(root, 130, 5);
        type('1,300.25');
        key('Enter');
        await turns();
        expect(dotnet.heard('edit')).toMatchObject([{ column: 'Notional', value: '1,300.25', read: { number: '1300.25' } }]);
    });

    it.each([['dateOnly', '2026-01-01', { ticks: '639028224000000000', dateOnly: true }], ['dateTime', '2026-01-01', { ticks: '639028224000000000', dateOnly: false }]] as const)(
        'ED-75: a %s read crosses by its ticks, never as its text', async (dateType, typed, read) => {
            vi.stubGlobal('Temporal', Temporal);
            onTestFinished(() => { vi.unstubAllGlobals(); });
            const dotnet = new FakeDotNet();
            const { root } = mount({
                options: options({ columns: [book, { ...notional, type: 'date', dateType, format: null, editable: true, editor: { kind: 'date' } }], rowHeight: 24, hears: ['edit'] }),
                state: state(1, [{ i: 1, c: ['Rates', null] }]),
            }, dotnet);
            await turns();
            press(root, 130, 5);
            type(typed);
            key('Enter');
            await turns();
            expect(dotnet.heard('edit')).toMatchObject([{ column: 'Notional', value: typed, read }]);
        });

    it('ED-35: an edit .NET refuses holds the editor with the Consumer\'s sentence, and one it takes ends the edit', async () => {
        const dotnet = new FakeDotNet();
        dotnet.answer = (method, args) => (method === 'Heard' && args[0] === 'edit'
            ? (Reflect.get(args[1] as object, 'value') === 'Delta' ? refusedAnswer('Trade is locked.') : takenAnswer)
            : null);
        const { root } = mount({ options: options({ rowHeight: 24, hears: ['edit'] }) }, dotnet);
        await turns();
        press(root, 10, 5);
        type('Delta');
        key('Enter');
        await turns();
        expect(dotnet.heard('edit')).toHaveLength(1);
        expect(Reflect.get(dotnet.heard('edit')[0] as object, 'answer')).toBe(1);
        expect([editorOf(root)?.value, root.querySelector('.ex-announce')?.textContent]).toEqual(['Delta', 'Trade is locked.']);

        type('s');
        key('Enter');
        await turns();
        expect(dotnet.heard('edit')).toHaveLength(2);
        expect(editorOf(root)).toBeNull();
    });

    it('ED-34: an Escape that reached .NET before the Consumer\'s handler wrote is said as cancelled, and the editor stays with the text', async () => {
        const { root } = await escapedEdit(cancelledAnswer);
        expect([root.hasAttribute('data-ex-pending-commit'), editorOf(root)?.value, editorOf(root)?.readOnly, root.querySelector('.ex-announce')?.textContent])
            .toEqual([false, 'Delta', false, 'Nothing was changed: the edit was cancelled while it was being checked.']);
    });

    it('ED-34: an Escape that reached .NET after the Consumer\'s handler wrote is said as too late, and the edit ends as made', async () => {
        const { root } = await escapedEdit(takenAnswer);
        expect([root.hasAttribute('data-ex-pending-commit'), editorOf(root), root.querySelector('.ex-announce')?.textContent])
            .toEqual([false, null, 'The edit had already been made, so it was not cancelled.']);
    });

    it('ED-34: an Escape that reached .NET after the Consumer refused the edit says the Consumer\'s sentence, and the editor stays', async () => {
        const { root } = await escapedEdit(refusedAnswer('Trade is locked.'));
        expect([editorOf(root)?.value, root.querySelector('.ex-announce')?.textContent]).toEqual(['Delta', 'Trade is locked.']);
    });

    it('ED-35: a cell\'s Error comes with its row, and its message is asked of .NET as it opens', async () => {
        const dotnet = new FakeDotNet();
        dotnet.answer = (method, args) => (method === 'Message' ? `${String(args[1])} is not a book we trade.` : null);
        const { root } = mount({
            options: options({ rowHeight: 24, cellStates: true, cellMessages: 1 }),
            state: state(1, [rates, { ...credit, s: ['error', 'normal'] }]),
        }, dotnet);
        await turns();
        const cells = root.querySelectorAll('.ex-row')[1]?.querySelectorAll('.ex-cell');
        expect(cells?.[0]?.classList.contains('ex-state-error')).toBe(true);
        expect(dotnet.calls.filter(call => call.method === 'Message')).toEqual([]);

        press(root, 10, 29);
        await new Promise(resolve => { setTimeout(resolve, 350); });
        await turns();
        expect(dotnet.calls.filter(call => call.method === 'Message').map(call => call.args)).toEqual([[2, 'Book']]);
        expect(root.querySelector('.ex-message')?.textContent).toBe('Book is not a book we trade.');
    });
});

describe('input lost while the circuit is down (ADR-0240 section 11)', () => {
    const lostWords = 'Input made while the connection to the server was lost was not carried out. Make it again.';

    it('ADR-0240: what .NET carries out crosses numbered, and what the browser did and .NET only hears crosses as it is', async () => {
        const dotnet = new FakeDotNet();
        const { root } = mount({ options: options({ rowHeight: 24, hears: ['edit', 'selectionChanged', 'undo'] }) }, dotnet);
        await turns();
        press(root, 10, 5);
        type('Delta');
        key('Enter');
        await turns();
        key('z', { ctrlKey: true });
        await turns();
        expect(dotnet.heard('selectionChanged').length).toBeGreaterThan(0);
        expect([dotnet.heard('edit').length, dotnet.heard('undo').length, dotnet.numbers]).toEqual([1, 1, [1, 2]]);
    });

    it('ADR-0240: the keys after an undo .NET carries out wait for its answer, so an F2 opens on what the undo wrote', async () => {
        const dotnet = new FakeDotNet();
        let undone: ((answer: null) => void) | undefined;
        dotnet.answer = (method, args) => (method === 'Heard' && args[0] === 'undo' ? new Promise(resolve => { undone = resolve; }) : null);
        const { root, grid } = mount({ options: options({ rowHeight: 24, hears: ['edit', 'undo'] }) }, dotnet);
        await turns();
        press(root, 10, 5);
        key('z', { ctrlKey: true });
        key('F2');
        await turns();
        // The F2 is held: taken now, it would open on the value the undo is taking back (the Hunt's sweep of 2026-11-08).
        expect(editorOf(root)).toBeNull();

        if (undone === undefined) throw new Error('The undo crossed to .NET.');
        // What the undo wrote crosses before its answer, as .NET sends it.
        grid.state(JSON.stringify(state(2, [{ i: 3, c: ['Swaps', 1500], t: [null, '1,500.00'] }, credit])));
        undone(null);
        await turns();
        expect(editorOf(root)?.value).toBe('Swaps');
    });

    it('ADR-0240: an edit lost on the way is refused in its editor, which keeps the text, in the grid\'s words, said once', async () => {
        const dotnet = new FakeDotNet();
        const { root, grid } = mount({ options: options({ rowHeight: 24, hears: ['edit'] }) }, dotnet);
        await turns();
        press(root, 10, 5);
        type('Delta');
        dotnet.down = true;
        key('Enter');
        await turns();
        expect(editorOf(root)?.readOnly).toBe(true);
        dotnet.down = false;
        grid.inputsLost(1, 1, lostWords);
        await turns();
        expect([editorOf(root)?.value, editorOf(root)?.readOnly, root.querySelector('.ex-announce')?.textContent]).toEqual(['Delta', false, lostWords]);
    });

    it('ADR-0240: a lost call nothing refuses itself, an undo, is said aloud as lost', async () => {
        const dotnet = new FakeDotNet();
        const { root, grid } = mount({ options: options({ rowHeight: 24, hears: ['undo'] }) }, dotnet);
        await turns();
        press(root, 10, 5);
        dotnet.down = true;
        key('z', { ctrlKey: true });
        await turns();
        dotnet.down = false;
        grid.inputsLost(1, 1, lostWords);
        await turns();
        expect(root.querySelector('.ex-announce')?.textContent).toBe(lostWords);
    });
});

const said = (root: HTMLElement): string | null | undefined => root.querySelector('.ex-announce')?.textContent;

describe('undo and redo through .NET\'s history (ADR-0790)', () => {
    const history = { rowHeight: 24, history: true, hears: ['refused', 'edit'] } as const;
    const putBack = { direction: 'undo', runs: [{ start: 1, count: 1, columns: ['Book', 'Notional'] }], hidden: false } as const;

    it('ADR-0790: each press is asked of .NET, numbered, and what .NET sent before its answer is what the grid shows and says', async () => {
        const dotnet = new FakeDotNet();
        const { root, grid } = mount({ options: options({ ...history, hears: ['refused', 'selectionChanged'] }) }, dotnet);
        await turns();
        press(root, 10, 5);
        await turns();
        dotnet.answer = (method, args) => {
            if (method !== 'Heard' || args[0] !== 'step') return null;
            grid.state(JSON.stringify({ ...state(2, [rates, { i: 3, c: ['Swaps', 1500], t: [null, '1,500.00'] }]), restored: putBack }));
            return '{"kind":"done"}';
        };
        key('z', { ctrlKey: true });
        await turns();
        await new Promise(resolve => { requestAnimationFrame(() => { resolve(undefined); }); });
        await turns();
        expect([dotnet.heard('step'), dotnet.numbers]).toEqual([['undo'], [1]]);
        expect(said(root)).toBe('Undone. Cells: 2');
        expect(focusHeard(dotnet)).toEqual({ row: 1, column: 0 });

        // The next state says no step, and the one already shown is not shown again.
        press(root, 10, 5);
        grid.state(JSON.stringify(state(3, [rates, credit])));
        await turns();
        expect(focusHeard(dotnet)).toEqual({ row: 0, column: 0 });
    });

    it('ADR-0790: where a step only took rows out, the Focus goes to where .NET says the first of them stood, in its own column', async () => {
        const dotnet = new FakeDotNet();
        const { root, grid } = mount({ options: options({ ...history, hears: ['refused', 'selectionChanged'] }) }, dotnet);
        await turns();
        press(root, 120, 5);
        await turns();
        expect(focusHeard(dotnet)).toEqual({ row: 0, column: 1 });
        grid.state(JSON.stringify({ ...state(2, [rates, credit]), restored: { direction: 'undo', runs: [], hidden: false, wentFrom: 1 } }));
        await turns();
        expect(focusHeard(dotnet)).toEqual({ row: 1, column: 1 });
    });

    it('ADR-0790: .NET says when there is nothing to redo, in the grid\'s words, and why a step was refused, in its own; neither is raised back to it', async () => {
        const dotnet = new FakeDotNet();
        dotnet.answer = (method, args) => (method === 'Heard' && args[0] === 'step'
            ? args[1] === 'redo' ? '{"kind":"nothing"}' : '{"kind":"refused","message":"Trade 7 was settled."}'
            : null);
        const { root } = mount({ options: options(history) }, dotnet);
        await turns();
        press(root, 10, 5);
        key('y', { ctrlKey: true });
        await turns();
        expect(said(root)).toBe('There is nothing to redo.');
        key('z', { ctrlKey: true });
        await turns();
        expect(said(root)).toBe('Trade 7 was settled.');
        expect(dotnet.heard('refused')).toEqual([]);
    });

    it('ADR-0790, ADR-0240: an undo lost on the way did nothing, and is said once as lost', async () => {
        const words = 'Input made while the connection to the server was lost was not carried out. Make it again.';
        const dotnet = new FakeDotNet();
        const { root, grid } = mount({ options: options(history) }, dotnet);
        await turns();
        press(root, 10, 5);
        dotnet.down = true;
        key('z', { ctrlKey: true });
        await turns();
        dotnet.down = false;
        grid.inputsLost(1, 1, words);
        await turns();
        expect(said(root)).toBe(words);
        expect(dotnet.heard('refused')).toEqual([]);
    });

    it('ADR-0790: a history that is slow to answer holds the next key, and not the live data .NET sends', async () => {
        const dotnet = new FakeDotNet();
        let undone: ((answer: string) => void) | undefined;
        dotnet.answer = (method, args) => (method === 'Heard' && args[0] === 'step' ? new Promise(resolve => { undone = resolve; }) : null);
        const { root, grid } = mount({ options: options(history) }, dotnet);
        await turns();
        press(root, 10, 5);
        key('z', { ctrlKey: true });
        key('F2');
        await turns();
        grid.state(JSON.stringify(state(2, [{ i: 3, c: ['Swaps', 1500], t: [null, '1,500.00'] }, credit])));
        await turns();
        expect(root.querySelector('.ex-row .ex-cell')?.textContent).toBe('Swaps');
        expect(editorOf(root)).toBeNull();
        if (undone === undefined) throw new Error('The undo crossed to .NET.');
        undone('{"kind":"done"}');
        await turns();
        expect(editorOf(root)?.value).toBe('Swaps');
        expect(said(root)).toBe('Undone.');
    });
});

const focusHeard = (dotnet: FakeDotNet): unknown => Reflect.get(dotnet.heard('selectionChanged').at(-1) as object, 'focus');

describe('the error step .NET answers (ADR-0381 section 3)', () => {
    it('ED-38: F8 asks .NET by number, of the source the grid holds, and its answer brings the Focus there', async () => {
        const dotnet = new FakeDotNet();
        dotnet.answer = method => (method === 'FindError' ? '{"found":true,"row":1,"column":"Notional"}' : null);
        const { root } = mount({ options: options({ rowHeight: 24, findsErrors: true, hears: ['selectionChanged'] }) }, dotnet);
        await turns();
        press(root, 10, 5);
        key('F8');
        await turns();
        expect(dotnet.calls.filter(call => call.method === 'FindError').map(call => call.args)).toEqual([
            [1, 1, { backward: false, from: { row: 0, column: 0 }, columns: ['Book', 'Notional'], rowSequenceVersion: 0 }],
        ]);
        expect(focusHeard(dotnet)).toEqual({ row: 1, column: 1 });
    });

    it('ADR-0240, ADR-0142: an F8 typed while a clear crosses is asked once .NET has answered the clear, and a step .NET answers as moved says the rows moved', async () => {
        const dotnet = new FakeDotNet();
        let cleared: ((answer: null) => void) | undefined;
        const { root, grid } = mount({ options: options({ rowHeight: 24, findsErrors: true, hears: ['clear', 'selectionChanged'] }) }, dotnet);
        dotnet.answer = (method, args) => {
            if (method === 'Heard' && args[0] === 'clear') return new Promise(resolve => { cleared = resolve; });
            if (method !== 'FindError') return null;
            // .NET's source moved before the step's turn: its state crosses first.
            grid.state(JSON.stringify(state(2, [credit, rates], { rowSequenceVersion: 1 })));
            return '{"moved":true}';
        };
        await turns();
        press(root, 10, 5);
        key('Delete');
        key('F8');
        await turns();
        // Held behind the clear, as the Razor component's handler held it in its turn (ADR-0240's note of 2026-11-08):
        // nothing is asked of a source the clear is still writing.
        expect(dotnet.calls.filter(call => call.method === 'FindError')).toHaveLength(0);

        if (cleared === undefined) throw new Error('The clear crossed to .NET.');
        cleared(null);
        await turns();
        expect(dotnet.calls.filter(call => call.method === 'FindError')).toHaveLength(1);
        // Not "none found" in an order the grid no longer shows.
        expect(root.querySelector('.ex-announce')?.textContent)
            .toBe('The rows moved while the next error was looked for, so the step was set aside. Press F8 again.');
    });
});

describe('a Find step .NET\'s source answers (ADR-0055)', () => {
    it('ADR-0055: Ctrl+F is refused where .NET\'s source does not search, and a step is asked of .NET by number where it does', async () => {
        const refusing = new FakeDotNet();
        const refused = mount({ options: options({ rowHeight: 24, hears: ['refused'] }) }, refusing);
        await turns();
        press(refused.root, 10, 5);
        key('f', { ctrlKey: true });
        await turns();
        expect([refused.root.querySelector('.ex-popover-find'), refusing.calls.filter(call => call.method === 'Heard' && call.args[0] === 'refused').length]).toEqual([null, 1]);
        refused.grid.dispose();

        const dotnet = new FakeDotNet();
        dotnet.answer = method => (method === 'Find' ? '{"found":true,"row":1,"column":"Book"}' : null);
        const { root } = mount({
            options: options({ rowHeight: 24, hears: ['selectionChanged'] }), source: { generation: 1, rowKey: false, vouchesDistinctRows: false, finds: true },
        }, dotnet);
        await turns();
        press(root, 10, 5);
        key('f', { ctrlKey: true });
        const field = root.querySelector<HTMLInputElement>('.ex-popover-find input.ex-find-field');
        if (field === null) throw new Error('No find field.');
        field.value = 'Credit';
        field.dispatchEvent(new Event('input', { bubbles: true }));
        field.form?.requestSubmit();
        await turns();
        expect(dotnet.calls.filter(call => call.method === 'Find').map(call => call.args)).toEqual([
            [1, 1, { text: 'Credit', matchCase: false, wholeCell: false, backward: false, from: { row: 0, column: 0 }, columns: ['Book', 'Notional'], rowSequenceVersion: 0 }],
        ]);
        expect(focusHeard(dotnet)).toEqual({ row: 1, column: 0 });
    });
});

describe('the Context Menu\'s commands .NET answers (ADR-0421)', () => {
    it('ADR-0421: the menu asks .NET by number as it opens, stands with what .NET answered in its words, and runs a command there', async () => {
        const dotnet = new FakeDotNet();
        dotnet.answer = method => (method === 'ContextCommands' ? '[{"id":"exchart.chart","enabled":true,"label":"Chart"},{"id":"audit","enabled":false}]' : null);
        const { root } = mount({ options: options({ rowHeight: 24, contextCommands: true }) }, dotnet);
        await turns();
        press(root, 10, 5);
        key('F10', { shiftKey: true });
        await turns();
        expect(dotnet.calls.filter(call => call.method === 'ContextCommands').map(call => call.args)).toEqual([
            [1, 1, 1, 1, 'Book', [{ topRow: 0, leftColumn: 0, rowCount: 1, columnCount: 1 }], 0],
        ]);
        // A command the Consumer gave no words is shown as its id, as the built-in menu shows any it does not know.
        expect([...root.querySelectorAll('.ex-popover [role=menuitem]')].map(item => item.textContent)).toEqual(['Copy', 'Copy with headers', 'Chart', 'audit']);
        key('ArrowDown');
        key('ArrowDown');
        key('Enter');
        await turns();
        expect(dotnet.calls.filter(call => call.method === 'RunContextCommand').map(call => call.args)).toEqual([[1, 0]]);
        expect(root.querySelector('.ex-popover')).toBeNull();
    });

    it('ADR-0421: a menu .NET answers as moved, or a component gone answers nothing for, does not stand, and says nothing more', async () => {
        const dotnet = new FakeDotNet();
        const { root } = mount({ options: options({ rowHeight: 24, contextCommands: true }) }, dotnet);
        await turns();
        press(root, 10, 5);
        for (const answer of ['{"moved":true}', null]) {
            dotnet.answer = method => (method === 'ContextCommands' ? answer : null);
            key('F10', { shiftKey: true });
            await turns();
            expect(root.querySelector('.ex-popover')).toBeNull();
        }
        expect(dotnet.calls.filter(call => call.method === 'ContextCommands')).toHaveLength(2);
    });
});

describe('the grid\'s own words .NET sends (ADR-0440 section 4)', () => {
    it('ADR-0440: the table words the grid\'s commands, and a command the Consumer answered keeps its own words', async () => {
        const dotnet = new FakeDotNet();
        dotnet.answer = method => (method === 'ContextCommands' ? '[{"id":"audit","enabled":true,"label":"Audit"}]' : null);
        const { root } = mount({ options: options({ rowHeight: 24, contextCommands: true, commandLabels: { copy: 'Duplicate', audit: 'Not this' } }) }, dotnet);
        await turns();
        press(root, 10, 5);
        key('F10', { shiftKey: true });
        await turns();
        expect([...root.querySelectorAll('.ex-popover [role=menuitem]')].map(item => item.textContent)).toEqual(['Duplicate', 'Copy with headers', 'Audit']);
    });
});

describe('completion .NET answers (ADR-0051)', () => {
    it('ADR-0051: the editor\'s text and caret are asked of .NET as typed, and its answer is listed, Tab writing the chosen candidate', async () => {
        const dotnet = new FakeDotNet();
        dotnet.answer = (method, args) => (method === 'Complete' && args[0] === '=SU'
            ? '{"candidates":[{"label":"SUM","start":1,"length":2,"insert":"SUM("},{"label":"SUMIF","start":1,"length":2,"insert":"SUMIF("}],"hint":{"text":"SUM(number1)","emphasisStart":4,"emphasisLength":7}}'
            : null);
        const { root } = mount({ options: options({ rowHeight: 24, completesText: true, hears: ['edit'] }) }, dotnet);
        await turns();
        press(root, 10, 5);
        type('=SU');
        await turns();
        expect(dotnet.calls.filter(call => call.method === 'Complete').map(call => call.args).at(-1)).toEqual(['=SU', 3]);
        expect([...root.querySelectorAll('.ex-completion-item')].map(item => item.textContent)).toEqual(['SUM', 'SUMIF']);
        expect(root.querySelector('.ex-completion-hint')?.textContent).toBe('SUM(number1)');
        key('ArrowDown');
        key('Tab');
        await turns();
        expect(editorOf(root)?.value).toBe('=SUMIF(');
    });

    it('ADR-0051: a grid whose Consumer answers no completion asks .NET nothing', async () => {
        const dotnet = new FakeDotNet();
        const { root } = mount({ options: options({ rowHeight: 24, hears: ['edit'] }) }, dotnet);
        await turns();
        press(root, 10, 5);
        type('=SU');
        await turns();
        expect(dotnet.calls.filter(call => call.method === 'Complete')).toEqual([]);
    });
});

/** A function of ./js/formula.js, as .NET names it. */
const formulaScript = (name: string): WireScript => ({ module: './js/formula.js', export: name });

/** A Consumer's Reference text: R1C1 names. */
const r1c1 = (range: { readonly topRow: number; readonly leftColumn: number }): string => `R${String(range.topRow + 1)}C${String(range.leftColumn + 1)}`;

describe('the Consumer\'s own script for Formula entry (ADR-0431)', () => {
    const script = formulaScript;
    const pointing = {
        pointAt: script('pointAt'), referenceText: script('referenceText'), cycleReference: script('cycleReference'), referencesIn: script('referencesIn'),
    };
    const reference = r1c1;

    it('ADR-0431: an arrow typed after = points where the Consumer\'s pointAt says a Reference can go, writing its referenceText', async () => {
        const asked: unknown[][] = [];
        const { root } = mount({ options: options({ rowHeight: 24, scripts: pointing, hears: ['edit'] }) }, new FakeDotNet(), new FakeCollector(), {
            pointAt: (...args: unknown[]) => { asked.push(args); return args[0] === '='; },
            referenceText: reference,
            cycleReference: () => null,
            referencesIn: () => null,
        });
        await turns();
        press(root, 10, 5);
        type('=');
        key('ArrowDown');
        await turns();
        expect(asked).toContainEqual(['=', 1]);
        expect(editorOf(root)?.value).toBe('=R2C1');
    });

    it('ADR-0431: F4 writes what the Consumer\'s cycleReference answers, and its null leaves the text', async () => {
        let answer: unknown = { text: '=$A$1', selectionStart: 5, selectionEnd: 5 };
        const { root } = mount({ options: options({ rowHeight: 24, scripts: pointing, hears: ['edit'] }) }, new FakeDotNet(), new FakeCollector(), {
            pointAt: () => false, referenceText: reference, cycleReference: () => answer, referencesIn: () => null,
        });
        await turns();
        press(root, 10, 5);
        type('=A1');
        key('F4');
        await turns();
        expect(editorOf(root)?.value).toBe('=$A$1');
        answer = null;
        key('F4');
        await turns();
        expect(editorOf(root)?.value).toBe('=$A$1');
    });

    it('ADR-0480: an outline dragged by its edge is rewritten to what the Consumer\'s moveReference answers', async () => {
        const asked: unknown[][] = [];
        const { root } = mount({ options: options({ rowHeight: 24, scripts: { ...pointing, moveReference: script('moveReference') }, hears: ['edit'] }) },
            new FakeDotNet(), new FakeCollector(), {
                pointAt: () => false, referenceText: reference, cycleReference: () => null,
                referencesIn: (text: unknown) => (text === '=X' ? [{ start: 1, length: 1, range: { topRow: 0, leftColumn: 0, rowCount: 1, columnCount: 1 } }] : null),
                moveReference: (...args: unknown[]) => { asked.push(args); return 'Y'; },
            });
        await turns();
        press(root, 10, 5);
        type('=X');
        await turns();
        const grip = root.querySelector<HTMLElement>('.ex-reference-grip[data-ex-grip=bottom]');
        if (grip === null) throw new Error('The outline carries no grip.');
        const pressed = new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, buttons: 1 });
        Object.defineProperty(pressed, 'offsetX', { value: 2 });
        Object.defineProperty(pressed, 'offsetY', { value: 2 });
        grip.dispatchEvent(pressed);
        const released = new MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0, buttons: 0 });
        Object.defineProperty(released, 'offsetX', { value: 10 });
        Object.defineProperty(released, 'offsetY', { value: 24 + 12 });
        root.querySelector('.ex-viewport')?.dispatchEvent(released);
        expect(asked).toEqual([['X', { topRow: 1, leftColumn: 0, rowCount: 1, columnCount: 1 }]]);
        expect(editorOf(root)?.value).toBe('=Y');
    });

    it('ADR-0431: a function answering what its option does not take is refused naming it, never read as another answer', async () => {
        const { root } = mount({ options: options({ rowHeight: 24, scripts: pointing, hears: ['edit'] }) }, new FakeDotNet(), new FakeCollector(), {
            pointAt: () => 'yes', referenceText: reference, cycleReference: () => null, referencesIn: () => null,
        });
        await turns();
        press(root, 10, 5);
        type('=');
        expect(() => { key('ArrowDown'); }).toThrow(new ScriptFunctionError('The script function "pointAt" of "./js/formula.js" answered "yes" as pointAt, which takes true or false.'));
        expect(editorOf(root)?.value).toBe('=');
    });

    it('ADR-0431: the colours handed out for the keys referencesIn answers reach .NET as places in the palette', async () => {
        const dotnet = new FakeDotNet();
        const { root } = mount({ options: options({ rowHeight: 24, scripts: pointing, hears: ['edit', 'referenceKeyColoursChanged'] }) }, dotnet, new FakeCollector(), {
            pointAt: () => false, referenceText: reference, cycleReference: () => null,
            referencesIn: (text: unknown) => (text === '=X' ? [{ start: 1, length: 1, key: 'Positions[PV]' }] : null),
        });
        await turns();
        press(root, 10, 5);
        type('=X');
        await turns();
        expect(dotnet.heard('referenceKeyColoursChanged').at(-1)).toEqual([{ key: 'Positions[PV]', colour: 1 }]);
        key('Escape');
        await turns();
        expect(dotnet.heard('referenceKeyColoursChanged').at(-1)).toEqual([]);
    });

    it('ADR-0420 section 3 / ADR-0431: a module addressed by data: carries the script in a string, and is refused by name as it is loaded', async () => {
        expect(await loadScripts(JSON.stringify([{ module: 'data:text/javascript,export const f = () => true', export: 'f' }])))
            .toContain('is addressed by "data:"');
    });

    it('ADR-0431: a module named by no address a page can import from is refused by name as it is loaded', async () => {
        expect(await loadScripts(JSON.stringify([{ module: 'http://[bad', export: 'f' }])))
            .toBe('The module "http://[bad" is no address a page can import a module from.');
    });

    it('ADR-0431: cycleReference and referencesIn answering nothing, or a shape their option does not take, are refused naming them', async () => {
        // What each function answers next; a function that returns nothing answers undefined.
        const answers: { cycled: unknown; found: unknown } = { cycled: undefined, found: null };
        const { root } = mount({ options: options({ rowHeight: 24, scripts: pointing, hears: ['edit'] }) }, new FakeDotNet(), new FakeCollector(), {
            pointAt: () => false, referenceText: reference, cycleReference: () => answers.cycled, referencesIn: () => answers.found,
        });
        await turns();
        press(root, 10, 5);
        type('=A1');
        await turns();
        expect(() => { key('F4'); }).toThrow(new ScriptFunctionError('The script function "cycleReference" of "./js/formula.js" answered undefined as cycleReference, '
            + 'which takes a rewrite { text, selectionStart, selectionEnd }, or null for none.'));
        answers.cycled = '=$A$1';
        expect(() => { key('F4'); }).toThrow('answered "=$A$1" as cycleReference');
        expect(editorOf(root)?.value).toBe('=A1');
        answers.found = [{ start: 1, length: 2, range: 'A1' }];
        expect(() => { type('+'); }).toThrow('answered object as referencesIn, which takes a list of References');
    });
});

describe('completion asked of .NET at machine speed (ADR-0051)', () => {
    it('ADR-0051: while a question is on its way only the latest crosses after it, and the one replaced answers nothing', async () => {
        let first: (() => void) | undefined;
        const asked: unknown[] = [];
        const completeEditorText = latestOnly((text, caret) => {
            asked.push([text, caret]);
            return asked.length === 1 ? new Promise(resolve => { first = () => { resolve(undefined); }; }) : Promise.resolve(undefined);
        });
        const answers = [completeEditorText('=', 1), completeEditorText('=S', 2), completeEditorText('=SU', 3)];
        expect(asked).toEqual([['=', 1]]);
        if (first === undefined) throw new Error('The first question crossed.');
        first();
        await Promise.all(answers);
        expect(asked).toEqual([['=', 1], ['=SU', 3]]);
    });
});

describe('Template columns (ADR-0020, ADR-0410 section 6)', () => {
    it('ADR-0410 section 6: each cell of a column .NET declares a Template asks .NET to draw it, naming the row by its id', async () => {
        const dotnet = new FakeDotNet();
        mount({ options: options({ columns: [{ ...book, editable: false, template: true }, notional] }) }, dotnet);
        await turns();
        const mounted = dotnet.calls.filter(call => call.method === 'MountSlot' && call.args[2] === 'templateCell')
            .map(call => Reflect.get(JSON.parse(String(call.args[3])) as object, 'row') as unknown);
        expect(mounted).toEqual([1, 2]);
    });
});

/** A function of ./js/grid.js, as .NET names it. */
const gridScript = (name: string): WireScript => ({ module: './js/grid.js', export: name });

describe('what .NET answers of each row, and asks of the user\'s gestures (ADR-0440)', () => {
    const toned: WireColumn = { ...notional, tone: true };
    const mark: WireColumn = { ...book, name: 'Mark', header: '', type: 'text', editable: false, queryable: false, width: { px: 40, minPx: 40, maxPx: 40 }, mark: true };

    it('ADR-0440: a row\'s kind, tones, appearance and change times come with it, and a change time is read on the browser\'s clock', () => {
        const columns = new ColumnSet();
        columns.take([book, toned], 1);
        const rows = new RowSet(new FakeCollector().make, () => { throw new Error('Nothing is collected here.'); });
        const total: WireRow = { ...rates, r: 'total', o: [null, 'negative'], a: [null, { bold: true }], h: [null, 1000] };
        const [first] = rows.read([total], 1, columns, 500);
        expect([first?.kind, first?.appearances, first?.changedAt]).toEqual(['total', [null, { bold: true }], [null, 1500]]);
        expect(columns.columns[1]?.tone?.(1500)).toBe('negative');
        // Sent again unchanged it is the row it was; a cell painted another way makes it another (ADR-0003).
        expect(rows.read([total], 2, columns, 500)[0]).toBe(first);
        expect(rows.read([{ ...total, a: [null, { italic: true }] }], 3, columns, 500)[0]).not.toBe(first);
        expect(() => rows.read([{ ...total, r: 'subtotal' }], 4, columns)).toThrow(/the kind 'subtotal'/);
    });

    it('ADR-0043 / ADR-0440: marks kept in .NET paint from the row and count from the state, and a press on a box crosses as a write naming the row', async () => {
        const dotnet = new FakeDotNet();
        const { root } = mount({
            options: options({ columns: [mark, book, notional], rowHeight: 24, marks: true }),
            state: state(1, [{ ...rates, c: [null, 'Rates', 1500], t: [null, null, '1,500.00'], m: true }, { ...credit, c: [null, 'Credit', 2500], t: [null, null, '2,500.00'], m: false }],
                { markCounts: { markedInResult: 1, rowsInResult: 2, markedOutsideResult: 0 } }),
        }, dotnet);
        await turns();
        const boxes = [...root.querySelectorAll('.ex-row .ex-mark')];
        expect(boxes.map(box => box.getAttribute('aria-checked'))).toEqual(['true', 'false']);
        expect(root.querySelector('.ex-mark-count')?.textContent).toMatch(/1/);
        const box = boxes[1];
        if (box === undefined) throw new Error('The second row has a box.');
        for (const name of ['mousedown', 'mouseup', 'click']) box.dispatchEvent(new MouseEvent(name, { bubbles: true, cancelable: true, button: 0, buttons: name === 'mousedown' ? 1 : 0 }));
        await turns();
        expect(dotnet.heard('mark')).toEqual([{ kind: 'oneRow', row: 2, marked: true }]);
    });

    it('ADR-0130 / ADR-0440: the component\'s OnSummarize is asked by number, its exact figure crossing as digits each way', async () => {
        const dotnet = new FakeDotNet();
        dotnet.answer = method => (method === 'Summarize'
            ? '{"kind":"answered","figures":{"average":{"kind":"number","number":2000},"count":{"kind":"number","number":2},"sum":{"kind":"number","number":4000,"exact":{"mantissa":"400000","scale":2}}},"texts":{"average":"2,000.00","count":"2","sum":"4,000.00"}}'
            : null);
        const { root } = mount({ options: options({ rowHeight: 24, summarizes: true, hears: ['selectionSummaryChanged'] }) }, dotnet);
        await turns();
        press(root, 130, 5);
        key('ArrowDown', { shiftKey: true });
        await turns();
        const asked = dotnet.calls.filter(call => call.method === 'Summarize').map(call => call.args);
        expect(asked).toHaveLength(1);
        expect(asked[0]?.slice(0, 2)).toEqual([1, null]);
        expect([...root.querySelectorAll('.ex-summary-figure')].map(figure => figure.textContent)).toContain('Sum: 4,000.00');
        const heard = dotnet.heard('selectionSummaryChanged').at(-1);
        expect(Reflect.get(Reflect.get(Reflect.get(Reflect.get(heard as object, 'result') as object, 'figures') as object, 'sum') as object, 'exact'))
            .toEqual({ mantissa: '400000', scale: 2 });
    });

    it('ADR-0050 item 9 / ADR-0440: a copy .NET answers is asked by number, and what it answers is written', async () => {
        const dotnet = new FakeDotNet();
        dotnet.answer = method => (method === 'Copy' ? '{"kind":"write","text":"Rates (desk)","html":"<table><tr><td>Rates (desk)</td></tr></table>"}' : null);
        const { root } = mount({ options: options({ rowHeight: 24, copies: true }) }, dotnet);
        await turns();
        press(root, 10, 5);
        const copy = new Event('copy', { bubbles: true, cancelable: true });
        Object.defineProperty(copy, 'clipboardData', { value: { setData: () => { throw new Error('A copy .NET answers later is not written on the event.'); } } });
        document.activeElement?.dispatchEvent(copy);
        await turns();
        expect(dotnet.calls.filter(call => call.method === 'Copy').map(call => call.args[0])).toEqual([1]);
        expect(await navigator.clipboard.readText()).toBe('Rates (desk)');
    });

    it('ADR-0050 item 9 / ADR-0440: the marks of a pasted table of the family\'s own cross beside its fields, none where a field carried none', async () => {
        const dotnet = new FakeDotNet();
        const { root } = mount({ options: options({ rowHeight: 24, hears: ['paste'] }) }, dotnet);
        await turns();
        press(root, 10, 5);
        key('ArrowDown', { shiftKey: true });
        await turns();
        for (const carried of [' data-ex-mark="refused:TODAY"', '']) {
            const html = `<table data-ex-grid="invariant"><tr><td${carried}>#VALUE!</td></tr><tr><td>Rates</td></tr></table>`;
            const paste = new Event('paste', { bubbles: true, cancelable: true });
            Object.defineProperty(paste, 'clipboardData', { value: { getData: (flavour: string) => (flavour === 'text/html' ? html : '#VALUE!\nRates') } });
            document.activeElement?.dispatchEvent(paste);
            await turns();
        }
        const crossed = dotnet.heard('paste').map(payload => JSON.parse(JSON.stringify(payload)) as { readonly values: unknown; readonly marks?: unknown });
        expect(crossed.map(({ values, marks }) => [values, marks])).toEqual([
            [[['#VALUE!'], ['Rates']], [['refused:TODAY'], [null]]],
            [[['#VALUE!'], ['Rates']], undefined],
        ]);
    });

    it('ADR-0440: a declared key crosses as a write with the selection it was pressed on', async () => {
        const dotnet = new FakeDotNet();
        const { root } = mount({ options: options({ rowHeight: 24, declaredKeys: ['F9'], hears: ['declaredKey'] }) }, dotnet);
        await turns();
        press(root, 10, 29);
        key('F9');
        await turns();
        expect(dotnet.heard('declaredKey')).toEqual([{
            key: 'F9', editOpen: false, rowSequenceVersion: 0,
            selection: expect.objectContaining({ focus: { row: 1, column: 0 } }) as unknown,
        }]);
    });

    it('ADR-0440: the Consumer\'s rowHeadings and findMatch are its own script, findMatch reading a row by its columns\' names', async () => {
        const matched: unknown[][] = [];
        const { root } = mount({
            options: options({ rowHeight: 24, rowHeadingWidth: 40, scripts: { rowHeadings: gridScript('rowHeadings'), findMatch: gridScript('findMatch') } }),
            source: { generation: 1, rowKey: false, vouchesDistinctRows: false, finds: true },
        },
            new FakeDotNet(), new FakeCollector(), {
                rowHeadings: (row: unknown) => `#${String(row)}`,
                findMatch: (...args: unknown[]) => { matched.push(args); return false; },
            });
        await turns();
        expect([...root.querySelectorAll('.ex-row-heading')].map(heading => heading.textContent)).toEqual(['#0', '#1']);
        press(root, 10, 5);
        key('f', { ctrlKey: true });
        await turns();
        type('Rates');
        await turns();
        expect(matched[0]?.slice(0, 2)).toEqual([{ Book: 'Rates', Notional: 1500 }, 'Book']);
    });
});

const selected = (json: unknown): unknown => Reflect.get(json as object, 'selection');

describe('what the Consumer calls on the grid (ADR-0441)', () => {
    it('ADR-0441 section 1: a view read is kept under its number, handed back by it with the rows, and let go once .NET has', async () => {
        const dotnet = new FakeDotNet();
        const { root, grid } = mount({ options: options({ rowHeight: 24, hears: ['selectionChanged'] }) }, dotnet);
        await turns();
        press(root, 10, 24 + 5);
        await turns();
        const read = grid.readView([]) as { readonly number: number; readonly rowSequenceVersion: number };
        expect([read.number, Reflect.get(selected(read) as object, 'focus')]).toEqual([1, { row: 1, column: 0 }]);

        // Other rows, then the first set again with its view, the view crossing ahead of the state.
        grid.state(JSON.stringify(state(2, [credit, rates], { rowSequenceVersion: 1 })));
        await turns();
        expect(lastRanges(dotnet)).toEqual([]);
        grid.showView(JSON.stringify({ number: read.number, rowSequenceVersion: 2, place: null }));
        grid.state(JSON.stringify(state(3, [rates, credit], { rowSequenceVersion: 2 })));
        await turns();
        expect(Reflect.get(dotnet.heard('selectionChanged').at(-1) as object, 'focus')).toEqual({ row: 1, column: 0 });

        // .NET let it go with the next read: handed back now, it is a defect of the bridge's caller, named.
        grid.readView([read.number]);
        expect(() => { grid.showView(JSON.stringify({ number: read.number, rowSequenceVersion: 3, place: null })); }).toThrow(/let go/u);
    });

    it('ADR-0441 section 1: rows never shown come in with the place .NET hands, and a read view takes a place in its Selection\'s', async () => {
        const dotnet = new FakeDotNet();
        const { grid } = mount({ options: options({ rowHeight: 24, hears: ['selectionChanged'] }) }, dotnet);
        await turns();
        const place = { range: { topRow: 1, leftColumn: 1, rowCount: 1, columnCount: 1 }, focus: { row: 1, column: 1 } };
        grid.showView(JSON.stringify({ number: null, rowSequenceVersion: 1, place }));
        grid.state(JSON.stringify(state(2, [credit, rates], { rowSequenceVersion: 1 })));
        await turns();
        expect(lastRanges(dotnet)).toEqual([place.range]);

        const read = grid.readView([]) as { readonly number: number };
        grid.showView(JSON.stringify({ number: read.number, rowSequenceVersion: 2, place: { range: { topRow: 0, leftColumn: 0, rowCount: 2, columnCount: 1 }, focus: { row: 0, column: 0 } } }));
        grid.state(JSON.stringify(state(3, [rates, credit], { rowSequenceVersion: 2 })));
        await turns();
        expect(lastRanges(dotnet)).toEqual([{ topRow: 0, leftColumn: 0, rowCount: 2, columnCount: 1 }]);
    });

    it('ADR-0050 item 4 (2026-11-12): a list of ranges .NET hands is placed as handed, judged against the state .NET sent before it asked', async () => {
        const dotnet = new FakeDotNet();
        const { grid } = mount({ options: options({ rowHeight: 24, hears: ['selectionChanged'] }) }, dotnet);
        await turns();
        // The state crosses just ahead of the request, as .NET sends them, and has not been taken in a pass yet.
        grid.state(JSON.stringify(state(2, [credit, rates], { rowSequenceVersion: 1 })));
        const handed = [{ topRow: 1, leftColumn: 0, rowCount: 1, columnCount: 2 }, { topRow: 0, leftColumn: 1, rowCount: 2, columnCount: 1 }];
        expect(grid.placeSelection(handed, { row: 1, column: 1 }, 1)).toBe(true);
        await turns();
        // Neither sorted nor joined, and the range handed last of the two that hold the Focus holds it.
        expect(lastRanges(dotnet)).toEqual(handed);
        const heard = dotnet.heard('selectionChanged').at(-1) as object;
        expect([Reflect.get(heard, 'focus'), Reflect.get(heard, 'focusRangeIndex')]).toEqual([{ row: 1, column: 1 }, 1]);
        // One range alone is still the one-range request.
        expect(grid.placeSelection({ topRow: 0, leftColumn: 0, rowCount: 1, columnCount: 1 }, { row: 0, column: 0 }, 1)).toBe(true);
        await turns();
        expect(lastRanges(dotnet)).toEqual([{ topRow: 0, leftColumn: 0, rowCount: 1, columnCount: 1 }]);
    });

    it('ADR-0441 section 2: the open edit\'s text is read as typed, and none is null', async () => {
        const { root, grid } = mount({ options: options({ rowHeight: 24, hears: ['edit'] }) });
        await turns();
        expect(grid.readEditText()).toBeNull();
        press(root, 10, 5);
        type('Del');
        expect(grid.readEditText()).toBe('Del');
    });

    it('ADR-0441 section 3: .NET\'s work runs in its turn, the keys after it wait, and work placed from inside it runs at once', async () => {
        const dotnet = new FakeDotNet();
        const ends: (() => void)[] = [];
        const nested: Promise<boolean>[] = [];
        const mounted: { grid?: BlazorGrid } = {};
        dotnet.answer = (method, args) => {
            if (method !== 'RunWork') return null;
            // Work 1 places work 2 from inside it, and waits for .NET's own end.
            if (args[0] === 1) {
                if (mounted.grid === undefined) throw new Error('The work ran before the grid was mounted.');
                nested.push(mounted.grid.inOrder(2, 1));
            }
            return args[0] === 1 ? new Promise(resolve => { ends.push(() => { resolve('landed'); }); }) : 'landed';
        };
        const { root, grid } = mount({ options: options({ rowHeight: 24, hears: ['selectionChanged'] }) }, dotnet);
        mounted.grid = grid;
        await turns();
        press(root, 10, 5);
        const placed = grid.inOrder(1, null);
        key('ArrowDown');
        await turns();
        expect(dotnet.calls.filter(call => call.method === 'RunWork').map(call => call.args)).toEqual([[1], [2]]);
        await expect(nested[0]).resolves.toBe(true);
        // The arrow waits behind the work.
        expect(Reflect.get(dotnet.heard('selectionChanged').at(-1) as object, 'focus')).toEqual({ row: 0, column: 0 });

        ends[0]?.();
        await expect(placed).resolves.toBe(true);
        await turns();
        expect(Reflect.get(dotnet.heard('selectionChanged').at(-1) as object, 'focus')).toEqual({ row: 1, column: 0 });
        // The Selection after the inputs is read in a turn of its own.
        expect(Reflect.get(await grid.selectionAfterInputs(null) as object, 'focus')).toEqual({ row: 1, column: 0 });
        // A turn holding the inputs after it reads the Selection at once.
        expect(Reflect.get(grid.readSelection() as object, 'focus')).toEqual({ row: 1, column: 0 });
    });

    it('ADR-0441 section 3: an Escape against .NET\'s cancellable work cancels it there, and its cancel is the Escape\'s', async () => {
        const dotnet = new FakeDotNet();
        let end: ((ended: string) => void) | undefined;
        dotnet.answer = method => (method === 'RunWork' ? new Promise(resolve => { end = resolve; }) : null);
        const { root, grid } = mount({ options: options({ rowHeight: 24 }) }, dotnet);
        await turns();
        press(root, 10, 5);
        const placed = grid.cancellableInOrder(1, null);
        await turns();
        key('Escape');
        expect(dotnet.calls.filter(call => call.method === 'CancelWork').map(call => call.args)).toEqual([[1]]);
        end?.('cancelled');
        await expect(placed).resolves.toBe(false);
        await turns();
        // Cancelled by this Escape: nothing is said too late.
        expect(dotnet.calls.filter(call => call.method === 'WorkCancelledTooLate')).toEqual([]);
    });

    it('ADR-0441 section 3: work .NET failed ends its turn failed, and an Escape against it finds nothing to cancel', async () => {
        const dotnet = new FakeDotNet();
        let end: ((ended: string) => void) | undefined;
        dotnet.answer = method => (method === 'RunWork' ? new Promise(resolve => { end = resolve; }) : null);
        const { root, grid } = mount({ options: options({ rowHeight: 24 }) }, dotnet);
        await turns();
        press(root, 10, 5);
        const placed = grid.cancellableInOrder(1, null);
        await turns();
        key('Escape');
        end?.('failed');
        await expect(placed).rejects.toThrow(/failed/u);
        await turns();
        expect(dotnet.calls.filter(call => call.method === 'WorkCancelledTooLate').map(call => call.args)).toEqual([[1, false]]);
    });
});

// The contents .NET draws for the popover's slot, in a holder beside the root as Blazor renders them.
const drawn = (dotnet: FakeDotNet, html: string): { readonly id: number; readonly version: number; readonly contents: HTMLElement } => {
    const mounted = dotnet.calls.find(call => call.method === 'MountSlot' && call.args[2] === 'consumerPopover');
    if (mounted === undefined) throw new Error('No popover slot was mounted.');
    const [id, version] = mounted.args;
    if (typeof id !== 'number' || typeof version !== 'number') throw new Error(`A slot mounted as ${JSON.stringify(mounted.args)}.`);
    const holder = document.createElement('div');
    const contents = document.createElement('div');
    contents.setAttribute('data-ex-version', String(version));
    contents.innerHTML = html;
    holder.append(contents);
    document.body.append(holder);
    return { id, version, contents };
};
const told = (dotnet: FakeDotNet, method: string): readonly (readonly unknown[])[] => dotnet.calls.filter(call => call.method === method).map(call => call.args);
const click = (target: Element): void => { target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); };

describe('the Consumer\'s popover and its controls (ADR-0441 section 4)', () => {
    it('ADR-0441 section 4: the contents are a Razor slot moved into the core\'s frame, whose first control takes the keyboard once they stand, and .NET hears the popover close', async () => {
        const dotnet = new FakeDotNet();
        const { root, grid } = mount({ options: options({ rowHeight: 24 }) }, dotnet);
        await turns();
        expect(grid.openPopover(1, 'Choose a book')).toBe(true);
        const frame = root.querySelector('.ex-popover-consumer');
        expect(frame?.getAttribute('aria-label')).toBe('Choose a book');
        const { id, version, contents } = drawn(dotnet, '<button>OK</button><button>Cancel</button>');
        expect(JSON.parse(String(dotnet.calls.find(call => call.method === 'MountSlot' && call.args[0] === id)?.args[3]))).toEqual({ opening: 1 });
        grid.slotRendered(id, version, contents);
        expect(frame?.contains(contents)).toBe(true);
        expect(document.activeElement?.textContent).toBe('OK');

        grid.closePopoverOf(1);
        expect(root.querySelector('.ex-popover-consumer')).toBeNull();
        await turns();
        expect([told(dotnet, 'PopoverClosed'), told(dotnet, 'UnmountSlot')]).toEqual([[[1]], [[id]]]);
    });

    it('ADR-0441 section 4: a click on a control that claims it is told ahead of Blazor, and the keys after it wait for the work its handler hands .NET', async () => {
        const dotnet = new FakeDotNet();
        let ended: ((ended: string) => void) | undefined;
        dotnet.answer = method => (method === 'RunClaim' ? new Promise(resolve => { ended = resolve; }) : null);
        const { root, grid } = mount({ options: options({ rowHeight: 24 }) }, dotnet);
        await turns();
        grid.openPopover(1, 'Choose a book');
        const { id, version, contents } = drawn(dotnet, '<button data-ex-claims="click">OK</button>');
        grid.slotRendered(id, version, contents);
        // The inputs made while the contents were owed are let go.
        await turns();
        const ok = contents.querySelector('button');
        if (ok === null) throw new Error('The contents hold no OK.');

        click(ok);
        expect([told(dotnet, 'ClaimTold'), told(dotnet, 'RunClaim')]).toEqual([[['click', -1]], [[-1]]]);
        // An Escape typed straight after waits behind the OK's work, and then closes the popover.
        key('Escape');
        expect(root.querySelector('.ex-popover-consumer')).not.toBeNull();
        ended?.('landed');
        await turns();
        expect(root.querySelector('.ex-popover-consumer')).toBeNull();
        // Its dispatch over, the click is said passed, which voids it in .NET only where no handler took it.
        expect(told(dotnet, 'ClaimPassed')).toEqual([[-1]]);
    });

    it('ADR-0441 section 4: a claimed event is said passed once its dispatch is over, stopped on its way to Blazor or not', async () => {
        const dotnet = new FakeDotNet();
        dotnet.answer = method => (method === 'RunClaim' ? Promise.resolve('void') : null);
        const { grid } = mount({ options: options({ rowHeight: 24 }) }, dotnet);
        await turns();
        grid.openPopover(1, 'Choose a book');
        const { id, version, contents } = drawn(dotnet, '<button data-ex-claims="click">OK</button><button>Cancel</button>');
        grid.slotRendered(id, version, contents);
        const [ok, cancel] = contents.querySelectorAll('button');
        if (ok === undefined || cancel === undefined) throw new Error('The contents hold no OK or Cancel.');
        ok.addEventListener('click', event => { event.stopPropagation(); });

        click(ok);
        // A control that claims nothing is not told.
        click(cancel);
        // Said after the dispatch, never during it: a handler that heard it has handed its work by then.
        expect(told(dotnet, 'ClaimPassed')).toEqual([]);
        await turns();
        expect([told(dotnet, 'ClaimTold'), told(dotnet, 'ClaimPassed')]).toEqual([[['click', -1]], [[-1]]]);
    });

    it('ADR-0441 section 4: a claimed focus is heard in the window once, and work that failed in .NET ends its turn there, the keys after it going on', async () => {
        const dotnet = new FakeDotNet();
        dotnet.answer = method => (method === 'RunClaim' ? Promise.resolve('failed') : null);
        const { root, grid } = mount({ options: options({ rowHeight: 24 }) }, dotnet);
        await turns();
        grid.openPopover(1, 'Choose a book');
        const { id, version, contents } = drawn(dotnet, '<button>OK</button><input data-ex-claims="focus">');
        grid.slotRendered(id, version, contents);
        await turns();
        const field = contents.querySelector('input');
        if (field === null) throw new Error('The contents hold no field.');

        field.focus();
        expect(told(dotnet, 'ClaimTold')).toEqual([['focus', -1]]);
        await turns();
        // The failure is .NET's to throw, from the handler's call: here the turn ends, and the Escape after it closes.
        key('Escape');
        await turns();
        expect(root.querySelector('.ex-popover-consumer')).toBeNull();
    });
});

describe('a column .NET asks the row of (ADR-0520 section 6)', () => {
    const byRow: WireColumn = { ...book, editableByRow: true };

    it('ED-42: a cell of a row that carries its column among those that take no write opens no editor, the next row\'s does, and neither key asks .NET anything', async () => {
        const dotnet = new FakeDotNet();
        const { root } = mount({
            options: options({ columns: [byRow, notional], rowHeight: 24, hears: ['edit'] }), state: state(1, [{ ...rates, n: [0] }, credit]),
        }, dotnet);
        await turns();
        press(root, 10, 5);
        type('D');
        expect(editorOf(root)).toBeNull();

        press(root, 10, 29);
        type('D');
        expect([editorOf(root)?.value, editorOf(root)?.getAttribute('data-ex-cell')]).toEqual(['D', '1 0']);

        // The answers crossed with the rows, so each key was judged in the browser.
        await turns();
        expect(dotnet.calls).toEqual([]);
    });

    it('ED-42: the answer crosses with a row\'s values, a row named by its id keeps it, and a column outside those declared is refused', () => {
        const columns = new ColumnSet();
        columns.take([byRow, notional], 1);
        const rows = new RowSet(new FakeCollector().make, () => { throw new Error('Nothing is collected here.'); });
        const [first, second] = rows.readState([{ ...rates, n: [0] }, credit], 1, columns);
        expect([first?.notEditable, second?.notEditable]).toEqual([[0], undefined]);
        // Another Cell State makes another row instance (ADR-0003), which still holds what crossed with the values.
        const [named] = rows.readState([{ i: 1, s: ['stale', 'normal'] }], 2, columns);
        expect([named === first, named?.notEditable]).toEqual([false, [0]]);
        expect(() => rows.readState([{ i: 3, c: ['FX', 1], t: [null, '1.00'], n: [2] }], 3, columns)).toThrow(/named a column outside the 2 it declared/u);
    });
});
