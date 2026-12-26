// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a cell in a font of its own (ADR-0875), which its text is painted in and judged by, and
// which its row, its Cell Editor and its column's width make room for. The harness tells what the browser would read of a
// font: a digit is 0.55 of its size, a letter 0.6. The grid's own text is 14px in rows of 28px, so 28px is twice it: a line
// of 39px, in a row of 43. The ledger is the document's and the tests share one document, so a test that counts readings
// names a family no other test names.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CellAppearance } from '../src/cells/cell-appearance';
import type { GridCellLayout } from '../src/dom/cell-paint';
import type { GridColumn } from '../src/dom/grid-column';
import type { FontProblem, GridOptions } from '../src/dom/grid-options';
import { cell } from '../src/selection/cell';
import { selectionRange } from '../src/selection/range';
import { GridSource } from '../src/source/grid-source';
import type { InMemoryGridSource, InMemorySourceOptions } from '../src/source/in-memory-source';
import { gridCellMetrics, gridCellTextMeasure } from '../src/text-geometry';
import { adoptedRules, mount, painted, q, rowsOf, unmountAll } from './grid-harness';

afterEach(unmountAll);

interface Note { readonly id: number; readonly a: string; readonly b?: string; readonly n?: number; readonly tall?: number }

const columns: readonly GridColumn<Note>[] = [
    { name: 'A', type: 'text', value: row => row.a, width: 120, editable: true },
    { name: 'B', type: 'text', value: row => row.b, width: 120, editable: true },
    { name: 'N', type: 'number', value: row => row.n, width: 90, editable: true },
];
const note = (id: number, a: string, more: Partial<Note> = {}): Note => ({ id, a, ...more });
const tall: InMemorySourceOptions<Note> = { rowHeightOf: row => row.tall };
const sourceOf = (rows: readonly Note[], options: InMemorySourceOptions<Note> = {}): InMemoryGridSource<Note> => GridSource.from(rows, options);
/** `parts` by the column's name with the row's id under it, or by the column's name. */
const by = <T>(parts: Readonly<Record<string, T>>) => (row: Note, column: GridColumn<Note>): T | undefined => parts[`${column.name}${String(row.id)}`] ?? parts[column.name];
const looks = (parts: Readonly<Record<string, CellAppearance>>) => (row: Note, column: GridColumn<Note>): CellAppearance => {
    const look = by(parts)(row, column);
    return look === undefined ? {} : look;
};
const grid = (source: InMemoryGridSource<Note>, fonts: Readonly<Record<string, CellAppearance>>, layouts: Readonly<Record<string, GridCellLayout>> = {},
    options: Partial<GridOptions<Note>> = {}): ReturnType<typeof mount<Note>> =>
    mount<Note>({ columns, source, viewportWidth: 600, viewportHeight: 480, showSelectionSummary: false, cellAppearance: looks(fonts), cellLayout: by(layouts), ...options });

const cellAt = (root: HTMLElement, row: number, column: number): HTMLElement => q(root, `[id$="r${row}c${column}"]`);
const heights = (root: HTMLElement): string[] => rowsOf(root).map(row => row.style.height);
const hashed = (root: HTMLElement, row: number, column: number): boolean => cellAt(root, row, column).querySelector('.ex-hashes') !== null;
const face = (root: HTMLElement, row: number, column: number): string | undefined => [...cellAt(root, row, column).classList].find(name => name.startsWith('ex-face-'));
const readUnder = 'font-stretch: normal; font-feature-settings: normal;';
const big: CellAppearance = { font: { sizePx: 28 } };
const refused = (look: unknown): (() => unknown) => () => grid(sourceOf([note(0, 'a')]), { A: look as CellAppearance });

// The box of the editor of one line in the large font, over a row of 80px.
async function editorOver(verticalAlign: 'top' | 'bottom'): Promise<string[]> {
    const { root, view } = grid(sourceOf([note(0, 'a', { tall: 80 })], tall), { A: big }, { A: { verticalAlign } }, { onEdit: () => { /* nothing is committed here */ } });
    root.focus();
    view.placeSelection(selectionRange(0, 0, 1, 1), cell(0, 0), view.readView().rowSequenceVersion);
    await painted();
    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true, cancelable: true }));
    await painted();
    const { style } = q(root, '.ex-viewport .ex-editor');
    return [style.height, style.lineHeight, style.paddingTop, style.paddingBottom];
}

describe('A cell in a font of its own (ADR-0875)', () => {
    it('ADR-0875: is painted in its size and its family, each the grid\'s own where it names none, by one class however many cells wear it', async () => {
        const { root } = grid(sourceOf([note(0, 'a', { b: 'b' }), note(1, 'a', { b: 'b' })]), { A: big, B: { font: { family: '"Times New Roman", serif' }, bold: true } });
        await painted();
        const [size, family] = [face(root, 0, 0), face(root, 0, 1)];
        expect([face(root, 1, 0), face(root, 1, 1), face(root, 0, 2)]).toEqual([size, family, undefined]);
        const rules = adoptedRules(root);
        // Painted under what it is read under (ADR-0630 section 2); sheet-fonts.spec.mjs sees the letter spacing, which happy-dom drops.
        expect(rules).toContain(`.ex-cell.${String(size)} { font-size: 28px; ${readUnder}`);
        expect(rules).toContain(`.ex-cell.${String(family)} { font-family: "Times New Roman", serif; ${readUnder}`);
    });

    it('ADR-0875 / ADR-0018: two grids that name the same font name one class, whatever each named before it', async () => {
        const first = grid(sourceOf([note(0, 'a')]), { A: { font: { sizePx: 20 } }, B: big });
        const second = grid(sourceOf([note(0, 'a')]), { A: big });
        await painted();
        expect(face(first.root, 0, 1)).toBe(face(second.root, 0, 0));
        expect(face(first.root, 0, 0)).not.toBe(face(second.root, 0, 0));
    });

    it('ADR-0875: a size and a family the grid is in already are no font of the cell\'s own', async () => {
        const { root, told } = grid(sourceOf([note(0, 'a', { n: 1 })]), { N: { font: { sizePx: 14 } } });
        await painted();
        expect([heights(root), told.fontReads]).toEqual([[''], []]);
    });

    it('ADR-0875 / ADR-0016: a number is judged by the widths of the font it is painted in, regular or bold', async () => {
        // The cell has room for 74px: 7 digits of 9.75 at the grid's size, and 4 of 15.4 at 28px, or of 16.2 in bold.
        const rows = [note(0, 'a', { n: 1_234_567 }), note(1, 'a', { n: 1_234_567 }), note(2, 'a', { n: 1234 }), note(3, 'a', { n: 12_345 })];
        const { root } = grid(sourceOf(rows), { N1: big, N2: { ...big, bold: true }, N3: big });
        await painted();
        expect([0, 1, 2, 3].map(row => hashed(root, row, 2))).toEqual([false, true, false, true]);
    });

    it('ADR-0875 / ADR-0033: Consumer text fitted to its cell is fitted by the cell\'s font', async () => {
        const given: [number, number][] = [];
        const { root } = grid(sourceOf([note(0, 'a', { n: 1 }), note(1, 'a', { n: 1 })]), { N1: big }, {}, {
            paintedText: (row, column, _, measure) => {
                if (column.name === 'N') given.push([row.id, measure.digitWidthPx]);
                return undefined;
            },
        });
        await painted();
        expect(given).toEqual([[0, gridCellMetrics().digitWidthPx], [1, gridCellTextMeasure({ document }, big).digitWidthPx]]);
        expect(given[1]?.[1]).toBeGreaterThan(28 * 0.55);
        expect(hashed(root, 1, 2)).toBe(false);
    });

    it('ADR-0875 section 3: a font is read once, for the weight asked for, when a width of it is needed, and never for a text on one line', async () => {
        const family = 'Read Once';
        const own = (more: CellAppearance = {}): CellAppearance => ({ font: { family }, ...more });
        const rows = [note(0, 'a', { n: 1 }), note(1, 'a', { n: 2 })];
        const texts = grid(sourceOf(rows), { A: own(), B: own() });
        await painted();
        expect([texts.told.fontReads, texts.told.fontListeners]).toEqual([[], 0]);
        const regular = grid(sourceOf(rows), { N: own() });
        await painted();
        expect([regular.told.fontReads, regular.told.weightReads, regular.told.fontListeners]).toEqual([[{ sizePx: 14, family }], ['regular'], 1]);
        const bold = grid(sourceOf(rows), { N: own({ bold: true }), N0: own() });
        await painted();
        expect([bold.told.fontReads.length, bold.told.weightReads]).toEqual([1, ['bold']]);
    });

    it('ADR-0875 section 4: its row is as tall as a line of it and 4px, whether or not it holds anything, and a font that fits leaves its row alone', async () => {
        const { root } = grid(sourceOf([note(0, 'a'), note(1, 'a'), note(2, 'a'), note(3, 'a')]), { A0: big, B1: big, A2: { font: { sizePx: 17 } }, A3: { font: { sizePx: 18 } } });
        await painted();
        // 1.4 of 17 is 24, and of 18 it is 25: 28 holds the first with its 4px.
        expect(heights(root)).toEqual(['43px', '43px', '', '29px']);
        expect([0, 1, 2, 3].map(row => cellAt(root, row, 0).style.lineHeight)).toEqual(['43px', '', '', '29px']);
    });

    it('ADR-0875 section 4: in a grid that lays no cell out, and in a row made lower, a line of it is as tall as the row and cut in it', async () => {
        const plain = mount<Note>({ columns, source: sourceOf([note(0, 'a')]), viewportWidth: 600, viewportHeight: 480, cellAppearance: looks({ A: big }) });
        const lowered = grid(sourceOf([note(0, 'a', { tall: 20 })], tall), { A: big });
        await painted();
        expect([heights(plain.root), cellAt(plain.root, 0, 0).style.lineHeight]).toEqual([[''], '28px']);
        expect([heights(lowered.root), cellAt(lowered.root, 0, 0).style.lineHeight]).toEqual([['20px'], '20px']);
    });

    it('ADR-0875 / ADR-0873: each text of a row stands by its own line, at the bottom, in the middle or at the top', async () => {
        const shifts = await Promise.all((['top', 'center', 'bottom'] as const).map(async verticalAlign => {
            const { root } = grid(sourceOf([note(0, 'a', { b: 'b', tall: 63 })], tall), { A: big }, { A: { verticalAlign }, B: { verticalAlign } });
            await painted();
            return [0, 1].map(column => cellAt(root, 0, column).style.getPropertyValue('--ex-cell-shift'));
        }));
        expect(shifts).toEqual([['', ''], ['10px', '17.5px'], ['20px', '35px']]);
    });

    it('ADR-0875 / ADR-0872: a wrapped text breaks by its own font, its lines a pitch of it apart, and its row holds them all', async () => {
        // A letter is 16.8px at 28px, so 103px hold six; at the grid's size they hold all of it.
        const { root } = grid(sourceOf([note(0, 'one two'), note(1, 'one two')]), { A0: big }, { A: { wrap: true } });
        await painted();
        expect([cellAt(root, 0, 0).textContent, cellAt(root, 1, 0).textContent]).toEqual(['one\ntwo', 'one two']);
        expect(heights(root)).toEqual(['82px', '']);
        const { style } = cellAt(root, 0, 0);
        expect([style.getPropertyValue('--ex-line-pitch'), style.getPropertyValue('--ex-lines-top')]).toEqual(['39px', '2px']);
        expect(cellAt(root, 1, 0).style.getPropertyValue('--ex-line-pitch')).toBe('');
    });

    it('ADR-0875 / ADR-0874: a text runs as far over the empty cells beside it as its own font takes it, each piece in that font', async () => {
        // Ten letters are 84px at the grid's size, inside 104, and 168 at 28px, into the next cell.
        const { root } = grid(sourceOf([note(0, 'abcdefghij'), note(1, 'abcdefghij')]), { A0: { ...big, italic: true } }, {}, {
            nearestHeldCell: (_, column, toward) => (toward === 'left' ? 'A' : column.name === 'A' ? 'A' : 'N'),
        });
        await painted();
        const pieces = [0, 1].map(row => [0, 1, 2].map(column => cellAt(root, row, column).querySelector<HTMLElement>('.ex-overhang')));
        expect(pieces.map(row => row.map(piece => piece !== null))).toEqual([[true, true, false], [false, false, false]]);
        const name = String(face(root, 0, 0));
        expect(pieces[0]?.slice(0, 2).map(piece => [piece?.classList.contains(name), piece?.classList.contains('ex-font-xi'), piece?.style.lineHeight])).toEqual([[true, true, '43px'], [true, true, '43px']]);
        expect(face(root, 0, 1)).toBeUndefined();
        expect(adoptedRules(root)).toContain(`.ex-overhang.${name} { font-size: 28px; ${readUnder}`);
    });

    it('ADR-0875 / ADR-0016: Size to fit and an Auto width take the cell\'s own font, and its weight', async () => {
        const widths: number[] = [];
        const auto = columns.map(column => (column.name === 'N' ? { ...column, width: { auto: true as const } } : column));
        const { root } = grid(sourceOf([note(0, 'aaaa', { n: 12_345_678 })]), { A: big, N: big }, {}, {
            columns: auto, hideColumnMenu: true, onColumnWidthChanged: change => { widths.push(change.widthPx); },
        });
        await painted();
        expect(hashed(root, 0, 2)).toBe(false);
        q(root, '.ex-resize-grip').dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
        expect(widths[0]).toBeCloseTo((4 * 28 * 0.6) + 16, 0);
    });

    it('ADR-0875 section 4: the Cell Editor is in its cell\'s font, and as tall as a line of it where its row is lower, raised at the Viewport\'s bottom', async () => {
        const rows = Array.from({ length: 6 }, (_, id) => note(id, 'a', { tall: 28 }));
        const { root, view, told } = grid(sourceOf(rows, tall), { A: big }, {}, { onEdit: () => { /* nothing is committed here */ }, viewportHeight: 28 + (6 * 28) });
        // Under the header there is room for six rows.
        told.viewport({ contentWidthPx: 600, contentHeightPx: 28 + (6 * 28) });
        root.focus();
        await painted();
        const styleAt = async (row: number): Promise<string[]> => {
            view.placeSelection(selectionRange(row, 0, 1, 1), cell(row, 0), view.readView().rowSequenceVersion);
            await painted();
            document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true, cancelable: true }));
            await painted();
            const editor = q(root, '.ex-viewport .ex-editor');
            const { style } = editor;
            const read = [String([...editor.classList].includes(String(face(root, row, 0)))), style.height, style.lineHeight, style.marginTop];
            document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
            return read;
        };
        expect(await styleAt(1)).toEqual(['true', '43px', '43px', '']);
        expect(await styleAt(5)).toEqual(['true', '43px', '43px', '-15px']);
        expect(adoptedRules(root)).toContain(`.ex-editor.${String(face(root, 1, 0))}`);
    });

    it('ADR-0875 section 4: in a row taller than a line of its font the one-line editor keeps the whole line, at the top as at the bottom', async () => {
        expect(await editorOver('top')).toEqual(['80px', '43px', '', '37px']);
        expect(await editorOver('bottom')).toEqual(['80px', '43px', '37px', '0px']);
    });

    it('ADR-0875 / ADR-0879: an editor of lines breaks and stands them as its cell does, in its font', async () => {
        const { root, view } = grid(sourceOf([note(0, 'one two', { tall: 28 })], tall), { A: big }, { A: { wrap: true } }, { onEdit: () => { /* nothing is committed here */ }, breaksLines: true });
        root.focus();
        view.placeSelection(selectionRange(0, 0, 1, 1), cell(0, 0), view.readView().rowSequenceVersion);
        await painted();
        document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true, cancelable: true }));
        await painted();
        const { style, tagName } = q(root, '.ex-viewport .ex-editor');
        expect([tagName, style.getPropertyValue('--ex-line-pitch'), style.getPropertyValue('--ex-lines-top'), style.height]).toEqual(['TEXTAREA', '39px', '2px', '82px']);
    });

    it('ADR-0875 section 3 / ADR-0630 section 4: a face of a cell\'s font that loads later is judged by, and one that fails is told of', async () => {
        const problems: FontProblem[] = [];
        const { root, told } = grid(sourceOf([note(0, 'a', { n: 1234 })]), { N: { font: { family: 'Late Face, serif' } } }, {}, { onFontProblem: problem => { problems.push(problem); } });
        await painted();
        expect(hashed(root, 0, 2)).toBe(false);
        told.glyphWidth = (_, key) => key.sizePx * 2;
        told.fontsLoaded(['late face']);
        await painted();
        expect(hashed(root, 0, 2)).toBe(true);
        told.fontsLoaded(['late face'], 'failed');
        told.fontsLoaded(['another'], 'failed');
        expect(problems).toEqual([{ font: { sizePx: 14, family: 'Late Face, serif' }, family: 'late face' }]);
    });

    it('ADR-0875 / ADR-0003: options taken again leave a row in a font of its own as it was painted', async () => {
        const source = sourceOf([note(0, 'a', { n: 1 })]);
        const options: GridOptions<Note> = { columns, source, cellAppearance: looks({ N: big, A: big }), cellLayout: by({}) };
        const { root, view } = mount<Note>(options);
        await painted();
        const before = cellAt(root, 0, 2);
        view.update({ ...options });
        await painted();
        expect(cellAt(root, 0, 2)).toBe(before);
    });

    it('ADR-0875: a font that is none is refused, naming what it is', () => {
        expect(refused({ font: { sizePx: 0 } })).toThrow(/font size/u);
        expect(refused({ font: { family: 'a;b' } })).toThrow(/family/u);
    });

    it('ADR-0875: a source is told the height a font asks of a row, without a row that has it', async () => {
        const source = sourceOf([note(0, 'a')]);
        const told = vi.spyOn(source, 'setRowFit');
        grid(source, {});
        await painted();
        const fit = told.mock.calls.at(-1)?.[0];
        expect([14, 17, 28].map(sizePx => fit?.heightPxForFont(sizePx))).toEqual([undefined, undefined, 43]);
        expect(() => fit?.heightPxForFont(0)).toThrow(/font size/u);
    });
});

describe('gridCellTextMeasure (ADR-0875)', () => {
    it('ADR-0875 / ADR-0016: is the grid\'s own widths for a cell in its font, and a font\'s own needs its document', () => {
        expect(gridCellTextMeasure({}, {})).toBe(gridCellMetrics());
        expect(gridCellTextMeasure({}, { bold: true })).toBe(gridCellMetrics().bold);
        expect(gridCellTextMeasure({}, { font: { sizePx: 14 } })).toBe(gridCellMetrics());
        expect(() => gridCellTextMeasure({}, { font: { sizePx: 28 } })).toThrow(/document/u);
    });
});
