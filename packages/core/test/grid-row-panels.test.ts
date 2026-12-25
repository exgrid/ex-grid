// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): Row Panels (ADR-0876). The source opens room under a row, the Consumer fills it, and
// nothing else in the grid knows of it: the rows keep their positions, the Selection its rectangles, the cells their height.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GridRowPanel } from '../src/dom/row-panel-slots';
import type { GridOptions } from '../src/dom/grid-options';
import { GridSource } from '../src/source/grid-source';
import { RowHeights } from '../src/viewport/row-heights';
import { columns, mount, painted, q, scrollTo, trades, unmountAll, type Trade } from './grid-harness';

afterEach(unmountAll);

// 24 px rows in a readable height of 456 px under a 24 px header.
const base = { columns, rowHeight: 24, headerHeight: 24, viewportHeight: 480, viewportWidth: 600, showSelectionSummary: false } as const;
const rowKey = (trade: Trade): string => trade.book;
type Panels = ReturnType<typeof sourceOf>;
const sourceOf = (openKeys: readonly string[] = [], count = 1000, heightOf: (row: Trade) => number | undefined = () => 100) =>
    GridSource.from(trades(count), { rowKey, rowPanels: { heightOf, openKeys } });

/** A panel with a button and an input in it, and what was mounted and taken away. */
function panels() {
    const log: string[] = [];
    const panel: GridRowPanel<Trade> = (slot, { row }) => {
        log.push(`+${row.book}`);
        const button = document.createElement('button');
        button.textContent = `Fills of ${row.book}`;
        const input = document.createElement('input');
        slot.append(button, input);
        return () => {
            log.push(`-${row.book}`);
            slot.replaceChildren();
        };
    };
    return { log, panel };
}

function gridOf(source: Panels, extra: Partial<GridOptions<Trade>> = {}) {
    const { log, panel } = panels();
    return { ...mount<Trade>({ ...base, source, rowPanel: panel, ...extra }), source, log, panel };
}

const rowAt = (root: HTMLElement, index: number): HTMLElement => {
    const row = q(root, `[id$="r${index}c0"]`).parentElement;
    if (row === null) throw new Error('A cell stands in its row.');
    return row;
};
const panelsOf = (root: HTMLElement): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('.ex-row-panel')];
const styleOf = (root: HTMLElement, selector: string): string => String(q(root, selector).getAttribute('style'));
const focus = (root: HTMLElement): string => String((root.querySelector('.ex-key-field') ?? q(root, '.ex-table')).getAttribute('aria-activedescendant')).replace(/^.*(r\d+c\d+)$/u, '$1');
const book = (index: number): Trade => ({ book: `Book-${index}`, notional: index * 1000 });

function key(target: Element, name: string, init: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
}

function press(root: HTMLElement, x: number, y: number): void {
    for (const type of ['mousedown', 'mouseup']) {
        const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'mousedown' ? 1 : 0 });
        Object.defineProperty(event, 'offsetX', { value: x });
        Object.defineProperty(event, 'offsetY', { value: y });
        q(root, '.ex-viewport').dispatchEvent(event);
    }
}

// Selects two rows of Notional, from the one that lies `y` down the rows.
async function twoRowsFrom(root: HTMLElement, y: number): Promise<void> {
    press(root, 130, y);
    key(root, 'ArrowDown', { shiftKey: true });
    await painted();
}

// What a copy, a paste and a Find step come to with the panels of `open` open, as plain data.
async function toldWith(open: readonly string[]): Promise<unknown> {
    const pasted: unknown[] = [];
    const { root } = gridOf(sourceOf(open), { columns: columns.map(column => ({ ...column, editable: true })), onPaste: intent => { pasted.push(JSON.parse(JSON.stringify(intent))); } });
    await painted();
    key(root, 'Home', { ctrlKey: true });
    key(root, 'ArrowDown');
    key(root, 'ArrowDown', { shiftKey: true });
    key(root, 'ArrowDown', { shiftKey: true });
    const copied: string[] = [];
    const copy = new Event('copy', { bubbles: true, cancelable: true });
    Object.defineProperty(copy, 'clipboardData', { value: { setData: (type: string, text: string) => { if (type === 'text/plain') copied.push(text); } } });
    root.dispatchEvent(copy);
    const paste = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(paste, 'clipboardData', { value: { types: ['text/plain'], items: [], files: [], getData: (type: string) => (type === 'text/plain' ? 'a\r\nb\r\nc\r\n' : '') } });
    root.dispatchEvent(paste);
    await vi.waitFor(() => { expect(pasted).toHaveLength(1); });
    key(root, 'Home', { ctrlKey: true });
    key(root, 'f', { ctrlKey: true });
    await painted();
    const field = q(root, '.ex-popover-find input.ex-find-field');
    if (!(field instanceof HTMLInputElement)) throw new Error('Find has a field to type in.');
    field.value = 'Book-7';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    key(field, 'Enter');
    q(root, '.ex-popover-find form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() => { expect(focus(root)).toBe('r7c0'); });
    const outcome = q(root, '.ex-popover-find .ex-find-outcome').textContent;
    unmountAll();
    return { copied, pasted, outcome };
}

describe('Row Panels (ADR-0876)', () => {
    it('ADR-0876: a panel stands after its row, as tall as the source says and as wide as the view, and says whose it is', async () => {
        const { root, log } = gridOf(sourceOf(['Book-2']));
        await painted();
        const [panel] = panelsOf(root);
        expect(panelsOf(root)).toHaveLength(1);
        expect(panel).toBe(rowAt(root, 2).nextElementSibling);
        expect(rowAt(root, 3)).toBe(panel?.nextElementSibling);
        expect(panel?.getAttribute('style')).toMatch(/^height: 100px;?$/u);
        expect(styleOf(root, '.ex-row-panel-slot')).toMatch(/^width: 600px;?$/u);
        expect(rowAt(root, 2).style.height).toBe('');
        expect([panel?.getAttribute('role'), panel?.getAttribute('aria-rowindex')]).toEqual(['row', rowAt(root, 2).getAttribute('aria-rowindex')]);
        const slot = q(root, '.ex-row-panel-slot');
        expect(['role', 'aria-colindex', 'aria-colspan', 'aria-label'].map(name => slot.getAttribute(name))).toEqual(['gridcell', '1', '2', 'Details of Book-2']);
        expect(q(root, '.ex-table').getAttribute('aria-rowcount')).toBe('1001');
        expect(q(root, '.ex-spacer').style.getPropertyValue('--ex-spacer-height')).toBe(`${24 + (1000 * 24) + 100}px`);
        expect(log).toEqual(['+Book-2']);
    });

    it('ADR-0876: opening one leaves the Selection, the painted cells and the row at the top edge as they were', async () => {
        const source = sourceOf();
        const { root, log } = gridOf(source);
        await painted();
        press(root, 130, 30);
        await scrollTo(root, 240);
        const before = rowAt(root, 12);
        source.rowPanels.setOpen(book(3), true);
        await painted();
        // Row 10 was at the top edge, and it is.
        expect(q(root, '.ex-scroller').scrollTop).toBe(340);
        expect(rowAt(root, 12)).toBe(before);
        source.rowPanels.setOpen(book(12), true);
        await painted();
        expect(rowAt(root, 12)).toBe(before);
        expect(log.at(-1)).toBe('+Book-12');
        source.rowPanels.closeAll();
        await painted();
        expect(panelsOf(root)).toEqual([]);
        expect(log.at(-1)).toBe('-Book-12');
        expect(q(root, '.ex-scroller').scrollTop).toBe(240);
        await scrollTo(root, 0);
        expect(focus(root)).toBe('r1c1');
    });

    it('ADR-0876: a range over an open row is one rectangle, and one that ends on it ends at its cells', async () => {
        const { root } = gridOf(sourceOf(['Book-2']));
        await painted();
        press(root, 130, 30);
        key(root, 'ArrowDown', { shiftKey: true });
        await painted();
        expect(styleOf(root, '.ex-range')).toContain('top: 24px; width: 100px; height: 48px');
        key(root, 'ArrowDown', { shiftKey: true });
        await painted();
        expect(styleOf(root, '.ex-range')).toContain('top: 24px; width: 100px; height: 172px');
    });

    it('ADR-0876: what stands on the edge of a range beside an open panel stands inside the range, where the panel covers none of it', async () => {
        const options = { ...base, rowPanel: panels().panel, columns: columns.map(column => ({ ...column, editable: true })), onEdit: () => undefined };
        // Book-0's panel stands above the range of Book-1 and Book-2, and Book-2's below it. The range ends at 24 + 100 + 48.
        const source = sourceOf(['Book-0', 'Book-2']);
        const byMouse = mount<Trade>({ ...options, source, showFillHandle: true, onFill: () => undefined }, { finely: true });
        await painted();
        await twoRowsFrom(byMouse.root, 124 + 5);
        expect(styleOf(byMouse.root, '.ex-range')).toContain('top: 124px; width: 100px; height: 48px');
        expect(styleOf(byMouse.root, '.ex-fill-handle')).toContain('top: 165px; width: 7px; height: 7px');
        source.rowPanels.setOpenKeys(['Book-0']);
        await painted();
        expect(styleOf(byMouse.root, '.ex-fill-handle')).toContain('top: 168.5px; width: 7px; height: 7px');
        unmountAll();
        const byTouch = mount<Trade>({ ...options, source: sourceOf(['Book-0', 'Book-2']) }, { finely: false });
        await painted();
        await twoRowsFrom(byTouch.root, 124 + 5);
        expect(styleOf(byTouch.root, '.ex-selection-handle')).toContain('left: 200px; top: 145px; width: 40px; height: 40px');
        expect(styleOf(byTouch.root, '.ex-selection-actions')).toContain('left: 80px; top: 132px; width: 40px; height: 40px');
    });

    it('VZ-75: a copy, a paste and Find over an open row are what they are with it closed', async () => {
        const closed = await toldWith([]);
        expect(closed).toMatchObject({ copied: ['Book-1\r\nBook-2\r\nBook-3\r\n'] });
        expect(await toldWith(['Book-2', 'Book-5'])).toEqual(closed);
    });

    it('ADR-0876: a press below the panel is on the next row, which stands under it', async () => {
        const { root } = gridOf(sourceOf(['Book-2']));
        await painted();
        press(root, 130, 48 + 24 + 100 + 1);
        await painted();
        expect(focus(root)).toBe('r3c1');
        expect(styleOf(root, '.ex-focus')).toContain('top: 172px; width: 100px; height: 24px');
    });

    it('ADR-0876: its content is kept while it stays painted, handed its row\'s next version, and taken away when it is scrolled off or the grid goes', async () => {
        const source = sourceOf(['Book-2']);
        const { root, view, log } = gridOf(source);
        await painted();
        const slot = q(root, '.ex-row-panel-slot');
        await scrollTo(root, 30);
        expect(q(root, '.ex-row-panel-slot')).toBe(slot);
        expect(log).toEqual(['+Book-2']);
        source.replaceRow(source.snapshot().window[2] ?? book(2), { book: 'Book-2', notional: 7 });
        await painted();
        expect(q(root, '.ex-row-panel-slot')).toBe(slot);
        expect(log).toEqual(['+Book-2', '-Book-2', '+Book-2']);
        await scrollTo(root, 400);
        expect(panelsOf(root)).toEqual([]);
        expect(log.at(-1)).toBe('-Book-2');
        await scrollTo(root, 0);
        expect(log.at(-1)).toBe('+Book-2');
        view.destroy();
        expect(log.at(-1)).toBe('-Book-2');
    });

    it('ADR-0876: content that takes its row\'s next version in place stands through it, the keyboard in it', async () => {
        const source = sourceOf(['Book-2']);
        const heard: string[] = [];
        const { root } = gridOf(source, {
            rowPanel: (slot, { row }) => {
                const input = document.createElement('input');
                slot.append(input);
                heard.push(`mount ${row.notional}`);
                return { update: next => { heard.push(`update ${next.row.notional}`); }, unmount: () => { heard.push('unmount'); } };
            },
        });
        await painted();
        const input = q(root, '.ex-row-panel input');
        input.focus();
        source.replaceRow(source.snapshot().window[2] ?? book(2), { book: 'Book-2', notional: 7 });
        await painted();
        expect(heard).toEqual(['mount 2000', 'update 7']);
        expect(document.activeElement).toBe(input);
        // Closed under the keyboard, the grid takes it, and it does not fall to the page.
        source.rowPanels.closeAll();
        await painted();
        expect(heard.at(-1)).toBe('unmount');
        expect(q(root, '.ex-table').contains(document.activeElement) || root.contains(document.activeElement)).toBe(true);
    });

    it('ADR-0876 / ADR-0004: a fling paints empty room, and what stands is filled once scrolling rests', async () => {
        const source = sourceOf();
        source.rowPanels.openAll();
        const { root, told, log } = gridOf(source);
        await painted();
        const mounted = log.length;
        await scrollTo(root, 50_000);
        expect(panelsOf(root).length).toBeGreaterThan(2);
        expect(panelsOf(root).every(panel => panel.querySelector('.ex-row-panel-empty') !== null && panel.style.height === '100px')).toBe(true);
        expect(log.slice(mounted).every(line => line.startsWith('-'))).toBe(true);
        told.clock.advance(1000);
        await painted();
        expect(root.querySelector('.ex-row-panel-empty')).toBeNull();
        expect(log.at(-1)).toMatch(/^\+Book-4/u);
    });

    it('ADR-0876: the panel that holds the keyboard stays where its row is while it is scrolled away, and goes once the keyboard has left it', async () => {
        const { root, log } = gridOf(sourceOf(['Book-2']));
        await painted();
        const input = q(root, '.ex-row-panel input') as HTMLInputElement;
        input.focus();
        input.value = 'half a word';
        await scrollTo(root, 1000);
        const panel = q(root, '.ex-row-panel');
        expect(input.isConnected).toBe(true);
        expect(document.activeElement).toBe(input);
        expect(log).toEqual(['+Book-2']);
        // The first painted row is 37 (1000 = 3 rows, a panel and 34.3 rows more): 35 rows below the panel's top.
        expect(panel.getAttribute('style')).toMatch(/position: absolute; top: -\d+px/u);
        await scrollTo(root, 0);
        expect(q(root, '.ex-row-panel')).toBe(panel);
        expect(panel.getAttribute('style')).not.toContain('absolute');
        expect(input.value).toBe('half a word');
        await scrollTo(root, 1000);
        input.blur();
        await scrollTo(root, 1024);
        expect(input.isConnected).toBe(false);
        expect(log.at(-1)).toBe('-Book-2');
    });

    it('ADR-0876: F6 goes to the first control of the panel under the Focus\'s row, Shift+F6 and Escape come back to that row', async () => {
        const { root } = gridOf(sourceOf(['Book-2']));
        await painted();
        press(root, 130, 50);
        await painted();
        expect(key(root, 'F6').defaultPrevented).toBe(true);
        await painted();
        const button = q(root, '.ex-row-panel button');
        expect(document.activeElement).toBe(button);
        expect(key(button, 'F6', { shiftKey: true }).defaultPrevented).toBe(true);
        await painted();
        expect(root.contains(document.activeElement) && q(root, '.ex-row-panel').contains(document.activeElement)).toBe(false);
        expect(focus(root)).toBe('r2c1');
        // From a panel reached by the pointer, the Focus comes to its row.
        press(root, 30, 5);
        await painted();
        expect(focus(root)).toBe('r0c0');
        q(root, '.ex-row-panel input').focus();
        key(q(root, '.ex-row-panel input'), 'Escape');
        await painted();
        expect(focus(root)).toBe('r2c0');
        // On a row with no panel open the key is the browser's.
        press(root, 30, 5);
        await painted();
        expect(key(root, 'F6').defaultPrevented).toBe(false);
    });

    it('ADR-0876: F6 brings a row scrolled out of view back first, and a panel with no control takes the keyboard itself', async () => {
        const { root } = gridOf(sourceOf(['Book-2']), {
            rowPanel: slot => {
                slot.textContent = 'Nothing to press.';
                return () => { slot.textContent = ''; };
            },
        });
        await painted();
        press(root, 130, 50);
        await scrollTo(root, 1000);
        expect(panelsOf(root)).toEqual([]);
        // The scroll was a fling: the panel asked into is filled at once, whatever the others wait for.
        key(root, 'F6');
        await painted();
        expect(q(root, '.ex-scroller').scrollTop).toBeLessThanOrEqual(48);
        expect(document.activeElement).toBe(q(root, '.ex-row-panel-slot'));
        // A key pressed before the pass that enters it is the panel's all the same (ADR-0240): the Focus stays.
        key(q(root, '.ex-row-panel-slot'), 'Escape');
        await painted();
        const row = focus(root);
        key(root, 'F6');
        key(root, 'ArrowDown');
        for (let turn = 0; turn < 3; turn++) await painted();
        expect(document.activeElement).toBe(q(root, '.ex-row-panel-slot'));
        expect(focus(root)).toBe(row);
    });

    it('ADR-0876 / ADR-0240: a key typed after F6 waits for content a framework still renders, and lands in it', async () => {
        const stands = { render: (): void => { throw new Error('nothing was mounted'); } };
        const { root } = gridOf(sourceOf(['Book-2']), {
            rowPanel: slot => {
                const rendered = new Promise<void>(resolve => {
                    stands.render = () => {
                        slot.append(document.createElement('input'));
                        resolve();
                    };
                });
                return { update: () => { /* the row stands */ }, rendered: () => rendered, unmount: () => { slot.replaceChildren(); } };
            },
        });
        await painted();
        press(root, 130, 50);
        await painted();
        key(root, 'F6');
        await painted();
        const slot = q(root, '.ex-row-panel-slot');
        expect(document.activeElement).toBe(slot);
        const heard: EventTarget[] = [];
        root.addEventListener('keydown', event => { if (event.key === 'x' && event.target !== null) heard.push(event.target); });
        key(slot, 'x');
        expect(heard).toEqual([]);
        stands.render();
        for (let turn = 0; turn < 5; turn++) await painted();
        expect(document.activeElement).toBe(q(root, '.ex-row-panel input'));
        expect(heard).toEqual([q(root, '.ex-row-panel input')]);
    });

    it('ADR-0876: a key typed in a panel moves nothing in the grid', async () => {
        const { root } = gridOf(sourceOf(['Book-2']));
        await painted();
        press(root, 130, 50);
        await painted();
        const input = q(root, '.ex-row-panel input');
        input.focus();
        expect(['ArrowDown', 'a', 'Enter', 'Tab', 'Delete', 'F2'].map(name => key(input, name).defaultPrevented)).toEqual([false, false, false, false, false, false]);
        await painted();
        expect(focus(root)).toBe('r2c1');
    });

    it('ADR-0876: a press, a copy, a paste and a context menu in a panel are its contents\' own', async () => {
        const { root } = gridOf(sourceOf(['Book-2']));
        await painted();
        press(root, 130, 5);
        await painted();
        const button = q(root, '.ex-row-panel button');
        const heard = ['mousedown', 'mouseup', 'dblclick', 'contextmenu', 'copy', 'paste'].map(type => {
            const event = type === 'copy' || type === 'paste' ? new Event(type, { bubbles: true, cancelable: true })
                : new MouseEvent(type, { bubbles: true, cancelable: true, button: type === 'contextmenu' ? 2 : 0 });
            button.dispatchEvent(event);
            return event.defaultPrevented;
        });
        await painted();
        expect(heard).toEqual([false, false, false, false, false, false]);
        expect(focus(root)).toBe('r0c1');
        expect(root.querySelector('.ex-popover')).toBeNull();
    });

    it('ADR-0876: refuses by name a panel opened in a grid that fills none, a rowPanel that is no function, one that answers none, and F6 declared', async () => {
        expect(() => { mount<Trade>({ ...base, source: sourceOf(['Book-2']) }); }).toThrow(/Row Panel open under row 2.*no rowPanel/u);
        unmountAll();
        // @ts-expect-error -- a page in JavaScript can pass anything
        expect(() => { gridOf(sourceOf(), { rowPanel: 'fills' }); }).toThrow(/rowPanel is a function/u);
        unmountAll();
        expect(() => { gridOf(sourceOf(), { declaredKeys: ['F6'], onDeclaredKey: vi.fn<() => void>() }); }).toThrow(/declaredKeys names F6/u);
        unmountAll();
        await painted();
    });

    it('ADR-0876 / ADR-0600: a Pinned Row has its panel in its band', async () => {
        const { root, log } = gridOf(sourceOf(['Book-0', 'Book-99'], 100, () => 60), { pinnedRowCount: 1, pinnedTrailingRowCount: 1 });
        await painted();
        expect(q(root, '.ex-pinned-rows-top').querySelectorAll('.ex-row-panel')).toHaveLength(1);
        expect(q(root, '.ex-pinned-rows-bottom').querySelectorAll('.ex-row-panel')).toHaveLength(1);
        expect([...log].toSorted((a, b) => a.localeCompare(b))).toEqual(['+Book-0', '+Book-99']);
        await scrollTo(root, 700);
        expect(panelsOf(root)).toHaveLength(2);
        expect(log).toHaveLength(2);
    });

    it('ADR-0876 / ADR-0870: rows of their own height keep it, their panels under them', async () => {
        const source = GridSource.from(trades(100), { rowKey, rowHeightOf: trade => (trade.book === 'Book-2' ? 72 : undefined), rowPanels: { heightOf: () => 60, openKeys: ['Book-2'] } });
        expect(source.snapshot().rowPanelHeights?.equals(RowHeights.of([{ row: 2, heightPx: 60 }]))).toBe(true);
        const { root } = gridOf(source);
        await painted();
        press(root, 130, 50);
        await painted();
        expect(rowAt(root, 2).style.height).toBe('72px');
        expect(styleOf(root, '.ex-focus')).toContain('top: 48px; width: 100px; height: 72px');
        press(root, 130, 48 + 72 + 61);
        await painted();
        expect(focus(root)).toBe('r3c1');
    });

    it('ADR-0876 / ADR-0857: beside columns pinned at the trailing edge it covers what has scrolled under them, as at the leading one', async () => {
        const { root } = gridOf(sourceOf(['Book-1'], 100, () => 60), { pinnedTrailingColumnCount: 1 });
        await painted();
        expect(styleOf(root, '.ex-row-panel')).toContain('--ex-row-panel-held-end-width: 100px; --ex-row-panel-view-width: 600px');
        expect(styleOf(root, '.ex-row-panel')).not.toContain('--ex-row-panel-held-width');
    });

    it('ADR-0876 / ADR-0861: a tree has panels too, and one closed with its parent is open again when the parent is', () => {
        const source = GridSource.from(trades(6), {
            rowKey, tree: { parentKey: trade => (trade.book === 'Book-1' ? 'Book-0' : undefined) }, rowPanels: { heightOf: () => 60, openKeys: ['Book-1', 'Book-3'] },
        });
        const open = (): readonly number[] | undefined => source.snapshot().rowPanelHeights?.runs().map(({ row }) => row);
        const [parent] = source.snapshot().window;
        if (parent === undefined) throw new Error('The tree has a first row.');
        expect(open()).toEqual([1, 3]);
        source.tree.setOpen(parent, false);
        expect(open()).toEqual([2]);
        source.tree.setOpen(parent, true);
        expect(open()).toEqual([1, 3]);
    });
});
