import { useCallback, useMemo, useState, type ReactElement } from 'react';
import { Alert, Text } from '@mantine/core';
import {
    changeComputedColumns, GridSource, withComputedColumns, type ComputedColumnChange, type ComputedColumnDefinition, type GridColumn,
} from '@ex-grid/core';
import { MantineExGrid } from '@ex-grid/mantine';
import { samplePositions, type Position } from './Positions';

const source = GridSource.from(samplePositions());
const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const own: readonly GridColumn<Position>[] = [
    { name: 'Instrument', type: 'text', value: p => p.instrument, width: 120 },
    { name: 'Desk', type: 'text', value: p => p.desk, width: 100 },
    { name: 'Quantity', type: 'number', value: p => p.quantity, width: 110, format: v => whole.format(v as number) },
    { name: 'Cost', type: 'number', value: p => p.cost, width: 90, format: v => money.format(v as number) },
    { name: 'Price', type: 'number', value: p => p.price, width: 90, format: v => money.format(v as number) },
];

const first: readonly ComputedColumnDefinition[] = [
    { name: 'computed-1', header: 'Gain', formula: '=([@Price]-[@Cost])*[@Quantity]', format: '#,##0', after: 'Price' },
];

export default function UserColumnsMantine(): ReactElement {
    // The user's columns are yours to hold: keep them as JSON wherever you keep the rest of a view.
    const [definitions, setDefinitions] = useState(first);
    // Made again only when the definitions change: another list is what tells the grid.
    const { columns, refused } = useMemo(() => withComputedColumns(own, definitions), [definitions]);
    const onComputedColumnChanged = useCallback((change: ComputedColumnChange) => {
        setDefinitions(was => changeComputedColumns(was, change));
    }, []);
    return (
        <>
            <MantineExGrid withBorder source={source} columns={columns} onComputedColumnChanged={onComputedColumnChanged}
                viewportHeight={420} viewportWidth="stretch" />
            {refused.map(({ definition, reason }) => (
                <Alert key={definition.name} mt="sm">{definition.header} is not shown: {reason}.</Alert>
            ))}
            <Text size="xs" mt="sm">{JSON.stringify(definitions)}</Text>
        </>
    );
}
