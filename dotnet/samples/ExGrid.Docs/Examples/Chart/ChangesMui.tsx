import type { ReactElement } from 'react';
import { Paper, Stack } from '@mui/material';
import { muiChartChrome } from '@ex-grid/chart-mui';
import { ExChart } from '@ex-grid/chart-react';
import { explain, firm } from './PnlWalk';

// Under a ThemeProvider whose theme was made with createTheme({ cssVariables: true }), with
// @ex-grid/chart-mui/styles.css loaded: each chart in an element of the Wrapper's class, which maps its colours onto the
// theme, its toolbar and menu MUI's components.
export default function ChangesMui(): ReactElement {
    return (
        <Stack spacing={1.5}>
            <Paper className="mui-ex-chart" variant="outlined" sx={{ p: 1 }}>
                <ExChart definition={explain} title="What moved the NPV, USD m" width={720} height={320} chrome={muiChartChrome} />
            </Paper>
            <Paper className="mui-ex-chart" variant="outlined" sx={{ p: 1 }}>
                <ExChart definition={firm} title="The desks that make up the firm's P&L, USD m" width={720} height={280} chrome={muiChartChrome} />
            </Paper>
        </Stack>
    );
}
