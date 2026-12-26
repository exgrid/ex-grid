import type { ReactElement } from 'react';
import { MuiExGrid } from '@ex-grid/mui';
import { cellAppearance, columns, source } from './BarsAndIconsParts';

// A bar behind each figure of two columns, and an icon beside the limits passed. The colours are the Consumer's, not the theme's.
export default function BarsAndIconsMui(): ReactElement {
    return <MuiExGrid source={source} columns={columns} cellAppearance={cellAppearance} viewportHeight={300} viewportWidth="stretch" />;
}
