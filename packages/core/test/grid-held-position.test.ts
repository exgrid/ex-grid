// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): the Focus's row handed beside a Window that does not hold it (ADR-0051's section of
// 2026-12-25, `GridSource.holdPosition`). The grid tells its source where the Focus stands; where the source names that row,
// the Formula Bar shows the cell and an edit of it is entered however far the rows were scrolled. What a Sheet does with it is
// packages/sheet's (sheet-active-cell-away.test.ts); here, what is told and when, what the row answers, and a source that
// names none.
import { afterEach, describe, expect, it } from 'vitest';
import type { EditDiscardReason, GridEditIntent } from '../src/cells/edit-intent';
import type { GridColumn } from '../src/dom/grid-column';
import type { GridOptions } from '../src/dom/grid-options';
import type { GridSource } from '../src/source/grid-source';
import type { RowKey } from '../src/source/row-key';
import { mount, painted, q, scrollTo, trades, unmountAll, type Told, type Trade } from './grid-harness';
import { ScreensSource } from './screens-source';

afterEach(unmountAll);

const rowPx = 24;
const columns: readonly GridColumn<Trade>[] = [
    { name: 'Book', type: 'text', value: trade => trade.book, width: 120 },
    { name: 'Notional', type: 'number', value: trade => trade.notional, width: 100, editable: true },
];
const [first, , third] = trades(3);
if (first === undefined || third === undefined) throw new Error('The rows are too few.');

/** Names the Focus's row beside its Window, as a Sheet's source does. */
class HoldingSource extends ScreensSource {
    readonly told: (number | undefined)[] = [];

    holdPosition(position: number | undefined): void {
        this.told.push(position);
        this.beside = position;
        void Promise.resolve().then(() => { this.publish(); });
    }
}

interface Heard {
    readonly root: HTMLElement;
    readonly told: Told;
    readonly update: (options: Partial<GridOptions<Trade>>) => void;
    readonly destroy: () => void;
    readonly edits: GridEditIntent<Trade>[];
    readonly discards: EditDiscardReason[];
    readonly notices: string[];
    readonly refusals: string[];
}

async function grid(source: GridSource<Trade>, options: Partial<GridOptions<Trade>> = {}): Promise<Heard> {
    const edits: GridEditIntent<Trade>[] = [];
    const discards: EditDiscardReason[] = [];
    const notices: string[] = [];
    const refusals: string[] = [];
    const declared: GridOptions<Trade> = {
        columns, source, rowHeight: rowPx, viewportHeight: 270, headerHeight: 30, viewportWidth: 400, showFormulaBar: true,
        onEdit: intent => { edits.push(intent); },
        onEditDiscarded: reason => { discards.push(reason); },
        onOverwriteNotice: ({ seenText, replacedText }) => { notices.push(`${seenText} -> ${replacedText}`); },
        onRefused: refusal => { refusals.push(`${refusal.kind} ${refusal.reason}`); },
        ...options,
    };
    const { root, told, view } = mount<Trade>(declared);
    await settled(told);
    return { root, told, update: next => { view.update({ ...declared, ...next }); }, destroy: () => { view.destroy(); }, edits, discards, notices, refusals };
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

function press(root: HTMLElement, row: number): void {
    for (const name of ['mousedown', 'mouseup']) {
        const event = new MouseEvent(name, { bubbles: true, cancelable: true, button: 0, buttons: name === 'mouseup' ? 0 : 1 });
        Object.defineProperty(event, 'offsetX', { value: 130 });
        Object.defineProperty(event, 'offsetY', { value: (row * rowPx) + 5 });
        q(root, '.ex-viewport').dispatchEvent(event);
        if (name === 'mousedown' && !event.defaultPrevented) q(root, '.ex-scroller').focus();
    }
}

function key(name: string, init: KeyboardEventInit = {}): void {
    const target = document.activeElement;
    if (target === null) throw new Error('Nothing holds the keyboard.');
    target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }));
}

const bar = (root: HTMLElement): HTMLInputElement => q(root, 'input.ex-formula-bar-text') as HTMLInputElement;
const editor = (root: HTMLElement): HTMLInputElement | null => root.querySelector('.ex-viewport input.ex-editor');

/** The Focus on the third row's Notional, and the rows wheeled 1,000 away, with `typed` typed on it first. */
async function away(made: Heard, typed?: string): Promise<Heard> {
    press(made.root, 2);
    if (typed !== undefined) key(typed);
    await settled(made.told);
    await scrollTo(made.root, 1_000 * rowPx);
    await settled(made.told);
    expect(q(made.root, '.ex-scroller').scrollTop).toBe(1_000 * rowPx);
    return made;
}

describe('what the source is told', () => {
    it('ADR-0051 / DC-21b: the Focus\'s position as it moves, once each, and none once the grid lets the source go', async () => {
        const source = new HoldingSource();
        const made = await grid(source);
        expect(source.told).toEqual([]);
        press(made.root, 2);
        await settled(made.told);
        key('ArrowDown');
        await settled(made.told);
        key('ArrowLeft');
        await settled(made.told);
        await scrollTo(made.root, 1_000 * rowPx);
        await settled(made.told);
        expect(source.told).toEqual([2, 3]);

        const next = new HoldingSource();
        made.update({ source: next });
        await settled(made.told);
        expect([source.told, next.told]).toEqual([[2, 3, undefined], []]);
        press(made.root, 2);
        await settled(made.told);
        made.destroy();
        expect(next.told).toEqual([1_002, undefined]);
    });
});

describe('the Formula Bar', () => {
    it('ADR-0051, ADR-0520 / DC-21b: is editable out of sight where the row says that its cell is', async () => {
        const asks = (answer: boolean): readonly GridColumn<Trade>[] => columns.map(column => (column.editable === undefined ? column : { ...column, editable: ({ book }) => answer && book === third.book }));
        const yes = await away(await grid(new HoldingSource(), { columns: asks(true) }));
        expect([bar(yes.root).value, bar(yes.root).readOnly]).toEqual([String(third.notional), false]);
        const no = await away(await grid(new HoldingSource(), { columns: asks(false) }));
        expect([bar(no.root).value, bar(no.root).readOnly]).toEqual([String(third.notional), true]);
    });

    it('ADR-0051, ADR-0011: an edit opened in it out of sight goes when the order moves and nothing was typed', async () => {
        const source = new HoldingSource();
        const made = await away(await grid(source));
        bar(made.root).focus();
        await settled(made.told);
        expect(editor(made.root)).not.toBeNull();
        source.reorder();
        await settled(made.told);
        expect(editor(made.root)).toBeNull();
        expect(made.edits).toEqual([]);
    });

    it('ADR-0051 / DC-21b: is empty and takes nothing where the source names no row beside its Window', async () => {
        const made = await away(await grid(new ScreensSource()));
        expect([bar(made.root).value, bar(made.root).readOnly]).toEqual(['', true]);
    });
});

describe('a commit out of sight', () => {
    it('ADR-0142, ADR-0051 / ED-21b: lands on the row as the source names it, and no Overwrite Notice is raised', async () => {
        const made = await away(await grid(new HoldingSource()), '7');
        key('Enter');
        expect(made.edits.map(({ row, value, seenText, replacedText }) => [row.book, value, seenText, replacedText])).toEqual([[third.book, '7', made.edits[0]?.seenText, made.edits[0]?.seenText]]);
        await settled(made.told);
        expect([made.discards, made.notices, made.refusals]).toEqual([[], [], []]);
    });

    it('ADR-0142 / LV-11, ED-21b: tells of a change made to the cell meanwhile', async () => {
        const source = new HoldingSource();
        const made = await away(await grid(source), '7');
        source.change(2, 12_345);
        await settled(made.told);
        key('Enter');
        await settled(made.told);
        expect(made.edits.map(({ row }) => row.notional)).toEqual([12_345]);
        expect(made.notices).toEqual([`${String(made.edits[0]?.seenText)} -> 12345`]);
    });

    it('ADR-0142 / LV-20: is refused once the order has moved, and the typing stays', async () => {
        const source = new HoldingSource();
        const made = await away(await grid(source), '7');
        source.reorder();
        await settled(made.told);
        key('Enter');
        expect([made.edits, made.refusals, editor(made.root)?.value]).toEqual([[], ['commit orderMoved'], '7']);
    });

    it('ADR-0011 / ED-21: is given up where the source names no row beside its Window, and says so', async () => {
        const made = await away(await grid(new ScreensSource()), '7');
        key('Enter');
        expect([made.edits, made.discards]).toEqual([[], ['rowLeftTheWindow']]);
    });

    it('ADR-0440, ADR-0142 / LV-20, LV-11: on the row a key follows beside the Window raises no Overwrite Notice either', async () => {
        /** Names the row of the key an edit follows beside the slice it hands over, as .NET's source does. */
        class KeyedSource extends ScreensSource {
            readonly rowKey = (trade: Trade): RowKey => trade.book;

            holdKey(followed: RowKey | undefined): void {
                this.beside = followed === undefined ? undefined : trades(5_000).findIndex(trade => trade.book === followed);
            }
        }
        const made = await away(await grid(new KeyedSource()), '7');
        key('Enter');
        await settled(made.told);
        expect(made.edits.map(({ row, value }) => [row.book, value])).toEqual([[third.book, '7']]);
        expect(made.notices).toEqual([]);
    });
});
