import { useMemo, type ReactElement } from 'react';
import { ExSheet } from '@ex-grid/sheet-react';
import { weeklySales } from './WeeklySales';

export default function SalesStatistics(): ReactElement {
    const document = useMemo(weeklySales, []);
    return <ExSheet document={document} viewportHeight={470} viewportWidth="stretch" />;
}
