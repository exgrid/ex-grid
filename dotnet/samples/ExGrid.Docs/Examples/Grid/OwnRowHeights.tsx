import { useState, type ReactElement } from 'react';
import { ExGrid } from '@ex-grid/react';
import { columns, heights, largeHeight, setLargeHeight, source } from './OwnRowHeightsParts';

// Three thousand positions, where one of 75,000 or more has a row of its own height (ADR-0870). The grid places every row,
// the selection and the scroll bar by the heights the source answers, and measures none.
export default function OwnRowHeights(): ReactElement {
    const [height, setHeight] = useState(largeHeight);
    const choose = (heightPx: number): void => {
        setLargeHeight(heightPx);
        setHeight(heightPx);
    };
    return (
        <>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '12px', fontSize: '14px' }}>
                <span>Height of a large position</span>
                {heights.map(px => (
                    <button key={px} type="button" aria-pressed={px === height} onClick={() => { choose(px); }}>{px} px</button>
                ))}
            </div>
            <ExGrid source={source} columns={columns} viewportHeight={360} viewportWidth="stretch" />
        </>
    );
}
