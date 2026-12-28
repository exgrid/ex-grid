// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): Pinned Rows (ADR-0600). The result's first rows stand in a band under the header and
// its last rows in a band at the bottom edge, painted once each wherever the Viewport stands; the rows' layer leaves
// them out of its slice; a press on a band's pixels is its row's; and what cannot hold them is refused by name.
import { afterEach, describe, expect, it } from 'vitest';
import { defined } from '../src/must';
import type { GridSource as GridSourceShape } from '../src/source/grid-source';
import { GridSource } from '../src/source/grid-source';
import { columns, mount, painted, q, scrollTo, styleOf, trades, unmountAll, type Trade } from './grid-harness';

afterEach(unmountAll);

const prefix = (root: HTMLElement): string => root.id.replace(/root$/, '');
// The rows each container holds, by their position in the result.
// A row's position from its first cell's id; a Placeholder, which has no cells, by its aria-rowindex.
const rowsIn = (root: HTMLElement, selector: string): number[] => [...root.querySelectorAll<HTMLElement>(`${selector} > .ex-rows > .ex-row`)].map(row => {
    const cell = row.querySelector('[role="gridcell"]');
    const match = cell === null ? null : /r(\d+)c0$/.exec(cell.id);
    return match === null ? Number(row.getAttribute('aria-rowindex')) - 2 : Number(match[1]);
});
const top = (root: HTMLElement): number[] => rowsIn(root, '.ex-pinned-rows-top');
const bottom = (root: HTMLElement): number[] => rowsIn(root, '.ex-pinned-rows-bottom');
const scrolling = (root: HTMLElement): number[] => rowsIn(root, '.ex-viewport');
// A place on a row of 24 px, from the rows' top.
const rowY = (row: number): number => (row * 24) + 5;
const focus = (root: HTMLElement): string | null => q(root, '.ex-table').getAttribute('aria-activedescendant');

function key(root: HTMLElement, name: string, init: KeyboardEventInit = {}): void {
    root.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }));
}

function press(root: HTMLElement, x: number, y: number): void {
    for (const type of ['mousedown', 'mouseup']) {
        const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'mousedown' ? 1 : 0 });
        Object.defineProperty(event, 'offsetX', { value: x });
        Object.defineProperty(event, 'offsetY', { value: y });
        q(root, '.ex-viewport').dispatchEvent(event);
    }
}

// 1000 trades, 24 px rows, a readable height of 456 px under the 24 px header: 19 rows.
const pinned = (leading: number, trailing: number, count = 1000): ReturnType<typeof mount<Trade>> =>
    mount({ columns, rows: trades(count), rowHeight: 24, headerHeight: 24, viewportHeight: 480, pinnedRowCount: leading, pinnedTrailingRowCount: trailing, showSelectionSummary: false });

describe('Pinned Rows (ADR-0600)', () => {
    it('VZ-20: the bands hold the first and last rows at every scroll position, each painted once, and the scroll height is unchanged', async () => {
        const { root } = pinned(2, 1);
        await painted();
        expect([top(root), bottom(root)]).toEqual([[0, 1], [999]]);
        expect(scrolling(root).some(row => row < 2 || row === 999)).toBe(false);
        expect(q(root, '.ex-spacer').style.getPropertyValue('--ex-spacer-height')).toBe(`${24 + (1000 * 24)}px`);

        await scrollTo(root, 12_000);
        expect([top(root), bottom(root)]).toEqual([[0, 1], [999]]);
        expect(scrolling(root)[0]).toBe(500);

        await scrollTo(root, 1000 * 24 - 456);
        const rows = [...top(root), ...scrolling(root), ...bottom(root)];
        expect([top(root), bottom(root), new Set(rows).size === rows.length]).toEqual([[0, 1], [999], true]);
    });

    it('VZ-20: a result shorter than both counts gives the leading band what there is first, and no row stands twice', async () => {
        const { root } = pinned(2, 2, 3);
        await painted();
        expect([top(root), scrolling(root), bottom(root)]).toEqual([[0, 1], [], [2]]);
    });

    it('ADR-0008, UX-18: an outline against a band stays inside on that side, in the band and beside it, and stands in one layer alone', async () => {
        const { root, told } = pinned(2, 1);
        await painted();
        // The Focus as painted: which layers hold it, and which of its top and bottom stay inside or are the Heading Mark's.
        const stands = (): unknown => [...root.querySelectorAll<HTMLElement>('.ex-focus')].map(box => [
            box.closest('.ex-pinned-rows-top') !== null ? 'top' : box.closest('.ex-pinned-rows-bottom') !== null ? 'bottom' : 'scrolling',
            [...defined(styleOf(box), 'the Focus is placed by its style').matchAll(/--ex-outline-([a-z]+-[tb]): 1/g)].map(side => side[1]),
        ]);
        const pressed = async (y: number): Promise<unknown> => { press(root, 130, y); await painted(); return stands(); };
        expect(await pressed(rowY(0))).toEqual([['top', ['heading-t']]]);
        expect(await pressed(rowY(1))).toEqual([['top', ['in-b']]]);
        expect(await pressed(rowY(2))).toEqual([['scrolling', ['in-t']]]);
        expect(await pressed(rowY(3))).toEqual([['scrolling', []]]);
        // 19 rows are readable, the last of them the band's: row 17 ends on it.
        expect(await pressed(rowY(16))).toEqual([['scrolling', []]]);
        expect(await pressed(rowY(17))).toEqual([['scrolling', ['in-b']]]);
        // Half a row of scrolling lifts it clear of the band.
        await scrollTo(root, 12);
        told.clock.advance(1000);
        await painted();
        expect(stands()).toEqual([['scrolling', []]]);
        await scrollTo(root, 0);
        told.clock.advance(1000);
        await painted();
        expect(await pressed(rowY(18))).toEqual([['bottom', ['in-t', 'in-b']]]);
    });

    it('ADR-0008, UX-18: with no band, an outline against the Viewport\'s bottom edge stays inside until it is scrolled clear', async () => {
        const { root, told } = pinned(0, 0);
        await painted();
        press(root, 130, (18 * 24) + 5);
        await painted();
        const bottomSide = (): string => q(root, '.ex-focus').style.getPropertyValue('--ex-outline-in-b');
        expect(bottomSide()).toBe('1');
        await scrollTo(root, 24);
        told.clock.advance(1000);
        await painted();
        expect(bottomSide()).toBe('');
    });

    it('VZ-22: a press on a band\'s pixels is its Pinned Row\'s cell, wherever the rows stand', async () => {
        const { root, told } = pinned(2, 1);
        await painted();
        await scrollTo(root, 12_000);
        // A fling paints Placeholders until it settles (ADR-0004).
        told.clock.advance(1000);
        await painted();
        // The rows' layer stands at the readable area's top less the slice's offset: a press on its first 48 px under
        // the header is on the leading band, and on its last 24 px on the trailing band.
        const written = /translateY\(round\(nearest, (-?[\d.]+)px/.exec(String(q(root, '.ex-viewport').getAttribute('style')));
        if (written === null) throw new Error('The rows\' layer is placed by a transform (ADR-0053).');
        const layerTop = Number(written[1]) - 12_000;
        press(root, 130, 30 - layerTop);
        await painted();
        expect(focus(root)).toBe(`${prefix(root)}r1c1`);
        press(root, 130, 450 - layerTop);
        await painted();
        expect(focus(root)).toBe(`${prefix(root)}r999c1`);
        press(root, 130, 60 - layerTop);
        await painted();
        expect(focus(root)).toBe(`${prefix(root)}r502c1`);
    });

    it('VZ-22: a press the browser aimed at the scroll content, at a scroll the grid had not heard of yet, is read where it was made', async () => {
        // A script writes the offset and presses at once: the browser hit-tests before the grid paints there, finds the
        // scroll content where the rows' box has not arrived, and reports the scroll only at its next frame (ADR-0012,
        // 2026-10-29 and 2026-12-14). The press reads the scroll first and the content's own offsets then.
        for (const [leading, trailing, readable, row] of [[2, 1, 30, 1], [2, 1, 450, 999], [2, 1, 60, 502], [0, 0, 30, 501]] as const) {
            const { root, told } = pinned(leading, trailing);
            await painted();
            q(root, '.ex-scroller').scrollTop = 12_000;
            for (const type of ['mousedown', 'mouseup']) {
                const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'mousedown' ? 1 : 0 });
                Object.defineProperty(event, 'offsetX', { value: 130 });
                Object.defineProperty(event, 'offsetY', { value: 12_000 + 24 + readable });
                q(root, '.ex-spacer').dispatchEvent(event);
            }
            // The scroll the press read is a fling, which paints Placeholders until it settles (ADR-0004).
            told.clock.advance(1000);
            await painted();
            expect(focus(root), `${String(leading)} and ${String(trailing)} held, ${String(readable)} px under the header`).toBe(`${prefix(root)}r${String(row)}c1`);
            unmountAll();
        }
    });

    it('VZ-21: Ctrl+End and Ctrl+Home take the scrolling rows to their end and start though the row reached is pinned', async () => {
        const { root } = pinned(2, 1);
        await painted();
        press(root, 10, 60);
        await painted();
        key(root, 'End', { ctrlKey: true });
        await painted();
        expect([focus(root), q(root, '.ex-scroller').scrollTop]).toEqual([`${prefix(root)}r999c1`, 1000 * 24 - 456]);
        key(root, 'Home', { ctrlKey: true });
        await painted();
        expect([focus(root), q(root, '.ex-scroller').scrollTop]).toEqual([`${prefix(root)}r0c0`, 0]);
    });

    it('VZ-24: a source that cannot hand the rows, a pager and a count that is no whole number are refused by name', () => {
        const held = GridSource.from(trades(10));
        const withoutPins: GridSourceShape<Trade> = {
            subscribe: listener => held.subscribe(listener),
            snapshot: () => held.snapshot(),
            setColumns: given => { held.setColumns(given); },
            setSorts: sorts => { held.setSorts(sorts); },
            setFilter: filter => { held.setFilter(filter); },
            needRange: range => held.needRange(range),
            rows: (range, signal) => held.rows(range, signal),
            distinctValues: (column, signal) => held.distinctValues(column, signal),
        };
        expect(() => mount({ columns, source: withoutPins, pinnedRowCount: 1 })).toThrow(/has no setPinnedRows \(ADR-0600, section 6\)/);
        expect(() => mount({ columns, rows: trades(10), pinnedTrailingRowCount: 1, pageSize: 5 })).toThrow(/not held under a pager/);
        expect(() => mount({ columns, rows: trades(10), pinnedRowCount: 1.5 })).toThrow(/pinnedRowCount is a whole number of at least 0/);
        expect(() => mount({ columns, rows: trades(10), pinnedTrailingRowCount: -1 })).toThrow(/pinnedTrailingRowCount is a whole number/);
        expect(() => mount({ columns, source: withoutPins, pinnedRowCount: 0 })).not.toThrow();
    });
});
