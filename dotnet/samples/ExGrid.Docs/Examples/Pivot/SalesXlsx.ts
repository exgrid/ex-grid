import { exportXlsx } from '@ex-grid/data-xlsx';
import { decimalText } from '@ex-grid/data';
import { sampleSales, type Sale } from './SalesData';

/** The record a malformed file breaks, counted from one. */
export const malformedRow = 1_234;

/**
 * `count` sales as a workbook a user keeps them in: the Excel Table `Sales`, on a worksheet of the same name, with money and
 * units as numbers and the order date as a date. With `malformed`, the revenue of record `malformedRow` is a text with a
 * letter O for its first digit, as a hand-edited workbook might hold. A file made in memory, as a user would otherwise choose
 * one with an `<input type="file">`.
 */
export function writeSalesXlsx(count: number, malformed = false): Promise<Blob> {
    const sales = sampleSales(count);
    const broken = malformed ? sales[malformedRow - 1] : undefined;
    return exportXlsx<Sale>({
        rows: sales,
        columns: [
            { name: 'Order', value: s => s.id },
            { name: 'Region', value: s => s.region },
            { name: 'Country', value: s => s.country },
            { name: 'Category', value: s => s.category },
            { name: 'Product', value: s => s.product },
            { name: 'Channel', value: s => s.channel },
            { name: 'Order date', value: s => s.date },
            { name: 'Units', value: s => s.units },
            { name: 'Revenue', value: s => (s === broken ? `O${decimalText(s.revenue).slice(1)}` : s.revenue) },
            { name: 'Cost', value: s => s.cost },
        ],
    }, {
        sheetName: 'Sales',
        tableName: 'Sales',
        numberFormats: new Map([['Revenue', '#,##0.00'], ['Cost', '#,##0.00']]),
    });
}
