import { useMemo, type ReactElement } from 'react';
import { MantineExSheet } from '@ex-grid/sheet-mantine';
import { formatCodes } from './FormatCodes';

// Under a MantineProvider, with @mantine/core/styles.css, @ex-grid/mantine/styles.css and
// @ex-grid/sheet-mantine/styles.css loaded: the Sheet in Mantine's Paper, its toolbar, Format Cells (Ctrl+1), tabs,
// menus and panels Mantine's components, its Chrome's colours the theme's. The cells keep the document's own look.
export default function NumberFormatsMantine(): ReactElement {
    const document = useMemo(formatCodes, []);
    return <MantineExSheet withBorder document={document} showToolbar viewportHeight={380} viewportWidth="stretch" showSheetTabs={false} />;
}
