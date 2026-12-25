import type { ReactElement } from 'react';
import { MuiExGrid } from '@ex-grid/mui';
import { cellAppearance, columns, source } from './MonthsInColourParts';

// Every month's figure in a colour of one scale, red below zero and blue above it.
export default function MonthsInColourMui(): ReactElement {
    return <MuiExGrid source={source} columns={columns} cellAppearance={cellAppearance} pinnedColumnCount={1} viewportHeight={270} viewportWidth="stretch" />;
}
