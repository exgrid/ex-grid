import type { ReactElement } from 'react';
import { Paper, Stack } from '@mui/material';
import { muiChartChrome } from '@ex-grid/chart-mui';
import { ExChart } from '@ex-grid/chart-react';
import { exposure, threeFigures } from './CounterpartyAmounts';

// Under a ThemeProvider whose theme was made with createTheme({ cssVariables: true }), with
// @ex-grid/chart-mui/styles.css loaded: each chart in an element of the Wrapper's class, which maps its colours onto the
// theme, its toolbar and menu MUI's components.
export default function AmountsDownMui(): ReactElement {
    return (
        <Stack spacing={1.5}>
            <Paper className="mui-ex-chart" variant="outlined" sx={{ p: 1 }}>
                <ExChart definition={exposure} title="Exposure and collateral by counterparty, USD m" width={720} height={460} chrome={muiChartChrome} />
            </Paper>
            <Paper className="mui-ex-chart" variant="outlined" sx={{ p: 1 }}>
                <ExChart definition={threeFigures} title="P&L, VaR and notional by desk, USD m" width={720} height={260} chrome={muiChartChrome} />
            </Paper>
        </Stack>
    );
}
