import type { ReactElement } from 'react';
import { MantineExGrid } from '@ex-grid/mantine';
import { cellAppearance, columns, source } from './MonthsInColourParts';

// Every month's figure in a colour of one scale, red below zero and blue above it.
export default function MonthsInColourMantine(): ReactElement {
    return <MantineExGrid withBorder source={source} columns={columns} cellAppearance={cellAppearance} pinnedColumnCount={1} viewportHeight={270} viewportWidth="stretch" />;
}
