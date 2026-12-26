// The names the package and its parts are read and written by (ECMA-376 Part 1 and Part 2, transitional), as
// ExGrid.Data.Xlsx's Names holds them.

export const mainNamespace = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
export const relationshipsNamespace = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
export const packageRelationshipsNamespace = 'http://schemas.openxmlformats.org/package/2006/relationships';
export const contentTypesNamespace = 'http://schemas.openxmlformats.org/package/2006/content-types';
export const drawingNamespace = 'http://schemas.openxmlformats.org/drawingml/2006/main';
/** What Excel 2010 added to a worksheet, in its extension list, and the Formulas and ranges written there. */
export const spreadsheet2009Namespace = 'http://schemas.microsoft.com/office/spreadsheetml/2009/9/main';
export const spreadsheetFormulaNamespace = 'http://schemas.microsoft.com/office/excel/2006/main';
/** The threaded comments and persons of Excel 365, and the revision ids it gives what it writes. */
export const threadedCommentsNamespace = 'http://schemas.microsoft.com/office/spreadsheetml/2018/threadedcomments';
export const revisionNamespace = 'http://schemas.microsoft.com/office/spreadsheetml/2014/revision';
export const compatibilityNamespace = 'http://schemas.openxmlformats.org/markup-compatibility/2006';
export const strictPrefix = 'http://purl.oclc.org/ooxml/';

export const officeDocumentType = `${relationshipsNamespace}/officeDocument`;
export const worksheetType = `${relationshipsNamespace}/worksheet`;
export const sharedStringsType = `${relationshipsNamespace}/sharedStrings`;
export const stylesType = `${relationshipsNamespace}/styles`;
export const themeType = `${relationshipsNamespace}/theme`;
export const sheetMetadataType = `${relationshipsNamespace}/sheetMetadata`;
export const tableType = `${relationshipsNamespace}/table`;
export const commentsType = `${relationshipsNamespace}/comments`;
export const vmlDrawingType = `${relationshipsNamespace}/vmlDrawing`;
export const threadedCommentType = 'http://schemas.microsoft.com/office/2017/10/relationships/threadedComment';
export const personType = 'http://schemas.microsoft.com/office/2017/10/relationships/person';
export const pivotTableType = `${relationshipsNamespace}/pivotTable`;
export const pivotCacheType = `${relationshipsNamespace}/pivotCacheDefinition`;

export const workbookContent = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml';
export const templateContent = 'application/vnd.openxmlformats-officedocument.spreadsheetml.template.main+xml';
/** A workbook, or a template of one, that may hold macros (`.xlsm`, `.xltm`): its other parts are a plain workbook's (ADR-1005). */
export const macroWorkbookContent = 'application/vnd.ms-excel.sheet.macroEnabled.main+xml';
export const macroTemplateContent = 'application/vnd.ms-excel.template.macroEnabled.main+xml';
/** An Excel add-in (`.xlam`). */
export const addInContent = 'application/vnd.ms-excel.addin.macroEnabled.main+xml';
export const binaryContent = 'application/vnd.ms-excel.sheet.binary.macroEnabled.main';
export const worksheetContent = 'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml';
export const sharedStringsContent = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml';
export const stylesContent = 'application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml';
export const sheetMetadataContent = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheetMetadata+xml';
export const tableContent = 'application/vnd.openxmlformats-officedocument.spreadsheetml.table+xml';
export const commentsContent = 'application/vnd.openxmlformats-officedocument.spreadsheetml.comments+xml';
export const vmlDrawingContent = 'application/vnd.openxmlformats-officedocument.vmlDrawing';
export const threadedCommentsContent = 'application/vnd.ms-excel.threadedcomments+xml';
export const personContent = 'application/vnd.ms-excel.person+xml';
export const pivotTableContent = 'application/vnd.openxmlformats-officedocument.spreadsheetml.pivotTable+xml';
export const pivotCacheContent = 'application/vnd.openxmlformats-officedocument.spreadsheetml.pivotCacheDefinition+xml';
export const relationshipsContent = 'application/vnd.openxmlformats-package.relationships+xml';
export const vbaProjectContent = 'application/vnd.ms-office.vbaProject';

/** The future-metadata extension that marks a dynamic array (Excel 365). */
export const dynamicArrayExtension = '{bdbb8cdc-fa1e-496e-a857-3c3f30c029c3}';

/** The worksheet extension that holds the conditional formats Excel 2007 does not read. */
export const conditionalFormatsExtension = '{78C0D931-6437-407d-A8EE-F0AAD7539E65}';

/** The worksheet extension that holds the data validations whose Formulas read another sheet. */
export const dataValidationsExtension = '{CCE6A557-97BC-4b89-ADB6-D9C93CAAB3DF}';

/** The extension of a rule of the worksheet's own that names its part of the worksheet's extension list. */
export const conditionalFormatIdExtension = '{B025F937-C7B1-47D3-B67F-A62EFF666E3E}';
