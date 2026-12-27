import { useState, type ReactElement } from 'react';
import { Button, Paper } from '@mui/material';
import { muiChartChrome } from '@ex-grid/chart-mui';
import { ExChart } from '@ex-grid/chart-react';
import { exposure } from './ExposureProfile';

export default function ResponsiveChartMui(): ReactElement {
    const [narrow, setNarrow] = useState(false);
    return (
        <>
            <Button size="small" variant="outlined" onClick={() => { setNarrow(!narrow); }}>{narrow ? 'Widen container' : 'Narrow container'}</Button>
            <Paper className="mui-ex-chart" variant="outlined" sx={{ p: 1, mt: 1.5, width: narrow ? 340 : '100%', maxWidth: '100%', boxSizing: 'border-box' }}>
                <ExChart definition={exposure} title="Exposure profile" width="stretch" height={320} chrome={muiChartChrome} />
            </Paper>
        </>
    );
}
