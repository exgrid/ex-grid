import { useMemo, useRef, type ReactElement } from 'react';
import { CellFormatChange, CellRange, SheetEdit } from '@ex-grid/sheet-engine';
import type { ExSheetApi } from '@ex-grid/sheet-react';
import { MantineExSheet } from '@ex-grid/sheet-mantine';
import { ratesReport } from './RatesReport';

// The Font group's name and size are not in the default row, for its width: a row of its own holds them above it.
const toolbar = [{
    label: 'Font', keyTip: 'O',
    items: ['fontName', 'fontSize', 'increaseFontSize', 'decreaseFontSize'],
}, 'default'] as const;

// Under a MantineProvider, with @mantine/core/styles.css, @ex-grid/mantine/styles.css and
// @ex-grid/sheet-mantine/styles.css loaded: the toolbar and Format Cells are Mantine's.
export default function ReportFontsMantine(): ReactElement {
    const opened = useMemo(ratesReport, []);
    const sheet = useRef<ExSheetApi>(null);

    // Each cell steps from its own size along Excel's list, so the title stays the largest.
    const step = (steps: number): void => {
        const api = sheet.current;
        if (api === null) throw new Error('The Sheet is not mounted.');
        api.do(SheetEdit.setCellFormat([CellRange.parse('A1:E10')], new CellFormatChange({ fontSizeBy: steps })));
    };

    return (
        <>
            <div className="bar">
                <button type="button" onClick={() => { step(1); }}>All of it larger</button>
                <button type="button" onClick={() => { step(-1); }}>All of it smaller</button>
            </div>
            <MantineExSheet withBorder ref={sheet} document={opened} showToolbar toolbar={[...toolbar]}
                viewportHeight={520} viewportWidth="stretch" />
        </>
    );
}
