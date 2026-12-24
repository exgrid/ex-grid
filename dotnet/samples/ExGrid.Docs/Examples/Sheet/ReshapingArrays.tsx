import { useMemo, type ReactElement } from 'react';
import { ExSheet } from '@ex-grid/sheet-react';
import { stackingTables } from './StackingTables';

export default function ReshapingArrays(): ReactElement {
    const document = useMemo(stackingTables, []);
    return <ExSheet document={document} viewportHeight={500} viewportWidth="stretch" />;
}
