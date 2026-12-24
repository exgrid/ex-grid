import { useMemo, type ReactElement } from 'react';
import { ExSheet } from '@ex-grid/sheet-react';
import { contactEntries } from './ContactEntries';

export default function SplittingTexts(): ReactElement {
    const document = useMemo(contactEntries, []);
    return <ExSheet document={document} viewportHeight={480} viewportWidth="stretch" />;
}
