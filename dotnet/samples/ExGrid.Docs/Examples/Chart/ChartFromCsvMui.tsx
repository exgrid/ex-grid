import { useEffect, useState, type ReactElement } from 'react';
import { Paper, Stack, TextField, Typography } from '@mui/material';
import { muiChartChrome } from '@ex-grid/chart-mui';
import { ExChart } from '@ex-grid/chart-react';
import { drawYields, size, yieldsCsv } from './YieldsCsv';

// Under a ThemeProvider whose theme was made with createTheme({ cssVariables: true }), with
// @ex-grid/chart-mui/styles.css loaded.
export default function ChartFromCsvMui(): ReactElement {
    const [csv, setCsv] = useState(yieldsCsv);
    const [drawn, setDrawn] = useState<Awaited<ReturnType<typeof drawYields>>>();

    useEffect(() => {
        let current = true;
        void drawYields(csv).then(answer => { if (current) setDrawn(answer); });
        return () => { current = false; };
    }, [csv]);

    return (
        <Stack spacing={1.5}>
            <TextField label="A CSV, read again as you type" multiline rows={6} value={csv} onChange={event => { setCsv(event.target.value); }}
                slotProps={{ htmlInput: { spellCheck: false, style: { fontFamily: 'monospace' } } }} />
            <Typography variant="body2" role="status">{drawn?.text}</Typography>
            {drawn?.reading !== undefined && (
                <Paper className="mui-ex-chart" variant="outlined" sx={{ p: 1 }}>
                    <ExChart definition={drawn.reading.definition} title="Sample yields, %" {...size} chrome={muiChartChrome} />
                </Paper>
            )}
        </Stack>
    );
}
