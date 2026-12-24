import { useMemo, type ReactElement } from 'react';
import { ExSheet } from '@ex-grid/sheet-react';
import { packingPlan } from './PackingPlan';

export default function PackingSums(): ReactElement {
    const document = useMemo(packingPlan, []);
    return <ExSheet document={document} viewportHeight={640} viewportWidth="stretch" />;
}
