import type { ReactElement } from 'react';
import { ExChart } from '@ex-grid/chart-react';
import { exposure, threeFigures } from './CounterpartyAmounts';

export default function AmountsDown(): ReactElement {
    return (
        <>
            <ExChart definition={exposure} title="Exposure and collateral by counterparty, USD m" width={720} height={460} />
            <ExChart definition={threeFigures} title="P&L, VaR and notional by desk, USD m" width={720} height={260} />
        </>
    );
}
