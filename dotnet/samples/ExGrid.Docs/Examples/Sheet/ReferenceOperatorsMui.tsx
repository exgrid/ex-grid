import { useMemo, type ReactElement } from 'react';
import { MuiExSheet } from '@ex-grid/sheet-mui';
import { halfYear } from './HalfYear';

// Under a ThemeProvider whose theme is made with createTheme({ cssVariables: true }), with @ex-grid/mui/styles.css and
// @ex-grid/sheet-mui/styles.css loaded.

export default function ReferenceOperatorsMui(): ReactElement {
    const opened = useMemo(halfYear, []);
    return <MuiExSheet document={opened} viewportHeight={360} viewportWidth="stretch" />;
}
