// Layer 1 (ADR-0858): which rows a Selection names, and where new ones come beside it.
import { describe, expect, it } from 'vitest';
import { GridDeleteRowsIntent, GridInsertRowsIntent, insertionBeside, placeOfAdded, rowsRefusal, rowsTouched } from '../src/rows/row-intents';
import { selectionRange } from '../src/selection/range';

const at = (topRow: number, leftColumn: number, rowCount: number, columnCount: number): ReturnType<typeof selectionRange> => selectionRange(topRow, leftColumn, rowCount, columnCount);

describe('The rows a Selection names (ADR-0858)', () => {
    it('joins ranges that share or touch rows, whatever their columns, and keeps the others apart', () => {
        expect(rowsTouched([at(8, 0, 2, 1), at(2, 3, 2, 1), at(3, 0, 2, 2), at(5, 1, 1, 1)])).toEqual([{ start: 2, count: 4 }, { start: 8, count: 2 }]);
        expect(rowsTouched([])).toEqual([]);
    });

    it('names no row with nothing selected, or with whole columns selected and not whole rows', () => {
        expect(rowsRefusal([], 10, 3)).toBe('emptySelection');
        expect(rowsRefusal([at(0, 1, 10, 1)], 10, 3)).toBe('wholeColumns');
        expect(rowsRefusal([at(0, 0, 10, 3)], 10, 3), 'every row, whole').toBeUndefined();
        expect(rowsRefusal([at(0, 1, 1, 1)], 1, 3), 'the one row there is').toBeUndefined();
        expect(rowsRefusal([at(0, 1, 9, 1)], 10, 3)).toBeUndefined();
    });

    it('comes above the first row of the range or below its last, as many as it has', () => {
        expect(insertionBeside(at(4, 1, 3, 1), 'above')).toEqual({ beside: 4, position: 4, count: 3 });
        expect(insertionBeside(at(4, 1, 3, 1), 'below')).toEqual({ beside: 6, position: 7, count: 3 });
    });

    it('goes to the first row added that is shown, and says when one is not', () => {
        const [a, b, c] = [{}, {}, {}];
        expect(placeOfAdded({ rows: [c, a] }, [b, a, c], 10)).toEqual({ row: 11, hidden: false });
        expect(placeOfAdded({ rows: [a, c] }, [b, a], 0)).toEqual({ row: 1, hidden: true });
        expect(placeOfAdded({ rows: [c] }, [b, a], 0)).toEqual({ row: undefined, hidden: true });
        expect(placeOfAdded({ position: 40, count: 1, hidden: false }, [], 0)).toEqual({ row: 40, hidden: false });
    });

    it('refuses an answer that says nothing was done', () => {
        const insert = new GridInsertRowsIntent<object>('above', undefined, 0, 1, 0);
        expect(() => { insert.added([]); }).toThrow(/ADR-0858/);
        expect(() => { insert.addedAt(-1); }).toThrow(RangeError);
        expect(() => { insert.addedAt(1, { count: 0 }); }).toThrow(RangeError);
        insert.addedAt(undefined, { count: 2 });
        expect(insert.said).toEqual({ position: undefined, count: 2, hidden: true });
        const remove = new GridDeleteRowsIntent([{ start: 1, count: 2 }, { start: 5, count: 1 }], 3);
        expect(remove.count).toBe(3);
        expect(() => { remove.deleted(0); }).toThrow(RangeError);
        remove.deleted();
        expect(remove.said).toBe(3);
    });
});
