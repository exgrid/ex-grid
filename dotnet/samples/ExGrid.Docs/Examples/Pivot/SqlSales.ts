import { pivotField } from '@ex-grid/pivot-engine';
import { PivotSql } from './SqlPivotSource';

/** The sales as a table of a database, `sales`, with each Pivot Field's SQL. */
export const salesSql = new PivotSql('sales', 'id', [
    { field: pivotField({ name: 'Region', type: 'text' }), sql: 'region' },
    { field: pivotField({ name: 'Country', type: 'text' }), sql: 'country' },
    { field: pivotField({ name: 'Category', type: 'text' }), sql: 'category' },
    { field: pivotField({ name: 'Product', type: 'text' }), sql: 'product' },
    { field: pivotField({ name: 'Channel', type: 'text' }), sql: 'channel' },
    { field: pivotField({ name: 'Year', type: 'number' }), sql: 'extract(year FROM sold_on)' },
    { field: pivotField({ name: 'Quarter', type: 'number' }), sql: 'extract(quarter FROM sold_on)' },
    { field: pivotField({ name: 'Date', type: 'date', format: 'yyyy-MM-dd' }), sql: 'sold_on' },
    { field: pivotField({ name: 'Units', type: 'number' }), sql: 'units' },
    { field: pivotField({ name: 'Revenue', type: 'number', format: '#,##0.00' }), sql: 'revenue' },
    { field: pivotField({ name: 'Cost', type: 'number', format: '#,##0.00' }), sql: 'cost' },
]);
