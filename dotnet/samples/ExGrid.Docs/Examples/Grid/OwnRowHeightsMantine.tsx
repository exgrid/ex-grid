import { useState, type ReactElement } from 'react';
import { Button, Group, Text } from '@mantine/core';
import { MantineExGrid } from '@ex-grid/mantine';
import { columns, heights, largeHeight, setLargeHeight, source } from './OwnRowHeightsParts';

// Three thousand positions, where one of 75,000 or more has a row of its own height (ADR-0870). The grid places every row,
// the selection and the scroll bar by the heights the source answers, and measures none.
export default function OwnRowHeightsMantine(): ReactElement {
    const [height, setHeight] = useState(largeHeight);
    const choose = (heightPx: number): void => {
        setLargeHeight(heightPx);
        setHeight(heightPx);
    };
    return (
        <>
            <Group gap="sm" mb="sm">
                <Text size="sm">Height of a large position</Text>
                <Button.Group>
                    {heights.map(px => (
                        <Button key={px} size="xs" variant={px === height ? 'filled' : 'default'} aria-pressed={px === height}
                            onClick={() => { choose(px); }}>{px} px</Button>
                    ))}
                </Button.Group>
            </Group>
            <MantineExGrid withBorder source={source} columns={columns} viewportHeight={360} viewportWidth="stretch" />
        </>
    );
}
