import { ChartDefinition, type ChartSeriesOptions } from '@ex-grid/chart';

/** Six trading desks, the labels under the bars. */
const desks = ['Rates', 'FX', 'Credit', 'Equities', 'Commodities', 'XVA'];

/** One amount a desk, in USD millions: a null is a desk that has not reported, and draws no bar. */
function byDesk(id: string, name: string, values: readonly (number | null)[]): ChartSeriesOptions {
    return { id, name, kind: 'amount', formatCode: '#,##0.0', points: values.map((y, x) => ({ x, y })) };
}

/** The month's P&L beside its budget. An amount belongs whole to one position, a desk here: a bar from zero. */
export const actualAndBudget = new ChartDefinition({
    axis: { values: 'labels', labels: desks },
    series: [
        byDesk('actual', 'Actual', [18.4, 9.2, -6.3, 12.7, 4.1, -2.5]),
        byDesk('budget', 'Budget', [15, 10, 5, 11, 6, 0]),
    ],
});

/**
 * What the same P&L came from. Amounts that name the same stack stand on top of one another; where both signs meet in a
 * stack, a line marks its total, and a stack that lacks a value, as Commodities lacks its vega, has none.
 */
export const explained = new ChartDefinition({
    axis: { values: 'labels', labels: desks },
    series: [
        { ...byDesk('carry', 'Carry', [5.2, 1.1, 3.4, 0.6, 0.9, 1.2]), stack: 'P&L' },
        { ...byDesk('delta', 'Delta', [9.8, 6.4, -11.2, 8.9, 3.2, -4.6]), stack: 'P&L' },
        { ...byDesk('vega', 'Vega', [3.4, 1.7, 1.5, 3.2, null, 0.9]), stack: 'P&L' },
    ],
});
