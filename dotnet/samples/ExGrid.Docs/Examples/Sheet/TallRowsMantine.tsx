import { useMemo, useRef, useState, type ReactElement } from 'react';
import { CellRange, SheetEdit, type SheetRowHeightRun, type WorkbookDocument } from '@ex-grid/sheet-engine';
import type { ExSheetApi } from '@ex-grid/sheet-react';
import { MantineExSheet } from '@ex-grid/sheet-mantine';
import { deskCommentary } from './DeskCommentary';

// The placement commands are the Home tab's Alignment group: a row of its own holds them beside the default one.
const toolbar = ['default', {
    label: 'Placement', keyTip: 'P',
    items: ['alignTop', 'alignMiddle', 'alignBottom', 'separator', 'decreaseIndent', 'increaseIndent', 'wrapText'],
}] as const;

const said = ({ first, last, height }: SheetRowHeightRun): string =>
    (first === last ? `row ${String(first + 1)}, ${String(height)} pt` : `rows ${String(first + 1)} to ${String(last + 1)}, ${String(height)} pt`);

// Under a MantineProvider, with @mantine/core/styles.css, @ex-grid/mantine/styles.css and
// @ex-grid/sheet-mantine/styles.css loaded: the toolbar and Format Cells are Mantine's.
export default function TallRowsMantine(): ReactElement {
    const opened = useMemo(deskCommentary, []);
    const [document, setDocument] = useState<WorkbookDocument>(opened);
    const sheet = useRef<ExSheetApi>(null);

    const setHeight = (points: number | undefined): void => {
        const api = sheet.current;
        if (api === null) throw new Error('The Sheet is not mounted.');
        api.do(SheetEdit.setRowHeight(CellRange.parse('8:8'), points));
    };

    // Only heights set by hand are recorded. The rows of wrapped text stand as tall as it, and nothing says so.
    const recorded = document.sheets.flatMap(({ rowHeights }) => rowHeights.runs.map(said));

    return (
        <>
            <div className="bar">
                <button type="button" onClick={() => { setHeight(48); }}>Make row 8 48 points tall</button>
                <button type="button" onClick={() => { setHeight(undefined); }}>Fit row 8 to its text</button>
                <span>Heights recorded: {recorded.join(', ')}.</span>
            </div>
            <MantineExSheet withBorder ref={sheet} document={opened} showToolbar toolbar={[...toolbar]}
                onWorkbookChanged={setDocument}
                viewportHeight={540} viewportWidth="stretch" />
        </>
    );
}
