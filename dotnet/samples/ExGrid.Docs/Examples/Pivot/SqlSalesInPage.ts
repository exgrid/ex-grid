import { FetchingPivotSource, RecordPivotSource, type PivotRecordField } from '@ex-grid/pivot-engine';
import { sampleSales, type Sale } from './SalesData';
import { sqlFeatures, type SqlStatement } from './SqlPivotSource';
import { salesSql } from './SqlSales';

const read: ReadonlyMap<string, PivotRecordField<Sale>['value']> = new Map<string, PivotRecordField<Sale>['value']>([
    ['Region', sale => sale.region],
    ['Country', sale => sale.country],
    ['Category', sale => sale.category],
    ['Product', sale => sale.product],
    ['Channel', sale => sale.channel],
    ['Year', sale => sale.date.year],
    ['Quarter', sale => Math.ceil(sale.date.month / 3)],
    ['Date', sale => sale.date],
    ['Units', sale => sale.units],
    ['Revenue', sale => sale.revenue],
    ['Cost', sale => sale.cost],
]);

const recordFields = salesSql.fields.map(({ field }): PivotRecordField<Sale> => {
    const value = read.get(field.name);
    if (value === undefined) throw new RangeError(`The page's sales have no '${field.name}'.`);
    return { ...field, value };
});

const written = (purpose: string, { text, parameters }: SqlStatement): string =>
    [`-- ${purpose}`, text, ...parameters.map((value, i) => `-- $${i + 1} = ${value}`)].join('\n');

/**
 * Stands for the database, which a page cannot hold: each question becomes the statement `SqlPivotSource` would send,
 * and is answered from the sample's sales in the browser. `asked` hears the report's statement, and under it the last one
 * Filter… or Show Details needed.
 */
export function salesInPage(asked: (statement: string) => void): FetchingPivotSource {
    const sales = new RecordPivotSource(sampleSales(), recordFields);
    let report = '';
    return new FetchingPivotSource(salesSql.fields.map(field => field.field), sqlFeatures, {
        aggregate: (query, signal) => {
            report = written('The report', salesSql.aggregate(query));
            asked(report);
            return sales.aggregate(query, signal);
        },
        items: (query, signal) => {
            asked(`${report}\n\n${written(`The Items of ${query.field}`, salesSql.items(salesSql.field(query.field)))}`);
            return sales.items(query, signal);
        },
        details: (query, signal) => {
            asked(`${report}\n\n${written('The records behind a cell', salesSql.details(query))}`);
            return sales.details(query, signal);
        },
    });
}
