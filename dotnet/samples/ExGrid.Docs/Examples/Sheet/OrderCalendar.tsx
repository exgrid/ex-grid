import { useMemo, type ReactElement } from 'react';
import { ExSheet } from '@ex-grid/sheet-react';
import { supplierOrders } from './SupplierOrders';

export default function OrderCalendar(): ReactElement {
    const document = useMemo(supplierOrders, []);
    return <ExSheet document={document} viewportHeight={590} viewportWidth="stretch" />;
}
