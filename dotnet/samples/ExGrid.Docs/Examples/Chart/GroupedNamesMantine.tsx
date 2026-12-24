import type { ReactElement } from 'react';
import { Paper, Stack } from '@mantine/core';
import { mantineChartChrome } from '@ex-grid/chart-mantine';
import { ExChart } from '@ex-grid/chart-react';
import { byBook, byMonth } from './GroupedAmounts';

// Under a MantineProvider, with @mantine/core/styles.css and @ex-grid/chart-mantine/styles.css loaded: each chart in an
// element of the Wrapper's class, which maps its colours onto the theme, its toolbar and menu Mantine's components.
export default function GroupedNamesMantine(): ReactElement {
    return (
        <Stack gap="sm">
            <Paper className="mantine-ex-chart" withBorder p="xs">
                <ExChart definition={byMonth} title="P&L by month, USD m" width={720} height={280} chrome={mantineChartChrome} />
            </Paper>
            <Paper className="mantine-ex-chart" withBorder p="xs">
                <ExChart definition={byBook} title="P&L by book, USD m" width={720} height={340} chrome={mantineChartChrome} />
            </Paper>
        </Stack>
    );
}
