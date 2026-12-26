import { useState, type ReactElement } from 'react';
import { ExGrid } from '@ex-grid/react';
import { columns, oneScale, ownScale, source } from './SmallChartsParts';

// A small chart beside each number: which numbers it is of, and on what scale, is this page's.
export default function SmallCharts(): ReactElement {
    const [one, setOne] = useState(false);
    return (
        <>
            <div className="bar">
                <label><input type="checkbox" checked={one} onChange={event => { setOne(event.target.checked); }} /> One scale for every desk</label>
            </div>
            <ExGrid source={source} columns={columns} cellAppearance={one ? oneScale : ownScale} viewportHeight={270} viewportWidth="stretch" />
        </>
    );
}
