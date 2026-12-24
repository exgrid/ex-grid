// Layer 1 (ADR-0733 section 5): a paste and a fill key over the rows an AutoFilter leaves out, as the Script Core's engine
// writes them. ExSheet's component names the rows shown; here, that the block's rows are laid onto them one after another
// with their formats and shifted References, that a row left out keeps its cells and its own format, that each is one step,
// and what neither can do.
import { describe, expect, it } from 'vitest';
import { CellAddress, CellRange, Culture, HiddenPositions, NumberFormat, SheetEdit, Workbook, type SheetBlock } from '../src/index';

const range = (text: string): CellRange => CellRange.parse(text);

/** A Workbook of one Sheet holding `entries`. */
function workbookOf(entries: Readonly<Record<string, string>>): Workbook {
    const workbook = new Workbook(Culture.of('en-US'));
    for (const [at, typed] of Object.entries(entries)) workbook.do('Sheet1', SheetEdit.enter(CellAddress.parse(at), typed));
    return workbook;
}

function blockOf(workbook: Workbook, copied: string): SheetBlock {
    const { block } = workbook.shown.copy(range(copied));
    if (block === undefined) throw new Error('The copy was refused.');
    return block;
}

/** The Entries of `column`'s rows 1 to 6, as each reads. */
const held = (workbook: Workbook, column: string): (string | undefined)[] =>
    [1, 2, 3, 4, 5, 6].map(row => workbook.shown.getEntry(CellAddress.parse(`${column}${String(row)}`))?.toString());

describe('a paste over the rows shown (ADR-0733 section 5)', () => {
    it('SH-104: lays the block\'s rows onto the runs of each target one after another, repeated, as one step', () => {
        const workbook = workbookOf({ A1: '=B1', A2: '=B2*2', D3: 'kept', E2: 'kept too' });
        workbook.do('Sheet1', SheetEdit.setNumberFormat(range('A2'), NumberFormat.parse('0.00')));
        const step = workbook.do('Sheet1', SheetEdit.pasteOverRuns(blockOf(workbook, 'A1:A2'), [[range('D1:D2'), range('D4'), range('D6')], [range('E1'), range('E3')]]));
        expect(held(workbook, 'D')).toEqual(['=E1', '=E2*2', 'kept', '=E4', undefined, '=E6*2']);
        expect(held(workbook, 'E')).toEqual(['=F1', 'kept too', '=F3*2', undefined, undefined, undefined]);
        expect(workbook.shown.getNumberFormat(CellAddress.parse('D6')).code).toBe('0.00');
        expect(workbook.shown.getNumberFormat(CellAddress.parse('D4')).code).toBe('General');
        step.undo();
        expect(held(workbook, 'D')).toEqual([undefined, undefined, 'kept', undefined, undefined, undefined]);
        expect(held(workbook, 'E')).toEqual([undefined, 'kept too', undefined, undefined, undefined, undefined]);
    });

    it('SH-104: throws for no run, and for rows shown the block does not repeat over whole', () => {
        const workbook = workbookOf({ A1: '1', A2: '2' });
        const block = blockOf(workbook, 'A1:A2');
        expect(() => SheetEdit.pasteOverRuns(block, [[]])).toThrow('There is no range to paste over.');
        expect(() => SheetEdit.pasteOverRuns(block, [[range('D1:D2'), range('D4')]])).toThrow('A target of 3 row(s) is not a whole multiple of a 2 × 1 block.');
    });
});

describe('a fill key over rows left out (ADR-0733 section 5)', () => {
    const leftOut = HiddenPositions.of([{ first: 2, last: 2 }, { first: 4, last: 4 }]);

    it('SH-104: down from whole rows writes the cells and the format of the rows shown, and neither of a row left out', () => {
        const workbook = workbookOf({ A2: '=B2', A3: 'kept' });
        workbook.do('Sheet1', SheetEdit.setNumberFormat(range('2:2'), NumberFormat.parse('0.00')));
        const step = workbook.do('Sheet1', SheetEdit.fillCopyOver(range('2:2'), range('3:6'), 'down', leftOut));
        expect(held(workbook, 'A')).toEqual([undefined, '=B2', 'kept', '=B4', undefined, '=B6']);
        expect([2, 3, 4, 5, 6].map(row => workbook.shown.getNumberFormat(CellAddress.parse(`H${String(row)}`)).code))
            .toEqual(['0.00', 'General', '0.00', 'General', '0.00']);
        step.undo();
        expect(held(workbook, 'A')).toEqual([undefined, '=B2', 'kept', undefined, undefined, undefined]);
    });

    it('SH-104: throws for a source of several rows filled down, and for whole columns filled right', () => {
        expect(() => SheetEdit.fillCopyOver(range('A1:A2'), range('A3:A6'), 'down', leftOut)).toThrow('A fill down from A1:A2 cannot pass over rows left out.');
        expect(() => SheetEdit.fillCopyOver(range('A:A'), range('B:B'), 'right', leftOut)).toThrow('A fill right from A1:A1048576 cannot pass over rows left out.');
    });
});
