import type { ReactElement } from 'react';
import { ExGrid } from '@ex-grid/react';
import { columns, edited, levels, source, toggled } from './AccountTreeParts';

// A budget whose lines name the line they are part of. The source shows them as a tree and holds which are open; the grid
// draws the toggle and says when it is pressed (ADR-0861).
export default function AccountTree(): ReactElement {
    return (
        <>
            <div style={{ display: 'flex', gap: '12px', marginBottom: '12px', fontSize: '14px' }}>
                {levels.map(([label, count]) => <button key={label} type="button" onClick={() => { source.tree.openLevels(count); }}>{label}</button>)}
            </div>
            <ExGrid source={source} columns={columns} rowToggleColumn="Account" rowOpen={source.tree.isOpen} rowDepth={source.tree.depthOf}
                onRowToggled={toggled} onEdit={edited} viewportHeight={400} viewportWidth="stretch" />
        </>
    );
}
