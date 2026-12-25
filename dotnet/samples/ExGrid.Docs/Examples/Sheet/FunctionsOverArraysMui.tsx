import { useMemo, type ReactElement } from 'react';
import { MuiExSheet } from '@ex-grid/sheet-mui';
import { regionUnits } from './RegionUnits';

// Under a ThemeProvider whose theme is made with createTheme({ cssVariables: true }), with @ex-grid/mui/styles.css and
// @ex-grid/sheet-mui/styles.css loaded.

export default function FunctionsOverArraysMui(): ReactElement {
    const opened = useMemo(regionUnits, []);
    return <MuiExSheet document={opened} viewportHeight={360} viewportWidth="stretch" />;
}
