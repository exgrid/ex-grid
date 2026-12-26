/**
 * ExGrid's Snapshot in TypeScript: the family's immutable data at one version, held in columns (ADR-0064),
 * read from and written to Apache Arrow's IPC format as ExGrid.Data.Arrow reads and writes it (ADR-0065,
 * ADR-0370 section 3), so a Snapshot travels between a .NET server and a browser exactly. It carries no
 * dependency: the Arrow it reads and writes is its own.
 *
 * @packageDocumentation
 */
export type {
    BooleanColumn, DateColumn, DecimalColumn, DoubleColumn, IntegerColumn, Snapshot, SnapshotColumn, SnapshotColumnBase,
    SnapshotColumnInput, SnapshotColumnInputBase, SnapshotInput, SnapshotKind, TemporalPlainDateLike, TextColumn,
} from './snapshot';
export { createSnapshot } from './snapshot';
export type { ChangeBatch, ChangeBatchInput, SnapshotChange } from './change-batch';
export { applyChangeBatch, createChangeBatch } from './change-batch';
export type { SnapshotDecimal } from './decimal';
export { decimalFromText, decimalText } from './decimal';
export { ticksFromText, ticksOf, ticksOfTemporal, ticksText } from './dates';
export type { SnapshotErrorPlace } from './snapshot-error';
export { SnapshotError } from './snapshot-error';
export type { SnapshotProgress, SnapshotReadOptions } from './pacer';
export type { DataShape, DataShapeColumn } from './arrow/reader';
export { arrowStreamMediaType, readArrowShape, readArrowSnapshot, snapshotArrowMetadata } from './arrow/reader';
export { writeArrowSnapshot } from './arrow/writer';
export type { CsvColumn, CsvEncoding, CsvQuote, CsvSchema, CsvSeparator } from './csv/schema';
export { csvExcelFalse, csvExcelTrue, csvIsoDateFormats } from './csv/schema';
export { readCsvSnapshot } from './csv/csv-read';
export type { CsvRecordOptions, CsvRecordReader } from './csv/csv-records';
export { openCsvRecords } from './csv/csv-records';
export type { CsvColumnSuggestion, CsvDoubt, CsvMark, CsvSuggestion, CsvSuggestionOptions } from './csv/suggest';
export { suggestCsvSchema } from './csv/suggest';
export type { ExportColumn, ExportHeader, ExportPlace, ExportProgress, ExportRefusal, ExportTable } from './export/export-table';
export { ExportError } from './export/export-table';
export type { ExportCsvOptions } from './export/export-csv';
export { exportCsv } from './export/export-csv';
export type { JsonEpoch, JsonTableColumn, JsonTableLayout, JsonTableSchema } from './json-table/schema';
export { jsonDateFormats } from './json-table/schema';
export { readJsonSnapshot } from './json-table/json-read';
export type { ParquetReadOptions } from './parquet/parquet-read';
export { readParquetSnapshot } from './parquet/parquet-read';
export type { HeldCultureConventions, HeldDateConventions, HeldNumberConventions } from './culture/held-culture';
export { heldCulture, heldCultureName, heldCultureNames, machineLocale, shortDateOrder } from './culture/held-culture';
export type { CultureConventions, DateConventions, NumberConventions } from './culture/culture-conventions';
export { localeWith } from './culture/culture-conventions';
export type { JsonObject, JsonValue } from './json';
export { JsonNumber, JsonTextError, isJsonArray, isJsonObject, jsonMember, jsonMemberNames, jsonRawText, readJsonText } from './json';
export { jsonDoubleText, jsonStringText, writeJsonText } from './json-write';
export type { ShapedSource, SnapshotValue } from './board-input';
export { BoardInput, boardKindNames, shapeColumn } from './board-input';
export { BoardRefusedError } from './board-refused-error';
export type { EnteredColumn, EnteredColumnInput } from './entered-column';
export type { ComputedBlanks, ComputedColumn, ComputedColumnInput, ComputedSnapshot } from './computed-column';
export type { FormulaRefusal } from './computed-formula';
export { RowFormula } from './row-formula';
export type { RowFormulaColumn, RowFormulaReading, RowFormulaRefusal } from './row-formula';
export type {
    Aggregation, AggregateCounts, AggregateErrorKind, AggregateExtremes, AggregateResult, AggregateSum, AggregateVariance,
} from './aggregates/aggregation';
export {
    AggregateAccumulator, addCompensated, addDoubleToExtremes, addDoubleToSum, addExactToExtremes, addExactToSum, addToVariance, aggregateParts,
    aggregatePartsOf, aggregations, finishExtremes, finishSum, mergeExtremes, mergeSum, mergeVariance, noCounts, noExtremes, noSum, noVariance,
    readAggregate, sumToInexact,
} from './aggregates/aggregation';
export {
    decimalAdd, decimalCanonical, decimalCompare, decimalDivide, decimalMultiply, decimalOfWhole, decimalQuotient, decimalToNumber, decimalZero, toFifteenDigits,
} from './aggregates/decimal-arithmetic';
