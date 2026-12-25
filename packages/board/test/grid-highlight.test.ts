// What a grid's `highlight` paints its cells with (ADR-0896). How it is read and said is the shared cases', tests/cases/board/grid-highlight.json.
import { describe, expect, it } from 'vitest';
import type { CellAppearance } from '@ex-grid/core';
import { BoardInput, readJsonText } from '@ex-grid/data';
import { bindBoard, bindBoardThrough, readBoard, type BoardSource, type BoundGridView } from '../src/index';
import { highlightAppearance } from '../src/grid-highlight';

const [bad, warning] = [{ fontColour: 0x9C0006, fill: 0xFFC7CE }, { fontColour: 0x9C5700, fill: 0xFFEB9C }];

const declaration = '{"columns": [{"name": "desk", "type": "text"}, {"name": "pnl", "type": "decimal"}]}';
const trades = BoardInput.read('trades', readJsonText(declaration), 'inputs.trades');

function painter(highlight: unknown, rows: readonly (readonly unknown[])[], spec: Record<string, unknown> = {}): (row: number, column: string) => CellAppearance {
    const columns = [{ column: 'desk' }, { column: 'pnl', format: '0', ...(spec['groupBy'] === undefined ? {} : { aggregation: 'sum' }) }];
    const board = readBoard(JSON.stringify({
        version: 1, inputs: { trades: JSON.parse(declaration) as unknown },
        views: [{ id: 't', grid: { data: 'trades', columns, highlight, ...spec } }], layout: [{ views: ['t'] }],
    }));
    const bound = bindBoard(board, { trades: trades.fromJson(JSON.stringify(rows.map(([desk, pnl]) => ({ desk, pnl })))) });
    const view = bound.view('t') as BoundGridView;
    const appearance = highlightAppearance(view.view.highlight);
    return (row, name) => {
        const column = view.columns.find(one => one.name === name);
        const shown = view.source.snapshot().window[row];
        if (column === undefined || shown === undefined) throw new Error(`No cell in row ${String(row)}, column '${name}'.`);
        return appearance(shown, column);
    };
}

describe('ADR-0896: a grid highlights by value', () => {
    it('ADR-0896: a look without columns takes the whole row, and the first that holds decides', () => {
        const at = painter([{ when: { pnl: { to: -100 } }, look: 'bad' }, { when: { pnl: { to: 0 } }, look: 'warning' }], [['Rates', -100], ['FX', -99], ['EQ', 1], ['CR', null]]);
        expect([at(0, 'desk'), at(0, 'pnl'), at(1, 'desk'), at(2, 'pnl'), at(3, 'pnl')]).toEqual([bad, bad, warning, {}, {}]);
    });

    it('ADR-0896: a look with columns takes those alone, and stands over a paint of the ground with a bar beside it', () => {
        const at = painter([{ columns: ['pnl'], paint: 'highGood' }, { columns: ['pnl'], paint: 'bar' }, { when: { desk: ['fx'] }, columns: ['pnl'], look: 'bad' }], [['Rates', 0], ['FX', 5], ['EQ', 10]]);
        expect(at(1, 'desk')).toEqual({});
        expect(at(1, 'pnl')).toEqual({ ...bad, bar: { from: 0, to: 0.5, colour: 0x638EC6, fade: 'right' } });
        expect(at(2, 'pnl')).toEqual({ fill: 0x63BE7B, fontColour: 0, bar: { from: 0, to: 1, colour: 0x638EC6, fade: 'right' } });
    });

    it('ADR-0896: the grounds run between the lowest, the middle and the highest number, a Blank left as it is', () => {
        const rows = [['a', -10], ['b', 0], ['c', 100], ['d', null]];
        const fills = (paint: string) => {
            const at = painter([{ columns: ['pnl'], paint }], rows);
            return [0, 1, 2, 3].map(row => at(row, 'pnl').fill);
        };
        expect(fills('highGood')).toEqual([0xF8696B, 0xFFEB84, 0x63BE7B, undefined]);
        expect(fills('lowGood')).toEqual([0x63BE7B, 0xFFEB84, 0xF8696B, undefined]);
        expect(fills('strength')).toEqual([0xFFFFFF, 0xF0F4FA, 0x5A8AC6, undefined]);
    });

    it('ADR-0896: a negative bar lies left of zero, whose line both signs draw', () => {
        const at = painter([{ columns: ['pnl'], paint: 'bar' }], [['a', -50], ['b', 0], ['c', 150]]);
        const axis = { at: 0.25, colour: 0x7F7F7F };
        expect([at(0, 'pnl').bar, at(1, 'pnl').bar, at(2, 'pnl').bar]).toEqual([
            { from: 0, to: 0.25, colour: 0xF8696B, fade: 'left', axis }, { from: 0.25, to: 0.25, colour: 0x638EC6, fade: 'right', axis }, { from: 0.25, to: 1, colour: 0x638EC6, fade: 'right', axis },
        ]);
    });

    it('ADR-0896: a column of one number, and one of zeros, paint without a division by nothing', () => {
        expect(painter([{ columns: ['pnl'], paint: 'highGood' }], [['a', 7], ['b', 7]])(0, 'pnl').fill).toBe(0xF8696B);
        expect(painter([{ columns: ['pnl'], paint: 'bar' }], [['a', 0], ['b', 0]])(0, 'pnl')).toEqual({});
        expect(painter([{ columns: ['pnl'], paint: 'bar' }], [['a', -5]])(0, 'pnl').bar).toEqual({ from: 0, to: 1, colour: 0xF8696B, fade: 'left' });
    });

    it('ADR-0896: a paint measures against every row, whatever the grid opens on', () => {
        const at = painter([{ columns: ['pnl'], paint: 'highGood' }], [['Rates', 0], ['FX', 5], ['EQ', 10]], { where: { desk: ['FX'] } });
        expect(at(0, 'pnl').fill).toBe(0xFFEB84);
    });

    it("ADR-0896: a group's row and the grand total's take no look and no paint", () => {
        const at = painter([{ when: { pnl: { from: 0 } }, look: 'good' }, { columns: ['pnl'], paint: 'bar' }], [['Rates', 1], ['FX', 5]], { groupBy: ['desk'], openLevels: 1 });
        expect([at(0, 'pnl'), at(4, 'pnl')]).toEqual([{}, {}]);
        expect(at(1, 'pnl').fill).toBe(0xC6EFCE);
    });

    it('ADR-0896: a grid whose rows are held on a server takes a look and no paint', async () => {
        const server: BoardSource = { shape: () => Promise.resolve(trades.shape), fetch: () => Promise.reject(new Error('A refused grid asks for no page.')) };
        const board = readBoard(`{"version": 1, "inputs": {"trades": ${declaration}}, "layout": [{"views": ["t"]}],
            "views": [{"id": "t", "grid": {"data": "trades", "columns": [{"column": "pnl", "format": "0"}], "highlight": [{"when": {"pnl": {"to": 0}}, "look": "bad"}, {"columns": ["pnl"], "paint": "bar"}]}}]}`);
        await expect(bindBoardThrough(board, {}, { trades: server })).rejects.toThrow(expect.objectContaining({
            path: 'views[0].grid.highlight[1].paint',
            message: "Input 'trades' is held on a server, whose rows a grid reads a page at a time, so it does not know the lowest and the highest to paint between; a 'look' with a limit says it of each row.",
        }));
    });
});
