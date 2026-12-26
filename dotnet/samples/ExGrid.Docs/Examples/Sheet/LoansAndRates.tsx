import { useMemo, type ReactElement } from 'react';
import { ExSheet } from '@ex-grid/sheet-react';
import { financingPlan } from './FinancingPlan';

export default function LoansAndRates(): ReactElement {
    const document = useMemo(financingPlan, []);
    return <ExSheet document={document} viewportHeight={670} viewportWidth="stretch" />;
}
