// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a Cell Bar and a Cell Icon (ADR-0771), a Cell Mark (ADR-0775) and a Cell Sparkline (ADR-0956). The
// Consumer says where a bar lies and what an icon looks like; the grid draws both, charges the icon's room to the text and tells a
// reader the icon's words.
import { afterEach, describe, expect, it } from 'vitest';
import type { CellAppearance } from '../src/cells/cell-appearance';
import type { CellBar, CellIcon, CellMark, CellSparkline } from '../src/cells/cell-drawing';
import { CellTextMetrics } from '../src/columns/cell-text-metrics';
import type { GridColumn } from '../src/dom/grid-column';
import type { GridOptions } from '../src/dom/grid-options';
import { GridSource } from '../src/source/grid-source';
import { mount, painted, unmountAll } from './grid-harness';

afterEach(unmountAll);

interface Line { readonly id: string; readonly desk: string; readonly amount: number }

const desk: GridColumn<Line> = { name: 'Desk', type: 'text', value: line => line.desk, width: 160 };
const amount: GridColumn<Line> = { name: 'Amount', type: 'number', value: line => line.amount, width: 100 };
const lines: readonly Line[] = [{ id: '1', desk: 'Credit', amount: 5 }, { id: '2', desk: 'Rates', amount: 1234567 }];

const bar: CellBar = { from: 0.25, to: 0.75, colour: 0x638EC6 };
const up: CellIcon = { label: 'up arrow', paths: [{ d: 'M8 2 L14 8 H2 Z', fill: 0x00B050 }] };

const sized = { rowHeight: 24, headerHeight: 28, viewportHeight: 320, viewportWidth: 720, columns: [desk, amount] } as const;

function gridOf(appearance: (line: Line, column: GridColumn<Line>) => CellAppearance, extra: Partial<GridOptions<Line>> = {}) {
    return mount<Line>({
        ...sized, source: GridSource.from(lines, { rowKey: line => line.id }),
        cellAppearance: appearance, ...extra,
    });
}

const onAmount = (drawn: CellAppearance) => (_: Line, column: GridColumn<Line>): CellAppearance => (column === amount ? drawn : {});
const cellAt = (root: HTMLElement, row: number, column: number): HTMLElement => {
    const found = root.querySelector<HTMLElement>(`[id$="r${row}c${column}"]`);
    if (found === null) throw new Error(`no cell at ${row}, ${column}`);
    return found;
};
const part = (cell: HTMLElement, name: string): Element => {
    const found = cell.querySelector(`.${name}`);
    if (found === null) throw new Error(`no ${name} in ${cell.outerHTML}`);
    return found;
};

// A grid whose cell is given `mark`, as an untyped caller may hand one.
const gridMarked = (mark: unknown): unknown => gridOf(onAmount({ mark: mark as CellMark }));
// And one whose cell is given `sparkline`.
const gridDrawn = (sparkline: unknown): unknown => gridOf(onAmount({ sparkline: sparkline as CellSparkline }));

describe('a Cell Bar', () => {
    it('ADR-0771: lies between the shares it is given, told to no reader, and the cell keeps its text and its name', async () => {
        const { root } = gridOf(onAmount({ bar: { ...bar, borderColour: 0x102030, fade: 'right' } }));
        await painted();
        const cell = cellAt(root, 0, 1);
        const band = part(cell, 'ex-cell-bar');
        expect(band.getAttribute('style')).toBe('--ex-cell-bar-from: 0.25; --ex-cell-bar-to: 0.75; --ex-cell-bar-color: #638ec6; --ex-cell-bar-border: #102030;');
        expect(band.getAttribute('data-ex-fade')).toBe('right');
        expect(band.getAttribute('aria-hidden')).toBe('true');
        expect(cell.textContent).toBe('5');
        expect(cell.hasAttribute('aria-label')).toBe(false);
        expect(cell.querySelector('.ex-cell-bar-axis')).toBeNull();
        expect(cellAt(root, 0, 0).childElementCount).toBe(0);
    });

    it('ADR-0771: of no length is its axis alone', async () => {
        const { root } = gridOf(onAmount({ bar: { from: 0.4, to: 0.4, colour: 0, axis: { at: 0.4, colour: 0x000000 } } }));
        await painted();
        const cell = cellAt(root, 0, 1);
        expect(cell.querySelector('.ex-cell-bar')).toBeNull();
        expect(part(cell, 'ex-cell-bar-axis').getAttribute('style')).toBe('--ex-cell-bar-from: 0.4; --ex-cell-bar-color: #000000;');
    });

    it('ADR-0771, ADR-0003: a row is painted again only where what it has drawn moved', async () => {
        const drawn = (line: Line, column: GridColumn<Line>): CellAppearance => (column === amount ? { bar: { ...bar, to: line.amount / 10 } } : {});
        const [first, second]: readonly [Line, Line] = [{ id: '1', desk: 'Credit', amount: 5 }, { id: '2', desk: 'Rates', amount: 7 }];
        const { root, view } = mount<Line>({ ...sized, rows: [first, second], cellAppearance: drawn });
        await painted();
        const [above, below] = [cellAt(root, 0, 1), cellAt(root, 1, 1)];
        view.update({ ...sized, rows: [{ ...first, amount: 6 }, second], cellAppearance: drawn });
        await painted();
        expect(cellAt(root, 0, 1)).not.toBe(above);
        expect(part(cellAt(root, 0, 1), 'ex-cell-bar').getAttribute('style')).toContain('--ex-cell-bar-to: 0.6;');
        expect(cellAt(root, 1, 1)).toBe(below);
    });

    it('ADR-0771: ends out of the cell, the wrong way round, or a colour that is no RGB are refused by name', () => {
        for (const wrong of [{ ...bar, from: -0.1 }, { ...bar, to: 1.1 }, { ...bar, from: 0.8 }, { ...bar, from: Number.NaN }, { ...bar, colour: 0x1000000 },
            { ...bar, axis: { at: 2, colour: 0 } }]) {
            expect(() => gridOf(onAmount({ bar: wrong }))).toThrow(/ADR-0771/u);
        }
    });
});

describe('a Cell Icon', () => {
    it('ADR-0771 section 4: is drawn at the text\'s left, and the cell is named by its value and the icon\'s words', async () => {
        const { root } = gridOf(onAmount({ icon: up }));
        await painted();
        const cell = cellAt(root, 0, 1);
        const icon = part(cell, 'ex-cell-icon');
        expect(cell.classList.contains('ex-cell-icon-cell')).toBe(true);
        expect(cell.getAttribute('aria-label')).toBe('5, up arrow');
        expect(icon.getAttribute('aria-hidden')).toBe('true');
        expect(icon.querySelector('path')?.getAttribute('fill')).toBe('#00b050');
    });

    it('ADR-0771 section 3, ADR-0016: a number that does not fit beside the icon becomes ####, though it fits the cell', async () => {
        const narrow: GridColumn<Line> = { ...amount, width: 92 };
        const plain = gridOf(() => ({}), { columns: [desk, narrow] });
        await painted();
        expect(cellAt(plain.root, 1, 1).textContent).toBe('1234567');
        const { root } = gridOf((_, column) => (column === narrow ? { icon: up } : {}), { columns: [desk, narrow] });
        await painted();
        expect(cellAt(root, 1, 1).querySelector('.ex-hashes')).not.toBeNull();
        expect(cellAt(root, 1, 1).getAttribute('aria-label')).toBe('1234567, up arrow');
    });

    it('ADR-0771 section 3, ADR-0016: an Auto width gives it its room', async () => {
        const auto: GridColumn<Line> = { name: 'Amount', type: 'number', value: line => line.amount * 100_000_000 };
        const widthOf = async (appearance: (line: Line, column: GridColumn<Line>) => CellAppearance): Promise<number> => {
            const { root } = gridOf(appearance, { columns: [desk, auto] });
            await painted();
            return Number.parseFloat(cellAt(root, 1, 1).style.width);
        };
        const [plain, iconed] = [await widthOf(() => ({})), await widthOf((_, column) => (column === auto ? { icon: up } : {}))];
        expect(iconed - plain).toBe(20);
    });

    it('ADR-0771 section 3, ADR-0016: and the widest number of an Auto column fits it, whatever the font\'s widths are', async () => {
        // Widths of a face in fractions of a pixel, which the room added to one and taken off again would not leave whole.
        const auto: GridColumn<Line> = { name: 'Amount', type: 'number', value: line => line.amount };
        for (const digitWidthPx of [7.861, 7.8640625, 7.9, 8.047, 8.1, 8.2, 8.3]) {
            for (const widest of [12345678, 123456789, 1234567890, 12345678901, 123456789012]) {
                const { root } = gridOf((_, column) => (column === auto ? { icon: up } : {}), {
                    columns: [desk, auto], cellMetrics: new CellTextMetrics({ digitWidthPx, cellHorizontalPaddingPx: 8 }),
                    source: GridSource.from([{ id: '1', desk: 'Credit', amount: widest }], { rowKey: line => line.id }),
                });
                await painted();
                expect(cellAt(root, 0, 1).textContent, `${String(widest)} at ${String(digitWidthPx)}`).toBe(String(widest));
            }
        }
    });

    it('ADR-0771 section 3, ADR-0016: in a column narrower than what stands beside the number, the number is ####', async () => {
        const narrow: GridColumn<Line> = { ...amount, width: 40 };
        const { root } = gridOf((_, column) => (column === narrow ? { icon: up } : {}), {
            columns: [desk, narrow], cellLayout: (_, column) => (column === narrow ? { indentPx: 30 } : undefined),
        });
        await painted();
        expect(cellAt(root, 0, 1).querySelector('.ex-hashes')).not.toBeNull();
        expect(cellAt(root, 0, 1).getAttribute('aria-label')).toBe('5, up arrow');
    });

    it('ADR-0771 section 3, ADR-0016: a cell narrower than what stands beside its text keeps its width, its padding cut to it', async () => {
        const narrow: GridColumn<Line> = { ...amount, width: 40 };
        const paddings = async (extra: Partial<GridOptions<Line>>): Promise<string[]> => {
            const { root } = gridOf((_, column) => (column === narrow ? { icon: up } : {}), { columns: [desk, narrow], ...extra });
            await painted();
            const { paddingLeft, paddingRight } = cellAt(root, 0, 1).style;
            return [paddingLeft, paddingRight];
        };
        // The icon's 20 and the padding's 16 fit in 40 pixels; a button's 22 beside them do not.
        expect(await paddings({})).toEqual(['', '']);
        expect(await paddings({ cellButton: (_, column) => (column === narrow ? { label: 'Choose' } : undefined), onCellButtonPress: () => { /* none is pressed here */ } })).toEqual(['10px', '30px']);
    });

    it('ADR-0771 section 3: beside no text it stands where the text would, and the value is still told', async () => {
        const { root } = gridOf(onAmount({ icon: up }), { paintedText: (_, column) => (column === amount ? '' : undefined) });
        await painted();
        const cell = cellAt(root, 0, 1);
        expect(cell.classList.contains('ex-cell-icon-alone')).toBe(true);
        expect(cell.classList.contains('ex-cell-icon-cell')).toBe(false);
        expect(cell.textContent).toBe('');
        expect(cell.getAttribute('aria-label')).toBe('5, up arrow');
    });

    it('ADR-0771: a path of no colour takes the text\'s, and one of a line alone is not filled', async () => {
        const { root } = gridOf(onAmount({ icon: { label: 'mark', paths: [{ d: 'M0 0H4' }, { d: 'M0 0H4', stroke: 0xff0000, strokeWidth: 2 }] } }));
        await painted();
        const [first, second] = [...part(cellAt(root, 0, 1), 'ex-cell-icon').querySelectorAll('path')];
        expect(first?.getAttribute('fill')).toBe('currentColor');
        expect([second?.getAttribute('fill'), second?.getAttribute('stroke'), second?.getAttribute('stroke-width')]).toEqual(['none', '#ff0000', '2']);
    });

    it('ADR-0771, ADR-0033: an icon with no words, no path or a colour that is no RGB is refused by name', () => {
        for (const wrong of [{ ...up, label: ' ' }, { ...up, paths: [] }, { ...up, paths: [{ d: '' }] }, { ...up, paths: [{ d: 'M0 0', fill: -1 }] }]) {
            expect(() => gridOf(onAmount({ icon: wrong }))).toThrow(/ADR-0771/u);
        }
    });
});

describe('a Cell Mark', () => {
    const noted: CellMark = { colour: 0xC00000, label: 'has a note' };

    it('ADR-0775: stands in the corner in its colour, told by the cell\'s name after its value, and leaves the text as it was', async () => {
        const { root } = gridOf(onAmount({ mark: noted }));
        await painted();
        const cell = cellAt(root, 0, 1);
        const mark = part(cell, 'ex-cell-mark');
        expect(mark.getAttribute('style')).toContain('--ex-cell-mark-color: #c00000');
        expect(mark.getAttribute('aria-hidden')).toBe('true');
        expect(cell.textContent).toBe('5');
        expect(cell.getAttribute('aria-label')).toBe('5, has a note');
        expect(cellAt(root, 0, 0).querySelector('.ex-cell-mark')).toBeNull();
    });

    it('ADR-0775, ADR-0016: takes no room, so a number that fits its cell fits it with a mark', async () => {
        const narrow = { ...amount, width: 92 };
        const appearance = (mark: CellAppearance) => (_: Line, column: GridColumn<Line>): CellAppearance => (column === narrow ? mark : {});
        const plain = gridOf(appearance({}), { columns: [desk, narrow] });
        const marked = gridOf(appearance({ mark: noted }), { columns: [desk, narrow] });
        const iconed = gridOf(appearance({ icon: up }), { columns: [desk, narrow] });
        await painted();
        expect(cellAt(plain.root, 1, 1).textContent).toBe('1234567');
        expect(cellAt(marked.root, 1, 1).textContent).toBe('1234567');
        expect(cellAt(iconed.root, 1, 1).querySelector('.ex-hashes')).not.toBeNull();
    });

    it('ADR-0775: beside an icon the cell is named by its value, the icon\'s words and then the mark\'s, and with no value by the mark\'s alone', async () => {
        const { root } = gridOf((_, column) => (column === desk ? { mark: noted } : { icon: up, mark: noted }),
            { source: GridSource.from([{ id: '1', desk: '', amount: 5 }], { rowKey: line => line.id }) });
        await painted();
        expect(cellAt(root, 0, 1).getAttribute('aria-label')).toBe('5, up arrow, has a note');
        expect(cellAt(root, 0, 0).getAttribute('aria-label')).toBe('has a note');
    });

    it('ADR-0775, ADR-0003: a row is painted again only where its mark changed', async () => {
        const marked = (line: Line, column: GridColumn<Line>): CellAppearance => (column === amount && line.desk.endsWith('!') ? { mark: { ...noted } } : {});
        const [credit, rates]: readonly [Line, Line] = [{ id: '1', desk: 'Credit!', amount: 5 }, { id: '2', desk: 'Rates', amount: 7 }];
        const { root, view } = mount<Line>({ ...sized, rows: [credit, rates], cellAppearance: marked });
        await painted();
        const [first, second] = [cellAt(root, 0, 1), cellAt(root, 1, 1)];
        view.update({ ...sized, rows: [credit, { ...rates, desk: 'Rates!' }], cellAppearance: marked });
        await painted();
        expect(cellAt(root, 0, 1)).toBe(first);
        expect(cellAt(root, 1, 1)).not.toBe(second);
        expect(cellAt(root, 1, 1).querySelector('.ex-cell-mark')).not.toBeNull();
    });

    it('ADR-0775, ADR-0033: a mark with no words or a colour that is no RGB is refused by name', () => {
        expect(() => gridMarked({ colour: 0xC00000, label: ' ' })).toThrow('its label is not empty');
        expect(() => gridMarked({ colour: -1, label: 'x' })).toThrow('A Cell Mark\'s colour is an RGB number');
        expect(() => gridMarked('red')).toThrow('A Cell Mark is { colour, label }');
    });
});

describe('a Cell Sparkline', () => {
    const trend: CellSparkline = { label: 'up from 1 to 3', paths: [{ d: 'M0 100L100 0', stroke: 0x4F7FC4, strokeWidth: 1.5 }, { d: 'M100 0h0', stroke: 0xD0504A, strokeWidth: 4.5 }] };

    it('ADR-0956: is drawn over the bar and beneath the text, told to no reader, and the cell is named by its value and the words', async () => {
        const { root } = gridOf(onAmount({ sparkline: trend, bar, icon: up, mark: { colour: 0xFF0000, label: 'has a note' } }));
        await painted();
        const cell = cellAt(root, 1, 1);
        const drawn = part(cell, 'ex-cell-sparkline');
        expect([drawn.getAttribute('viewBox'), drawn.getAttribute('preserveAspectRatio'), drawn.getAttribute('aria-hidden'), drawn.getAttribute('style')]).toEqual(['0 0 100 100', 'none', 'true', null]);
        expect([...drawn.children].map(path => ['d', 'fill', 'stroke', 'stroke-width'].map(name => path.getAttribute(name))))
            .toEqual([['M0 100L100 0', 'none', '#4f7fc4', '1.5'], ['M100 0h0', 'none', '#d0504a', '4.5']]);
        expect(part(cell, 'ex-cell-bar').compareDocumentPosition(drawn) & 4).toBe(4);
        expect(cell.getAttribute('aria-label')).toBe('1234567, up arrow, up from 1 to 3, has a note');
        expect(cellAt(root, 0, 0).childElementCount).toBe(0);
    });

    it('ADR-0956, ADR-0016: over the whole cell it takes no room, and in a width of its own the text keeps out of it', async () => {
        const { root } = gridOf(onAmount({ sparkline: trend }));
        const beside = gridOf(onAmount({ sparkline: { ...trend, widthPx: 30 } }));
        const both = gridOf(onAmount({ sparkline: { ...trend, widthPx: 30 }, icon: up }));
        await painted();
        expect(cellAt(root, 1, 1).textContent).toBe('1234567');
        // The number of seven digits that fitted its cell does not fit beside the drawing, and the 5 does.
        expect(cellAt(beside.root, 1, 1).textContent).toMatch(/^#+$/u);
        expect(cellAt(beside.root, 0, 1).textContent).toBe('5');
        expect(cellAt(beside.root, 0, 1).style.getPropertyValue('--ex-cell-drawn-room')).toBe('38px');
        expect(part(cellAt(beside.root, 0, 1), 'ex-cell-sparkline-beside').getAttribute('style')).toBe('--ex-cell-sparkline-width: 30px; --ex-cell-sparkline-left: 0px;');
        // After an icon, whose room it adds to.
        expect(cellAt(both.root, 0, 1).style.getPropertyValue('--ex-cell-drawn-room')).toBe('58px');
        expect(part(cellAt(both.root, 0, 1), 'ex-cell-sparkline-beside').getAttribute('style')).toBe('--ex-cell-sparkline-width: 30px; --ex-cell-sparkline-left: 20px;');
    });

    it('ADR-0956: alone where no text is painted, the cell is still told its value', async () => {
        const { root } = gridOf(onAmount({ sparkline: trend }), { paintedText: (_, { name }) => (name === 'Amount' ? '' : undefined) });
        await painted();
        const cell = cellAt(root, 0, 1);
        expect(cell.textContent).toBe('');
        expect(cell.getAttribute('aria-label')).toBe('5, up from 1 to 3');
    });

    it('ADR-0956, ADR-0003: a row is painted again only where its drawing changed', async () => {
        // A drawing made anew for each answer, as a Consumer that holds none makes it.
        const drawn = (line: Line, column: GridColumn<Line>): CellAppearance => (column === amount ? { sparkline: { ...trend, paths: [{ d: `M0 ${line.amount}h0`, stroke: 0x4F7FC4 }] } } : {});
        const [first, second]: readonly [Line, Line] = [{ id: '1', desk: 'Credit', amount: 5 }, { id: '2', desk: 'Rates', amount: 7 }];
        const { root, view } = mount<Line>({ ...sized, rows: [first, second], cellAppearance: drawn });
        await painted();
        const [above, below] = [cellAt(root, 0, 1), cellAt(root, 1, 1)];
        view.update({ ...sized, rows: [{ ...first, amount: 6 }, second], cellAppearance: drawn });
        await painted();
        expect(cellAt(root, 0, 1)).not.toBe(above);
        expect(part(cellAt(root, 0, 1), 'ex-cell-sparkline').innerHTML).toContain('M0 6h0');
        expect(cellAt(root, 1, 1)).toBe(below);
    });

    it('ADR-0956, ADR-0033: one with no words, no path, a colour that is no RGB or a width that is none is refused by name', () => {
        expect(() => gridDrawn({ ...trend, label: ' ' })).toThrow('ADR-0956');
        expect(() => gridDrawn({ ...trend, paths: [] })).toThrow('ADR-0956');
        expect(() => gridDrawn({ ...trend, paths: [{ d: 'M0 0', stroke: -1 }] })).toThrow('ADR-0956');
        expect(() => gridDrawn({ ...trend, widthPx: 0 })).toThrow('ADR-0956');
        expect(() => gridDrawn(null)).toThrow('ADR-0956');
    });
});
