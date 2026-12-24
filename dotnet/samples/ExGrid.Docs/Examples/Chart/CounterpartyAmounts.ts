import { ChartDefinition, type ChartSeriesOptions } from '@ex-grid/chart';

/** Twelve counterparties, the greatest exposure first. */
const counterparties = [
    'Northern Reserve Bank', 'Harbour Pension Fund', 'Alder Insurance Group', 'Sable Energy Trading',
    'Kestrel Shipping Lines', 'Meridian Clearing House', 'Union of Municipal Lenders', 'Lark Aviation Leasing',
    'Granite Infrastructure Partners', 'Tidewater Utilities', 'Orchard Food Holdings', 'Willow Real Estate Trust',
];

const desks = ['Rates', 'FX', 'Credit', 'Equities', 'Commodities', 'XVA'];

/** One amount a name: a bar from zero. */
function amount(id: string, name: string, values: readonly number[], more: Partial<ChartSeriesOptions> = {}): ChartSeriesOptions {
    return { id, name, kind: 'amount', formatCode: '#,##0', points: values.map((y, x) => ({ x, y })), ...more };
}

/** Exposure beside the collateral held. `down` runs the names down the side, so each stands whole beside its bars. */
export const exposure = new ChartDefinition({
    axis: { values: 'labels', title: 'Counterparty', labels: counterparties, down: true },
    series: [
        amount('exposure', 'Exposure', [412, 388, 351, 340, 322, 298, 271, 254, 231, 214, 190, 174]),
        amount('collateral', 'Collateral', [380, 120, 300, 340, 90, 298, 0, 60, 45, 200, 25, 110]),
    ],
});

/** Three figures of one desk on one row: with the names at the side, the panels stand side by side. */
export const threeFigures = new ChartDefinition({
    axis: { values: 'labels', title: 'Desk', labels: desks, down: true },
    series: [
        amount('pnl', 'P&L', [18.4, 9.2, -6.3, 12.7, 4.1, -2.5], { panel: 'P&L', formatCode: '#,##0.0' }),
        amount('var', 'VaR', [6.1, 3.2, 4.8, 5.5, 2.2, 1.4], { panel: 'VaR', formatCode: '#,##0.0' }),
        amount('notional', 'Notional', [1840, 960, 420, 610, 300, 220], { panel: 'Notional' }),
    ],
});
