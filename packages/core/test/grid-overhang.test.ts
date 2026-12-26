// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a text runs over the empty cells beside it, and is centred across cells (ADR-0874), where
// the Consumer says which cells hold something. What the pieces look like joined is layer 3's.
// Every character is 10px wide here and the padding 8px, so a column of 100px holds eight characters.
import { afterEach, describe, expect, it } from 'vitest';
import { CellTextMetrics } from '../src/columns/cell-text-metrics';
import type { CellAppearance } from '../src/cells/cell-appearance';
import type { CellAlign } from '../src/paint/cell-classes';
import type { GridCellButton, GridCellLayout } from '../src/dom/cell-paint';
import type { GridColumn } from '../src/dom/grid-column';
import type { GridOptions } from '../src/dom/grid-options';
import { cell } from '../src/selection/cell';
import { selectionRange } from '../src/selection/range';
import { GridSource } from '../src/source/grid-source';
import { mount, painted, q, rowsOf, scrollTo, unmountAll } from './grid-harness';

afterEach(unmountAll);

type Cells = Readonly<Record<string, string | number>>;
const metrics = new CellTextMetrics({ digitWidthPx: 10, cellHorizontalPaddingPx: 8 });
const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const columnsOf = (names: readonly string[]): GridColumn<Cells>[] => names.map(name => ({ name, type: 'text', value: (row: Cells) => row[name], width: 100, editable: true }));
const columns = columnsOf(letters);
/** The nearest cell with a value, as a sheet answers it. */
const holdsOver = (names: readonly string[]) => (row: Cells, column: GridColumn<Cells>, toward: 'left' | 'right'): string | undefined => {
    const step = toward === 'left' ? -1 : 1;
    for (let at = names.indexOf(column.name); at >= 0 && at < names.length; at += step) {
        const name = names[at];
        if (name !== undefined && row[name] !== undefined) return name;
    }
    return undefined;
};
const nearestHeldCell = holdsOver(letters);
const cellType = (row: Cells, column: GridColumn<Cells>): 'number' | 'text' => (typeof row[column.name] === 'number' ? 'number' : 'text');
const grid = (rows: readonly Cells[], options: Partial<GridOptions<Cells>> = {}): ReturnType<typeof mount<Cells>> =>
    mount<Cells>({
        columns, source: GridSource.from(rows), cellMetrics: metrics, viewportWidth: 900, viewportHeight: 300, showSelectionSummary: false, nearestHeldCell, cellType, ...options,
    });
const aligned = (align: CellAlign): Partial<GridOptions<Cells>> => ({ cellAlign: () => align });
const laidOut = (layouts: Readonly<Record<string, GridCellLayout>>): Partial<GridOptions<Cells>> => ({ cellLayout: (_, column) => layouts[column.name] });

const worn = (own: CellAppearance): Partial<GridOptions<Cells>> => ({ cellAppearance: (_, column) => (column.name === 'A' ? own : {}) });
const besideFocus = (_: Cells, column: GridColumn<Cells>): GridCellButton | undefined => (column.name === 'A' ? { label: 'Choose', atFocus: true } : undefined);

const cellAt = (root: HTMLElement, column: number, row = 0): HTMLElement => q(root, `[id$="r${row}c${column}"]`);
interface Piece { readonly column: string; readonly text: string; readonly own: boolean; readonly box: readonly [number, number]; readonly align: string; readonly on: boolean }
/** The pieces of row `row`, each with its text's box from the first column's left edge. */
const piecesOf = (root: HTMLElement, row = 0, names = letters): Piece[] => names.flatMap((column, place) => {
    const holder = root.querySelector<HTMLElement>(`[id$="r${row}c${place}"]`);
    const span = holder?.querySelector<HTMLElement>('.ex-overhang');
    if (holder === null || span === null || span === undefined) return [];
    const { left, width, textAlign } = span.style;
    const own = span.dataset['exText'] === undefined;
    const from = Number.parseFloat(left) + (place * 100);
    return [{ column, text: own ? span.textContent : String(span.dataset['exText']), own, box: [from, from + Number.parseFloat(width)], align: textAlign, on: holder.classList.contains('ex-overhung-on') }];
});
const reach = (root: HTMLElement, row = 0): string => piecesOf(root, row).map(piece => piece.column + (piece.on ? '-' : '')).join('');

const key = (name: string): void => { document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })); };
const over = (options: unknown): (() => unknown) => () => grid([{ A: 'Quarterly revenue by' }], options as Partial<GridOptions<Cells>>);

describe('A text runs over the empty cells beside it (ADR-0874)', () => {
    it('ADR-0874: a text too long for its cell runs on to the right, each cell showing its piece of one box, up to the cell that holds something', async () => {
        const { root } = grid([{ A: 'Quarterly revenue by', E: 'x' }]);
        await painted();
        // 200px of text from 8px: into the third cell. Its box is all the room up to E, less the padding.
        const box = [8, 392] as const;
        expect(piecesOf(root)).toEqual([
            { column: 'A', text: 'Quarterly revenue by', own: true, box, align: 'left', on: true },
            { column: 'B', text: 'Quarterly revenue by', own: false, box, align: 'left', on: true },
            { column: 'C', text: 'Quarterly revenue by', own: false, box, align: 'left', on: false },
        ]);
    });

    it('ADR-0874: a cell it runs over holds nothing, to a script and to a screen reader, and its own cell holds the whole of it', async () => {
        const { root } = grid([{ A: 'Quarterly revenue by' }]);
        await painted();
        expect(cellAt(root, 0).textContent).toBe('Quarterly revenue by');
        expect(cellAt(root, 0).hasAttribute('aria-label')).toBe(false);
        expect(cellAt(root, 1).textContent).toBe('');
        expect(q(cellAt(root, 1), '.ex-overhang').getAttribute('aria-hidden')).toBe('true');
    });

    it('ADR-0874 / ADR-0016: one that fits, or stands beside a cell that holds something, stays in its cell as before', async () => {
        const { root } = grid([{ A: 'Exactly8' }, { A: 'Quarterly revenue', B: 'x' }, {}]);
        await painted();
        expect([0, 1, 2].map(row => reach(root, row))).toEqual(['', '', '']);
        expect(cellAt(root, 0, 1).textContent).toBe('Quarterly revenue');
    });

    it('ADR-0874: a gridline goes only where the text stands: what a Measured Font charges over it, for a heavier weight, takes none with it', async () => {
        const rows: Cells[] = [{ A: 'Quarterly revenue b' }, { A: 'Quarterly revenue by us' }];
        const { root } = mount<Cells>(
            { columns, source: GridSource.from(rows), font: { sizePx: 10, family: 'Measured' }, viewportWidth: 900, viewportHeight: 300, nearestHeldCell, cellType },
            { glyphWidth: (_glyph, { sizePx }, weight) => sizePx * (weight === 400 ? 1 : 1.25) },
        );
        await painted();
        // 190px of the first is painted from 8px, up to 198 of the 200 that A and B are; the second reaches 238.
        expect([reach(root, 0), reach(root, 1)]).toEqual(['A-BC', 'A-B-C']);
    });

    it('ADR-0874: an italic text found to end just short of a gridline is taken to stand on it, since its letters are a little wider than the upright ones measured', async () => {
        const slanted = new Set(['x'.repeat(19), 'x'.repeat(18)]);
        const rows = [{ A: 'x'.repeat(19) }, { A: 'x'.repeat(18) }, { A: 'y'.repeat(19) }];
        const { root } = grid(rows, { cellAppearance: row => ({ italic: slanted.has(String(row['A'])) }) });
        await painted();
        // 190px of text end at 198, 180 at 188, and the gridline stands at 200.
        expect([reach(root), reach(root, 1), reach(root, 2)]).toEqual(['A-B-C', 'A-B', 'A-B']);
    });

    it('ADR-0874: a text with too little room has all there is, up to the cell that stops it, for the ellipsis to end', async () => {
        const { root } = grid([{ A: 'A title much too long for this', C: 'x' }]);
        await painted();
        expect(piecesOf(root).map(({ column, box, align }) => [column, box, align])).toEqual([['A', [8, 192], 'left'], ['B', [8, 192], 'left']]);
    });

    it('ADR-0874: a text aligned right runs to the left, and one that is centred both ways', async () => {
        const rows = [{ D: 'Quarterly revenue by' }, { D: 'Quarterly revenue by', C: 'x' }];
        const right = grid(rows, aligned('right')).root;
        await painted();
        expect(piecesOf(right).map(({ column, box, align, on }) => [column, box, align, on])).toEqual([
            ['B', [8, 392], 'right', true], ['C', [8, 392], 'right', true], ['D', [8, 392], 'right', false],
        ]);
        expect(reach(right, 1)).toBe('');
        const centre = grid(rows, aligned('center')).root;
        await painted();
        // Its middle stays its cell's, 350px: 200px of text stand from 250 to 450.
        expect(piecesOf(centre).map(({ column, box, align }) => [column, box, align])).toEqual([
            ['C', [8, 692], 'center'], ['D', [8, 692], 'center'], ['E', [8, 692], 'center'],
        ]);
        // Stopped on the left, it starts there and is read whole.
        expect(piecesOf(centre, 1).map(({ column, box, align }) => [column, box, align])).toEqual([['D', [308, 792], 'left'], ['E', [308, 792], 'left'], ['F', [308, 792], 'left']]);
    });

    it('ADR-0874: one too long for all its room is read from its beginning, whatever its alignment', async () => {
        const { root } = grid([{ A: 'x', C: 'A title much too long for this' }], aligned('right'));
        await painted();
        expect(piecesOf(root).map(({ column, box, align }) => [column, box, align])).toEqual([['B', [108, 292], 'left'], ['C', [108, 292], 'left']]);
    });

    it('ADR-0874 / ADR-0016: a number never runs on, nor does a boolean, nor a text that wraps, stands beside a button or wears a Cell State', async () => {
        const text = 'Quarterly revenue by';
        const { root } = grid([{ A: 12_345_678_901 }]);
        await painted();
        expect([reach(root), cellAt(root, 0).textContent]).toEqual(['', expect.stringMatching(/^#+$/u)]);
        for (const options of [{ cellType: () => 'boolean' as const }, laidOut({ A: { wrap: true } }), { cellButton: (_: Cells, column: GridColumn<Cells>) => (column.name === 'A' ? { label: 'Filter' } : undefined) }, { cellState: () => 'stale' as const }]) {
            const other = grid([{ A: text }], options).root;
            await painted();
            expect(reach(other)).toBe('');
        }
    });

    it('ADR-0874 / ADR-0771 / ADR-0850: a text beside an icon and a checkbox stay in their cell, and one under a bar, a mark or a button beside the Focus runs on', async () => {
        const text = 'Quarterly revenue by';
        const icon = { label: 'Up', paths: [{ d: 'M0 0H4' }] };
        const checked = columns.map(column => (column.name === 'A' ? { ...column, type: 'boolean' as const, value: () => true, editor: { kind: 'checkbox' as const } } : column));
        for (const options of [worn({ icon }), { columns: checked, cellType: () => 'boolean' as const, ...laidOut({ A: { centerTo: 'D' } }) }]) {
            const { root } = grid([{ A: text }], options);
            await painted();
            expect(reach(root)).toBe('');
        }
        for (const options of [worn({ bar: { from: 0, to: 0.5, colour: 0x63_8e_c6 } }), worn({ mark: { colour: 0xff_00_00, label: 'Note' } }), { cellButton: besideFocus }]) {
            const { root } = grid([{ A: text }], options);
            await painted();
            expect(reach(root)).toBe('A-B-C');
        }
    });

    it('ADR-0874 / ADR-0857: a text runs over a column pinned at the right edge as over any other', async () => {
        const { root } = grid([{ F: 'A title much too long for this' }], { pinnedTrailingColumnCount: 1 });
        await painted();
        expect(piecesOf(root).map(({ column, box }) => [column, box])).toEqual([['F', [508, 792]], ['G', [508, 792]], ['H', [508, 792]]]);
    });

    it('ADR-0874 / ADR-0859: a pointer resting on a text that is cut reads the whole of it, over any cell it runs over, and none of one shown whole', async () => {
        const title = 'A title much too long for this';
        const { root, told } = grid([{ A: title, C: 'x' }, { A: 'Quarterly revenue by' }]);
        await painted();
        const said: (string | undefined)[] = [];
        for (const [x, y] of [[10, 10], [150, 10], [10, 38], [150, 38], [250, 10]] as const) {
            const event = new MouseEvent('mousemove', { bubbles: true });
            Object.defineProperty(event, 'offsetX', { value: x });
            Object.defineProperty(event, 'offsetY', { value: y });
            q(root, '.ex-viewport').dispatchEvent(event);
            told.clock.advance(300);
            await painted();
            const message = root.querySelector('.ex-message');
            said.push(message === null ? undefined : message.textContent);
        }
        expect(said).toEqual([title, title, undefined, undefined, undefined]);
    });

    it('ADR-0874: without the Consumer\'s word on which cells hold something, every text ends in its own cell', async () => {
        const plain: Partial<GridOptions<Cells>> = { columns, source: GridSource.from<Cells>([{ A: 'Quarterly revenue by' }]), cellMetrics: metrics };
        const { root } = mount<Cells>(plain as GridOptions<Cells>);
        await painted();
        expect(root.querySelector('.ex-overhang')).toBeNull();
    });

    it('ADR-0874 / ADR-0873: it stands as high in a tall row as its own cell places it, and wears its own Font, not that of the cells it runs over', async () => {
        const appearance = new Map<string, CellAppearance>(Object.entries({ A: { bold: true, underline: true }, B: { italic: true, fill: 0xff_ff_00 } }));
        const { root } = grid([{ A: 'Quarterly revenue by' }], {
            source: GridSource.from<Cells>([{ A: 'Quarterly revenue by' }], { rowHeightOf: () => 68 }),
            cellAppearance: (_, column) => ({ ...appearance.get(column.name) }), ...laidOut({ A: { verticalAlign: 'bottom' } }),
        });
        await painted();
        const [own, beside] = [0, 1].map(column => q(cellAt(root, column), '.ex-overhang'));
        expect([own?.style.top, beside?.style.top]).toEqual(['40px', '40px']);
        expect([own?.className, beside?.className]).toEqual(['ex-overhang ex-font-xbu', 'ex-overhang ex-font-xbu']);
        expect(cellAt(root, 1).className.split(' ')).not.toContain('ex-font-xi');
        expect(cellAt(root, 1).className.split(' ')).toContain('ex-fill-ffff00');
    });

    it('ADR-0874 / ADR-0004: a cell on screen shows its piece of a text whose own cell is not painted, from either side', async () => {
        const names = Array.from({ length: 60 }, (_, place) => `C${place}`);
        const wide = { columns: columnsOf(names), nearestHeldCell: holdsOver(names), viewportWidth: 300 };
        const { root } = grid([{ C1: 'x'.repeat(200) }, { C40: 'x'.repeat(250) }, { C1: 'x', C40: 'y' }], { ...wide, cellAlign: (row) => (row['C40'] === undefined ? 'left' : 'right') });
        // In steps, since a jump paints Placeholders until it rests (ADR-0004).
        for (let left = 250; left <= 1500; left += 250) await scrollTo(root, 0, left);
        expect(root.querySelector('[id$="r0c1"]')).toBeNull();
        // 2000px of text from 108px end at 2108; 2500px of it that end at 4092 begin at 1592.
        expect(piecesOf(root, 0, names).map(piece => piece.column)).toEqual(expect.arrayContaining(['C15', 'C16', 'C17']));
        expect(new Set(piecesOf(root, 0, names).map(piece => piece.box.join(' ')))).toEqual(new Set(['108 5992']));
        const second = piecesOf(root, 1, names).map(piece => piece.column);
        expect([second.includes('C14'), second.includes('C15'), second.includes('C16')]).toEqual([false, true, true]);
        expect(piecesOf(root, 2, names)).toEqual([]);
    });

    it('ADR-0874: a text in a pinned column runs over the column beside it, and the one scrolled there shows its own piece', async () => {
        const { root } = grid([{ A: 'A title much too long for this' }], { pinnedColumnCount: 1, viewportWidth: 250 });
        await painted();
        expect(reach(root).startsWith('A-B-C-')).toBe(true);
        await scrollTo(root, 0, 200);
        expect(new Set(piecesOf(root).map(piece => piece.box.join(' ')))).toEqual(new Set(['8 792']));
    });

    it('ADR-0874 / ADR-0003: while the cell is edited its Overhang is not shown, and no row is painted again for it', async () => {
        const { root, view } = grid([{ A: 'Quarterly revenue by' }, { A: 'Quarterly revenue by' }], { onEdit: () => { /* nothing is committed here */ } });
        await painted();
        const rows = rowsOf(root);
        const hidden = (): string[] => [...root.querySelectorAll('.ex-overhang-edited')].map(each => each.id.replace(/^.*r/u, 'r'));
        expect(hidden()).toEqual([]);
        view.placeSelection(selectionRange(0, 0, 1, 1), cell(0, 0), view.readView().rowSequenceVersion);
        await painted();
        root.focus();
        key('F2');
        await painted();
        expect(hidden()).toEqual(['r0c1', 'r0c2']);
        expect(rowsOf(root).every((row, i) => row === rows[i])).toBe(true);
        key('Escape');
        await painted();
        expect(hidden()).toEqual([]);
    });
});

describe('A cell centred across the cells after it (ADR-0874)', () => {
    it('ADR-0874: its text stands in the middle of all of them, short or long, with no gridline between them', async () => {
        const { root } = grid([{ A: 'Total' }, { A: 'Total', C: 'x' }], laidOut({ A: { centerTo: 'D' } }));
        await painted();
        expect(piecesOf(root).map(({ column, box, align, on }) => [column, box, align, on])).toEqual([
            ['A', [8, 392], 'center', true], ['B', [8, 392], 'center', true], ['C', [8, 392], 'center', true], ['D', [8, 392], 'center', false],
        ]);
        // A cell that holds something ends them.
        expect(piecesOf(root, 1).map(({ column, box }) => [column, box])).toEqual([['A', [8, 192]], ['B', [8, 192]]]);
    });

    it('ADR-0874 / ADR-0016: a number is centred so too, and is hashed only where all of them are too narrow', async () => {
        const { root } = grid([{ A: 12_345_678_901 }, { A: 12_345_678_901, C: 'x' }, { A: 12_345_678_901, B: 'x' }], laidOut({ A: { centerTo: 'D' } }));
        await painted();
        expect(piecesOf(root).map(({ column, text }) => [column, text])).toEqual(['A', 'B', 'C', 'D'].map(column => [column, '12345678901']));
        expect(reach(root, 1)).toBe('A-B');
        expect([reach(root, 2), cellAt(root, 0, 2).textContent]).toEqual(['', expect.stringMatching(/^#+$/u)]);
    });

    it('ADR-0874: a text wider than all of them runs on both ways', async () => {
        const { root } = grid([{ D: 'A title much too long for this' }], laidOut({ D: { centerTo: 'E' } }));
        await painted();
        // 300px about 400px.
        expect(reach(root)).toBe('C-D-E-F');
    });

    it('ADR-0874: an answer the grid cannot use is refused in words, as an untyped caller may give it', () => {
        expect(over({ nearestHeldCell: 1 })).toThrow('nearestHeldCell is a function (ADR-0874).');
        expect(over({ nearestHeldCell: () => 7 })).toThrow('nearestHeldCell answers a column\'s name, or undefined for none (ADR-0874).');
        expect(over({ nearestHeldCell: () => 'Z' })).toThrow("nearestHeldCell answers the name of one of the grid's columns, and 'Z' is not one (ADR-0874).");
        expect(over({ nearestHeldCell: (_: Cells, _c: GridColumn<Cells>, toward: string) => (toward === 'right' ? 'A' : undefined) }))
            .toThrow("nearestHeldCell answers a column at 'B' or beyond it toward the right, not 'A' (ADR-0874).");
        expect(over(laidOut({ A: { centerTo: 7 as never } }))).toThrow('cellLayout answers centerTo as a column\'s name (column "A", ADR-0874).');
        expect(over({ ...laidOut({ B: { centerTo: 'A' } }), source: GridSource.from<Cells>([{ B: 'x' }]) })).toThrow("cellLayout answers centerTo as a column at 'B' or after it (ADR-0874).");
        expect(over({ ...laidOut({ A: { centerTo: 'B' } }), nearestHeldCell: undefined })).toThrow('the grid declares no nearestHeldCell');
    });
});
