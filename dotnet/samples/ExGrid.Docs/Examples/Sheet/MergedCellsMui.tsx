import { useMemo, useRef, useState, type ReactElement } from 'react';
import { CellRange, SheetEdit, type WorkbookDocument } from '@ex-grid/sheet-engine';
import type { ExSheetApi } from '@ex-grid/sheet-react';
import { MuiExSheet } from '@ex-grid/sheet-mui';
import { limitReport } from './LimitReport';

// Merge & Centre is not in the default row: a row of its own holds it beside that one.
const toolbar = ['default', { label: 'Cells', keyTip: 'C', items: ['mergeCells', 'separator', 'wrapText'] }] as const;
const desk = [CellRange.parse('A4:A6')];

// Under a ThemeProvider whose theme is made with createTheme({ cssVariables: true }), with @ex-grid/mui/styles.css and
// @ex-grid/sheet-mui/styles.css loaded: the toolbar and Format Cells are MUI's.
export default function MergedCellsMui(): ReactElement {
    const opened = useMemo(limitReport, []);
    const [document, setDocument] = useState<WorkbookDocument>(opened);
    const sheet = useRef<ExSheetApi>(null);

    const change = (edit: SheetEdit): void => {
        const api = sheet.current;
        if (api === null) throw new Error('The Sheet is not mounted.');
        api.do(edit);
    };

    // What the document records: a merged cell is its range, and its first cell holds its value.
    const merged = document.sheets.flatMap(({ mergedCells }) => mergedCells.ranges.map(String));

    return (
        <>
            <div className="bar">
                <button type="button" onClick={() => { change(SheetEdit.unmergeCells(desk)); }}>Unmerge A4:A6</button>
                <button type="button" onClick={() => { change(SheetEdit.mergeCells(desk)); }}>Merge A4:A6</button>
                <span>Merged: {merged.join(', ')}.</span>
            </div>
            <MuiExSheet ref={sheet} document={opened} showToolbar toolbar={[...toolbar]}
                onWorkbookChanged={setDocument}
                viewportHeight={470} viewportWidth="stretch" />
        </>
    );
}
