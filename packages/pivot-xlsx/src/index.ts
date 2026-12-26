// @ex-grid/pivot-xlsx: an ExPivot report written to .xlsx as the cells it shows (ADR-0640), as ExPivot.Xlsx writes it,
// over @ex-grid/data-xlsx. Held by the shared cases under tests/cases/pivot-xlsx, which the .NET runner runs against
// ExPivot.Xlsx too. Or as a PivotTable of Excel's own over the records (ADR-0889).
export { excelFormatCode } from '@ex-grid/pivot-engine';
export { writePivotReportXlsx } from './write-report';
export { writePivotTableXlsx } from './write-pivot-table';
export {
    PivotXlsxError, type PivotTableXlsxLoss, type PivotTableXlsxNotCarried, type PivotTableXlsxOptions, type PivotTableXlsxResult, type PivotXlsxNotCarried, type PivotXlsxOptions, type PivotXlsxRefusal, type PivotXlsxResult,
} from './write-contract';
