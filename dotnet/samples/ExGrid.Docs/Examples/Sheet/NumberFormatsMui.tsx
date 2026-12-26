import { useMemo, type ReactElement } from 'react';
import { MuiExSheet } from '@ex-grid/sheet-mui';
import { formatCodes } from './FormatCodes';

// Under a ThemeProvider whose theme is made with createTheme({ cssVariables: true }), with @ex-grid/mui/styles.css and
// @ex-grid/sheet-mui/styles.css loaded: the Sheet in MUI's Paper, its toolbar, Format Cells (Ctrl+1), tabs, menus and
// panels MUI's components, its Chrome's colours the theme's. The cells keep the document's own look.
export default function NumberFormatsMui(): ReactElement {
    const document = useMemo(formatCodes, []);
    return <MuiExSheet document={document} showToolbar viewportHeight={380} viewportWidth="stretch" showSheetTabs={false} />;
}
