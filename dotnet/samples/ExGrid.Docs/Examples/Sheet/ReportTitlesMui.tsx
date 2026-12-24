import { useMemo, useRef, type ReactElement } from 'react';
import { CellAddress, CellRange, SheetEdit } from '@ex-grid/sheet-engine';
import type { ExSheetApi } from '@ex-grid/sheet-react';
import { MuiExSheet } from '@ex-grid/sheet-mui';
import { quarterReport } from './QuarterReport';

// Under a ThemeProvider whose theme is made with createTheme({ cssVariables: true }), with @ex-grid/mui/styles.css and
// @ex-grid/sheet-mui/styles.css loaded: the toolbar and Format Cells are MUI's.
export default function ReportTitlesMui(): ReactElement {
    const opened = useMemo(quarterReport, []);
    const sheet = useRef<ExSheetApi>(null);

    const change = (edit: SheetEdit): void => {
        const api = sheet.current;
        if (api === null) throw new Error('The Sheet is not mounted.');
        api.do(edit);
    };

    // The title runs up to the first cell that holds something, and over it again once it is empty.
    return (
        <>
            <div className="bar">
                <button type="button" onClick={() => { change(SheetEdit.enter(CellAddress.parse('D1'), 'Draft')); }}>Write in D1</button>
                <button type="button" onClick={() => { change(SheetEdit.clear([CellRange.parse('D1')])); }}>Clear D1</button>
            </div>
            <MuiExSheet ref={sheet} document={opened} showToolbar viewportHeight={360} viewportWidth="stretch" />
        </>
    );
}
