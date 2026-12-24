// The widths a sheet's columns take where nothing draws it (ADR-0891): the arithmetic by which ExSheet fits a Board's sheet on the
// screen, over the same measured widths of the letters, but for full-width ones. C#'s SheetFit.

import { gridCellMetrics } from '@ex-grid/core';
import { CellRange, Sheet, SheetEdit, type Workbook } from '@ex-grid/sheet-engine';

/** The widest, in characters, a column is made to show what its cells hold, as on the screen. */
const widestFitted = 60;

/** What a full-width character of Chinese, Japanese or Korean text takes in Excel's own font, in digits: 14.7 pixels beside a
 * digit of 7. Beside the grid's wider digits it takes less, and a column fitted so would cut it in the file. */
const fullWidth = 2.1;

/** What a Formula ExSheet refuses to calculate is given room for: Excel calculates it as the file opens, and what it comes to is
 * not known here. */
const unknown = '-000,000,000.00';

/** Widens each column of `workbook` that no one gave a width and that is narrower than what its cells show. */
export function fitColumns(workbook: Workbook): void {
    const metrics = gridCellMetrics({});
    for (const sheet of workbook.sheets) {
        const needed = new Map<number, number>();
        for (const address of sheet.valueAddresses) {
            const { column } = address;
            if (sheet.getColumnWidth(column) !== undefined) continue;
            const text = sheet.getValue(address)?.isRefused === true ? unknown : sheet.getDisplay(address, widestFitted).text;
            const narrow = text.replaceAll(/[\u1100-\uFFFF]/g, '');
            const px = Math.ceil((sheet.getFont(address).bold ? metrics.bold : metrics).textWidthPx(narrow)
                + fullWidth * metrics.digitWidthPx * (text.length - narrow.length));
            const widest = needed.get(column);
            if (widest === undefined || px > widest) needed.set(column, px);
        }
        for (const [column, px] of [...needed].toSorted(([a], [b]) => a - b)) {
            const characters = Math.min(px / metrics.digitWidthPx, widestFitted);
            if (characters > Sheet.defaultColumnWidth) workbook.do(sheet.name, SheetEdit.setColumnWidth(CellRange.wholeColumns(column, column), characters));
        }
    }
}
