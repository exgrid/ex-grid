import { useCallback, useMemo, useState, type ReactElement } from 'react';
import {
    changeComputedColumns, GridSource, withComputedColumns, type ComputedColumnChange, type ComputedColumnDefinition, type GridColumn,
} from '@ex-grid/core';
import { ExGrid } from '@ex-grid/react';
import { DemoNav } from '../demo-nav';

interface Holding {
    readonly instrument: string;
    readonly quantity: number;
    readonly cost: number;
    readonly price: number;
}

/** 24 holdings, every value computed from the line's number. The first's price over its cost, 2 / 3, never ends. */
const holdings = (): Holding[] => Array.from({ length: 24 }, (_, i): Holding => ({
    instrument: `Bond ${String(i + 1)}`, quantity: (i + 1) * 100, cost: 3 + i, price: 2 + i + i % 3,
}));

const own: readonly GridColumn<Holding>[] = [
    { name: 'Instrument', type: 'text', value: h => h.instrument, width: 120 },
    { name: 'Quantity', type: 'number', value: h => h.quantity, width: 100, format: v => String(v) },
    { name: 'Cost', type: 'number', value: h => h.cost, width: 90, format: v => String(v) },
    { name: 'Price', type: 'number', value: h => h.price, width: 90, format: v => String(v) },
];

/** Columns a user computes (ADR-0894): the grid's menu and form report each, and the page holds them. */
export function ComputedColumnsPage(): ReactElement {
    const [source] = useState(() => GridSource.from(holdings()));
    const [definitions, setDefinitions] = useState<readonly ComputedColumnDefinition[]>([]);
    const { columns } = useMemo(() => withComputedColumns(own, definitions), [definitions]);
    const onComputedColumnChanged = useCallback((change: ComputedColumnChange) => {
        setDefinitions(was => changeComputedColumns(was, change));
    }, []);

    return (
        <>
            <DemoNav route="computed-columns" />
            <h1>Computed columns</h1>
            <p>
                A column&apos;s menu adds a column computed from the others by a formula, and changes or removes one (ADR-0894). The grid reports
                it; the page holds the definitions and answers with the columns made from them.
            </p>
            <p><span id="computed-status">Computed: {definitions.length === 0 ? 'none' : definitions.map(d => `${d.header} ${d.formula}`).join('; ')}</span></p>
            <ExGrid source={source} columns={columns} onComputedColumnChanged={onComputedColumnChanged}
                rowHeight={28} viewportHeight={440} viewportWidth={700} />
        </>
    );
}
