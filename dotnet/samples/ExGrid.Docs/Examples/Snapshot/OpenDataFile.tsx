import type { ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import { ExGrid } from '@ex-grid/react';
import { accepted, files } from './DataFiles';
import { useDataFile } from './useDataFile';

export default function OpenDataFile(): ReactElement {
    const { opened, open } = useDataFile();
    const { grid, status } = opened;
    return (
        <>
            <div className="bar">
                {files.map(file => <button key={file.name} type="button" title={file.writtenBy} onClick={() => { void open(file); }}>{file.name}</button>)}
                <label>
                    Your own{' '}
                    <input type="file" accept={accepted} onChange={event => { for (const file of event.target.files ?? []) void open(file); }} />
                </label>
            </div>
            <p role="status">{status}</p>
            {grid !== undefined && (
                <ExGrid source={grid.source} columns={grid.columns} temporal={Temporal} viewportHeight={280} viewportWidth="stretch" />
            )}
        </>
    );
}
