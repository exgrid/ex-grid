import type { ReactElement } from 'react';
import { Paper, Stack } from '@mantine/core';
import { mantineChartChrome } from '@ex-grid/chart-mantine';
import { ExChart } from '@ex-grid/chart-react';
import { explain, firm } from './PnlWalk';

// Under a MantineProvider, with @mantine/core/styles.css and @ex-grid/chart-mantine/styles.css loaded: each chart in an
// element of the Wrapper's class, which maps its colours onto the theme, its toolbar and menu Mantine's components.
export default function ChangesMantine(): ReactElement {
    return (
        <Stack gap="sm">
            <Paper className="mantine-ex-chart" withBorder p="xs">
                <ExChart definition={explain} title="What moved the NPV, USD m" width={720} height={320} chrome={mantineChartChrome} />
            </Paper>
            <Paper className="mantine-ex-chart" withBorder p="xs">
                <ExChart definition={firm} title="The desks that make up the firm's P&L, USD m" width={720} height={280} chrome={mantineChartChrome} />
            </Paper>
        </Stack>
    );
}
