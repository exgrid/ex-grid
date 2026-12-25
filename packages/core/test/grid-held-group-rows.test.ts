// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a group row held under the header while its group scrolls by (ADR-0711). It is the row
// itself, painted once: a press, its toggle, the Focus and the Selection are the row's, a reveal and a page clear it,
// and a drag of the rows under it never leaps to it.
import { afterEach, describe, expect, it } from 'vitest';
import type { GridColumn } from '../src/dom/grid-column';
import type { GridOptions } from '../src/dom/grid-options';
import type { GridSource as GridSourceShape, GroupSpans } from '../src/source/grid-source';
import { GridSource } from '../src/source/grid-source';
import { GroupSpanIndex } from '../src/viewport/group-spans';
import { RowHeights } from '../src/viewport/row-heights';
import { ViewportGeometry } from '../src/viewport/viewport-geometry';
import { mount, painted, q, scrollTo, unmountAll } from './grid-harness';

afterEach(unmountAll);

interface Line { readonly id: string; readonly name: string; readonly desk: string; readonly book: string }

const name: GridColumn<Line> = { name: 'Name', type: 'text', value: line => line.name, width: 160 };
const desk: GridColumn<Line> = { name: 'Desk', type: 'text', value: line => line.desk, width: 100 };
const book: GridColumn<Line> = { name: 'Book', type: 'text', value: line => line.book, width: 100 };

// Two desks of two books of ten trades: Credit at 0, its books at 1 and 12, its subtotal at 23; Rates at 24, its books
// at 25 and 36, its subtotal at 47.
const trades: readonly Line[] = ['Credit', 'Rates'].flatMap(d => ['London', 'Tokyo'].flatMap(b =>
    Array.from({ length: 10 }, (_, i) => ({ id: `${d}/${b}/${i}`, name: `Trade ${i}`, desk: d, book: b }))));

function grouped(holdGroupRows?: boolean) {
    return GridSource.from<Line>(trades, {
        rowKey: line => line.id,
        grouping: {
            by: [desk, book], ...(holdGroupRows === undefined ? {} : { holdGroupRows }),
            groupRow: group => ({ id: `g:${group.path.join('/')}`, name: String(group.value), desk: '', book: '' }),
            subtotalRow: group => (group.level > 0 ? undefined : { id: `s:${group.path.join('/')}`, name: `Total ${String(group.value)}`, desk: '', book: '' }),
        },
    });
}

// 24 px rows, ten of them readable under the 24 px header.
function gridOf(source: ReturnType<typeof grouped>, extra: Partial<GridOptions<Line>> = {}) {
    return mount<Line>({
        rowHeight: 24, headerHeight: 24, viewportHeight: 264, viewportWidth: 720, showSelectionSummary: false, source, columns: [name, desk, book],
        rowToggleColumn: 'Name', rowOpen: source.groups.isOpen, onRowToggled: ({ row, open }) => { source.groups.setOpen(row, open); }, ...extra,
    });
}

const prefix = (root: HTMLElement): string => root.id.replace(/root$/, '');
const rowsOf = (box: Element): number[] => [...box.querySelectorAll(':scope > .ex-rows > .ex-row')].map(row => Number(/r(\d+)c0$/.exec(String(row.querySelector('[role="gridcell"]')?.id))?.[1]));
const held = (root: HTMLElement): number[] => [...root.querySelectorAll('.ex-group-row-held')].flatMap(rowsOf);
const scrolling = (root: HTMLElement): number[] => rowsOf(q(root, '.ex-viewport'));
const focus = (root: HTMLElement): string | undefined => q(root, '.ex-table').getAttribute('aria-activedescendant')?.replace(prefix(root), '');
const top = (root: HTMLElement): number => q(root, '.ex-scroller').scrollTop;

// Offsets are into the rows' layer, whose top is the slice's first row; `y` is given in the readable area.
function mouse(root: HTMLElement, type: string, y: number): void {
    const layer = /translateY\(round\(nearest, (-?[\d.]+)px/.exec(String(q(root, '.ex-viewport').getAttribute('style')));
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'mouseup' ? 0 : 1 });
    Object.defineProperty(event, 'offsetX', { value: 200 });
    Object.defineProperty(event, 'offsetY', { value: y + top(root) - Number(layer?.[1]) });
    q(root, '.ex-viewport').dispatchEvent(event);
}
const press = (root: HTMLElement, y: number): void => { mouse(root, 'mousedown', y); mouse(root, 'mouseup', y); };
const key = (root: HTMLElement, pressed: string, init: KeyboardEventInit = {}): void => {
    root.dispatchEvent(new KeyboardEvent('keydown', { key: pressed, bubbles: true, cancelable: true, ...init }));
};
const outline = (box: Element | undefined, side: string): string | undefined => box?.querySelector<HTMLElement>('.ex-focus')?.style.getPropertyValue(side);
async function at(root: HTMLElement, told: { readonly clock: { advance(ms: number): void } }, px: number): Promise<void> {
    await scrollTo(root, px);
    told.clock.advance(1000);
    await painted();
}

describe('a group row held under the header', () => {
    it('ADR-0711: the Focus keeps its whole outline under a held row, whose edge no Heading Mark replaces', async () => {
        const { root, told } = gridOf(grouped());
        await painted();
        press(root, 12);
        await painted();
        expect(outline(q(root, '.ex-viewport'), '--ex-outline-heading-t')).toBe('1');
        await at(root, told, 120);
        expect(held(root)).toEqual([0, 1]);
        const [outer, inner] = [...root.querySelectorAll('.ex-group-row-held')];
        expect(outline(outer, '--ex-outline-heading-t')).toBe('1');
        // The row right under the two held ones, then the inner held one, which lies under the outer.
        press(root, 60);
        await painted();
        expect(outline(q(root, '.ex-viewport'), '--ex-outline-in-t')).toBe('1');
        expect(outline(q(root, '.ex-viewport'), '--ex-outline-heading-t')).toBe('');
        // The inner held row under the row just before it, whose band draws the side at its own edge.
        key(root, 'Home', { ctrlKey: true });
        await painted();
        key(root, 'ArrowDown');
        await at(root, told, 120);
        expect(outline(outer, '--ex-outline-in-t')).toBe('');
        expect(outline(inner, '--ex-outline-in-t')).toBe('');
        expect(outline(inner, '--ex-outline-heading-t')).toBe('');
        // Tokyo, held under Credit from eleven rows further down, draws its own.
        key(root, 'Home', { ctrlKey: true });
        for (let row = 0; row < 12; row++) key(root, 'ArrowDown');
        await at(root, told, 360);
        expect(held(root)).toEqual([0, 12]);
        expect(outline(root.querySelectorAll('.ex-group-row-held')[1], '--ex-outline-in-t')).toBe('1');
    });

    it('ADR-0711: the rows of the groups the first rows stand in, outermost first, each once, and none at the start', async () => {
        const { root, told } = gridOf(grouped());
        await painted();
        expect(held(root)).toEqual([]);

        await at(root, told, 5 * 24);
        expect(held(root)).toEqual([0, 1]);
        // Half a row on: the group rows stand still, and the slice leaves them out.
        await at(root, told, 12);
        expect(held(root)).toEqual([0, 1]);
        expect(scrolling(root)[0]).toBe(2);
        expect(root.querySelectorAll('.ex-row-room')).toHaveLength(2);

        // The next book's row comes to the second place and takes it; the subtotal row still stands under the desk.
        await at(root, told, 12 * 24);
        expect(held(root)).toEqual([0, 12]);
        await at(root, told, 23 * 24);
        expect(held(root)).toEqual([0]);
        await at(root, told, 24 * 24);
        expect(held(root)).toEqual([]);
        await at(root, told, 26 * 24);
        expect(held(root)).toEqual([24, 25]);
    });

    it('ADR-0711, ADR-0610: the grid owns the rows held between its header and the others, in the order they are read', async () => {
        const { root, told } = gridOf(grouped());
        await at(root, told, 5 * 24);
        const owned = String(q(root, '.ex-table').getAttribute('aria-owns')).split(' ');
        expect(owned.map(id => id.replace(prefix(root), ''))).toEqual(['header', 'rows-held-0', 'rows-held-1', 'rows']);
        expect(owned.every(id => root.querySelector(`[id="${id}"]`) !== null)).toBe(true);
    });

    it('ADR-0711: a press on a held row is that row\'s, moves nothing, and the row under it is reached below', async () => {
        const { root, told } = gridOf(grouped());
        await at(root, told, 5 * 24);
        press(root, 30);
        await painted();
        expect([focus(root), top(root)]).toEqual(['r1c1', 5 * 24]);
        press(root, 50);
        await painted();
        expect([focus(root), top(root)]).toEqual(['r7c1', 5 * 24]);
    });

    it('ADR-0711, ADR-0012: a reveal keeps the row clear of as many group rows as it stands under', async () => {
        const { root, told } = gridOf(grouped());
        await at(root, told, 5 * 24);
        press(root, 50);
        key(root, 'ArrowUp');
        await painted();
        expect([focus(root), top(root), held(root)]).toEqual(['r6c1', 4 * 24, [0, 1]]);
        // Up from a held row goes to the row before it, clear of the desk alone.
        const other = gridOf(grouped());
        await at(other.root, other.told, 14 * 24);
        press(other.root, 30);
        key(other.root, 'ArrowUp');
        await painted();
        expect([focus(other.root), top(other.root), held(other.root)]).toEqual(['r11c1', 9 * 24, [0, 1]]);
    });

    it('ADR-0711, ADR-0012: a page is the rows no group row can cover, wherever it starts', async () => {
        const { root } = gridOf(grouped());
        await painted();
        press(root, 5);
        key(root, 'PageDown');
        await painted();
        expect(focus(root)).toBe('r8c1');
        key(root, 'PageDown');
        await painted();
        expect(focus(root)).toBe('r16c1');
    });

    it('ADR-0711: closing a group from its held row goes to that row, with the Focus on it', async () => {
        const { root, told } = gridOf(grouped());
        await at(root, told, 30 * 24);
        expect(held(root)).toEqual([24, 25]);
        const toggle = root.querySelectorAll<HTMLElement>('.ex-group-row-held .ex-row-toggle')[0];
        if (toggle === undefined) throw new Error('A held group row draws its toggle.');
        for (const type of ['mousedown', 'mouseup', 'click']) toggle.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 }));
        await painted();
        expect([focus(root), held(root)]).toEqual(['r24c0', [0, 12]]);
        // 25 rows now, and its own is the last.
        expect([scrolling(root).includes(24), top(root)]).toEqual([true, 15 * 24]);
    });

    it('ADR-0711, ADR-0011: a drag over the held rows extends to the row under them, and one begun on a held row stays on it', async () => {
        const { root, told, view } = gridOf(grouped());
        const selected = (): string[] => view.readView().selection.ranges.map(range => `${range.topRow}+${range.rowCount}`);
        await at(root, told, 5 * 24);
        mouse(root, 'mousedown', 100);
        mouse(root, 'mousemove', 30);
        await painted();
        expect(selected()).toEqual(['7+3']);
        mouse(root, 'mouseup', 30);
        mouse(root, 'mousedown', 30);
        mouse(root, 'mousemove', 34);
        await painted();
        expect([focus(root), selected()]).toEqual(['r1c1', ['1+1']]);
        mouse(root, 'mouseup', 34);
    });

    it('ADR-0711: none is held where the grouping says so, under a pager, or past half the room', async () => {
        const off = gridOf(grouped(false));
        await at(off.root, off.told, 5 * 24);
        expect(held(off.root)).toEqual([]);
        const paged = gridOf(grouped(), { pageSize: 20 });
        await at(paged.root, paged.told, 5 * 24);
        expect(held(paged.root)).toEqual([]);
        // Three readable rows: the desk alone.
        const short = gridOf(grouped(), { viewportHeight: 96 });
        await at(short.root, short.told, 5 * 24);
        expect(held(short.root)).toEqual([0]);
    });

    it('ADR-0711: a source of a Consumer\'s own hands a group row past its Window with the spans', async () => {
        const inner = grouped();
        const whole = inner.snapshot();
        const state = Object.freeze({
            ...whole, window: whole.window.slice(3, 24), windowStart: 3,
            groupSpans: { levels: 2, spans: [{ position: 0, through: 23, row: whole.window[0] as Line }, { position: 1, through: 11 }, { position: 12, through: 22 }] },
        });
        const source: GridSourceShape<Line> = {
            rowKey: line => line.id, subscribe: () => () => undefined, snapshot: () => state, setColumns: () => undefined, setSorts: () => undefined,
            setFilter: () => undefined, needRange: () => Promise.resolve(), rows: (range, signal) => inner.rows(range, signal),
            distinctValues: (column, signal) => inner.distinctValues(column, signal),
        };
        const { root, told } = gridOf(inner, { source });
        await at(root, told, 5 * 24);
        const bands = [...root.querySelectorAll('.ex-group-row-held')];
        expect(bands.map(band => band.querySelector('[role="gridcell"]')?.textContent)).toEqual(['Credit', undefined]);
    });
});

const index = (spans: GroupSpans<unknown>): GroupSpanIndex => new GroupSpanIndex(spans, 10, 20);

/** The group rows held 300 px into a group of a group whose rows stand at the heights given, 200 px readable. */
const heldUnder = (outer: number, inner: number): readonly number[] => new ViewportGeometry({
    rowHeightPx: 20, viewportHeightPx: 200, totalRowCount: 60,
    groupSpans: new GroupSpanIndex({ levels: 2, spans: [{ position: 0, through: 50 }, { position: 1, through: 40 }] }, 0, 60),
    rowHeights: RowHeights.of([{ row: 0, heightPx: outer }, { row: 1, heightPx: inner }]),
}).heldGroupRowsAt(300);

describe('the spans a source hands', () => {
    it('ADR-0711: a row past the Window is taken to stand under as many group rows as there can be', () => {
        const spans = index({ levels: 3, spans: [{ position: 2, through: 30 }, { position: 12, through: 14 }] });
        expect([spans.over(13), spans.over(12), spans.over(15)]).toEqual([[2, 12], [2, 12], [2]]);
        expect([spans.above(12)?.length, spans.above(13)?.length, spans.above(20), spans.above(9)]).toEqual([1, 2, undefined, undefined]);
    });

    it('ADR-0711: spans out of order, crossing, or deeper than said are refused by name', () => {
        expect(() => index({ levels: 2, spans: [{ position: 5, through: 6 }, { position: 5, through: 6 }] })).toThrow(/ADR-0711/);
        expect(() => index({ levels: 2, spans: [{ position: 1, through: 5 }, { position: 3, through: 9 }] })).toThrow(/each whole inside another/);
        expect(() => index({ levels: 1, spans: [{ position: 1, through: 9 }, { position: 3, through: 5 }] })).toThrow(/past the 1 levels/);
    });

    it('ADR-0711, ADR-0600: they stand under the leading Pinned Rows, and one of those is not held again', () => {
        const groupSpans = new GroupSpanIndex({ levels: 2, spans: [{ position: 0, through: 40 }, { position: 1, through: 30 }] }, 0, 50);
        const geometry = new ViewportGeometry({ rowHeightPx: 10, viewportHeightPx: 100, totalRowCount: 50, leadingPinnedCount: 1, groupSpans });
        expect(geometry.heldGroupRowsAt(100)).toEqual([1]);
        expect([geometry.viewportTopPxOf(1, 100), geometry.rowAtReadable(15, 100), geometry.rowAtReadable(25, 100)]).toEqual([10, 1, 12]);
        expect(geometry.scrollTopToReveal(11, 100)).toBe(90);
    });

    it('ADR-0870, ADR-0711: group rows of their own heights are held as tall as they are, the outermost first, up to half the room', () => {
        expect([heldUnder(60, 40), heldUnder(60, 41), heldUnder(101, 20)]).toEqual([[0, 1], [0], []]);
    });

    it('ADR-0711, ADR-0053: over a compressed height each row revealed upwards stands clear of the ones held', () => {
        const groupSpans = new GroupSpanIndex({ levels: 1, spans: [{ position: 0, through: 99_999 }] }, 0, 100_000);
        const geometry = new ViewportGeometry({ rowHeightPx: 20, viewportHeightPx: 400, totalRowCount: 100_000, scrollRoomPx: 500_000, groupSpans });
        for (const row of [90_000, 50_001, 777, 2]) {
            const scrolled = geometry.scrollTopToReveal(row, geometry.maxScrollTopPx);
            expect(geometry.heldGroupRowsAt(scrolled)).toEqual([0]);
            expect(geometry.viewportTopPxOf(row, scrolled)).toBeGreaterThanOrEqual(20 - 1e-6);
        }
    });
});
