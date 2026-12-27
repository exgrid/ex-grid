import type { ReactElement } from 'react';
import { Button, Group, Text } from '@mantine/core';
import { GridSource, type GridColumn } from '@ex-grid/core';
import { MantineExGrid } from '@ex-grid/mantine';
import { sampleTrades, type Trade } from './Trades';

const columns: readonly GridColumn<Trade>[] = [
    { name: 'Book', type: 'text', value: t => t.book },
    { name: 'Trader', type: 'text', value: t => t.trader },
    { name: 'Instrument', type: 'text', value: t => t.instrument },
    { name: 'Notional', type: 'number', value: t => t.notional, format: v => (v as number).toLocaleString('en-US') },
    { name: 'Price', type: 'number', value: t => t.price, format: v => (v as number).toFixed(3) },
];

const source = GridSource.from(sampleTrades(3), { rowKey: t => t.id });
const show = (count: number): void => { source.replaceAll(sampleTrades(count)); };

export default function RowsHeightMantine(): ReactElement {
    return (
        <>
            <Group gap="xs" mb="sm">
                {[3, 8, 60].map(count => <Button key={count} size="xs" variant="outline" onClick={() => { show(count); }}>{count} trades</Button>)}
            </Group>
            <MantineExGrid withBorder radius={0} source={source} columns={columns} viewportHeight={{ rowsUpTo: 360 }} viewportWidth="stretch" />
            <Text size="sm" mt="sm">What stands under the grid follows its last row.</Text>
        </>
    );
}
