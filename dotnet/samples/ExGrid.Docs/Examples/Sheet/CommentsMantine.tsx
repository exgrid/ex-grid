import { useMemo, useRef, useState, type ReactElement } from 'react';
import { CellAddress, SheetEdit, type WorkbookDocument } from '@ex-grid/sheet-engine';
import type { ExSheetApi } from '@ex-grid/sheet-react';
import { MantineExSheet } from '@ex-grid/sheet-mantine';
import { reviewedOrderBook, reviewSaid } from './OrderBook';

// Notes and comments are Excel's Review tab's: a Review row, KeyTip R, holds them.
const toolbar = ['default', { label: 'Review', keyTip: 'R', items: ['comments'] }] as const;

// Who the user is, from your own sign-in: the name every Note and Comment written here is signed with.
const reader = { name: 'Ada Byrne' };

// Under a MantineProvider, with @mantine/core/styles.css, @ex-grid/mantine/styles.css and
// @ex-grid/sheet-mantine/styles.css loaded: the toolbar's menu is Mantine's.
export default function CommentsMantine(): ReactElement {
    // A week's orders with a Note, a thread that waits for an answer, and one that is resolved.
    const opened = useMemo(reviewedOrderBook, []);
    const sheet = useRef<ExSheetApi>(null);
    const [said, setSaid] = useState(() => reviewSaid(opened));

    // Raised when the user writes, answers or deletes one, or your code does: the document records them.
    const heard = (document: WorkbookDocument): void => { setSaid(reviewSaid(document)); };

    // One step on the undo stack, as OK in the Note's panel is. A cell has one Annotation, so this takes the place of any there.
    const note = (): void => {
        const api = sheet.current;
        if (api === null) throw new Error('The Sheet is not mounted.');
        api.do(SheetEdit.annotate(CellAddress.parse('D9'), { kind: 'note', author: 'Stock feed', text: 'From the warehouse.' }));
    };

    return (
        <>
            <div className="bar">
                <button type="button" onClick={note}>Note on order 1008, from code</button>
                <span>{said}</span>
            </div>
            <MantineExSheet withBorder ref={sheet} document={opened} showToolbar toolbar={[...toolbar]} commentAuthor={reader}
                onWorkbookChanged={heard}
                viewportHeight={400} viewportWidth="stretch" />
        </>
    );
}
