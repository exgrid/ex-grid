import type { ReactElement } from 'react';
import { ExChart } from '@ex-grid/chart-react';
import { byBook, byMonth } from './GroupedAmounts';

export default function GroupedNames(): ReactElement {
    return (
        <>
            <ExChart definition={byMonth} title="P&L by month, USD m" width={720} height={280} />
            <ExChart definition={byBook} title="P&L by book, USD m" width={720} height={340} />
        </>
    );
}
