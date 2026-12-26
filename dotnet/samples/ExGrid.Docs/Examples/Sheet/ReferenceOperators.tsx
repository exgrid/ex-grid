import { useMemo, type ReactElement } from 'react';
import { ExSheet } from '@ex-grid/sheet-react';
import { halfYear } from './HalfYear';

export default function ReferenceOperators(): ReactElement {
    const opened = useMemo(halfYear, []);
    return <ExSheet document={opened} viewportHeight={360} viewportWidth="stretch" />;
}
