import type { ReactElement } from 'react';
import { MantineExGrid } from '@ex-grid/mantine';
import { columns, useOrderBook } from './OrderBook';

export default function AddingRowsMantine(): ReactElement {
    const book = useOrderBook();
    return (
        <MantineExGrid withBorder source={book.source} columns={columns} pinnedColumnCount={1} viewportHeight={320} viewportWidth="stretch"
            onEdit={book.onEdit} onInsertRows={book.onInsertRows} onDeleteRows={book.onDeleteRows} />
    );
}
