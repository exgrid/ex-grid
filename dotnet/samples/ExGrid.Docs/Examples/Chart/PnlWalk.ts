import { ChartDefinition } from '@ex-grid/chart';

/** What moved the book's value, in USD millions. A `total` is handed in, and drawn as it is: the steps leave 1.5 unexplained. */
export const explain = new ChartDefinition({
    axis: { values: 'labels', title: 'Step', labels: ['Yesterday', 'Trades', 'Delta', 'Gamma', 'Vega', 'Theta', 'Today'] },
    series: [{
        id: 'npv', name: 'NPV', kind: 'change', formatCode: '#,##0.0',
        points: [
            { x: 0, y: 100, part: 'total' },
            { x: 1, y: 9.5 }, { x: 2, y: 14.2 }, { x: 3, y: 3.1 }, { x: 4, y: -8.4 }, { x: 5, y: -5.2 },
            { x: 6, y: 114.7, part: 'total' },
        ],
    }],
});

/** Each desk's P&L as its step to the firm's. A `sum` is the chart's own: the desks added up, exactly. */
export const firm = new ChartDefinition({
    axis: { values: 'labels', title: 'Desk', labels: ['Rates', 'FX', 'Credit', 'Equities', 'Commodities', 'XVA', 'Firm'], down: true },
    series: [{
        id: 'pnl', name: 'P&L', kind: 'change', formatCode: '#,##0.0',
        points: [
            { x: 0, y: 18.4 }, { x: 1, y: 9.2 }, { x: 2, y: -6.3 }, { x: 3, y: 12.7 }, { x: 4, y: 4.1 }, { x: 5, y: -2.5 },
            { x: 6, y: null, part: 'sum' },
        ],
    }],
});
