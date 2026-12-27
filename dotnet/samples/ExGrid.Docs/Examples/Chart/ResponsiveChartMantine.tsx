import { useState, type ReactElement } from 'react';
import { Button, Paper } from '@mantine/core';
import { mantineChartChrome } from '@ex-grid/chart-mantine';
import { ExChart } from '@ex-grid/chart-react';
import { exposure } from './ExposureProfile';

export default function ResponsiveChartMantine(): ReactElement {
    const [narrow, setNarrow] = useState(false);
    return (
        <>
            <Button size="xs" variant="outline" onClick={() => { setNarrow(!narrow); }}>{narrow ? 'Widen container' : 'Narrow container'}</Button>
            <Paper className="mantine-ex-chart" withBorder p="xs" mt="sm" w={narrow ? 340 : '100%'} maw="100%">
                <ExChart definition={exposure} title="Exposure profile" width="stretch" height={320} chrome={mantineChartChrome} />
            </Paper>
        </>
    );
}
