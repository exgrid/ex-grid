// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a Merged Cell is one cell to select, edit and paint (ADR-0877), where the source says which
// cells are merged. What its pieces look like joined is layer 3's.
// Every character is 10px wide here and the padding 8px, a column 100px and a row 24px, under a header of 24px.
import { afterEach, describe, expect, it } from 'vitest';
import { CellTextMetrics } from '../src/columns/cell-text-metrics';
import type { GridColumn } from '../src/dom/grid-column';
import type { GridOptions } from '../src/dom/grid-options';
import { MergedRanges } from '../src/selection/merged-ranges';
import { selectionRange } from '../src/selection/range';
import { GridSource, type GridSourceState } from '../src/source/grid-source';
import { mount, painted, q, scrollTo, unmountAll, type Told } from './grid-harness';

afterEach(unmountAll);

type Cells = Readonly<Record<string, string | number>>;
const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];
const columns: GridColumn<Cells>[] = letters.map(name => ({ name, type: 'text', value: (row: Cells) => row[name], width: 100, editable: true }));
const cellType = (row: Cells, column: GridColumn<Cells>): 'number' | 'text' => (typeof row[column.name] === 'number' ? 'number' : 'text');

/** A source whose merges a test sets: it answers a covered cell with its merge's first, as a Consumer does. */
class Merging {
    readonly #rows: readonly Cells[];
    readonly #inner: GridSource<Cells>;
    readonly #listeners = new Set<() => void>();
    #merged: MergedRanges;
    #state: GridSourceState<Cells>;

    constructor(rows: readonly Cells[], merged: MergedRanges) {
        this.#rows = rows;
        this.#merged = merged;
        this.#inner = GridSource.from(this.#answering());
        this.#state = this.#read();
    }

    #answering(): readonly Cells[] {
        return this.#rows.map((row, index) => {
            const answers: Record<string, string | number> = { ...row };
            letters.forEach((name, column) => {
                const range = this.#merged.at({ row: index, column });
                const from = range === undefined ? undefined : letters[range.leftColumn];
                if (range === undefined || from === undefined) return;
                const held = this.#rows[range.topRow]?.[from];
                if (held === undefined) delete answers[name];
                else answers[name] = held;
            });
            return answers;
        });
    }

    #read(): GridSourceState<Cells> {
        return { ...this.#inner.snapshot(), mergedCells: this.#merged };
    }

    get source(): GridSource<Cells> {
        const inner = this.#inner;
        return {
            subscribe: listener => {
                const stop = inner.subscribe(() => { this.#state = this.#read(); listener(); });
                this.#listeners.add(listener);
                return () => { stop(); this.#listeners.delete(listener); };
            },
            snapshot: () => this.#state,
            setColumns: asked => { inner.setColumns(asked); },
            setSorts: sorts => { inner.setSorts(sorts); },
            setFilter: filter => { inner.setFilter(filter); },
            setPinnedRows: (leading, trailing) => { inner.setPinnedRows?.(leading, trailing); },
            needRange: range => inner.needRange(range),
            rows: (range, signal) => inner.rows(range, signal),
            distinctValues: (column, signal) => inner.distinctValues(column, signal),
        };
    }

    merge(merged: MergedRanges): void {
        this.#merged = merged;
        this.#state = this.#read();
        for (const listener of this.#listeners) listener();
    }
}

const merges = (...ranges: readonly (readonly [number, number, number, number])[]): MergedRanges =>
    MergedRanges.of(ranges.map(([top, left, rows, across]) => selectionRange(top, left, rows, across)));
const blank = (count: number): Cells[] => Array.from({ length: count }, () => ({}));
const withCell = (rows: readonly Cells[], row: number, held: Cells): Cells[] => rows.map((cells, index) => (index === row ? held : cells));

const grid = (rows: readonly Cells[], merged: MergedRanges, options: Partial<GridOptions<Cells>> = {}): ReturnType<typeof mount<Cells>> & { readonly merging: Merging } => {
    const merging = new Merging(rows, merged);
    return {
        ...mount<Cells>({
            columns, source: merging.source, cellMetrics: new CellTextMetrics({ digitWidthPx: 10, cellHorizontalPaddingPx: 8 }), rowHeight: 24, headerHeight: 24,
            viewportWidth: 512, viewportHeight: 240, showSelectionSummary: false, cellType, onEdit: () => { /* nothing is committed here */ }, ...options,
        }), merging,
    };
};

/** Scrolls, and lets the grid come to rest, when it paints the cells again. */
async function scrolled({ root, told }: { readonly root: HTMLElement; readonly told: Told }, top: number, left = 0): Promise<void> {
    await scrollTo(root, top, left);
    told.clock.advance(1000);
    await painted();
}
const cellAt = (root: HTMLElement, row: number, column: number): HTMLElement => q(root, `[id$="r${row}c${column}"]`);
const styleOf = (root: HTMLElement, selector: string): string => String(q(root, selector).getAttribute('style'));
const boxOf = (cell: HTMLElement): readonly number[] => {
    const { left, top, width, height } = q(cell, '.ex-merged-text').style;
    return [left, top, width, height].map(length => Number.parseFloat(length));
};
const naming = (root: HTMLElement): string => String(q(root, '.ex-key-field').getAttribute('aria-activedescendant')).replace(/^.*(r\d+c\d+)$/u, '$1');
const offsets = (root: HTMLElement): readonly [number, number] => [q(root, '.ex-scroller').scrollTop, q(root, '.ex-scroller').scrollLeft];
function key(root: HTMLElement, name: string, init: KeyboardEventInit = {}): void {
    q(root, '.ex-key-field').dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }));
}
/** A press `x` pixels across, 4 pixels into the row `row`. */
function press(root: HTMLElement, x: number, row: number): void {
    const y = ((row - Number(q(root, '.ex-viewport').dataset['exFirstRow'])) * 24) + 4;
    for (const type of ['mousedown', 'mouseup']) {
        const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'mousedown' ? 1 : 0 });
        Object.defineProperty(event, 'offsetX', { value: x });
        Object.defineProperty(event, 'offsetY', { value: y });
        q(root, '.ex-viewport').dispatchEvent(event);
    }
    q(root, '.ex-key-field').focus();
}

describe('How a Merged Cell is painted (ADR-0877)', () => {
    it('VZ-81 / ADR-0877: every painted cell of a merge holds the merge\'s whole box, moved by the distance between the two', async () => {
        const { root } = grid(withCell(blank(20), 1, { B: 'Total' }), merges([1, 1, 2, 3]));
        await painted();
        expect(boxOf(cellAt(root, 1, 1))).toEqual([0, 0, 300, 24]);
        expect(boxOf(cellAt(root, 1, 3))).toEqual([-200, 0, 300, 24]);
        expect(boxOf(cellAt(root, 2, 2))).toEqual([-100, -24, 300, 24]);
        // The cells beside it are painted as ever.
        expect(cellAt(root, 1, 4).querySelector('.ex-merged-text')).toBeNull();
    });

    it('VZ-81 / ADR-0877: no gridline is drawn inside it, and the rules of its outer edge are its last cells\'', async () => {
        const { root } = grid(blank(20), merges([1, 1, 2, 3]));
        await painted();
        const classes = (row: number, column: number): string[] => [...cellAt(root, row, column).classList].filter(name => name.startsWith('ex-merged'));
        expect(classes(1, 1)).toEqual(['ex-merged', 'ex-merged-rows', 'ex-merged-on', 'ex-merged-down']);
        expect(classes(1, 3)).toEqual(['ex-merged', 'ex-merged-rows', 'ex-merged-down']);
        expect(classes(2, 3)).toEqual(['ex-merged', 'ex-merged-rows']);
        expect(classes(0, 1)).toEqual([]);
    });

    it('VZ-81 / ADR-0877: its text is judged by the whole width: a number its first column has no room for is shown', async () => {
        const rows = withCell(blank(20), 0, { A: 123456789012 });
        const { root, merging } = grid(rows, merges([0, 0, 1, 2]));
        await painted();
        expect(cellAt(root, 0, 0).textContent).toBe('123456789012');
        merging.merge(MergedRanges.none);
        await painted();
        expect(cellAt(root, 0, 0).textContent).toMatch(/^#+$/u);
        expect(cellAt(root, 0, 0).getAttribute('aria-label')).toBe('123456789012');
    });

    it('VZ-81 / ADR-0877, ADR-0771: its Cell Bar, icon and mark lie over the whole of it, in every painted cell, and its text makes room for the icon', async () => {
        const appearance = {
            bar: { from: 0, to: 0.5, colour: 0x63_8E_C6 }, icon: { label: 'up arrow', paths: [{ d: 'M8 2 L14 8 H2 Z', fill: 0x00_B0_50 }] }, mark: { colour: 0xC0_00_00, label: 'Note' },
        } as const;
        const shown = MergedRanges.of([selectionRange(1, 1, 2, 3)]);
        const { root } = grid(withCell(blank(20), 1, { B: 'Total' }), shown, { cellAppearance: (row, column) => (row['B'] === 'Total' && 'BCD'.includes(column.name) ? appearance : {}) });
        await painted();
        const drawnIn = (row: number, column: number): readonly unknown[] => {
            const { left, top, width, height } = q(cellAt(root, row, column), '.ex-merged-drawing').style;
            return [left, top, width, height, ...['.ex-cell-bar', '.ex-cell-icon', '.ex-cell-mark'].map(part => cellAt(root, row, column).querySelectorAll(`.ex-merged-drawing > ${part}`).length)];
        };
        expect(drawnIn(1, 1)).toEqual(['0px', '0px', '300px', '48px', 1, 1, 1]);
        expect(drawnIn(2, 3)).toEqual(['-200px', '-24px', '300px', '48px', 1, 1, 1]);
        expect(cellAt(root, 1, 1).getAttribute('aria-label')).toBe('Total, up arrow, Note');
        expect(q(cellAt(root, 1, 1), '.ex-merged-text').style.paddingLeft).not.toBe('');
    });

    it('VZ-82 / ADR-0877: its first cell alone is a cell to a screen reader, and says how far it reaches', async () => {
        const { root } = grid(withCell(blank(20), 1, { B: 'Total' }), merges([1, 1, 2, 3]));
        await painted();
        const first = cellAt(root, 1, 1);
        expect([first.textContent, first.getAttribute('aria-colspan'), first.getAttribute('aria-rowspan'), first.getAttribute('aria-hidden')]).toEqual(['Total', '3', '2', null]);
        const covered = cellAt(root, 2, 2);
        expect([covered.textContent, covered.getAttribute('aria-hidden')]).toEqual(['', 'true']);
    });

    it('VZ-81 / ADR-0004 / ADR-0877: one taller than the Viewport costs the rows on screen, and shows its part with its first row away', async () => {
        const mounted = grid(withCell(blank(1000), 2, { A: 'Long' }), merges([2, 0, 900, 1]));
        const { root } = mounted;
        await painted();
        await scrolled(mounted, 4800);
        expect(cellAt(root, 205, 0).querySelector('.ex-merged-text')).not.toBeNull();
        expect(boxOf(cellAt(root, 205, 0))[1]).toBe(-203 * 24);
        expect(root.querySelectorAll('.ex-merged-text').length).toBeLessThan(30);
        expect(root.querySelector('[id$="r2c0"]')).toBeNull();
    });

    it('VZ-81 / ADR-0877: a merge taken away or made repaints the rows it crosses, and no others', async () => {
        const { root, merging } = grid(blank(20), MergedRanges.none);
        await painted();
        const before = [0, 1, 2, 3].map(row => cellAt(root, row, 0));
        merging.merge(merges([1, 0, 2, 2]));
        await painted();
        expect([0, 1, 2, 3].map((row, at) => cellAt(root, row, 0) === before[at])).toEqual([true, false, false, true]);
    });

    it('ADR-0877: a merge that reaches past the rows or the columns is refused, not drawn in part', async () => {
        expect(() => grid(blank(5), merges([3, 0, 4, 1]))).toThrow(RangeError);
        await painted();
    });
});

// The box of the editor over a Merged Cell of so many rows, whose text stands in the middle of it.
async function tallStyle(rows: number): Promise<string> {
    const { root } = grid(withCell(blank(100), 1, { A: '42' }), merges([1, 0, rows, 1]), { cellLayout: () => ({ verticalAlign: 'center' }) });
    await painted();
    press(root, 50, 1);
    key(root, 'F2');
    await painted();
    return String(q(root, '.ex-editor').getAttribute('style'));
}

describe('A Merged Cell is one cell to select and to edit (ADR-0877)', () => {
    it('VZ-80 / ADR-0877: a press on any part of it puts the Focus on its first cell, and the Focus is painted round all of it', async () => {
        const { root } = grid(withCell(blank(20), 1, { B: 'Total' }), merges([1, 1, 2, 3]));
        await painted();
        press(root, 350, 2);
        await painted();
        expect(naming(root)).toBe('r1c1');
        const box = styleOf(root, '.ex-focus');
        expect(box).toContain('left: 100px; top: 24px; width: 300px; height: 48px');
    });

    it('VZ-82 / ADR-0877: the Cell Editor lies over all of it', async () => {
        const { root } = grid(withCell(blank(20), 1, { B: 'Total' }), merges([1, 1, 2, 3]));
        await painted();
        press(root, 350, 2);
        key(root, 'F2');
        await painted();
        const editor = q(root, 'textarea.ex-editor, .ex-editor');
        expect((editor as HTMLTextAreaElement).value).toBe('Total');
        expect(String(editor.getAttribute('style'))).toMatch(/width: 300px; height: 48px/u);
    });

    it('VZ-82 / ADR-0877: in one taller than the rows on screen the editor\'s line stands at the top, whatever the cell\'s stands at', async () => {
        // Nine rows show. In the middle of five rows, 48px down; in fifty, at the top, with a line's room in its box.
        expect(await tallStyle(5)).toContain('padding-top: 48px');
        const cut = await tallStyle(50);
        expect(cut).not.toContain('padding-top');
        const lengths = /height: (\d+)px.*padding-bottom: (\d+)px/u.exec(cut);
        expect(Number(lengths?.[1]) - Number(lengths?.[2])).toBe(24);
    });

    it('VZ-82 / ADR-0877: over one that runs on below the Pinned Rows the editor stands in their part of it, and the rest shows no text of its own', async () => {
        const { root } = grid(withCell(blank(100), 1, { A: 'x', B: 'Down the frozen edge' }), merges([1, 1, 4, 1]), {
            pinnedRowCount: 3, cellLayout: () => ({ verticalAlign: 'bottom' }),
        });
        await painted();
        press(root, 150, 1);
        key(root, 'F2');
        await painted();
        // Rows 1 and 2 of the merge are in the band of three, its line at the bottom of them.
        expect(q(root, '.ex-pinned-rows .ex-editor').getAttribute('style')).toMatch(/height: 48px.*padding-top: 24px/u);
        expect([3, 4].map(row => cellAt(root, row, 1).classList.contains('ex-overhang-edited'))).toEqual([true, true]);
        key(root, 'Escape');
        await painted();
        expect(cellAt(root, 3, 1).classList.contains('ex-overhang-edited')).toBe(false);
    });

    it('VZ-82 / ADR-0877: over one that runs on past the Pinned Columns, an edit brings the rest of it beside them', async () => {
        const mounted = grid(withCell(blank(20), 1, { A: 'Across the frozen edge' }), merges([1, 0, 1, 5]), { pinnedColumnCount: 2, viewportWidth: 512 });
        const { root } = mounted;
        await painted();
        await scrolled(mounted, 0, 250);
        press(root, 50, 0);
        key(root, 'ArrowDown');
        await painted();
        expect(offsets(root)[1]).toBe(250);
        key(root, 'F2');
        await painted();
        expect(offsets(root)[1]).toBe(0);
    });

    it('VZ-82 / ADR-0877: with its first cell scrolled away, the first of its cells on screen names it to a screen reader, until the first is back', async () => {
        const mounted = grid(withCell(blank(1000), 2, { A: 'Long' }), merges([2, 0, 900, 1]));
        const { root } = mounted;
        await painted();
        press(root, 50, 2);
        await painted();
        expect(naming(root)).toBe('r2c0');
        await scrolled(mounted, 4800);
        expect(naming(root)).toBe('r200c0');
        const standing = cellAt(root, 200, 0);
        expect([standing.getAttribute('aria-hidden'), standing.getAttribute('aria-label')]).toEqual([null, 'Long']);
        expect(cellAt(root, 201, 0).getAttribute('aria-hidden')).toBe('true');
        await scrolled(mounted, 0);
        expect(naming(root)).toBe('r2c0');
        expect(cellAt(root, 3, 0).getAttribute('aria-hidden')).toBe('true');
    });
});

describe('A Merged Cell a key comes to is shown whole where there is room (ADR-0877)', () => {
    it('VZ-80 / ADR-0877: one a key comes to is shown to its last row', async () => {
        // Nine rows show; the merge is rows 9 to 12.
        const { root } = grid(blank(100), merges([9, 0, 4, 1]));
        await painted();
        press(root, 50, 8);
        key(root, 'ArrowDown');
        await painted();
        expect(naming(root)).toBe('r9c0');
        expect(offsets(root)[0]).toBeGreaterThanOrEqual((13 * 24) - 216);
        expect(offsets(root)[0]).toBeLessThanOrEqual(9 * 24);
    });

    it('VZ-80 / ADR-0877: and from below, to its first', async () => {
        const mounted = grid(blank(100), merges([9, 0, 4, 1]));
        const { root } = mounted;
        await painted();
        await scrolled(mounted, 13 * 24);
        press(root, 50, 13);
        key(root, 'ArrowUp');
        await painted();
        expect(naming(root)).toBe('r9c0');
        expect(offsets(root)[0]).toBe(9 * 24);
    });

    it('VZ-80 / ADR-0877: one taller than the Viewport stays where it is while a part of it shows, and is shown from its start to be edited', async () => {
        const mounted = grid(blank(1000), merges([20, 0, 500, 1]));
        const { root } = mounted;
        await painted();
        await scrolled(mounted, 100 * 24);
        press(root, 50, 103);
        await painted();
        key(root, 'ArrowRight');
        key(root, 'ArrowLeft');
        await painted();
        expect(offsets(root)[0]).toBe(100 * 24);
        key(root, 'F2');
        await painted();
        expect(offsets(root)[0]).toBe(20 * 24);
    });

    it('VZ-80 / ADR-0877: across too: one wider than the columns on screen is left while a part of it shows', async () => {
        const mounted = grid(blank(10), merges([1, 0, 1, 10]), { viewportWidth: 312 });
        const { root } = mounted;
        await painted();
        await scrolled(mounted, 0, 400);
        press(root, 450, 0);
        key(root, 'ArrowDown');
        await painted();
        expect(offsets(root)[1]).toBe(400);
        expect(styleOf(root, '.ex-focus')).toContain('width: 1000px');
    });
});
