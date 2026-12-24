// Layer 1 (ADR-0733 section 5): a paste and a fill key over the rows an AutoFilter leaves out, as the Script Core's engine
// writes them. ExSheet's component names the rows shown; here, that the block's rows are laid onto them one after another
// with their formats and shifted References, that a row left out keeps its cells and its own format, that each is one step,
// and what neither can do.
import { describe, expect, it } from 'vitest';
import {
    CellAddress, CellRange, ConditionalFormat, ConditionalLook, Culture, DataValidation, HiddenPositions, NumberFormat, SheetEdit, Workbook,
    type SheetBlock,
} from '../src/index';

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

/** What each rule of `list` covers. */
const covered = (list: readonly { readonly ranges: readonly CellRange[] }[]): string[] => list.map(rule => rule.ranges.map(String).join(','));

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

    it('SH-104: gives the rows shown the rules and Notes of the cells laid on them, and a row left out keeps its own (ADR-0770, ADR-0773, ADR-0776)', () => {
        const workbook = workbookOf({ A1: '1', A2: '2' });
        const positive = ConditionalFormat.of([range('A1:A2')], { kind: 'formula', formula: '=A1>0' }, { look: new ConditionalLook({ bold: true }) });
        const whole = DataValidation.of([range('A2')], { kind: 'whole', operator: 'greaterThan', first: '=0' });
        const own = DataValidation.of([range('D1:D6')], { kind: 'custom', formula: '=D1<9' });
        workbook.do('Sheet1', SheetEdit.setConditionalFormats([positive]));
        workbook.do('Sheet1', SheetEdit.setDataValidations([whole, own]));
        workbook.do('Sheet1', SheetEdit.annotate(CellAddress.parse('A2'), { kind: 'note', author: 'Kim', text: 'two' }));
        const step = workbook.do('Sheet1', SheetEdit.pasteOverRuns(blockOf(workbook, 'A1:A2'), [[range('D1:D2'), range('D4'), range('D6')]]));
        const noted = (): number[] => [1, 2, 3, 4, 5, 6].filter(row => workbook.shown.annotationAt(CellAddress.parse(`D${String(row)}`)) !== undefined);
        expect(covered(workbook.shown.conditionalFormats)).toEqual(['A1:A2,D1:D2,D4,D6']);
        expect(covered(workbook.shown.dataValidations)).toEqual(['A2,D2,D6', 'D3,D5']);
        expect(noted()).toEqual([2, 6]);
        step.undo();
        expect(covered(workbook.shown.conditionalFormats)).toEqual(['A1:A2']);
        expect(covered(workbook.shown.dataValidations)).toEqual(['A2', 'D1:D6']);
        expect(noted()).toEqual([]);
    });

    it('SH-253: makes the block\'s Merged Cells where their rows land together, and refuses one it would part (ADR-0877 section 6)', () => {
        const workbook = workbookOf({ A1: 'one', A3: 'two' });
        workbook.do('Sheet1', SheetEdit.mergeCells([range('A1:B2')]));
        const block = blockOf(workbook, 'A1:B3');
        const merged = (): string[] => workbook.shown.mergedCells.ranges.map(String);
        const step = workbook.do('Sheet1', SheetEdit.pasteOverRuns(block, [[range('D1:E2'), range('D4:E4')]]));
        expect(merged()).toEqual(['A1:B2', 'D1:E2']);
        expect(held(workbook, 'D')).toEqual(['one', undefined, undefined, 'two', undefined, undefined]);
        step.undo();
        expect(merged()).toEqual(['A1:B2']);
        expect(() => workbook.do('Sheet1', SheetEdit.pasteOverRuns(block, [[range('D1:E1'), range('D3:E4')]])))
            .toThrow('Pasting it would cut the Merged Cell A1:B2, some of whose rows are left out.');
        expect(merged()).toEqual(['A1:B2']);
    });

    it('SH-253: one value goes into a Merged Cell once where every row of it not written is left out, and a larger block over a part of one is refused (ADR-0877 section 6)', () => {
        const workbook = workbookOf({ A1: '7', A2: '8', F1: 'Desk', F2: 'FX', F3: 'Rates', F4: 'FX' });
        workbook.do('Sheet1', SheetEdit.mergeCells([range('D2:D4')]));
        const one = blockOf(workbook, 'A1');
        // Nothing is left out yet: a part of the Merged Cell is a part of it.
        expect(() => workbook.do('Sheet1', SheetEdit.pasteOverRuns(one, [[range('D1:D2'), range('D4')]]))).toThrow('would cut the Merged Cell D2:D4');
        workbook.setAutoFilter('Sheet1', range('F1:F4'));
        workbook.filterColumn('Sheet1', 5, { kind: 'values', values: ['FX'], blanks: false });
        workbook.do('Sheet1', SheetEdit.pasteOverRuns(one, [[range('D1:D2'), range('D4')]]));
        expect(held(workbook, 'D')).toEqual(['7', '7', undefined, undefined, undefined, undefined]);
        expect(workbook.shown.mergedCells.ranges.map(String)).toEqual(['D2:D4']);
        expect(() => workbook.do('Sheet1', SheetEdit.pasteOverRuns(blockOf(workbook, 'A1:A2'), [[range('D2'), range('D4')]]))).toThrow('would cut the Merged Cell D2:D4');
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

    it('SH-104: takes the rules of the row it copies to the rows shown alone (ADR-0770, ADR-0773)', () => {
        const workbook = workbookOf({ A1: '1' });
        const positive = ConditionalFormat.of([range('A1')], { kind: 'formula', formula: '=A1>0' }, { look: new ConditionalLook({ bold: true }) });
        const own = DataValidation.of([range('A2:A5')], { kind: 'custom', formula: '=A2<9' });
        workbook.do('Sheet1', SheetEdit.setConditionalFormats([positive]));
        workbook.do('Sheet1', SheetEdit.setDataValidations([own]));
        workbook.do('Sheet1', SheetEdit.fillCopyOver(range('A1'), range('A2:A5'), 'down', leftOut));
        expect(covered(workbook.shown.conditionalFormats)).toEqual(['A1:A2,A4']);
        expect(covered(workbook.shown.dataValidations)).toEqual(['A3,A5']);
    });

    it('SH-253: repeats a Merged Cell in the rows shown alone, and refuses one it would part (ADR-0877 section 6)', () => {
        const workbook = workbookOf({ A1: 'x' });
        workbook.do('Sheet1', SheetEdit.mergeCells([range('A1:B1')]));
        const merged = (): string[] => workbook.shown.mergedCells.ranges.map(String);
        const step = workbook.do('Sheet1', SheetEdit.fillCopyOver(range('A1:B1'), range('A2:B5'), 'down', leftOut));
        expect(merged()).toEqual(['A1:B1', 'A2:B2', 'A4:B4']);
        expect(held(workbook, 'A')).toEqual(['x', 'x', undefined, 'x', undefined, undefined]);
        step.undo();
        expect(merged()).toEqual(['A1:B1']);
        workbook.do('Sheet1', SheetEdit.enter(CellAddress.parse('D2'), 'y'));
        workbook.do('Sheet1', SheetEdit.mergeCells([range('D2:D3')]));
        expect(() => workbook.do('Sheet1', SheetEdit.fillCopyOver(range('D1:D3'), range('E1:E3'), 'right', leftOut)))
            .toThrow('Filling E1:E3 would cut the Merged Cell E2:E3, some of whose rows are left out.');
        expect(merged()).toEqual(['A1:B1', 'D2:D3']);
    });

    it('SH-104: throws for a source of several rows filled down, and for whole columns filled right', () => {
        expect(() => SheetEdit.fillCopyOver(range('A1:A2'), range('A3:A6'), 'down', leftOut)).toThrow('A fill down from A1:A2 cannot pass over rows left out.');
        expect(() => SheetEdit.fillCopyOver(range('A:A'), range('B:B'), 'right', leftOut)).toThrow('A fill right from A1:A1048576 cannot pass over rows left out.');
    });
});
