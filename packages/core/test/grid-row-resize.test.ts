// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a row's height set by the user (ADR-0871), by its Row Heading's lower edge, by a double
// click there and by the Context Menu. The grid changes nothing: it says the height asked for, once per gesture, and for
// which rows; the row moves when its source names the height.
import { afterEach, describe, expect, it } from 'vitest';
import { defined } from '../src/must';
import type { GridRowHeightChange } from '../src/dom/row-gestures';
import type { GridOptions } from '../src/dom/grid-options';
import { GridSource } from '../src/source/grid-source';
import { columns, mount, painted, q, styleOf, trades, unmountAll, type Trade } from './grid-harness';

afterEach(unmountAll);

// 24 px rows under a 24 px header, in a readable height of 456 px, the Row Headings 40 px wide.
const base = {
    columns, rowHeight: 24, headerHeight: 24, viewportHeight: 480, showSelectionSummary: false,
    rowHeadings: (row: number): string => `#${row + 1}`, rowHeadingWidth: 40,
} as const;

function heard(options: Partial<GridOptions<Trade>> = {}): ReturnType<typeof mount<Trade>> & { readonly changes: GridRowHeightChange[] } {
    const changes: GridRowHeightChange[] = [];
    const mounted = mount<Trade>({ ...base, source: GridSource.from(trades(1000)), onRowHeightChanged: change => { changes.push(change); }, ...options });
    return { ...mounted, changes };
}

const rowAt = (root: HTMLElement, index: number): HTMLElement => {
    const row = q(root, `[id$="r${index}c0"]`).parentElement;
    if (row === null) throw new Error('A cell stands in its row.');
    return row;
};
const grip = (root: HTMLElement, index: number): HTMLElement => q(rowAt(root, index), '.ex-row-heading > .ex-row-resize-grip');
const guide = (root: HTMLElement): string | null | undefined => styleOf(root.querySelector('.ex-row-resize-guide'));

function mouse(target: Element, type: string, clientY: number, init: MouseEventInit = {}): void {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientY, buttons: type === 'mouseup' ? 0 : 1, ...init });
    Object.defineProperty(event, 'offsetX', { value: 10 });
    Object.defineProperty(event, 'offsetY', { value: 2 });
    target.dispatchEvent(event);
}
/** A drag on row `index`'s edge from client y 100 by `byPx`, released over the rows. */
function drag(root: HTMLElement, index: number, byPx: number): void {
    mouse(grip(root, index), 'mousedown', 100);
    mouse(q(root, '.ex-viewport'), 'mousemove', 100 + byPx);
    mouse(q(root, '.ex-viewport'), 'mouseup', 100 + byPx);
}
function key(root: HTMLElement, name: string, init: KeyboardEventInit = {}): void {
    root.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }));
}
/** A press on row `index`'s heading, clear of its grip. */
function pressHeading(root: HTMLElement, index: number, init: MouseEventInit = {}): void {
    for (const type of ['mousedown', 'mouseup']) {
        const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'mousedown' ? 1 : 0, ...init });
        Object.defineProperty(event, 'offsetX', { value: 10 });
        Object.defineProperty(event, 'offsetY', { value: (index * 24) + 8 });
        q(root, '.ex-viewport').dispatchEvent(event);
    }
}
const items = (root: HTMLElement): readonly string[] => [...root.querySelectorAll('.ex-popover [role="menuitem"]')].map(each => each.textContent);
const item = (root: HTMLElement, label: string): HTMLElement =>
    defined([...root.querySelectorAll<HTMLElement>('.ex-popover [role="menuitem"]')].find(each => each.textContent === label), `the item ${label}`);
const field = (root: HTMLElement): HTMLInputElement => {
    const input = root.querySelector<HTMLInputElement>('.ex-popover form.ex-width-form input');
    if (input === null) throw new Error('No height field stands.');
    return input;
};
function openMenu(root: HTMLElement, index: number): void {
    mouse(grip(root, index), 'mousedown', 100, { button: 2, buttons: 2 });
    mouse(grip(root, index), 'contextmenu', 100, { button: 2, buttons: 0 });
}

describe('A row\'s height by its heading\'s edge (ADR-0871)', () => {
    it('ADR-0871: a grip stands on each Row Heading only while a height is heard', async () => {
        const source = GridSource.from(trades(100));
        const { root, view } = mount<Trade>({ ...base, source });
        await painted();
        expect(root.querySelectorAll('.ex-row-resize-grip')).toHaveLength(0);
        view.update({ ...base, source, onRowHeightChanged: () => undefined });
        await painted();
        expect(root.querySelectorAll('.ex-row > .ex-row-heading > .ex-row-resize-grip')).toHaveLength(root.querySelectorAll('.ex-row').length);
        view.update({ ...base, source });
        await painted();
        expect(root.querySelectorAll('.ex-row-resize-grip')).toHaveLength(0);
    });

    it('ADR-0871: the guide follows the pointer, and the height is said once, on release, the row itself unmoved', async () => {
        const { root, changes } = heard();
        await painted();
        mouse(grip(root, 3), 'mousedown', 100);
        await painted();
        // Row 3 ends 96 px down the rows, under a 24 px header.
        expect(guide(root)).toContain('top: 120px');
        mouse(q(root, '.ex-viewport'), 'mousemove', 130);
        await painted();
        expect(guide(root)).toContain('top: 150px');
        expect([changes, rowAt(root, 3).style.height]).toEqual([[], '']);
        mouse(q(root, '.ex-viewport'), 'mouseup', 131);
        await painted();
        expect(changes).toEqual([{ rows: [{ start: 3, count: 1 }], heightPx: 55, rowSequenceVersion: 0 }]);
        expect([guide(root), rowAt(root, 3).style.height]).toEqual([undefined, '']);
        // A drag on the edge is no press on the heading: nothing was selected.
        expect(root.querySelector('.ex-range')).toBeNull();
    });

    it('ADR-0871: a source that names the height said moves the row, and only it is dragged from there next', async () => {
        const heights = new Map<string, number>();
        const rows = trades(1000);
        const source = GridSource.from(rows, { rowHeightOf: row => heights.get(row.book) });
        const { root, changes } = heard({ source, onRowHeightChanged: change => {
            changes.push(change);
            for (const { start, count } of change.rows) {
                for (const { book } of rows.slice(start, start + count)) {
                    if (change.heightPx === undefined) heights.delete(book);
                    else heights.set(book, change.heightPx);
                }
            }
            source.rowHeightsChanged();
        } });
        await painted();
        drag(root, 2, 40);
        await painted();
        expect(rowAt(root, 2).style.height).toBe('64px');
        drag(root, 2, -20);
        await painted();
        expect(rowAt(root, 2).style.height).toBe('44px');
        mouse(grip(root, 2), 'dblclick', 100);
        await painted();
        expect(rowAt(root, 2).style.height).toBe('');
    });

    it('ADR-0871, FN-12c: a row among those wholly selected takes them all, in runs; another is resized alone', async () => {
        const { root, changes } = heard();
        await painted();
        pressHeading(root, 1);
        pressHeading(root, 3, { shiftKey: true });
        pressHeading(root, 6, { ctrlKey: true });
        await painted();
        drag(root, 2, 10);
        drag(root, 5, 10);
        expect(changes.map(({ rows, heightPx }) => [rows, heightPx])).toEqual([
            [[{ start: 1, count: 3 }, { start: 6, count: 1 }], 34],
            [[{ start: 5, count: 1 }], 34],
        ]);
    });

    it('ADR-0871, principle 5: every row selected is one run, however many rows there are', async () => {
        const { root, changes } = heard();
        await painted();
        key(root, 'a', { ctrlKey: true });
        await painted();
        drag(root, 0, 6);
        expect(changes.map(({ rows }) => rows)).toEqual([[{ start: 0, count: 1000 }]]);
    });

    it('ADR-0871: a press that barely moved says nothing, and a row is never made too thin to grab again', async () => {
        const { root, changes } = heard();
        await painted();
        drag(root, 3, 4);
        expect(changes).toEqual([]);
        drag(root, 3, -200);
        expect(changes.map(({ heightPx }) => heightPx)).toEqual([10]);
    });

    it('ADR-0871: released outside the grid the drag sets nothing', async () => {
        const { root, changes } = heard();
        await painted();
        mouse(grip(root, 3), 'mousedown', 100);
        mouse(q(root, '.ex-viewport'), 'mousemove', 140, { buttons: 0 });
        mouse(q(root, '.ex-viewport'), 'mouseup', 140);
        await painted();
        expect([changes, guide(root)]).toEqual([[], undefined]);
    });

    it('ADR-0871 / ADR-0011: rows that moved under a drag end it, since its position names another row', async () => {
        const source = GridSource.from(trades(1000));
        const { root, changes } = heard({ source });
        await painted();
        mouse(grip(root, 3), 'mousedown', 100);
        mouse(q(root, '.ex-viewport'), 'mousemove', 140);
        await painted();
        source.setSorts([{ column: 'Notional', direction: 'descending' }]);
        await painted();
        expect(guide(root)).toBeUndefined();
        mouse(q(root, '.ex-viewport'), 'mouseup', 150);
        expect(changes).toEqual([]);
    });

    it('ADR-0871: a double click on the edge asks for the height the row needs, once, and opens no cell', async () => {
        const opened: unknown[] = [];
        const { root, changes } = heard({ onCellDoubleClick: cell => { opened.push(cell); } });
        await painted();
        drag(root, 4, 0);
        drag(root, 4, 0);
        mouse(grip(root, 4), 'dblclick', 100);
        expect(changes).toEqual([{ rows: [{ start: 4, count: 1 }], heightPx: undefined, rowSequenceVersion: 0 }]);
        expect(opened).toEqual([]);
    });

    it('ADR-0871 / ADR-0600: a Pinned Row\'s edge is dragged, double-clicked and opens the menu as any row\'s', async () => {
        const { root, changes } = heard({ source: GridSource.from(trades(1000)), pinnedRowCount: 2 });
        await painted();
        expect(rowAt(root, 1).closest('.ex-pinned-rows-top')).not.toBeNull();
        drag(root, 1, 12);
        mouse(grip(root, 1), 'dblclick', 100);
        expect(changes.map(({ rows, heightPx }) => [rows, heightPx])).toEqual([[[{ start: 1, count: 1 }], 36], [[{ start: 1, count: 1 }], undefined]]);
        openMenu(root, 1);
        expect(items(root)).toContain('Row height…');
    });
});

describe('A row\'s height without a drag (ADR-0871)', () => {
    it('ADR-0871 / ADR-0036: the Context Menu has its two commands where a height is heard, on the edge as on the heading', async () => {
        const { root } = heard();
        await painted();
        openMenu(root, 2);
        expect(items(root)).toEqual(['Copy', 'Copy with headers', 'Row height…', 'Fit row height']);
        unmountAll();
        const without = mount<Trade>({ ...base, source: GridSource.from(trades(10)) });
        await painted();
        key(without.root, 'Home', { ctrlKey: true });
        key(without.root, 'F10', { shiftKey: true });
        await painted();
        expect(items(without.root)).toEqual(['Copy', 'Copy with headers']);
    });

    it('ADR-0871, WCAG 2.1.1: by the keyboard alone, Row height… opens a form at the row\'s height and says what is typed', async () => {
        const { root, changes } = heard({ source: GridSource.from(trades(1000), { rowHeightOf: row => row.book === 'Book-2' ? 51 : undefined }) });
        await painted();
        key(root, 'Home', { ctrlKey: true });
        key(root, 'ArrowDown');
        key(root, 'ArrowDown');
        key(root, 'F10', { shiftKey: true });
        await painted();
        item(root, 'Row height…').click();
        const input = field(root);
        expect([input.value, input.closest('[role="dialog"]')?.getAttribute('aria-label')]).toEqual(['51', 'Row height, #3']);
        input.value = '80';
        input.form?.requestSubmit();
        expect(changes).toEqual([{ rows: [{ start: 2, count: 1 }], heightPx: 80, rowSequenceVersion: 0 }]);
        expect(root.querySelector('.ex-popover')).toBeNull();
        key(root, 'F10', { shiftKey: true });
        await painted();
        item(root, 'Fit row height').click();
        expect(changes.at(-1)?.heightPx).toBeUndefined();
    });

    it('ADR-0871 / ADR-0731: with no Row Headings shown, the form names the row by the Consumer\'s number, or by its place where the Consumer numbers none', async () => {
        // Rows 3 to 5 of the Consumer's own are left out of the grid: its third row is their sixth.
        const { rowHeadings: _shown, rowHeadingWidth: _wide, ...withoutHeadings } = base;
        for (const [numbered, title] of [[{ rowNumber: (row: number): number => row < 2 ? row + 1 : row + 4 }, 'Row height, 6'], [{}, 'Row height, 3']] as const) {
            const changes: GridRowHeightChange[] = [];
            const { root } = mount<Trade>({
                ...withoutHeadings, ...numbered, source: GridSource.from(trades(1000)), onRowHeightChanged: change => { changes.push(change); },
            });
            await painted();
            key(root, 'Home', { ctrlKey: true });
            key(root, 'ArrowDown');
            key(root, 'ArrowDown');
            key(root, 'F10', { shiftKey: true });
            await painted();
            item(root, 'Row height…').click();
            const input = field(root);
            expect(input.closest('[role="dialog"]')?.getAttribute('aria-label')).toBe(title);
            input.value = '80';
            input.form?.requestSubmit();
            // What is said is the row's place in the order, as every row the grid tells of is.
            expect(changes).toEqual([{ rows: [{ start: 2, count: 1 }], heightPx: 80, rowSequenceVersion: 0 }]);
            unmountAll();
        }
    });

    it('ADR-0871: a height outside the form\'s range is refused where it was typed, and nothing is said', async () => {
        const { root, changes } = heard();
        await painted();
        openMenu(root, 2);
        item(root, 'Row height…').click();
        for (const typed of ['9', '4097', '20.5', '']) {
            const input = field(root);
            input.value = typed;
            input.form?.requestSubmit();
            expect([input.getAttribute('aria-invalid'), q(root, '.ex-width-form-message').textContent]).toEqual(['true', 'Enter a whole number from 10 to 4096.']);
        }
        expect(changes).toEqual([]);
    });

    it('ADR-0873: counted in points, the form takes a part of one, and says the pixels it comes to', async () => {
        const { root, changes } = heard({ rowHeightUnit: 'pt', source: GridSource.from(trades(1000), { rowHeightOf: row => row.book === 'Book-2' ? 51 : undefined }) });
        await painted();
        openMenu(root, 2);
        item(root, 'Row height…').click();
        const input = field(root);
        expect([input.value, input.step, input.labels?.[0]?.textContent]).toEqual(['38.25', 'any', 'Height in points']);
        for (const typed of ['0', '409.6', '-3', '']) {
            input.value = typed;
            input.form?.requestSubmit();
            expect([input.getAttribute('aria-invalid'), q(root, '.ex-width-form-message').textContent]).toEqual(['true', 'Enter a number from 0.75 to 409.5.']);
        }
        input.value = '22.5';
        input.form?.requestSubmit();
        expect(changes).toEqual([{ rows: [{ start: 2, count: 1 }], heightPx: 30, rowSequenceVersion: 0 }]);
        expect(() => heard({ rowHeightUnit: 'em' as unknown as 'px' })).toThrow("rowHeightUnit is 'px' or 'pt' (ADR-0873).");
    });

    it('ADR-0871 / ADR-0011: the form goes with the order it was opened under, since it names its row by position', async () => {
        const source = GridSource.from(trades(1000));
        const { root, changes } = heard({ source });
        await painted();
        openMenu(root, 2);
        item(root, 'Row height…').click();
        const input = field(root);
        source.setSorts([{ column: 'Notional', direction: 'descending' }]);
        await painted();
        expect(root.querySelector('.ex-popover')).toBeNull();
        input.form?.requestSubmit();
        expect(changes).toEqual([]);
    });

    it('ADR-0871 / ADR-0011: a command taken from a menu whose rows have moved says nothing', async () => {
        const source = GridSource.from(trades(1000));
        const { root, changes } = heard({ source });
        await painted();
        openMenu(root, 2);
        const fit = item(root, 'Fit row height');
        source.setSorts([{ column: 'Notional', direction: 'descending' }]);
        fit.click();
        await painted();
        fit.click();
        expect(changes).toEqual([]);
    });
});
