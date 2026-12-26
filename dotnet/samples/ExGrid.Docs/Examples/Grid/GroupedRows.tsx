import { useState, type ReactElement } from 'react';
import { ExGrid } from '@ex-grid/react';
import { columns, groupBy, groupedBy, kindOf, levels, source, toggled } from './GroupedRowsParts';

// Three hundred positions gathered by the columns on the Group Panel. The source makes the groups and holds which are
// open; the grid draws the panel and the toggles and says what was asked (ADR-0710, ADR-0862).
export default function GroupedRows(): ReactElement {
    const [by, setBy] = useState(groupedBy);
    const onGroupedByChanged = (names: readonly string[]): void => { groupBy(names); setBy(names); };
    return (
        <>
            <div style={{ display: 'flex', gap: '12px', alignItems: 'center', marginBottom: '12px', fontSize: '14px' }}>
                {levels.map(([label, count]) => <button key={label} type="button" onClick={() => { source.groups.openLevels(count); }}>{label}</button>)}
            </div>
            <ExGrid source={source} columns={columns} showGroupPanel groupedBy={by} onGroupedByChanged={onGroupedByChanged}
                rowKind={kindOf} rowToggleColumn="Group" rowOpen={source.groups.isOpen}
                rowDepth={source.groups.depthOf} onRowToggled={toggled} pinnedTrailingRowCount={1} viewportHeight={400} viewportWidth="stretch" />
        </>
    );
}
