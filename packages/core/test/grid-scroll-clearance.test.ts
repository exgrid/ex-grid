// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): what the grid tells the browser about a scroll the browser makes by itself
// (ADR-0204's note of 2026-12-10, issue #575). The header band and the Pinned Columns cover the top and the left
// of the scroller's box, which the browser does not know: scrolling the element that holds the keyboard into
// view, it would bring the cell in under them. So the scroller declares them as scroll padding while the Cell
// Editor stands, and the Keyboard Field carries them as its scroll margin while none does, both inline from the
// resolved geometry (ADR-0027, ADR-0028). Neither is declared over a Pinned Column, which never needs revealing sideways:
// held in place, it would have the browser scroll the columns under it for nothing.
import { afterEach, describe, expect, it } from 'vitest';
import type { GridColumn } from '../src/dom/grid-column';
import type { GridOptions } from '../src/dom/grid-options';
import { GridView } from '../src/dom/grid-view';
import { mount, painted, q, scrollTo, Told, trades, unmountAll, type Trade, styleOf } from './grid-harness';

// Book is pinned in these tests, and both it and Notional edit.
const columns: readonly GridColumn<Trade>[] = [
    { name: 'Book', type: 'text', value: trade => trade.book, width: 120, editable: true },
    { name: 'Notional', type: 'number', value: trade => trade.notional, width: 100, editable: true },
    { name: 'Desk', type: 'text', value: trade => trade.book, width: 100 },
];

// Rows of 24 px under a header of 30; the columns' left edges.
const rowY = (row: number): number => (row * 24) + 5;
const book = 10;
const notional = 130;

const options: GridOptions<Trade> = {
    columns, rows: trades(40), rowHeight: 24, headerHeight: 30, viewportWidth: 300, viewportHeight: 240, pinnedColumnCount: 1,
    onEdit: () => { /* the tests read where the editor stands, not what it commits */ },
};

function mouse(root: HTMLElement, name: string, x: number, y: number): MouseEvent {
    const event = new MouseEvent(name, { bubbles: true, cancelable: true, button: 0, buttons: name === 'mouseup' ? 0 : 1 });
    Object.defineProperty(event, 'offsetX', { value: x });
    Object.defineProperty(event, 'offsetY', { value: y });
    q(root, '.ex-viewport').dispatchEvent(event);
    return event;
}

/** A press on the rows, as the browser lands it: the scroller takes DOM focus by default, unless prevented. */
function press(root: HTMLElement, x: number, y: number): void {
    const down = mouse(root, 'mousedown', x, y);
    if (!down.defaultPrevented) q(root, '.ex-scroller').focus();
    mouse(root, 'mouseup', x, y);
}

/** A key typed where the keyboard is. */
function key(name: string): void {
    const target = document.activeElement;
    if (target === null) throw new Error('Nothing holds the keyboard.');
    target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
}

async function editAt(root: HTMLElement, x: number, row: number): Promise<void> {
    press(root, x, rowY(row));
    await painted();
    key('F2');
    await painted();
    if (root.querySelector('.ex-editor') === null) throw new Error('No Cell Editor opened.');
}

const scroller = (root: HTMLElement): HTMLElement => q(root, '.ex-scroller');
const keyField = (root: HTMLElement): HTMLElement => q(root, '.ex-key-field');

afterEach(unmountAll);

/** Where the scroller stands. */
const offsets = (root: HTMLElement): { top: number; left: number } => ({ top: scroller(root).scrollTop, left: scroller(root).scrollLeft });

/** A key typed in the Cell Editor, as the browser makes it: asked first, then made. */
function typeInEditor(root: HTMLElement, text: string): void {
    const field = q(root, '.ex-editor') as HTMLInputElement;
    field.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data: text }));
    field.value += text;
    field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
}

describe('a scroll the browser makes by itself', () => {
    it('ADR-0204 / KB-45b: while the Cell Editor stands over a column that scrolls, the scroller declares the band and the Pinned Columns as scroll padding', async () => {
        const { root } = mount(options);
        await painted();
        // No edit, no padding: a control of the header's or a Pinned Column's, held in place, is never scrolled for.
        expect(styleOf(scroller(root))).toBe('width: 300px; height: 240px');

        await editAt(root, notional, 2);
        expect(styleOf(scroller(root))).toBe('width: 300px; height: 240px; scroll-padding: 30px 0px 0px 120px');
        // One of the two says it at a time: both would clear the band and the Pinned Columns twice.
        expect(keyField(root).style.scrollMargin).toBe('');

        key('Escape');
        await painted();
        expect(styleOf(scroller(root))).toBe('width: 300px; height: 240px');
        expect(keyField(root).style.scrollMargin).toBe('30px 0px 0px 120px');
    });

    it('ADR-0204 / KB-45b: over a Pinned Column the Cell Editor declares the band alone, so typing in it never scrolls the columns under it', async () => {
        const { root } = mount(options);
        await painted();
        await editAt(root, book, 2);
        expect(q(root, '.ex-editor').parentElement?.className).toBe('ex-editor-pinned');
        expect(styleOf(scroller(root))).toBe('width: 300px; height: 240px; scroll-padding: 30px 0px 0px 0px');
    });

    it('ADR-0204 / KB-45b: the padding is the whole band and the lead of the Row Headings with the Pinned Columns', async () => {
        const { root } = mount({
            ...options, rowHeadings: row => String(row + 1), rowHeadingWidth: 40,
            headerGroups: [{ label: 'Trade', columns: ['Notional', 'Desk'] }],
        });
        await painted();
        await editAt(root, 40 + notional, 2);
        // Two tiers of 30, and 40 of Row Headings before Book's 120.
        expect(scroller(root).style.scrollPadding).toBe('60px 0px 0px 160px');
    });

    it('ADR-0204 / KB-45b: without a header there is no band to clear', async () => {
        const { root } = mount({ ...options, hideHeader: true });
        await painted();
        await editAt(root, notional, 2);
        expect(scroller(root).style.scrollPadding).toBe('0px 0px 0px 120px');
    });

    it('ADR-0204 / KB-45b: with no edit open the Keyboard Field carries the same as its scroll margin, and none sideways over a Pinned Column', async () => {
        const { root } = mount(options);
        await painted();
        press(root, notional, rowY(2));
        await painted();
        expect(document.activeElement).toBe(keyField(root));
        expect(keyField(root).style.scrollMargin).toBe('30px 0px 0px 120px');

        press(root, book, rowY(2));
        await painted();
        expect(keyField(root).parentElement?.className).toBe('ex-key-field-layer ex-key-field-held');
        expect(keyField(root).style.scrollMargin).toBe('30px 0px 0px 0px');
    });

    it('ADR-0220 / KB-45b: the padding changes no box, so an editor opening owes no layout before the grid is settled', async () => {
        const root = document.createElement('div');
        document.body.append(root);
        const told = new Told();
        told.holdLayout = true;
        const view = new GridView(root, options, told);
        told.viewport({ contentWidthPx: 300, contentHeightPx: 240 });
        told.ceiling();
        await painted();
        told.laidOut();
        expect(root.hasAttribute('data-ex-settled')).toBe(true);

        await editAt(root, notional, 2);
        expect(scroller(root).style.scrollPadding).toBe('30px 0px 0px 120px');
        // The page follows the editor in the next frame (ADR-0204), and nothing is laid out again: the grid is
        // settled with no box told.
        told.frame();
        told.clock.advance(0);
        expect(root.hasAttribute('data-ex-settled')).toBe(true);
        view.destroy();
    });
});

// A scroll the user made, with the wheel or the scrollbar, can leave the Focus, or the cell an edit stands on, partly
// under the band or the Pinned Columns. Typing there is a reveal of the grid's own (ADR-0204's section of 2026-12-12):
// the cell is brought whole into the Viewport, clear of both, as Excel scrolls to the active cell when typing begins,
// and as a key typed in an editor does. The browser, left to it, brought in the caret alone.
describe('typing brings its cell clear of the band and the Pinned Columns', () => {
    // Book is pinned, 120 wide; four columns of 100 scroll behind it in a Viewport of 300 under a band of 30.
    const wide: GridOptions<Trade> = {
        ...options,
        columns: [
            ...columns,
            { name: 'Desk 2', type: 'text', value: trade => trade.book, width: 100, editable: true },
            { name: 'Desk 3', type: 'text', value: trade => trade.book, width: 100 },
        ],
    };
    // Notional (column 1) spans 120 to 220 of the content and row 5 spans 120 to 144 of the rows: scrolled 30 across
    // and 130 down, 30 of it stands under Book and 10 under the band.
    const underCovers = { top: 130, left: 30 };
    const revealed = { top: 120, left: 0 };

    it('ADR-0204 / KB-45c: a character typed on a Focus partly under them opens the editor with its cell brought clear', async () => {
        const { root } = mount(wide);
        await painted();
        press(root, notional, rowY(5));
        await painted();
        await scrollTo(root, underCovers.top, underCovers.left);
        expect(offsets(root)).toEqual(underCovers);

        key('7');
        await painted();
        expect(root.querySelector('.ex-editor')).not.toBeNull();
        expect(offsets(root)).toEqual(revealed);
    });

    it('ADR-0204 / KB-45c: F2 and Backspace open the editor with its cell brought clear too', async () => {
        for (const opener of ['F2', 'Backspace']) {
            const { root } = mount(wide);
            await painted();
            press(root, notional, rowY(5));
            await painted();
            await scrollTo(root, underCovers.top, underCovers.left);
            key(opener);
            await painted();
            expect(root.querySelector('.ex-editor'), opener).not.toBeNull();
            expect(offsets(root), opener).toEqual(revealed);
            unmountAll();
        }
    });

    it('ADR-0204 / KB-45c: a Focus wholly in view opens its editor where the rows stand', async () => {
        const { root } = mount(wide);
        await painted();
        press(root, notional, rowY(5));
        await painted();
        await scrollTo(root, 24, 0);
        key('7');
        await painted();
        expect(root.querySelector('.ex-editor')).not.toBeNull();
        expect(offsets(root)).toEqual({ top: 24, left: 0 });
    });

    it('ADR-0204 / KB-45c: a key typed in an editor the wheel took partly under them brings its cell back clear', async () => {
        const { root } = mount(wide);
        await editAt(root, notional, 5);
        expect(offsets(root)).toEqual({ top: 0, left: 0 });
        await scrollTo(root, underCovers.top, underCovers.left);

        typeInEditor(root, 'x');
        await painted();
        expect(offsets(root)).toEqual(revealed);
    });

    it('ADR-0204 / KB-45c: a key typed in a Pinned Column\'s editor brings its row clear of the band and moves no column', async () => {
        const { root } = mount(wide);
        await editAt(root, book, 5);
        await scrollTo(root, underCovers.top, underCovers.left);

        typeInEditor(root, 'x');
        await painted();
        expect(offsets(root)).toEqual({ top: revealed.top, left: underCovers.left });
    });

    it('ADR-0204 / KB-45c: an editor whose row is scrolled out of the painted rows is not chased by a key typed in it (ADR-0011)', async () => {
        const { root } = mount(wide);
        await editAt(root, notional, 5);
        await scrollTo(root, 24 * 30, 0);
        expect(q(root, '.ex-editor').classList.contains('ex-editor-away')).toBe(true);

        typeInEditor(root, 'x');
        await painted();
        expect(offsets(root)).toEqual({ top: 24 * 30, left: 0 });
    });

    it('ADR-0080 / KB-45c: a composition begun on a Focus partly under them brings its cell clear', async () => {
        const { root } = mount(wide);
        await painted();
        press(root, notional, rowY(5));
        await painted();
        await scrollTo(root, underCovers.top, underCovers.left);

        keyField(root).dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
        await painted();
        expect(offsets(root)).toEqual(revealed);
    });
});
