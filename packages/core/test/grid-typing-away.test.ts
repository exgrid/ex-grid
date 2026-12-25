// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): typing on a Focus whose row is not in hand (ADR-0204's section of 2026-12-25). A wheel takes
// the Focus's row out of the Window of a source that holds the rows around the ones in view, a Sheet's or a server's, and a
// key may reach a row that is still being read. What is typed there used to be lost with nothing said. It brings the cell back
// into view, as Excel does, waits in its place in the Input Order until the row is there, and opens the edit holding it.
import { afterEach, describe, expect, it } from 'vitest';
import type { EditDiscardReason, GridEditIntent } from '../src/cells/edit-intent';
import { japaneseGridWords } from '../src/chrome/japanese-grid-words';
import { typingNotTakenId } from '../src/chrome/refusal-words';
import type { GridColumn } from '../src/dom/grid-column';
import type { GridOptions } from '../src/dom/grid-view';
import { defined } from '../src/must';
import type { CellPosition } from '../src/selection/cell';
import { selectionRange } from '../src/selection/range';
import type { GridSelection } from '../src/selection/selection';
import type { GridPage, GridQuery } from '../src/source/fetching-source';
import { GridSource, type GridSourceState } from '../src/source/grid-source';
import type { RowRange } from '../src/viewport/row-range';
import { mount, painted, q, scrollTo, trades, unmountAll, type Told, type Trade } from './grid-harness';

afterEach(unmountAll);

const columns: readonly GridColumn<Trade>[] = [
    { name: 'Book', type: 'text', value: trade => trade.book, width: 120, editable: true },
    { name: 'Notional', type: 'number', value: trade => trade.notional, width: 100, editable: true },
    { name: 'Desk', type: 'text', value: trade => trade.book, width: 100 },
];
// The columns' left edges, a little in.
const [book, notional, desk] = [10, 130, 230];
const rowPx = 24;

/** Holds a screen above the rows asked for and a screen below, as a Sheet's source does, and answers in the microtask after
 * the question. */
class ScreensSource implements GridSource<Trade> {
    readonly #rows = trades(5_000);
    readonly #listeners = new Set<() => void>();
    #window: readonly Trade[] = [];
    #start = 0;
    #version = 0;

    /** The rows stand in another order from here on: positions name other rows. */
    reorder(): void {
        this.#version += 1;
        this.#publish();
    }

    #publish(): void {
        for (const listener of this.#listeners) listener();
    }

    subscribe(listener: () => void): () => void {
        this.#listeners.add(listener);
        return () => { this.#listeners.delete(listener); };
    }

    snapshot(): GridSourceState<Trade> {
        return { window: this.#window, windowStart: this.#start, totalCount: this.#rows.length, loading: false, rowSequenceVersion: this.#version, sorts: [], filter: undefined };
    }

    setColumns(): void { /* nothing is queried */ }
    setSorts(): void { throw new Error('The rows are places, and not sorted.'); }
    setFilter(): void { throw new Error('The rows are places, and not filtered.'); }

    async needRange(range: RowRange): Promise<void> {
        this.#start = Math.max(0, range.start - range.count);
        this.#window = this.#rows.slice(this.#start, range.start + (2 * range.count));
        await Promise.resolve();
        this.#publish();
    }

    rows(range: RowRange): Promise<readonly Trade[]> { return Promise.resolve(this.#rows.slice(range.start, range.start + range.count)); }
    distinctValues(): Promise<never> { return Promise.reject(new Error('The rows have no value lists.')); }
}

/** A server that answers a page when the test lets it, or refuses it. */
class Server {
    readonly #rows: readonly Trade[] = trades(5_000);
    #waiting: (() => void)[] = [];
    /** Whether a page asked for waits for `answer()`. */
    slow = false;
    failing = false;
    asked = 0;
    /** The order the next page says it is in. */
    order = 'by book';

    readonly page = async ({ range }: GridQuery): Promise<GridPage<Trade>> => {
        this.asked += 1;
        if (this.slow) await new Promise<void>(resolve => { this.#waiting.push(resolve); });
        if (this.failing) throw new Error('The server cannot be reached.');
        return { rows: this.#rows.slice(range.start, range.start + range.count), start: range.start, totalCount: this.#rows.length, orderToken: this.order };
    };

    /** Answers every page asked for so far. */
    answer(): void {
        const due = this.#waiting;
        this.#waiting = [];
        for (const resolve of due) resolve();
    }
}

const fetched = (server: Server): GridSource<Trade> => GridSource.fetch(server.page, {
    rowKey: (trade: Trade) => trade.book, onFetchFailed: () => { /* the tests read what the grid says */ },
});

interface Heard {
    readonly root: HTMLElement;
    readonly told: Told;
    readonly edits: GridEditIntent<Trade>[];
    readonly discards: EditDiscardReason[];
    readonly notOpened: CellPosition[];
    readonly focus: () => CellPosition | undefined;
}

async function grid(source: GridSource<Trade>, options: Partial<GridOptions<Trade>> = {}): Promise<Heard> {
    const edits: GridEditIntent<Trade>[] = [];
    const discards: EditDiscardReason[] = [];
    const notOpened: CellPosition[] = [];
    let selection: GridSelection | undefined;
    const { root, told } = mount<Trade>({
        columns, source, rowHeight: rowPx, viewportHeight: 270, headerHeight: 30, viewportWidth: 400,
        onEdit: intent => { edits.push(intent); },
        onEditDiscarded: reason => { discards.push(reason); },
        onEditNotOpened: cell => { notOpened.push(cell); },
        onSelectionChanged: next => { selection = next; },
        ...options,
    });
    await settled(told);
    return { root, told, edits, discards, notOpened, focus: () => selection?.focus };
}

/** Lets the grid ask for the rows it scrolled to, what is asked be answered and the grid paint what it brought. */
async function settled(told: Told): Promise<void> {
    for (let turn = 0; turn < 6; turn++) {
        told.frame();
        told.clock.advance(1_000);
        await new Promise(resolve => { setTimeout(resolve, 0); });
        await painted();
    }
}

function press(root: HTMLElement, x: number, row: number): void {
    for (const name of ['mousedown', 'mouseup']) {
        const event = new MouseEvent(name, { bubbles: true, cancelable: true, button: 0, buttons: name === 'mouseup' ? 0 : 1 });
        Object.defineProperty(event, 'offsetX', { value: x });
        Object.defineProperty(event, 'offsetY', { value: (row * rowPx) + 5 });
        q(root, '.ex-viewport').dispatchEvent(event);
        if (name === 'mousedown' && !event.defaultPrevented) q(root, '.ex-scroller').focus();
    }
}

function key(name: string, init: KeyboardEventInit = {}): KeyboardEvent {
    const target = document.activeElement;
    if (target === null) throw new Error('Nothing holds the keyboard.');
    const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
}

const editor = (root: HTMLElement): HTMLInputElement | null => root.querySelector('input.ex-editor');
/** What the editor holds, and the cell it stands on. */
const edited = (root: HTMLElement): readonly unknown[] | undefined => {
    const field = editor(root);
    return field === null ? undefined : [field.value, field.getAttribute('data-ex-cell')];
};
const keyField = (root: HTMLElement): HTMLInputElement => q(root, '.ex-key-field') as HTMLInputElement;
const topPx = (root: HTMLElement): number => q(root, '.ex-scroller').scrollTop;
const said = (root: HTMLElement): string | null => q(root, '.ex-announce').textContent;

/** The Focus on row 2, then the rows wheeled `rows` away, and at rest there. */
async function wheeledAway(made: Heard, x = notional, rows = 1_000): Promise<Heard> {
    press(made.root, x, 2);
    await settled(made.told);
    await scrollTo(made.root, rows * rowPx);
    await settled(made.told);
    expect(topPx(made.root)).toBe(rows * rowPx);
    return made;
}

describe('typing on a Focus the wheel left behind', () => {
    it('ADR-0204 / KB-45d: a character brings the cell back into view and opens the edit holding it', async () => {
        const { root, told } = await wheeledAway(await grid(new ScreensSource()));
        const event = key('7');
        expect(event.defaultPrevented).toBe(true);
        await settled(told);
        expect(edited(root)).toEqual(['7', '2 1']);
        expect(topPx(root)).toBe(2 * rowPx);
        expect(document.activeElement).toBe(editor(root));
    });

    it('ADR-0204, ADR-0240 / KB-45d: everything typed after it waits its turn, and lands in that cell in its order', async () => {
        const { root, told, edits, focus } = await wheeledAway(await grid(new ScreensSource()));
        for (const typed of ['7', '7', '5', 'Enter']) key(typed);
        await settled(told);
        expect(edits.map(edit => [edit.row.book, edit.value])).toEqual([['Book-2', '775']]);
        expect(editor(root)).toBeNull();
        expect(focus()).toEqual({ row: 3, column: 1 });
    });

    it('ADR-0204, ADR-0010, ADR-0035 / KB-45d: F2 opens it on the cell\'s text, Backspace on none and Space on a space', async () => {
        for (const [typed, holds] of [['F2', '2000'], ['Backspace', ''], [' ', ' ']] as const) {
            const { root, told } = await wheeledAway(await grid(new ScreensSource()));
            key(typed);
            await settled(told);
            expect([typed, edited(root), topPx(root)]).toEqual([typed, [holds, '2 1'], 2 * rowPx]);
            unmountAll();
        }
    });

    it('ADR-0204 / KB-45d: Escape typed behind it closes the edit it opened, and nothing is written', async () => {
        const { root, told, edits, focus } = await wheeledAway(await grid(new ScreensSource()));
        for (const typed of ['7', '7', 'Escape', 'ArrowDown']) key(typed);
        await settled(told);
        expect([edited(root), edits, focus()]).toEqual([undefined, [], { row: 3, column: 1 }]);
    });

    it('ADR-0204, ADR-0080 / KB-45d: an IME may start there, and its text opens the edit', async () => {
        const { root, told } = await wheeledAway(await grid(new ScreensSource()), book);
        const field = keyField(root);
        expect(field.readOnly).toBe(false);
        field.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
        await settled(told);
        expect(topPx(root)).toBe(2 * rowPx);
        field.value = '売上';
        field.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
        await settled(told);
        expect(edited(root)).toEqual(['売上', '2 0']);
    });

    it('ADR-0204, ADR-0850 / KB-45d: Space on a checkbox brings its cell back and presses it', async () => {
        const live: readonly GridColumn<Trade>[] = [...columns, { name: 'Large', type: 'boolean', value: trade => trade.notional > 9_000, width: 60, editable: true, editor: { kind: 'checkbox' } }];
        const { root, told, edits } = await wheeledAway(await grid(new ScreensSource(), { columns: live }), 330);
        key(' ');
        await settled(told);
        expect(edits.map(edit => [edit.row.book, edit.value])).toEqual([['Book-2', 'true']]);
        expect(topPx(root)).toBe(2 * rowPx);
    });

    it('ADR-0204, ADR-0035: on a column that is not Editable typing still opens nothing, and moves nothing', async () => {
        const { root, told, notOpened } = await wheeledAway(await grid(new ScreensSource()), desk);
        expect(keyField(root).readOnly).toBe(true);
        key('7');
        await settled(told);
        expect([edited(root), topPx(root), notOpened]).toEqual([undefined, 1_000 * rowPx, []]);
    });

    it('ADR-0204, ADR-0520, ADR-0650: a cell whose row answers no is brought back, opens nothing and is told once, and no IME starts on it then', async () => {
        const live = columns.map(column => ({ ...column, editable: (trade: Trade) => trade.book !== 'Book-2' }));
        const { root, told, notOpened } = await wheeledAway(await grid(new ScreensSource(), { columns: live }));
        key('7');
        await settled(told);
        expect([edited(root), topPx(root), notOpened]).toEqual([undefined, 2 * rowPx, [{ row: 2, column: 1 }]]);
        expect(keyField(root).readOnly).toBe(true);
    });

    it('ADR-0204, ADR-0142: an order that moves while the row is waited for throws the typing away and says so, and it lands on no other cell', async () => {
        const source = new ScreensSource();
        const { root, told, discards, edits } = await wheeledAway(await grid(source));
        key('7');
        source.reorder();
        await settled(told);
        expect([edited(root), discards, edits]).toEqual([undefined, ['orderMoved'], []]);
    });

    it('ADR-0204, ADR-0004: typed while the rows still fly past, it waits for them to rest', async () => {
        const { root, told } = await grid(new ScreensSource());
        press(root, notional, 2);
        await settled(told);
        await scrollTo(root, 400 * rowPx);
        await scrollTo(root, 800 * rowPx);
        for (const typed of ['7', '5']) key(typed);
        await settled(told);
        expect([edited(root), topPx(root)]).toEqual([['75', '2 1'], 2 * rowPx]);
    });
});

describe('typing on a row a server has still to answer with', () => {
    it('ADR-0204, ADR-0012 / KB-45d, ED-8: no editor stands until the row has come, however long it takes, and then what was typed is in it', async () => {
        const server = new Server();
        const { root, told, edits } = await wheeledAway(await grid(fetched(server)));
        server.slow = true;
        for (const typed of ['7', '5']) key(typed);
        await settled(told);
        expect([edited(root), topPx(root), root.hasAttribute('data-ex-settled')]).toEqual([undefined, 2 * rowPx, false]);
        server.answer();
        await settled(told);
        expect(edited(root)).toEqual(['75', '2 1']);
        key('Enter');
        await settled(told);
        expect(edits.map(edit => [edit.row.book, edit.value])).toEqual([['Book-2', '75']]);
        expect(root.hasAttribute('data-ex-settled')).toBe(true);
    });

    it('ADR-0204, ADR-0012 / KB-45d: a key that moves the Focus to a row still to be read is followed by typing in it', async () => {
        const server = new Server();
        const { root, told, edits } = await grid(fetched(server));
        press(root, notional, 2);
        for (const typed of ['ArrowDown', '9', 'Enter']) key(typed, { ctrlKey: typed === 'ArrowDown' });
        await settled(told);
        expect(edits.map(edit => [edit.row.book, edit.value])).toEqual([['Book-4999', '9']]);
        expect(edited(root)).toBeUndefined();
    });

    it('ADR-0204 / KB-45d: a wheel turned while the row is awaited does not leave the typing behind', async () => {
        const server = new Server();
        const { root, told } = await wheeledAway(await grid(fetched(server)));
        server.slow = true;
        key('7');
        await settled(told);
        await scrollTo(root, 3_000 * rowPx);
        await settled(told);
        expect(topPx(root)).toBe(2 * rowPx);
        server.slow = false;
        server.answer();
        await settled(told);
        expect(edited(root)).toEqual(['7', '2 1']);
    });

    it('ADR-0204, ADR-0025 / KB-45d: a row that cannot be read says that the typing was not taken, typed again asks for it again, and the next key is answered', async () => {
        for (const [commandLabel, words] of [
            [undefined, 'Nothing was typed: the cell could not be opened. Type it again.'],
            [japaneseGridWords, defined(japaneseGridWords(typingNotTakenId), 'the Japanese')],
        ] as const) {
            const server = new Server();
            const { root, told, focus } = await wheeledAway(await grid(fetched(server), commandLabel === undefined ? {} : { commandLabel }));
            server.failing = true;
            const asked = server.asked;
            for (const typed of ['7', '5']) key(typed);
            await settled(told);
            // Once for all that was typed, which is not asked for again by itself.
            expect([edited(root), said(root), server.asked - asked]).toEqual([undefined, words, 1]);
            // Typed again, the row is asked for again.
            server.failing = false;
            for (const typed of ['7', '5']) key(typed);
            await settled(told);
            expect([edited(root), server.asked - asked]).toEqual([['75', '2 1'], 2]);
            key('Escape');
            key('ArrowDown');
            await settled(told);
            expect(focus()).toEqual({ row: 3, column: 1 });
            unmountAll();
        }
    });

    it('ADR-0204, ADR-0142: another cell placed by the Consumer meanwhile does not take what was typed', async () => {
        const server = new Server();
        const source = fetched(server);
        const edits: GridEditIntent<Trade>[] = [];
        const { root, view, told } = mount<Trade>({
            columns, source, rowHeight: rowPx, viewportHeight: 270, headerHeight: 30, viewportWidth: 400, onEdit: intent => { edits.push(intent); },
        });
        await settled(told);
        press(root, notional, 2);
        await settled(told);
        await scrollTo(root, 1_000 * rowPx);
        await settled(told);
        server.slow = true;
        for (const typed of ['7', '5']) key(typed);
        await settled(told);
        view.placeSelection(selectionRange(4, 0, 1, 1), { row: 4, column: 0 }, source.snapshot().rowSequenceVersion);
        server.slow = false;
        server.answer();
        await settled(told);
        expect([edited(root), edits]).toEqual([undefined, []]);
        expect(said(root)).toBe('Nothing was typed: the cell could not be opened. Type it again.');
    });
});
