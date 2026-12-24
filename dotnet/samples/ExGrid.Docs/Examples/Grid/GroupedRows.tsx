import { useState, type ReactElement } from 'react';
import { ExGrid } from '@ex-grid/react';
import { columns, groupByInstrument, kindOf, levels, source, toggled } from './GroupedRowsParts';

// Three hundred positions gathered by desk and instrument. The source makes the groups and holds which are open; the
// grid draws the toggle and says when it is pressed (ADR-0710).
export default function GroupedRows(): ReactElement {
    const [byInstrument, setByInstrument] = useState(source.groups.by.length === 2);
    return (
        <>
            <div style={{ display: 'flex', gap: '12px', alignItems: 'center', marginBottom: '12px', fontSize: '14px' }}>
                <label>
                    <input type="checkbox" checked={byInstrument}
                        onChange={event => { setByInstrument(event.target.checked); groupByInstrument(event.target.checked); }} />
                    {' '}Group by instrument within a desk
                </label>
                {levels.map(([label, count]) => <button key={label} type="button" onClick={() => { source.groups.openLevels(count); }}>{label}</button>)}
            </div>
            <ExGrid source={source} columns={columns} rowKind={kindOf} rowToggleColumn="Group" rowOpen={source.groups.isOpen}
                rowDepth={source.groups.depthOf} onRowToggled={toggled} pinnedTrailingRowCount={1} viewportHeight={400} viewportWidth="stretch" />
        </>
    );
}
