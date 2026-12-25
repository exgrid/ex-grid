import { pivotRecordField, type PivotRecordField } from '@ex-grid/pivot-engine';

/** One invented position of a trading book, with a figure for each of the wide source's measures by its field's name. */
export interface Position {
    readonly desk: string;
    readonly trader: string;
    readonly book: string;
    readonly currency: string;
    readonly counterparty: string;
    readonly figures: ReadonlyMap<string, number>;
}

export const greeks = ['Delta', 'Gamma', 'Vega', 'Theta', 'Rho'] as const;
export const tenors = ['1W', '1M', '2M', '3M', '6M', '9M', '1Y', '2Y', '3Y', '5Y', '10Y', '30Y'] as const;
export const results = ['Realized', 'Unrealized', 'Fees', 'Financing'] as const;
export const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

const risk = greeks.flatMap(greek => tenors.map(tenor => `${greek} ${tenor}`));
const pnl = results.flatMap(result => months.map(month => `${result} ${month}`));

function figureOf(position: Position, name: string): number {
    const figure = position.figures.get(name);
    if (figure === undefined) throw new Error(`A position has no ${name}.`);
    return figure;
}

/** A wide source, as a warehouse's table is: 113 fields, 108 of them figures. */
export const positionFields: readonly PivotRecordField<Position>[] = [
    pivotRecordField<Position>({ name: 'Desk', type: 'text', value: p => p.desk }),
    pivotRecordField<Position>({ name: 'Trader', type: 'text', value: p => p.trader }),
    pivotRecordField<Position>({ name: 'Book', type: 'text', value: p => p.book }),
    pivotRecordField<Position>({ name: 'Currency', type: 'text', value: p => p.currency }),
    pivotRecordField<Position>({ name: 'Counterparty', type: 'text', value: p => p.counterparty }),
    ...[...risk, ...pnl].map(name => pivotRecordField<Position>({ name, type: 'number', format: '#,##0', value: p => figureOf(p, name) })),
];

function nameAt(names: readonly string[], at: number): string {
    const name = names[Math.floor(at) % names.length];
    if (name === undefined) throw new Error('A list of names is empty.');
    return name;
}

const figure = (position: number, at: number): number => (position * 7919 + at * 10473) % 20011 - 9000;

/** 240 positions, the same ones each time. */
export function samplePositions(): readonly Position[] {
    return Array.from({ length: 240 }, (_, i) => ({
        desk: nameAt(['Rates', 'Credit', 'FX', 'Equities'], i),
        trader: nameAt(['Ito', 'Moreau', 'Okafor', 'Silva', 'Weber'], i),
        book: `Book ${i % 12 + 1}`,
        currency: nameAt(['USD', 'EUR', 'JPY'], i / 4),
        counterparty: nameAt(['Alder Bank', 'Birch Capital', 'Cedar Funds', 'Dogwood Trust'], i / 3),
        figures: new Map([...risk.map((name, at) => [name, figure(i, at)] as const), ...pnl.map((name, at) => [name, figure(i, 100 + at)] as const)]),
    }));
}
