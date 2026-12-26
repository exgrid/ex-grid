import type { ReactElement } from 'react';
import { ExChart } from '@ex-grid/chart-react';
import { explain, firm } from './PnlWalk';

export default function Changes(): ReactElement {
    return (
        <>
            <ExChart definition={explain} title="What moved the NPV, USD m" width={720} height={320} />
            <ExChart definition={firm} title="The desks that make up the firm's P&L, USD m" width={720} height={280} />
        </>
    );
}
