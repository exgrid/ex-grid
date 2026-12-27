import { useEffect, useState, type ReactElement } from 'react';
import { Paper, Stack, Text, Textarea } from '@mantine/core';
import { mantineChartChrome } from '@ex-grid/chart-mantine';
import { ExChart } from '@ex-grid/chart-react';
import { drawYields, size, yieldsCsv } from './YieldsCsv';

// Under a MantineProvider, with @mantine/core/styles.css and @ex-grid/chart-mantine/styles.css loaded.
export default function ChartFromCsvMantine(): ReactElement {
    const [csv, setCsv] = useState(yieldsCsv);
    const [drawn, setDrawn] = useState<Awaited<ReturnType<typeof drawYields>>>();

    useEffect(() => {
        let current = true;
        void drawYields(csv).then(answer => { if (current) setDrawn(answer); });
        return () => { current = false; };
    }, [csv]);

    return (
        <Stack gap="sm">
            <Textarea label="A CSV, read again as you type" rows={6} spellCheck={false} value={csv}
                onChange={event => { setCsv(event.currentTarget.value); }} styles={{ input: { fontFamily: 'monospace' } }} />
            <Text size="sm" role="status">{drawn?.text}</Text>
            {drawn?.reading !== undefined && (
                <Paper className="mantine-ex-chart" withBorder p="xs">
                    <ExChart definition={drawn.reading.definition} title="Sample yields, %" {...size} chrome={mantineChartChrome} />
                </Paper>
            )}
        </Stack>
    );
}
