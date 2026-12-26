// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): where a cell's text is placed in it (ADR-0873). A Consumer says of each cell whether it
// wraps, where its text stands in a row taller than the others, and how far it is indented; the row's fit, the painted
// cell, the Cell Editor, `####` and Size to fit all go by it.
// Every character is 10px wide here and the padding 8px, so a column of 117px holds ten characters; a line is 20px and a
// row 28.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CellTextMetrics } from '../src/columns/cell-text-metrics';
import type { GridCellLayout } from '../src/dom/cell-paint';
import type { GridColumn } from '../src/dom/grid-column';
import type { GridOptions } from '../src/dom/grid-options';
import { cell } from '../src/selection/cell';
import { selectionRange } from '../src/selection/range';
import { GridSource } from '../src/source/grid-source';
import type { InMemoryGridSource, InMemorySourceOptions } from '../src/source/in-memory-source';
import { mount, painted, q, rowsOf, unmountAll } from './grid-harness';

afterEach(unmountAll);

interface Note { readonly id: number; readonly a: string; readonly b?: string; readonly n?: number; readonly tall?: number }

const metrics = new CellTextMetrics({ digitWidthPx: 10, cellHorizontalPaddingPx: 8 });
const columns: readonly GridColumn<Note>[] = [
    { name: 'A', type: 'text', value: row => row.a, width: 117, editable: true },
    { name: 'B', type: 'text', value: row => row.b, width: 117, editable: true },
    { name: 'N', type: 'number', value: row => row.n, width: 117, editable: true },
];
const note = (id: number, a: string, more: Partial<Note> = {}): Note => ({ id, a, ...more });
const tall: InMemorySourceOptions<Note> = { rowHeightOf: row => row.tall };
const sourceOf = (rows: readonly Note[], options: InMemorySourceOptions<Note> = {}): InMemoryGridSource<Note> => GridSource.from(rows, options);
/** `layouts` by the column's name, and by the row's id under it where a row has its own. */
const laidOut = (layouts: Readonly<Record<string, GridCellLayout>>) => (row: Note, column: GridColumn<Note>): GridCellLayout | undefined =>
    layouts[`${column.name}${String(row.id)}`] ?? layouts[column.name];
const grid = (rows: InMemoryGridSource<Note>, layouts: Readonly<Record<string, GridCellLayout>>, options: Partial<GridOptions<Note>> = {}): ReturnType<typeof mount<Note>> =>
    mount<Note>({ columns, source: rows, cellMetrics: metrics, viewportWidth: 600, viewportHeight: 480, showSelectionSummary: false, cellLayout: laidOut(layouts), ...options });

const cellAt = (root: HTMLElement, row: number, column: number): HTMLElement => q(root, `[id$="r${row}c${column}"]`);
const heights = (root: HTMLElement): string[] => rowsOf(root).map(row => row.style.height);
const shift = (root: HTMLElement, row: number, column: number): string => cellAt(root, row, column).style.getPropertyValue('--ex-cell-shift');
const top = (root: HTMLElement, row: number, column: number): string => cellAt(root, row, column).style.getPropertyValue('--ex-lines-top');

const over = (layout: unknown): (() => unknown) => () => grid(sourceOf([note(0, 'a')]), {}, { cellLayout: () => layout as GridCellLayout });

describe('Where a cell\'s text is placed in it (ADR-0873)', () => {
    it('ADR-0873 / ADR-0872: a cell wraps by its own word, and its row grows to it, beside cells of the same column that do not', async () => {
        const { root } = grid(sourceOf([note(0, 'The quick brown fox jumps'), note(1, 'The quick brown fox jumps')]), { A0: { wrap: true } });
        await painted();
        expect(heights(root)).toEqual(['68px', '']);
        expect(cellAt(root, 0, 0).textContent.split('\n')).toEqual(['The quick', 'brown fox', 'jumps']);
        expect(cellAt(root, 1, 0).textContent).toBe('The quick brown fox jumps');
        expect(cellAt(root, 1, 0).classList.contains('ex-wrapped')).toBe(false);
    });

    it('ADR-0873 / ADR-0872: a cell of a wrapped column that says it does not wrap is shown on one line', async () => {
        const wrapped = columns.map(column => (column.name === 'A' ? { ...column, wrap: true } : column));
        const { root } = grid(sourceOf([note(0, 'The quick brown fox jumps'), note(1, 'The quick brown fox jumps')]), { A0: { wrap: false }, A1: {} }, { columns: wrapped });
        await painted();
        expect(heights(root)).toEqual(['', '68px']);
        expect(cellAt(root, 0, 0).classList.contains('ex-wrapped')).toBe(false);
    });

    it('ADR-0873 / ADR-0016: a number is never broken over lines, whatever its cell says', async () => {
        const { root } = grid(sourceOf([note(0, 'a', { n: 12_345_678_901_234 })]), { N: { wrap: true } });
        await painted();
        expect(heights(root)).toEqual(['']);
        expect(cellAt(root, 0, 2).textContent).toMatch(/^#+$/u);
    });

    it('ADR-0873: in a row of the grid\'s height the three places are one, and in a taller one a line stands where its cell says', async () => {
        const layouts = { A: { verticalAlign: 'bottom' }, B: { verticalAlign: 'center' }, N: { verticalAlign: 'top' } } as const;
        const { root } = grid(sourceOf([note(0, 'a', { b: 'b', n: 1 }), note(1, 'a', { b: 'b', n: 1, tall: 68 }), note(2, 'a', { b: 'b', n: 1, tall: 14 })], tall), layouts);
        await painted();
        expect([0, 1, 2].map(column => [shift(root, 0, column), cellAt(root, 0, column).classList.contains('ex-placed')])).toEqual([['', false], ['', false], ['', false]]);
        expect([0, 1, 2].map(column => shift(root, 1, column))).toEqual(['40px', '20px', '']);
        expect([0, 1, 2].map(column => shift(root, 2, column))).toEqual(['', '', '']);
    });

    it('ADR-0873: the lines of a cell stand at its bottom as far from the edge as they would from the top, and in its middle', async () => {
        const layouts = { A: { wrap: true, verticalAlign: 'bottom' }, B: { wrap: true, verticalAlign: 'center' } } as const;
        const { root } = grid(sourceOf([note(0, 'one\ntwo', { b: 'one\ntwo', tall: 108 }), note(1, 'one\ntwo', { b: 'one\ntwo' })], tall), layouts);
        await painted();
        expect(heights(root)).toEqual(['108px', '48px']);
        // Two lines of 20px in 108: 4px clear below them, as 4 stand above the first at the top.
        expect([top(root, 0, 0), top(root, 0, 1)]).toEqual(['64px', '34px']);
        expect([top(root, 1, 0), top(root, 1, 1)]).toEqual(['4px', '4px']);
    });

    it('ADR-0873: lines there is no room for are read from the first, wherever the cell places them', async () => {
        const { root } = grid(sourceOf([note(0, 'a\nb\nc\nd', { tall: 55 })], tall), { A: { wrap: true, verticalAlign: 'bottom' } });
        await painted();
        expect([cellAt(root, 0, 0).textContent.split('\n'), top(root, 0, 0)]).toEqual([['a', 'b …'], '4px']);
    });

    it('ADR-0873 / ADR-0003: a row made taller paints a text at its bottom again, and leaves one at its top as it is', async () => {
        const given = new Map<number, number>();
        const source = sourceOf([note(0, 'a'), note(1, 'a')], { rowHeightOf: row => given.get(row.id) });
        const { root } = grid(source, { A0: { verticalAlign: 'bottom' } });
        await painted();
        const before = [cellAt(root, 0, 0), cellAt(root, 1, 0)];
        given.set(0, 48).set(1, 48);
        source.rowHeightsChanged();
        await painted();
        expect(heights(root)).toEqual(['48px', '48px']);
        expect([cellAt(root, 0, 0) === before[0], cellAt(root, 1, 0) === before[1]]).toEqual([false, true]);
        expect(shift(root, 0, 0)).toBe('20px');
    });

    it('ADR-0873: an indent stands on the side the text is aligned to, and a centred text has none', async () => {
        const { root } = grid(sourceOf([note(0, 'a', { b: 'b', n: 1 })]), { A: { indentPx: 12 }, B: { indentPx: 12 }, N: { indentPx: 12 } }, {
            cellAlign: (_, column) => (column.name === 'B' ? 'center' : 'auto'),
        });
        await painted();
        const indents = [0, 1, 2].map(column => ['--ex-indent-left', '--ex-indent-right'].map(name => cellAt(root, 0, column).style.getPropertyValue(name)));
        expect(indents).toEqual([['12px', ''], ['', ''], ['', '12px']]);
    });

    it('ADR-0873 / ADR-0016 / ADR-0872: an indent narrows what a number fits in and what lines are broken in', async () => {
        const { root } = grid(sourceOf([note(0, 'aaaa bbbb', { n: 1_234_567_890 })]), { A: { wrap: true, indentPx: 12 }, N: { indentPx: 12 } });
        await painted();
        expect(cellAt(root, 0, 0).textContent).toBe('aaaa\nbbbb');
        expect(cellAt(root, 0, 2).textContent).toMatch(/^#+$/u);
    });

    it('ADR-0873 / ADR-0016: an indent wider than its column leaves a text an em to show that it is cut in, and a number none', async () => {
        const deep = { indentPx: 200 };
        const { root, view } = grid(sourceOf([note(0, 'aaaa', { b: 'aa bb', n: 1 }), note(1, 'aaaa', { b: 'aa bb', n: 1 })]), { A0: deep, B0: { ...deep, wrap: true }, N0: deep }, {
            onEdit: () => { /* nothing is committed here */ },
        });
        await painted();
        const em = 14; // the grid's own font's
        const kept = `${String(117 - 16 - em)}px`;
        const indents = [0, 1, 2].map(column => ['--ex-indent-left', '--ex-indent-right'].map(name => cellAt(root, 0, column).style.getPropertyValue(name)));
        // A number's indent is left out where its cell shows ####, which says nothing of where the number would stand.
        expect(indents).toEqual([[kept, ''], [kept, ''], ['', '']]);
        expect(cellAt(root, 0, 0).textContent).toBe('aaaa');
        expect(cellAt(root, 0, 2).textContent).toMatch(/^#+$/u);
        expect(cellAt(root, 0, 2).getAttribute('aria-label')).toBe('1');
        // The lines are broken in the room the indent leaves: a character on each.
        expect(cellAt(root, 0, 1).textContent.split('\n').slice(0, 2)).toEqual(['a', 'a']);
        // The field over the cell stands at the same indent.
        root.focus();
        view.placeSelection(selectionRange(0, 0, 1, 1), cell(0, 0), view.readView().rowSequenceVersion);
        await painted();
        expect(q(root, '.ex-key-field').style.paddingLeft).toBe(`${String(117 - 8 - em)}px`);
    });

    it('ADR-0873 / ADR-0016: Size to fit and an Auto width make room for the indent', async () => {
        const widths: number[] = [];
        const { root } = grid(sourceOf([note(0, 'aaaa bbbb')]), { A: { indentPx: 30 }, N: { indentPx: 30 } }, {
            columns: columns.map(column => (column.name === 'N' ? { ...column, width: { auto: true }, value: () => 1_234_567_890 } : column)),
            hideColumnMenu: true, onColumnWidthChanged: change => { widths.push(change.widthPx); },
        });
        await painted();
        q(root, '.ex-resize-grip').dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
        expect(widths).toEqual([90 + 16 + 30]);
        expect(cellAt(root, 0, 2).textContent).toBe('1234567890');
    });

    it('ADR-0873 / ADR-0028: the editor and the Keyboard Field put their line where the cell\'s is', async () => {
        const { root, view } = grid(sourceOf([note(0, 'a', { b: 'b', n: 1, tall: 68 })], tall), {
            A: { verticalAlign: 'bottom', indentPx: 12 }, B: { verticalAlign: 'center', wrap: true }, N: { verticalAlign: 'top', indentPx: 12 },
        }, { onEdit: () => { /* nothing is committed here */ } });
        root.focus();
        const styleAt = async (column: number): Promise<string[]> => {
            view.placeSelection(selectionRange(0, column, 1, 1), cell(0, column), view.readView().rowSequenceVersion);
            await painted();
            const waiting = q(root, '.ex-key-field').style;
            document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true, cancelable: true }));
            await painted();
            const { style, tagName } = q(root, '.ex-viewport .ex-editor');
            const read = [tagName, style.paddingTop, style.paddingBottom, style.paddingLeft, style.getPropertyValue('--ex-lines-top'), waiting.paddingTop];
            document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
            return read;
        };
        expect(await styleAt(0)).toEqual(['INPUT', '40px', '0px', '20px', '', '40px']);
        expect(await styleAt(1)).toEqual(['TEXTAREA', '', '0px', '', '24px', '20px']);
        // A number stands at the right of its cell, and its text at the left of the field: the indent is not its.
        expect(await styleAt(2)).toEqual(['INPUT', '', '40px', '', '', '']);
    });

    it('ADR-0873: a source that knows which cells wrap names them, and no other cell is asked', async () => {
        const source = sourceOf([note(0, 'aaaa bbbb cccc', { b: 'aaaa bbbb cccc dddd eeee' })]);
        const told = vi.spyOn(source, 'setRowFit');
        const asked: string[] = [];
        grid(source, {}, { cellLayout: (_, column) => { asked.push(column.name); return { wrap: true }; } });
        await painted();
        const fit = told.mock.calls.at(-1)?.[0];
        asked.length = 0;
        const [row] = source.snapshot().window;
        if (fit === undefined || row === undefined) throw new Error('The source was told how its rows are fitted.');
        expect([fit.heightOf(row, ['A']), fit.heightOf(row, ['B']), fit.heightOf(row, [])]).toEqual([48, 68, undefined]);
        expect(asked).toEqual(['A', 'B']);
        expect(fit.heightOf(row)).toBe(68);
        expect(fit.terms.columns).toEqual([]);
    });

    it('ADR-0873 / ADR-0872: the fit is told again when a column or the layout changes, and only then', async () => {
        const source = sourceOf([note(0, 'a')]);
        const told = vi.spyOn(source, 'setRowFit');
        const cellLayout = laidOut({ A: { wrap: true } });
        const { view } = grid(source, {}, { cellLayout });
        await painted();
        expect(told).toHaveBeenCalledTimes(1);
        const options: GridOptions<Note> = { columns: [...columns], source, cellMetrics: metrics, cellLayout };
        view.update(options);
        expect(told).toHaveBeenCalledTimes(1);
        view.update({ ...options, columns: columns.map(column => (column.name === 'B' ? { ...column, width: 200 } : column)) });
        expect(told).toHaveBeenCalledTimes(2);
        view.update({ ...options, cellLayout: laidOut({}) });
        expect(told).toHaveBeenCalledTimes(3);
        view.update({ columns, source, cellMetrics: metrics });
        expect(told).toHaveBeenLastCalledWith(undefined);
    });

    it('ADR-0873, ADR-0630: a grid whose cells may each wrap reads no font until one that shows text does', async () => {
        const options: GridOptions<Note> = {
            columns, source: sourceOf([note(0, ''), note(1, 'plain')]), viewportWidth: 600, viewportHeight: 480, showSelectionSummary: false,
            cellLayout: laidOut({ A0: { wrap: true } }),
        };
        const { root, view, told } = mount<Note>(options);
        await painted();
        expect([cellAt(root, 0, 0).classList.contains('ex-wrapped'), told.fontReads.length]).toEqual([true, 0]);
        view.update({ ...options, source: sourceOf([note(0, 'The quick brown fox jumps over it'), note(1, 'plain')]) });
        await painted();
        expect(told.fontReads.length).toBe(1);
        expect(heights(root)[0]).not.toBe('');
    });

    it('ADR-0873: an answer the grid cannot place is refused in words, as an untyped caller may give it', () => {
        expect(over({ wrap: 'yes' })).toThrow('cellLayout answers wrap as true or false (column "A", ADR-0873).');
        expect(over({ verticalAlign: 'middle' })).toThrow("cellLayout answers verticalAlign as 'top', 'center' or 'bottom' (column \"A\", ADR-0873).");
        expect(over({ indentPx: -1 })).toThrow('cellLayout answers indentPx as a finite number of zero or more pixels (column "A", ADR-0873).');
        expect(over(7)).toThrow('cellLayout answers an object of wrap, verticalAlign, indentPx and centerTo, or undefined, not 7 for column "A" (ADR-0873).');
        expect(() => grid(sourceOf([note(0, 'a')]), {}, { cellLayout: 1 as never })).toThrow('cellLayout is a function (ADR-0873).');
        const auto = columns.map(column => ({ ...column, width: { auto: true } as const }));
        expect(() => grid(sourceOf([note(0, 'a')]), { A: { wrap: true } }, { columns: auto })).toThrow('declares no width');
    });
});
