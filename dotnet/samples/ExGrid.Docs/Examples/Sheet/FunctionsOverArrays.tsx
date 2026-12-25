import { useMemo, type ReactElement } from 'react';
import { ExSheet } from '@ex-grid/sheet-react';
import { regionUnits } from './RegionUnits';

export default function FunctionsOverArrays(): ReactElement {
    const opened = useMemo(regionUnits, []);
    return <ExSheet document={opened} viewportHeight={360} viewportWidth="stretch" />;
}
