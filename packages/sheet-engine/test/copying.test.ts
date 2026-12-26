// ADR-0980: a copy too large for one task is made in steps, and comes to what the same copy made at once comes to; who
// reads the Workbook a part at a time hears that it is about to change before it does, whatever changes it.
import { describe, expect, it } from 'vitest';
import { CellAddress } from '../src/cell-address';
import { CellRange } from '../src/cell-range';
import { Culture } from '../src/culture';
import type { SheetCopy } from '../src/sheet';
import { SheetEdit } from '../src/sheet-edit';
import { SheetSize } from '../src/sheet-size';
import { Workbook } from '../src/workbook';

const at = (text: string): CellAddress => CellAddress.parse(text);

function filled(rows: number): Workbook {
    const workbook = new Workbook(Culture.of('en-US'));
    workbook.do('Sheet1', SheetEdit.enterMany(Array.from({ length: rows }, (_, row) => [new CellAddress(row, 0), row % 2 === 0 ? String(row) : `=A${row}*2`] as const)));
    return workbook;
}

describe('a copy made in steps (ADR-0980)', () => {
    it('comes to what the copy made at once comes to, and says how many cells it has written', () => {
        const { shown } = filled(3000);
        const range = CellRange.parse('A1:B2000');
        const steps = shown.copying(range);
        const told: number[] = [];
        let copy: SheetCopy | undefined;
        while (copy === undefined) {
            const step = steps.next();
            if (step.done === true) copy = step.value;
            else told.push(step.value);
        }
        const atOnce = shown.copy(range);
        expect([copy.text, copy.html]).toEqual([atOnce.text, atOnce.html]);
        // The cells looked at for a Value still on its way come first, and none is written by then.
        const written = told.filter(count => count > 0);
        expect(written).toEqual([500, 1000, 1500, 2000, 2500, 3000, 3500, 4000]);
    });
});

describe('a reader told before the Workbook changes (ADR-0980)', () => {
    it.each([
        ['an edit', (workbook: Workbook) => { workbook.do('Sheet1', SheetEdit.enter(at('A1'), '7')); }],
        ['a clear', (workbook: Workbook) => { workbook.do('Sheet1', SheetEdit.clear([CellRange.parse('A1:A1')])); }],
        ['a smaller Sheet', (workbook: Workbook) => { workbook.resize(new SheetSize(50, 5)); }],
        ['rows hidden', (workbook: Workbook) => { workbook.hideRows(workbook.shown.name, 1, 1); }],
        ['another day', (workbook: Workbook) => { workbook.setToday({ year: 2026, month: 12, day: 26 }); }],
        ['another seed', (workbook: Workbook) => { workbook.setSeed(3n, 1); }],
    ])('hears of %s while the Workbook is as it was, and no more once it stops', (_, change) => {
        const workbook = filled(4);
        const before = JSON.stringify(workbook.toDocument());
        const seen: string[] = [];
        const stop = workbook.beforeChange(() => { seen.push(JSON.stringify(workbook.toDocument())); });
        change(workbook);
        expect(seen.length).toBeGreaterThan(0);
        expect(seen[0]).toBe(before);
        stop();
        const heard = seen.length;
        workbook.do('Sheet1', SheetEdit.enter(at('A2'), '9'));
        expect(seen).toHaveLength(heard);
    });
});
