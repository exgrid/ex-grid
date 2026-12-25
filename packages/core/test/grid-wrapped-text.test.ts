// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a column whose text wraps (ADR-0872). The grid breaks its lines and tells its source how
// tall each row stands to show them; the source names the heights; the painted cell holds the lines its row has room for.
// Every character is 10px wide here and the padding 8px, so a column of 117px holds ten characters: 117 less the padding
// and the pixel its edge may be painted short by.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CellTextMetrics } from '../src/columns/cell-text-metrics';
import { WrapGeometry } from '../src/columns/wrapped-text';
import type { GridColumn } from '../src/dom/grid-column';
import type { GridOptions } from '../src/dom/grid-view';
import { GridSource } from '../src/source/grid-source';
import type { GridRowFit } from '../src/source/row-fit';
import type { InMemoryGridSource, InMemorySourceOptions } from '../src/source/in-memory-source';
import { mount, painted, q, rowsOf, scrollTo, unmountAll } from './grid-harness';

afterEach(unmountAll);

interface Note { readonly id: number; readonly note: string; readonly next?: string; readonly tall?: number }

const metrics = new CellTextMetrics({ digitWidthPx: 10, cellHorizontalPaddingPx: 8 });
const id: GridColumn<Note> = { name: 'Id', type: 'number', value: row => row.id, width: 60 };
const note: GridColumn<Note> = { name: 'Note', type: 'text', value: row => row.note, width: 117, wrap: true };
const next: GridColumn<Note> = { name: 'Next', type: 'text', value: row => row.next, width: 117, wrap: { maxLines: 2 } };
const notes = (...texts: readonly string[]): readonly Note[] => texts.map((text, i) => ({ id: i, note: text }));
const sourceOf = (rows: readonly Note[], options: InMemorySourceOptions<Note> = {}): InMemoryGridSource<Note> => GridSource.from(rows, options);
const grid = (source: GridOptions<Note>['source'], options: Partial<GridOptions<Note>> = {}): ReturnType<typeof mount<Note>> =>
    mount<Note>({ columns: [id, note, next], ...(source === undefined ? {} : { source }), cellMetrics: metrics, viewportWidth: 600, viewportHeight: 480, showSelectionSummary: false, ...options });

/** The same rows over a source of a Consumer's own that fits none. */
const unfitted = (inner: InMemoryGridSource<Note>): NonNullable<GridOptions<Note>['source']> => ({
    subscribe: listener => inner.subscribe(listener), snapshot: () => inner.snapshot(), setColumns: columns => { inner.setColumns(columns); },
    setSorts: sorts => { inner.setSorts(sorts); }, setFilter: filter => { inner.setFilter(filter); }, needRange: range => inner.needRange(range),
    rows: (range, signal) => inner.rows(range, signal), distinctValues: (column, signal) => inner.distinctValues(column, signal),
});

const heights = (root: HTMLElement): string[] => rowsOf(root).map(row => row.style.height);
const cellAt = (root: HTMLElement, row: number, column: number): HTMLElement => q(root, `[id$="r${row}c${column}"]`);
const linesAt = (root: HTMLElement, row: number, column = 1): string[] => cellAt(root, row, column).textContent.split('\n');

const over = (column: Partial<GridColumn<Note>>): (() => unknown) => () => grid(sourceOf(notes('a')), { columns: [{ ...note, ...column }] });

describe('A column whose text wraps (ADR-0872)', () => {
    it('ADR-0872: the text is broken over lines and its row is as tall as they are, the others at the grid\'s height', async () => {
        const { root } = grid(sourceOf(notes('short', 'The quick brown fox jumps', 'two\nlines')));
        await painted();
        expect(heights(root)).toEqual(['', '68px', '48px']);
        expect(linesAt(root, 1)).toEqual(['The quick', 'brown fox', 'jumps']);
        expect(linesAt(root, 2)).toEqual(['two', 'lines']);
        expect(cellAt(root, 1, 1).classList.contains('ex-wrapped')).toBe(true);
        expect(cellAt(root, 1, 1).style.getPropertyValue('--ex-lines-top')).toBe('4px');
        expect(root.style.getPropertyValue('--ex-line-pitch')).toBe('20px');
        // Three rows' worth of height: 28 + 68 + 48 under a 28 px header.
        expect(q(root, '.ex-spacer').style.getPropertyValue('--ex-spacer-height')).toBe('172px');
    });

    it('ADR-0872 / ADR-0033: a cell broken over lines is named by its value, and one on its own line by its text', async () => {
        const { root } = grid(sourceOf(notes('The quick brown fox', 'short')));
        await painted();
        expect(cellAt(root, 0, 1).getAttribute('aria-label')).toBe('The quick brown fox');
        expect(cellAt(root, 1, 1).hasAttribute('aria-label')).toBe(false);
    });

    it('ADR-0872: a row grows for no more lines than maxLines, and shows more where another column makes it taller', async () => {
        const { root } = grid(sourceOf([
            { id: 0, note: '', next: 'aaaa bbbb cccc dddd eeee ffff' },
            { id: 1, note: 'one\ntwo\nthree', next: 'aaaa bbbb cccc dddd eeee ffff' },
        ]));
        await painted();
        expect(heights(root)).toEqual(['48px', '68px']);
        // The last line runs on, for the ellipsis to cut.
        expect(linesAt(root, 0, 2)).toEqual(['aaaa bbbb', 'cccc dddd eeee ffff']);
        expect(linesAt(root, 1, 2)).toEqual(['aaaa bbbb', 'cccc dddd', 'eeee ffff']);
    });

    it('ADR-0872 / ADR-0870: a height of the row\'s own comes before its text\'s, and the lines are the ones it has room for', async () => {
        const { root } = grid(sourceOf([{ id: 0, note: 'a\nb\nc\nd', tall: 50 }, { id: 1, note: 'a\nb', tall: 100 }, { id: 2, note: 'a b', tall: 12 }], { rowHeightOf: row => row.tall }));
        await painted();
        expect(heights(root)).toEqual(['50px', '100px', '12px']);
        expect(linesAt(root, 0)).toEqual(['a', 'b …']);
        expect(linesAt(root, 1)).toEqual(['a', 'b']);
        // A row lower than the grid's shows its one line in its middle, as every cell of it does.
        expect(cellAt(root, 2, 1).classList.contains('ex-wrapped')).toBe(false);
    });

    it('ADR-0872 / ADR-0871: a height taken back gives the row its text\'s again, and its cells the lines for it', async () => {
        const given = new Map<number, number>([[0, 48]]);
        const source = sourceOf(notes('a\nb\nc'), { rowHeightOf: row => given.get(row.id) });
        const { root } = grid(source);
        await painted();
        expect(heights(root)).toEqual(['48px']);
        given.clear();
        source.rowHeightsChanged();
        await painted();
        expect(heights(root)).toEqual(['68px']);
        expect(linesAt(root, 0)).toEqual(['a', 'b', 'c']);
    });

    it('ADR-0872 / ADR-0003: a row whose height did not move is not painted again, whatever the others\' do', async () => {
        const given = new Map<number, number>();
        const source = sourceOf(notes('one', 'a\nb\nc'), { rowHeightOf: row => given.get(row.id) });
        const { root } = grid(source);
        await painted();
        const cell = cellAt(root, 1, 1);
        given.set(0, 60);
        source.rowHeightsChanged();
        await painted();
        expect(heights(root)).toEqual(['60px', '68px']);
        expect(cellAt(root, 1, 1)).toBe(cell);
    });

    it('ADR-0872: a column given another width breaks its text there and its rows follow, the top row kept', async () => {
        const rows = notes(...Array.from({ length: 200 }, () => 'The quick brown fox'));
        const source = sourceOf(rows);
        const { root, view } = grid(source, { viewportHeight: 200 });
        await painted();
        await scrollTo(root, 48 * 50);
        const narrow = { columns: [id, { ...note, width: 77 }, next], source, cellMetrics: metrics, viewportWidth: 600, viewportHeight: 200, showSelectionSummary: false };
        view.update(narrow);
        await painted();
        // Row 50, the 52nd of the table with its header, is still the first.
        expect(rowsOf(root).map(row => [row.getAttribute('aria-rowindex'), row.style.height]).slice(0, 2)).toEqual([['52', '88px'], ['53', '88px']]);
        expect(q(root, '.ex-scroller').scrollTop).toBe(88 * 50);
        const { root: afresh } = mount<Note>({ ...narrow, source: sourceOf(rows) });
        await painted();
        expect(linesAt(afresh, 0)).toEqual(['The', 'quick', 'brown', 'fox']);
    });

    it('ADR-0872: an edited row is counted afresh, and its text is asked of no other row again', async () => {
        const value = vi.fn<(row: Note) => string>(row => row.note);
        const rows = notes('a', 'b', 'c');
        const source = sourceOf(rows);
        const { root } = grid(source, { columns: [{ ...note, value }] });
        await painted();
        value.mockClear();
        source.replaceRow(rows[1] as Note, { id: 1, note: 'b\nand more' });
        // Counted before the grid paints: once for the row that changed.
        expect(value.mock.calls.map(([row]) => row.id)).toEqual([1]);
        await painted();
        expect(heights(root)).toEqual(['', '48px', '']);
    });

    it('ADR-0872 / ADR-0711: a Sort and a Filter move the heights with their rows', async () => {
        const source = sourceOf(notes('b\nb', 'a', 'c\nc\nc'));
        const { root } = grid(source);
        await painted();
        source.setSorts([{ column: 'Note', direction: 'descending' }]);
        await painted();
        expect(heights(root)).toEqual(['68px', '48px', '']);
    });

    it('ADR-0872 / ADR-0050: a bold cell is broken by the bold widths, counted and painted', async () => {
        const wide = new CellTextMetrics({
            digitWidthPx: 10, cellHorizontalPaddingPx: 8, wideWidthPx: 10, narrowWidthPx: 10, fullWidthPx: 20,
            boldWideWidthPx: 12, boldDigitWidthPx: 12, boldNarrowWidthPx: 12, otherWidthPx: 10, boldOtherWidthPx: 12,
        });
        const bold = { bold: true } as const;
        const plain = {} as const;
        const { root } = grid(sourceOf(notes('aaaaa bbbb', 'aaaaa bbbb')), { columns: [note], cellMetrics: wide, cellAppearance: row => (row.id === 1 ? bold : plain) });
        await painted();
        expect(heights(root)).toEqual(['', '48px']);
        expect(linesAt(root, 1, 0)).toEqual(['aaaaa', 'bbbb']);
    });

    it('ADR-0872: a row holds as many lines as its own height fits, and grows past them', async () => {
        const { root } = grid(sourceOf(notes('a', 'a\nb', 'a\nb\nc')), { rowHeight: 48 });
        await painted();
        expect(heights(root)).toEqual(['', '', '68px']);
        expect([0, 1, 2].map(row => cellAt(root, row, 1).style.getPropertyValue('--ex-lines-top'))).toEqual(['14px', '4px', '4px']);
    });

    it('ADR-0872: over a source that cannot fit its rows they keep the grid\'s height, and the cells show what they hold', async () => {
        const inner = sourceOf(notes('a\nb\nc'));
        const { root } = grid(unfitted(inner));
        await painted();
        expect(heights(root)).toEqual(['']);
        expect(linesAt(root, 0)).toEqual(['a …']);
    });

    it('ADR-0872: the source is told the fit once while nothing it answers by moved, afresh when a width does, and none once nothing wraps', async () => {
        const inner = sourceOf(notes('a'));
        const told: (GridRowFit<Note> | undefined)[] = [];
        const spied: GridOptions<Note>['source'] = { ...unfitted(inner), setRowFit: fit => { told.push(fit); } };
        const { view } = grid(spied, { columns: [id, note] });
        await painted();
        const again = (columns: readonly GridColumn<Note>[]): void => {
            view.update({ columns, source: spied, cellMetrics: metrics, viewportWidth: 600, viewportHeight: 480, showSelectionSummary: false });
        };
        again([{ ...id, width: 90 }, { ...note }]);
        expect(told.length).toBe(1);
        expect(told[0]?.terms).toMatchObject({ rowHeightPx: 28, linePitchPx: 20, linesInRow: 1, columns: [{ column: 'Note', roomPx: 100 }], text: { digitWidthPx: 10 } });
        expect(told[0]?.terms.columns[0]).not.toHaveProperty('maxLines');
        again([id, { ...note, width: 90 }]);
        expect(told.length).toBe(2);
        again([id, { ...note, wrap: false }]);
        expect(told.slice(2)).toEqual([undefined]);
    });

    it('ADR-0872: a source replaced, and one whose grid goes, fits its rows to nothing, for the grid that shows it next may wrap none', async () => {
        const first = sourceOf(notes('two\nlines'));
        const { view } = grid(first);
        await painted();
        expect(first.snapshot().rowHeights?.runs()).toEqual([{ row: 0, count: 1, heightPx: 48 }]);

        const second = sourceOf(notes('three\nmore\nlines'));
        view.update({ columns: [id, note], source: second, cellMetrics: metrics, viewportWidth: 600, viewportHeight: 480, showSelectionSummary: false });
        expect(first.snapshot().rowHeights).toBeUndefined();
        expect(second.snapshot().rowHeights?.runs()).toEqual([{ row: 0, count: 1, heightPx: 68 }]);

        view.destroy();
        expect(second.snapshot().rowHeights).toBeUndefined();
    });

    it('ADR-0872 / ADR-0016: Size to fit gives a wrapped column the width of the longest line its texts themselves break into', async () => {
        const onColumnWidthChanged = vi.fn<NonNullable<GridOptions<Note>['onColumnWidthChanged']>>();
        const { root } = grid(sourceOf(notes('one two three\nfour', 'five')), { onColumnWidthChanged });
        await painted();
        const grip = root.querySelectorAll('.ex-resize-grip')[1];
        if (grip === undefined) throw new Error('A column that can be resized has a grip.');
        grip.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
        // 13 characters, the padding twice, and the pixel.
        expect(onColumnWidthChanged.mock.calls).toEqual([[{ column: 'Note', widthPx: 147 }]]);
    });

    it('ADR-0872 / ADR-0870: rows whose text asks for more than a grid can scroll stop at the lines there is room for, and the grid is drawn', async () => {
        // Two hundred thousand rows of forty lines are 162 million pixels; each may stand 671 px, which holds 33 lines.
        const text = Array.from({ length: 40 }, (_, i) => String(i)).join('\n');
        const { root } = grid(sourceOf(Array.from({ length: 200_000 }, (_, i) => ({ id: i, note: text }))), { columns: [note] });
        await painted();
        expect(new Set(heights(root))).toEqual(new Set(['668px']));
        expect(linesAt(root, 0, 0).slice(-2)).toEqual(['31', '32 …']);
    });

    it('ADR-0872 / ADR-0630: a grid given no font has the one it paints in measured for its lines, and its #### judged as before', async () => {
        const { root, told } = mount<Note>({ columns: [note], rows: notes('iiiiiiiiiiiiii', 'WWWWWW WWWWWW'), viewportWidth: 600, viewportHeight: 480, showSelectionSummary: false },
            { glyphWidth: (glyph, key) => key.sizePx * (glyph === 'W' ? 1 : 0.25) });
        await painted();
        expect(told.fontReads).toEqual([{ sizePx: 14, family: 'system-ui, sans-serif' }]);
        expect(told.fontListeners).toBe(1);
        expect(root.style.getPropertyValue('--ex-font-family')).toBe('');
        expect(root.getAttribute('style')).toContain('font-kerning: normal');
        expect(linesAt(root, 0, 0)).toEqual(['iiiiiiiiiiiiii']);
        expect(linesAt(root, 1, 0)).toEqual(['WWWWWW', 'WWWWWW']);
    });

    it('ADR-0872 / ADR-0860 / ADR-0771: the lines are broken in the room a deeper row\'s toggle, a Cell Icon and a button inside its cell leave', async () => {
        // Ten characters fit the cell alone. The toggle's place takes 20 px a level, the icon 20 and the button 20.
        const text = 'aaaa bbbb';
        const rows = [0, 1, 2, 3].map(at => ({ id: at, note: text }));
        const deep = grid(sourceOf(rows), {
            rowToggleColumn: 'Note', rowOpen: () => undefined, onRowToggled: vi.fn<() => void>(), rowDepth: row => row.id, columns: [id, { ...note, width: 137 }],
        });
        await painted();
        expect(heights(deep.root)).toEqual(['', '48px', '48px', '48px']);
        expect(linesAt(deep.root, 0)).toEqual([text]);
        expect(linesAt(deep.root, 1)).toEqual(['aaaa', 'bbbb']);
        const beside = grid(sourceOf(rows), {
            cellAppearance: (row, column) => (row.id === 1 && column.name === 'Note' ? { icon: { label: 'up arrow', paths: [{ d: 'M8 2 L14 8 H2 Z', fill: 0x00B050 }] } } : {}),
            cellButton: (row, column) => (row.id < 2 || column.name !== 'Note' ? undefined : { label: 'Choices', atFocus: row.id === 3 }),
        });
        await painted();
        // A button beside its cell takes nothing of it (ADR-0774).
        expect(heights(beside.root)).toEqual(['', '48px', '48px', '']);
    });

    it('ADR-0872 / ADR-0859: the pointer resting on a cell with more lines than its row shows is told the whole text, and on one with room is not', async () => {
        const long = 'aaaa bbbb cccc dddd eeee ffff';
        const { root, told } = grid(sourceOf([{ id: 0, note: long, next: long }]));
        await painted();
        const rest = async (x: number): Promise<string | undefined> => {
            const event = new MouseEvent('mousemove', { bubbles: true });
            Object.defineProperty(event, 'offsetX', { value: x });
            Object.defineProperty(event, 'offsetY', { value: 40 });
            q(root, '.ex-viewport').dispatchEvent(event);
            told.clock.advance(300);
            await painted();
            return root.querySelector('.ex-message')?.textContent;
        };
        // Note's row is as tall as its three lines; Next shows as many, there being the room.
        expect(await rest(100)).toBeUndefined();
        const short = grid(sourceOf([{ id: 0, note: 'one', next: long }]));
        await painted();
        const event = new MouseEvent('mousemove', { bubbles: true });
        Object.defineProperty(event, 'offsetX', { value: 200 });
        Object.defineProperty(event, 'offsetY', { value: 40 });
        q(short.root, '.ex-viewport').dispatchEvent(event);
        short.told.clock.advance(300);
        await painted();
        expect(short.root.querySelector('.ex-message')?.textContent).toBe(long);
    });

    it('ADR-0872: a column that cannot wrap is refused by name', () => {
        expect(over({ type: 'number', value: row => row.id })).toThrow(/'Note' holds numbers and wraps/u);
        expect(over({ width: { auto: true, maxPx: 200 } })).toThrow(/'Note' wraps and declares no width/u);
        expect(over({ template: () => () => { /* nothing to take away */ } })).toThrow(/only text wraps/u);
        expect(over({ wrap: { maxLines: 0 } })).toThrow(/whole number of at least 1/u);
        expect(over({ wrap: 'yes' as never })).toThrow(/wrap is true, false, or an object/u);
    });
});

describe('How a row\'s height and its lines go together (ADR-0872)', () => {
    it('ADR-0872: every Density preset\'s row holds one line where its other cells have theirs, and grows a pitch a line', () => {
        for (const [row, font, pitch] of [[28, 14, 20], [32, 14, 20], [40, 14, 20], [20, 12, 17]] as const) {
            const geometry = new WrapGeometry(row, font);
            expect([geometry.linePitchPx, geometry.linesInRow, geometry.heightPxFor(1), geometry.heightPxFor(3)]).toEqual([pitch, 1, row, row + (2 * pitch)]);
            expect(geometry.topPxFor(1)).toBe((row - pitch) / 2);
            expect([row, row + pitch - 1, row + pitch].map(px => geometry.linesIn(px))).toEqual([1, 1, 2]);
        }
    });

    it('ADR-0872: a height rounded to the browser\'s 64ths still shows the lines it was counted for', () => {
        const geometry = new WrapGeometry(28.3, 14);
        const held = Math.round(geometry.heightPxFor(5) * 64) / 64;
        expect(geometry.linesIn(held)).toBe(5);
    });
});
