import type { ReactElement } from 'react';
import { ExSheet } from '@ex-grid/sheet-react';
import { csvFiles } from './CsvFiles';
import { culture, useCsvSheet } from './useCsvSheet';

export default function CsvOpenSave(): ReactElement {
    const { sheet, document, setDocument, said, kept, saved, open, save } = useCsvSheet();
    return (
        <>
            <div className="bar">
                {csvFiles.map(file => <button key={file.name} type="button" onClick={() => { void open(file); }}>Open {file.name}</button>)}
                <label>
                    Your own <input type="file" accept=".csv,.tsv,.txt" onChange={event => {
                        const file = event.target.files?.[0];
                        event.target.value = '';
                        if (file !== undefined) void open(file);
                    }} />
                </label>
                <button type="button" onClick={() => { void save(); }}>Save as .csv</button>
                <span role="status">{said}</span>
            </div>
            {kept.length > 0 && <ul>{kept.map(line => <li key={line}>{line}</li>)}</ul>}
            <ExSheet ref={sheet} document={document} onWorkbookChanged={setDocument} locale={culture} viewportHeight={220} viewportWidth="stretch" />
            {saved !== undefined && (
                <>
                    <p><a href={saved.link} download={saved.name}>Download {saved.name}</a> It begins:</p>
                    <pre>{saved.firstLines}</pre>
                </>
            )}
        </>
    );
}
