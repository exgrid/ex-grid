import { useMemo, type ReactElement } from 'react';
import { ExSheet } from '@ex-grid/sheet-react';
import { salesByRegion } from './SalesByRegion';

export default function Groupings(): ReactElement {
    const document = useMemo(salesByRegion, []);
    return <ExSheet document={document} viewportHeight={760} viewportWidth="stretch" />;
}
