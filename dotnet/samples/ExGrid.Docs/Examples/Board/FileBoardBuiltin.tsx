import { useEffect, useState, type ReactElement } from 'react';
import type { BoundBoard } from '@ex-grid/board';
import { XlsxSaveError } from '@ex-grid/sheet-xlsx';
import { answer, fileCall, write } from './FileBoard';

export default function FileBoardBuiltin(): ReactElement {
    const [call, setCall] = useState(fileCall);
    // What the tool answers the model: the key figures of the sheet it wrote, or one sentence naming the path and the reason.
    const [answered, setAnswered] = useState(() => answer(fileCall));
    const [said, setSaid] = useState('');
    const [file, setFile] = useState<string | undefined>(undefined);
    // The download link's address is the browser's to free once it is replaced.
    useEffect(() => () => { if (file !== undefined) URL.revokeObjectURL(file); }, [file]);

    const ask = (): void => { setAnswered(answer(call)); setFile(undefined); setSaid(''); };

    // Nothing is drawn. A browser application hands the Blob to a link; a server would write it to a response.
    const save = async (bound: BoundBoard): Promise<void> => {
        try {
            const written = await write(bound, new Date());
            setFile(URL.createObjectURL(written));
            setSaid(`Wrote ${written.size.toLocaleString('en-US')} bytes.`);
        } catch (refused) {
            // Nothing was written: the file cannot hold something, named by its cell.
            if (!(refused instanceof XlsxSaveError)) throw refused;
            setFile(undefined);
            setSaid(refused.message);
        }
    };

    return (
        <>
            <textarea rows={17} aria-label="draw_board call" style={{ width: '100%', fontFamily: 'monospace', fontSize: 12 }} value={call}
                      onChange={event => { setCall(event.target.value); }} onBlur={ask} />
            <p role="status" style={{ fontSize: 13, whiteSpace: 'pre-wrap' }}>{answered.text}</p>
            {answered.accepted && (
                <div className="bar">
                    <button type="button" onClick={() => { void save(answered.bound); }}>Write the .xlsx</button>
                    {file !== undefined && <a href={file} download="next-year.xlsx">Download next-year.xlsx</a>}
                    <span>{said}</span>
                </div>
            )}
        </>
    );
}
