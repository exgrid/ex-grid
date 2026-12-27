import { useState, type ReactElement } from 'react';
import { ExChart } from '@ex-grid/chart-react';
import { exposure } from './ExposureProfile';

export default function ResponsiveChart(): ReactElement {
    const [narrow, setNarrow] = useState(false);
    return (
        <>
            <button type="button" onClick={() => { setNarrow(!narrow); }}>{narrow ? 'Widen container' : 'Narrow container'}</button>
            <div style={{ marginTop: '12px', width: narrow ? '340px' : '100%', maxWidth: '100%' }}>
                <ExChart definition={exposure} title="Exposure profile" width="stretch" height={320} />
            </div>
        </>
    );
}
