import type { ReactElement } from 'react';
import { Paper, Stack } from '@mantine/core';
import { mantineChartChrome } from '@ex-grid/chart-mantine';
import { ExChart } from '@ex-grid/chart-react';
import { actualAndBudget, explained } from './DeskAmounts';

// Under a MantineProvider, with @mantine/core/styles.css and @ex-grid/chart-mantine/styles.css loaded: each chart in an
// element of the Wrapper's class, which maps its colours onto the theme, its toolbar and menu Mantine's components.
export default function AmountsMantine(): ReactElement {
    return (
        <Stack gap="sm">
            <Paper className="mantine-ex-chart" withBorder p="xs">
                <ExChart definition={actualAndBudget} title="P&L by desk, USD m" width={720} height={280} chrome={mantineChartChrome} />
            </Paper>
            <Paper className="mantine-ex-chart" withBorder p="xs">
                <ExChart definition={explained} title="What the P&L came from, USD m" width={720} height={300} chrome={mantineChartChrome} />
            </Paper>
        </Stack>
    );
}
