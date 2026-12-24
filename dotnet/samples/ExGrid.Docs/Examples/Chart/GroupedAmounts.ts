import { ChartDefinition, type ChartSeriesOptions } from '@ex-grid/chart';

/** Five quarters of months: each month's own name after the year and the quarter it stands in. */
const months = [
    ['2025', 'Q4', 'Oct'], ['2025', 'Q4', 'Nov'], ['2025', 'Q4', 'Dec'],
    ['2026', 'Q1', 'Jan'], ['2026', 'Q1', 'Feb'], ['2026', 'Q1', 'Mar'],
    ['2026', 'Q2', 'Apr'], ['2026', 'Q2', 'May'], ['2026', 'Q2', 'Jun'],
    ['2026', 'Q3', 'Jul'], ['2026', 'Q3', 'Aug'], ['2026', 'Q3', 'Sep'],
    ['2026', 'Q4', 'Oct'], ['2026', 'Q4', 'Nov'], ['2026', 'Q4', 'Dec'],
] as const;

/** The books, and the desk each belongs to: Treasury is a book of no desk. */
const books: readonly { readonly desk?: string; readonly book: string }[] = [
    { desk: 'Rates', book: 'USD Swaps' }, { desk: 'Rates', book: 'EUR Swaps' }, { desk: 'Rates', book: 'Inflation' },
    { desk: 'Credit', book: 'Investment Grade' }, { desk: 'Credit', book: 'High Yield' }, { desk: 'Credit', book: 'Emerging Markets' },
    { desk: 'FX', book: 'Spot and Forwards' }, { desk: 'FX', book: 'Options' },
    { book: 'Treasury' },
];

/** One amount a name, in USD millions. */
function amounts(id: string, name: string, values: readonly number[]): ChartSeriesOptions {
    return { id, name, kind: 'amount', formatCode: '#,##0.0', points: values.map((y, x) => ({ x, y })) };
}

/** The groups each name stands in, outermost first. Neighbours that share a name have it said once. */
export const byMonth = new ChartDefinition({
    axis: {
        values: 'labels',
        title: 'Month',
        labels: months.map(([, , month]) => month),
        groups: months.map(([year, quarter]) => [year, quarter]),
    },
    series: [amounts('pnl', 'P&L', [6.1, 3.3, 1.2, 2.9, 4.8, 5.5, -3.1, -0.9, 2.4, 3.7, 4.9, 1.8, 0.4, 5.2, 6.6])],
});

/** The same beside the names of an axis that runs down. A book of no desk stands in no group. */
export const byBook = new ChartDefinition({
    axis: {
        values: 'labels',
        title: 'Book',
        down: true,
        labels: books.map(({ book }) => book),
        groups: books.map(({ desk }) => (desk === undefined ? [] : [desk])),
    },
    series: [
        amounts('actual', 'Actual', [9.8, 6.4, 2.2, 3.1, -8.2, -1.2, 5.6, 3.6, 1.4]),
        amounts('budget', 'Budget', [7, 6, 2, 2.5, 1.5, 1, 6, 4, 1]),
    ],
});
