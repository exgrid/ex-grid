import { useMemo, type ReactElement } from 'react';
import { ExSheet } from '@ex-grid/sheet-react';
import { formatCodes } from './FormatCodes';

export default function NumberFormats(): ReactElement {
    const document = useMemo(formatCodes, []);
    return <ExSheet document={document} showToolbar viewportHeight={380} viewportWidth="stretch" showSheetTabs={false} />;
}
