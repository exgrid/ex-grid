import type { ReactElement } from 'react';
import { ExGrid } from '@ex-grid/react';
import { cellAppearance, columns, source } from './BarsAndIconsParts';

// A bar behind each figure of two columns, and an icon beside the limits passed.
export default function BarsAndIcons(): ReactElement {
    return <ExGrid source={source} columns={columns} cellAppearance={cellAppearance} viewportHeight={300} viewportWidth="stretch" />;
}
