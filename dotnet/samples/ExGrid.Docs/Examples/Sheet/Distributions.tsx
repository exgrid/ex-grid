import { useMemo, type ReactElement } from 'react';
import { ExSheet } from '@ex-grid/sheet-react';
import { fillingWeights } from './FillingWeights';

export default function Distributions(): ReactElement {
    const document = useMemo(fillingWeights, []);
    return <ExSheet document={document} viewportHeight={600} viewportWidth="stretch" />;
}
