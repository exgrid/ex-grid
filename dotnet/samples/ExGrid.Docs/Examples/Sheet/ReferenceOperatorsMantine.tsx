import { useMemo, type ReactElement } from 'react';
import { MantineExSheet } from '@ex-grid/sheet-mantine';
import { halfYear } from './HalfYear';

// Under a MantineProvider, with @mantine/core/styles.css, @ex-grid/mantine/styles.css and
// @ex-grid/sheet-mantine/styles.css loaded.

export default function ReferenceOperatorsMantine(): ReactElement {
    const opened = useMemo(halfYear, []);
    return <MantineExSheet withBorder document={opened} viewportHeight={360} viewportWidth="stretch" />;
}
