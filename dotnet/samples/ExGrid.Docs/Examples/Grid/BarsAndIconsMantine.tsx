import type { ReactElement } from 'react';
import { MantineExGrid } from '@ex-grid/mantine';
import { cellAppearance, columns, source } from './BarsAndIconsParts';

// A bar behind each figure of two columns, and an icon beside the limits passed. The colours are the Consumer's, not the theme's.
export default function BarsAndIconsMantine(): ReactElement {
    return <MantineExGrid withBorder source={source} columns={columns} cellAppearance={cellAppearance} viewportHeight={300} viewportWidth="stretch" />;
}
