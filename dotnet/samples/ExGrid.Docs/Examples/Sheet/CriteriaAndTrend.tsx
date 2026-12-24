import { useMemo, type ReactElement } from 'react';
import { ExSheet } from '@ex-grid/sheet-react';
import { visitRecords } from './VisitRecords';

export default function CriteriaAndTrend(): ReactElement {
    const document = useMemo(visitRecords, []);
    return <ExSheet document={document} viewportHeight={640} viewportWidth="stretch" />;
}
