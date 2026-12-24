// @ex-grid/pivot-xlsx: an ExPivot report written to .xlsx as the cells it shows (ADR-0640), as ExPivot.Xlsx writes it,
// over @ex-grid/data-xlsx. Held by the shared cases under tests/cases/pivot-xlsx, which the .NET runner runs against
// ExPivot.Xlsx too.
export { excelFormatCode } from '@ex-grid/pivot-engine';
export { writePivotReportXlsx } from './write-report';
export { PivotXlsxError, type PivotXlsxNotCarried, type PivotXlsxOptions, type PivotXlsxRefusal, type PivotXlsxResult } from './write-contract';
