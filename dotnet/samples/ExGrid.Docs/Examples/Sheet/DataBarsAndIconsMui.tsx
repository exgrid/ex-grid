import { useMemo, useRef, useState, type ReactElement } from 'react';
import { ConditionalFormat, IconSet, SheetEdit, type WorkbookDocument } from '@ex-grid/sheet-engine';
import type { ExSheetApi } from '@ex-grid/sheet-react';
import { MuiExSheet } from '@ex-grid/sheet-mui';
import { branchResults, drawingsSaid, ratings } from './BranchResults';

const toolbar = ['default', { label: 'Format', keyTip: 'M', items: ['conditionalFormat'] }] as const;

// Empty, half and full stars, without their numbers. Added first, it decides the Ratings' icon before the traffic lights.
const stars = ConditionalFormat.of([ratings], { kind: 'iconSet', icons: new IconSet({ set: '3Stars', showsValue: false }) });

// Under a ThemeProvider whose theme is made with createTheme({ cssVariables: true }), with @ex-grid/mui/styles.css and
// @ex-grid/sheet-mui/styles.css loaded: the toolbar's menu is MUI's.
export default function DataBarsAndIconsMui(): ReactElement {
    // A month's results by branch: bars over the Sales and the change on last year, icons beside the Ratings and Delivered.
    const opened = useMemo(branchResults, []);
    const sheet = useRef<ExSheetApi>(null);
    const [said, setSaid] = useState(() => drawingsSaid(opened));

    // Raised when the user changes a rule or a cell, or your code does: the document records the rules, the first one first.
    const heard = (document: WorkbookDocument): void => { setSaid(drawingsSaid(document)); };

    // One step on the undo stack, as a choice of the menu is.
    const starsAlone = (): void => {
        const api = sheet.current;
        if (api === null) throw new Error('The Sheet is not mounted.');
        api.do(SheetEdit.addConditionalFormat(stars));
    };

    return (
        <>
            <div className="bar">
                <button type="button" onClick={starsAlone}>Stars in place of the Ratings, from code</button>
                <span>{said}</span>
            </div>
            <MuiExSheet ref={sheet} document={opened} showToolbar toolbar={[...toolbar]}
                onWorkbookChanged={heard}
                viewportHeight={380} viewportWidth="stretch" />
        </>
    );
}
