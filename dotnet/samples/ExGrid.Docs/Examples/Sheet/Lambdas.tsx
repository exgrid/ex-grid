import { useMemo, type ReactElement } from 'react';
import { ExSheet } from '@ex-grid/sheet-react';
import { regionTargets } from './RegionTargets';

export default function Lambdas(): ReactElement {
    const document = useMemo(regionTargets, []);
    return <ExSheet document={document} viewportHeight={480} viewportWidth="stretch" />;
}
