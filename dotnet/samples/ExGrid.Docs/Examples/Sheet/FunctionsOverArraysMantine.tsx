import { useMemo, type ReactElement } from 'react';
import { MantineExSheet } from '@ex-grid/sheet-mantine';
import { regionUnits } from './RegionUnits';

// Under a MantineProvider, with @mantine/core/styles.css, @ex-grid/mantine/styles.css and
// @ex-grid/sheet-mantine/styles.css loaded.

export default function FunctionsOverArraysMantine(): ReactElement {
    const opened = useMemo(regionUnits, []);
    return <MantineExSheet withBorder document={opened} viewportHeight={360} viewportWidth="stretch" />;
}
