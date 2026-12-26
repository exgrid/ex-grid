// What a cell under a Conditional Format says elsewhere than on its Sheet (ADR-0770 section 3, ADR-0800); ConditionalFormatDisplayTests.cs asks C# the same.

import { expect, it } from 'vitest';
import { CellAddress, CellRange, ConditionalFormat, ConditionalLook, Culture, NumberFormat, SheetEdit, Workbook } from '../src/index';

it('ADR-0770: a cell is said in the number format its Conditional Formats show, in another culture as in its own', () => {
    const workbook = new Workbook(Culture.of('de-DE'));
    const a1 = CellAddress.parse('A1');
    workbook.do('Sheet1', SheetEdit.enter(a1, '0,125'));
    workbook.do('Sheet1', SheetEdit.setConditionalFormats([
        ConditionalFormat.of([CellRange.parse('A1')], { kind: 'formula', formula: '=A1<1' }, { look: new ConditionalLook({ numberFormat: NumberFormat.parse('0.0%') }) }),
    ]));

    expect(workbook.shown.getDisplay(a1).text).toBe('12,5%');
    expect(workbook.shown.getDisplayIn(a1, Culture.invariant).text).toBe('12.5%');
});
