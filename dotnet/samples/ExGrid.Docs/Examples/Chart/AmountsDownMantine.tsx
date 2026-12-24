import type { ReactElement } from 'react';
import { Paper, Stack } from '@mantine/core';
import { mantineChartChrome } from '@ex-grid/chart-mantine';
import { ExChart } from '@ex-grid/chart-react';
import { exposure, threeFigures } from './CounterpartyAmounts';

// Under a MantineProvider, with @mantine/core/styles.css and @ex-grid/chart-mantine/styles.css loaded: each chart in an
// element of the Wrapper's class, which maps its colours onto the theme, its toolbar and menu Mantine's components.
export default function AmountsDownMantine(): ReactElement {
    return (
        <Stack gap="sm">
            <Paper className="mantine-ex-chart" withBorder p="xs">
                <ExChart definition={exposure} title="Exposure and collateral by counterparty, USD m" width={720} height={460} chrome={mantineChartChrome} />
            </Paper>
            <Paper className="mantine-ex-chart" withBorder p="xs">
                <ExChart definition={threeFigures} title="P&L, VaR and notional by desk, USD m" width={720} height={260} chrome={mantineChartChrome} />
            </Paper>
        </Stack>
    );
}
