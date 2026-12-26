// Which cell the Consumer's edge answer is asked about (ADR-0050 item 2, ADR-0052), which a shared case, whose
// answer is one written cell, cannot see. What a gesture makes of an answer is in tests/cases/selection/headings.json.
import { expect, it } from 'vitest';
import { cell, type CellPosition } from '../src/selection/cell';
import { selectionRange } from '../src/selection/range';
import { Selection } from '../src/selection/selection';

const grid = { rowCount: 100, columnCount: 26 };

it('ADR-0052 / DC-7: Ctrl+Shift+arrow asks from the Extent, so a second press goes on from where the first stopped', () => {
    const asked: CellPosition[] = [];
    const blockEnds = (from: CellPosition): CellPosition => {
        asked.push(from);
        return cell(from.row, from.column < 4 ? 4 : 25);
    };

    const selection = Selection.empty.click(cell(3, 2), grid)
        .extendToEdge('right', grid, blockEnds)
        .extendToEdge('right', grid, blockEnds);

    expect(asked).toEqual([cell(3, 2), cell(3, 4)]);
    expect(selection.ranges).toEqual([selectionRange(3, 2, 1, 24)]);
    expect(selection.focus).toEqual(cell(3, 2));
});
