import { useEffect, useState, type ReactElement } from 'react';
import { ExChart } from '@ex-grid/chart-react';
import { drawYields, size, yieldsCsv } from './YieldsCsv';

export default function ChartFromCsv(): ReactElement {
    const [csv, setCsv] = useState(yieldsCsv);
    const [drawn, setDrawn] = useState<Awaited<ReturnType<typeof drawYields>>>();

    useEffect(() => {
        let current = true;
        void drawYields(csv).then(answer => { if (current) setDrawn(answer); });
        return () => { current = false; };
    }, [csv]);

    return (
        <>
            <label style={{ display: 'block' }}>A CSV, read again as you type
                <textarea rows={6} spellCheck={false} value={csv} onChange={event => { setCsv(event.target.value); }}
                    style={{ display: 'block', width: '100%', maxWidth: 720, fontFamily: 'monospace' }} />
            </label>
            <p role="status">{drawn?.text}</p>
            {drawn?.reading !== undefined && <ExChart definition={drawn.reading.definition} title="Sample yields, %" {...size} />}
        </>
    );
}
