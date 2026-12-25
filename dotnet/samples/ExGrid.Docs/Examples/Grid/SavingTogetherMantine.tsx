import type { ReactElement } from 'react';
import { GridSource } from '@ex-grid/core';
import { Button, Group, Text } from '@mantine/core';
import { MantineExGrid } from '@ex-grid/mantine';
import { columns, sampleOrders, useOrderBook } from './OrderBook';
import { useSaving } from './SavedOrders';

export default function SavingTogetherMantine(): ReactElement {
    const book = useOrderBook(() => GridSource.from(sampleOrders(), { rowKey: order => order.id, trackUnsaved: true }));
    const { grid, current, said, saving, save, discard } = useSaving(book.source);
    return (
        <>
            <Group gap="sm" mb="sm">
                <Button size="xs" loading={saving} onClick={() => { void save(); }}>Save</Button>
                <Button size="xs" variant="default" disabled={saving || current.count === 0} onClick={discard}>Discard</Button>
                <Text size="sm" role="status">{said}</Text>
            </Group>
            <MantineExGrid withBorder ref={grid} source={book.source} columns={columns} cellState={book.source.unsaved.cellState} pinnedColumnCount={1}
                viewportHeight={320} viewportWidth="stretch" onEdit={book.onEdit} onInsertRows={book.onInsertRows} onDeleteRows={book.onDeleteRows} />
        </>
    );
}
