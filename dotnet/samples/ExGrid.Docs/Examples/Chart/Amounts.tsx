import type { ReactElement } from 'react';
import { ExChart } from '@ex-grid/chart-react';
import { actualAndBudget, explained } from './DeskAmounts';

export default function Amounts(): ReactElement {
    return (
        <>
            <ExChart definition={actualAndBudget} title="P&L by desk, USD m" width={720} height={280} />
            <ExChart definition={explained} title="What the P&L came from, USD m" width={720} height={300} />
        </>
    );
}
