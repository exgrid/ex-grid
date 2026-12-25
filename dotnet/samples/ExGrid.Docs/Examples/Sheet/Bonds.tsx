import { useMemo, type ReactElement } from 'react';
import { ExSheet } from '@ex-grid/sheet-react';
import { bondDesk } from './BondDesk';

export default function Bonds(): ReactElement {
    const document = useMemo(bondDesk, []);
    return <ExSheet document={document} viewportHeight={700} viewportWidth="stretch" />;
}
