import type { ReactElement } from 'react';
import { GridSource } from '@ex-grid/core';
import { MantineExGrid } from '@ex-grid/mantine';
import { columns, sampleOrders, useOrderBook } from './OrderBook';

export default function AddingRowsMantine(): ReactElement {
    const book = useOrderBook(() => GridSource.from(sampleOrders(), { rowKey: order => order.id }));
    return (
        <MantineExGrid withBorder source={book.source} columns={columns} pinnedColumnCount={1} viewportHeight={320} viewportWidth="stretch"
            onEdit={book.onEdit} onInsertRows={book.onInsertRows} onDeleteRows={book.onDeleteRows} />
    );
}
