// What the .xlsx cases of tests/cases/xlsx/ read and answer, shared by this package's runner and by @ex-grid/sheet-xlsx's,
// whose cases write their files and read them back as these do (tests/cases/README.md).
import { expect } from 'vitest';
import {
    XlsxError, automaticColor, defaultStyles, formatCell, indexedColor, mergedCellReference, openXlsx, parseCell, rgbColor, themeColor,
    type XlsxAlignment, type XlsxProtection, type XlsxBorderEdge, type XlsxBorderStyle, type XlsxCell, type XlsxCellInput, type XlsxCellType, type XlsxColor,
    type XlsxColumn, type XlsxColumnInput, type XlsxElement, type XlsxFormulaInput, type XlsxFormulaKind, type XlsxHorizontalAlignment,
    type XlsxAutoFilter, type XlsxAutoFilterRead, type XlsxFilterColumn, type XlsxFilterOperator, type XlsxMergedCell, type XlsxReadOptions, type XlsxStyles, type XlsxTable, type XlsxTheme, type XlsxUnderline, type XlsxVerticalAlignment,
    type XlsxBorder, type XlsxColorScalePoint, type XlsxColorScalePointType, type XlsxConditionalFormat, type XlsxConditionalFormatsRead, type XlsxConditionalFormatType,
    type XlsxComment, type XlsxCommentsRead, type XlsxCommentThread, type XlsxDataBar, type XlsxDataValidation, type XlsxDataValidationsRead, type XlsxDataValidationType, type XlsxDifferentialFont, type XlsxDifferentialFormat, type XlsxFill, type XlsxIconSet,
    type XlsxNote, type XlsxOutline, type XlsxOutlineRun, type XlsxPerson, type XlsxWriteOptions,
} from '../src/index';
import { defined } from '../src/must';
import { byteSource, dataOffset, readCentralDirectory } from '../src/zip-read';
import {
    type Json, type JsonObject, flag, hex, key, known, list, number, object, optional, orNull, parseHex, string, text,
} from './case-json';

export const aspects = ['workbook', 'sharedStrings', 'styles', 'theme', 'sheets', 'batches', 'comments'];

/** The aspects of a read a case holds, `sheets` when it names none. */
export function holdsOf(listed: Json | undefined): readonly string[] {
    const holds = listed === undefined ? ['sheets'] : list(listed).map(string);
    const unknown = holds.find(aspect => !aspects.includes(aspect));
    if (unknown !== undefined) throw new Error(`'${unknown}' is not an aspect of a read.`);
    return holds;
}

/** What reading `file` gives, in the aspects `holds` names, or how it was refused. */
export async function read(file: Uint8Array | Blob, holds: readonly string[], options: XlsxReadOptions, saying: string | undefined): Promise<Json> {
    try {
        const reader = await openXlsx(file, options);
        const result: { [key: string]: Json } = {};
        if (holds.includes('workbook')) {
            result['workbook'] = {
                part: reader.workbookPart,
                sheets: reader.sheets.map(s => ({ name: s.name, sheetId: s.sheetId, visibility: s.visibility, part: s.part, kind: s.kind })),
                activeSheet: reader.activeSheet,
                date1904: reader.date1904,
                definedNames: reader.definedNames.map(n => ({ name: n.name, text: n.text, localSheet: n.localSheet, hidden: n.hidden })),
                hasTheme: reader.hasTheme,
                parts: [...reader.parts].toSorted(),
                // Only where the file holds macros, so that the cases written before ADR-1005 stand as they are.
                ...(reader.hasMacros ? { hasMacros: true } : {}),
            };
        }
        if (holds.includes('sharedStrings')) {
            const strings = reader.sharedStrings;
            result['sharedStrings'] = strings.texts.map((t, i) => [t, strings.isRich(i)]);
        }
        if (holds.includes('styles')) result['styles'] = stylesAnswer(reader.styles, reader.theme);
        if (holds.includes('theme')) result['theme'] = reader.theme.schemeColors.map(hex);
        if (holds.includes('sheets') || holds.includes('batches')) {
            const sheets: Json[] = [];
            const everyBatch: Json[] = [];
            for (let i = 0; i < reader.sheets.length; i++) {
                if (reader.sheets[i]?.part === null) {
                    sheets.push(null);
                    everyBatch.push(null);
                    continue;
                }
                const sheet = await reader.openSheet(i);
                const cells: Json[] = [];
                const rows: Json[] = [];
                const batches: Json[] = [];
                while (await sheet.read()) {
                    batches.push([sheet.cells.length, sheet.rows.length]);
                    for (const cell of sheet.cells) cells.push(cellAnswer(cell));
                    for (const row of sheet.rows) rows.push([row.row, row.styleIndex]);
                }
                sheets.push({
                    columns: sheet.columns.map(columnAnswer),
                    rows,
                    cells,
                    otherElements: sheet.otherElements.map(elementAnswer),
                    customRowHeights: sheet.customRowHeights,
                    hiddenRows: sheet.hiddenRows,
                    frozenPanes: sheet.frozenPanes,
                    // The runs of hidden rows, only where a row is hidden, so that the answers of sheets that hide none stay as they were.
                    ...(sheet.hiddenRowRuns.length > 0 ? { hiddenRowRuns: sheet.hiddenRowRuns.map(run => [run.first, run.last]) } : {}),
                    // The runs of grouped rows, only where a row is grouped, for the same reason.
                    ...(sheet.rowOutlineRuns.length > 0 ? { rowOutlineRuns: sheet.rowOutlineRuns.map(run => [run.first, run.last, run.level, run.collapsed]) } : {}),
                    // The runs of rows of a height set by hand, only where a row has one, for the same reason.
                    ...(sheet.rowHeights.length > 0 ? { rowHeights: sheet.rowHeights.map(run => [run.first, run.last, run.height]) } : {}),
                    // The AutoFilter, only where the sheet has one, for the same reason.
                    ...(sheet.autoFilter === null ? {} : { autoFilter: autoFilterAnswer(sheet.autoFilter) }),
                    // The conditional formats, only where the sheet has some.
                    ...(sheet.conditionalFormats.formats.length === 0 && sheet.conditionalFormats.notRead.length === 0 ? {}
                        : { conditionalFormats: conditionalFormatsAnswer(sheet.conditionalFormats) }),
                    // The data validations, only where the sheet has some.
                    ...(sheet.dataValidations.validations.length === 0 && sheet.dataValidations.notRead.length === 0 ? {}
                        : { dataValidations: dataValidationsAnswer(sheet.dataValidations) }),
                    // The Merged Cells, and the references of one that name no range, only where the sheet has one, for the same reason.
                    ...(sheet.mergedCells.length > 0 ? { mergedCells: sheet.mergedCells.map(mergedCellReference) } : {}),
                    ...(sheet.mergedCellsNotRead.length > 0 ? { mergedCellsNotRead: [...sheet.mergedCellsNotRead] } : {}),
                });
                everyBatch.push(batches);
                await sheet.close();
            }
            if (holds.includes('sheets')) result['sheets'] = sheets;
            if (holds.includes('batches')) result['batches'] = everyBatch;
        }
        if (holds.includes('comments')) {
            const said: Json[] = [];
            for (const [i, sheet] of reader.sheets.entries()) said.push(sheet.part === null ? null : commentsAnswer(await reader.readComments(i)));
            result['comments'] = said;
        }
        if (saying !== undefined) throw new Error(`The case expects a refusal saying "${saying}", and the file was read.`);
        return result;
    } catch (error) { // oxlint-disable-line ex-grid/no-catch -- a refusal is the case's answer, and anything else is rethrown
        if (!(error instanceof XlsxError)) throw error;
        let message = error.message;
        if (saying !== undefined) {
            expect(message.startsWith(saying), `"${message}" starts with "${saying}"`).toBe(true);
            message = saying;
        }
        return { refused: { reason: error.reason, part: orNull(error.part), sheet: orNull(error.sheet), cell: orNull(error.cell), message } };
    }
}

export function cellAnswer(cell: XlsxCell): Json {
    const shown: { [key: string]: Json } = { at: formatCell(cell.row, cell.column), type: cell.type, value: cell.value };
    if (cell.text !== null) shown['text'] = cell.text;
    if (cell.formula !== null) {
        const formula: { [key: string]: Json } = { text: cell.formula.text };
        if (cell.formula.kind !== 'normal') formula['kind'] = cell.formula.kind;
        if (cell.formula.reference !== null) formula['ref'] = cell.formula.reference;
        if (cell.formula.sharedIndex !== null) formula['si'] = cell.formula.sharedIndex;
        if (cell.formula.isDynamicArray) formula['dynamic'] = true;
        shown['formula'] = formula;
    }
    if (cell.styleIndex !== 0) shown['style'] = cell.styleIndex;
    if (cell.isRichText) shown['rich'] = true;
    return shown;
}

function columnAnswer(column: XlsxColumn): Json {
    return {
        first: column.first, last: column.last, width: column.width, hidden: column.hidden, style: column.styleIndex,
        bestFit: column.bestFit, customWidth: column.customWidth,
        // How the columns are grouped, only where they are, so that the answers of sheets that group none stay as they were.
        ...(column.outlineLevel > 0 ? { outlineLevel: column.outlineLevel } : {}), ...(column.collapsed ? { collapsed: true } : {}),
    };
}

function elementAnswer(element: XlsxElement): Json {
    const shown: { [key: string]: Json } = { name: element.name };
    if (element.attributes.size > 0) shown['attributes'] = Object.fromEntries(element.attributes);
    if (element.children.length > 0) shown['children'] = element.children.map(elementAnswer);
    if (element.text !== null) shown['text'] = element.text;
    if (element.childrenCut) shown['cut'] = true;
    return shown;
}

export function stylesAnswer(styles: XlsxStyles, theme: XlsxTheme): Json {
    const color = (c: XlsxColor): Json => {
        const shown: { [key: string]: Json } = { kind: c.kind };
        if (c.kind === 'rgb') shown['value'] = hex(c.value);
        else if (c.kind !== 'automatic') shown['value'] = c.value;
        if (c.tint !== 0) shown['tint'] = c.tint;
        const resolved = theme.resolve(c, styles.indexedColors);
        shown['resolved'] = resolved === undefined ? null : hex(resolved);
        return shown;
    };
    const edge = (e: XlsxBorderEdge): Json => (e.color === null ? { style: e.style } : { style: e.style, color: color(e.color) });
    return {
        numberFormats: Object.fromEntries([...styles.numberFormats].toSorted(([a], [b]) => a - b).map(([id, code]) => [String(id), code])),
        fonts: styles.fonts.map(font => {
            const shown: { [key: string]: Json } = {};
            if (font.name !== null) shown['name'] = font.name;
            if (font.size !== null) shown['size'] = font.size;
            if (font.bold) shown['bold'] = true;
            if (font.italic) shown['italic'] = true;
            if (font.underline !== 'none') shown['underline'] = font.underline;
            if (font.strike) shown['strike'] = true;
            if (font.color !== null) shown['color'] = color(font.color);
            return shown;
        }),
        fills: styles.fills.map(fill => {
            const shown: { [key: string]: Json } = { pattern: fill.pattern };
            if (fill.foreground !== null) shown['foreground'] = color(fill.foreground);
            if (fill.background !== null) shown['background'] = color(fill.background);
            if (fill.isGradient) shown['gradient'] = true;
            return shown;
        }),
        borders: styles.borders.map(border => {
            const shown: { [key: string]: Json } = {
                left: edge(border.left), right: edge(border.right), top: edge(border.top), bottom: edge(border.bottom), diagonal: edge(border.diagonal),
            };
            if (border.diagonalUp) shown['diagonalUp'] = true;
            if (border.diagonalDown) shown['diagonalDown'] = true;
            return shown;
        }),
        cellFormats: styles.cellFormats.map(format => {
            const shown: { [key: string]: Json } = { numberFormat: format.numberFormatId, font: format.fontId, fill: format.fillId, border: format.borderId };
            if (format.alignment !== null) {
                const a = format.alignment;
                const alignment: { [key: string]: Json } = {};
                if (a.horizontal !== 'general') alignment['horizontal'] = a.horizontal;
                if (a.vertical !== 'bottom') alignment['vertical'] = a.vertical;
                if (a.wrapText) alignment['wrapText'] = true;
                if (a.indent !== 0) alignment['indent'] = a.indent;
                if (a.textRotation !== 0) alignment['textRotation'] = a.textRotation;
                if (a.shrinkToFit) alignment['shrinkToFit'] = true;
                shown['alignment'] = alignment;
            }
            if (format.protection !== null) shown['protection'] = { locked: format.protection.locked, hidden: format.protection.hidden };
            return shown;
        }),
        indexedColors: styles.indexedColors === null ? null : styles.indexedColors.map(hex),
    };
}

const decoder = new TextDecoder();

/** Each part of the workbook, in the zip's order, as UTF-8 text with its line ends written as `\n`. */
export async function partsOf(file: Blob): Promise<Json> {
    return (await textsOf(file)).map(([name, content]) => [name, content.replace(/\r\n|[\r\n\f\u0085\u2028\u2029]/g, '\n')]);
}

/** Each part of the zip, in its order, as UTF-8 text as it stands, stored or deflated. */
export async function textsOf(file: Uint8Array | Blob): Promise<[string, string][]> {
    const source = byteSource(file);
    const parts: [string, string][] = [];
    for (const entry of await readCentralDirectory(source)) {
        const at = await dataOffset(source, entry);
        const body = source.stream(at, entry.compressedSize);
        const bytes = entry.method === 0 ? body : body.pipeThrough(new DecompressionStream('deflate-raw'));
        parts.push([entry.name, decoder.decode(await new Response(bytes).arrayBuffer())]);
    }
    return parts;
}

export function writeOptions(given: JsonObject): XlsxWriteOptions {
    known(given, 'styles', 'activeSheet', 'date1904', 'fullCalculationOnLoad', 'definedNames', 'maxUncompressedBytes');
    return {
        ...(given['styles'] === undefined ? {} : { styles: stylesInput(object(given['styles'])) }),
        ...(given['activeSheet'] === undefined ? {} : { activeSheet: number(given['activeSheet']) }),
        ...(given['date1904'] === undefined ? {} : { date1904: flag(given['date1904']) }),
        ...(given['fullCalculationOnLoad'] === undefined ? {} : { fullCalculationOnLoad: flag(given['fullCalculationOnLoad']) }),
        ...(given['definedNames'] === undefined ? {} : {
            definedNames: list(given['definedNames']).map(object).map(n => ({
                name: text(key(n, 'name')), text: text(key(n, 'text')),
                localSheet: optional<number | null>(n, 'localSheet', number, null), hidden: optional(n, 'hidden', flag, false),
            })),
        }),
        ...(given['maxUncompressedBytes'] === undefined ? {} : { maxUncompressedBytes: number(given['maxUncompressedBytes']) }),
    };
}

export function cellInput(value: Json): XlsxCellInput {
    const cell = object(value);
    known(cell, 'at', 'type', 'value', 'text', 'formula', 'style');
    const place = parseCell(string(key(cell, 'at')));
    if (place === undefined) throw new Error(`'${JSON.stringify(cell['at'])}' is not a cell.`);
    return {
        row: place.row,
        column: place.column,
        type: string(key(cell, 'type')) as XlsxCellType,
        value: optional<string | null>(cell, 'value', text, null),
        text: optional<string | null>(cell, 'text', text, null),
        formula: optional<XlsxFormulaInput | null>(cell, 'formula', formulaInput, null),
        styleIndex: optional(cell, 'style', number, 0),
    };
}

function formulaInput(value: Json): XlsxFormulaInput {
    const formula = object(value);
    return {
        text: text(key(formula, 'text')),
        kind: optional<XlsxFormulaKind>(formula, 'kind', v => string(v) as XlsxFormulaKind, 'normal'),
        reference: optional<string | null>(formula, 'ref', text, null),
        sharedIndex: optional<number | null>(formula, 'si', number, null),
        isDynamicArray: optional(formula, 'dynamic', flag, false),
    };
}

export function columnInput(value: Json): XlsxColumnInput {
    const column = object(value);
    return {
        first: number(key(column, 'first')),
        last: number(key(column, 'last')),
        width: optional<number | null>(column, 'width', w => (w === null ? null : number(w)), null),
        hidden: optional(column, 'hidden', flag, false),
        styleIndex: optional(column, 'style', number, 0),
        bestFit: optional(column, 'bestFit', flag, false),
        customWidth: optional(column, 'customWidth', flag, true),
        outlineLevel: optional(column, 'outlineLevel', number, 0),
        collapsed: optional(column, 'collapsed', flag, false),
    };
}

/** A sheet's outline to write: `{"rows": [[first, last, level, collapsed], …], "summaryAbove": true, "summaryLeft": true}`. */
export function outlineInput(value: Json): XlsxOutline {
    const outline = object(value);
    return {
        rows: optional<readonly XlsxOutlineRun[]>(outline, 'rows', rows => list(rows).map(run => {
            const [first, last, level, collapsed] = list(run);
            if (first === undefined || last === undefined || level === undefined || collapsed === undefined) throw new Error(`${JSON.stringify(run)} is not a run of grouped rows.`);
            return { first: number(first), last: number(last), level: number(level), collapsed: flag(collapsed) };
        }), []),
        summaryAbove: optional(outline, 'summaryAbove', flag, false),
        summaryLeft: optional(outline, 'summaryLeft', flag, false),
    };
}

export function tableInput(value: Json): XlsxTable {
    const table = object(value);
    return {
        name: text(key(table, 'name')),
        headerRow: number(key(table, 'headerRow')),
        firstColumn: number(key(table, 'firstColumn')),
        columns: list(key(table, 'columns')).map(text),
        dataRows: number(key(table, 'dataRows')),
        autoFilter: optional(table, 'autoFilter', flag, true),
    };
}

/** An AutoFilter as read, as a case expects it: the model's shape, each column's filter with its `kind`. */
function autoFilterAnswer(given: XlsxAutoFilterRead): Json {
    const filter = given.filter;
    return {
        reference: given.reference,
        filter: filter === null ? null : {
            headerRow: filter.headerRow, firstColumn: filter.firstColumn, lastRow: filter.lastRow, lastColumn: filter.lastColumn,
            columns: filter.columns.map((c): Json => c.kind === 'values'
                ? { kind: c.kind, column: c.column, values: [...c.values], blanks: c.blanks }
                : { kind: c.kind, column: c.column, conditions: c.conditions.map(f => ({ operator: f.operator, value: f.value })), and: c.and }),
        },
        notRead: [...given.notRead],
    };
}

/** A colour in the model's shape: its kind, its value and its tint. */
function colorAnswer(color: XlsxColor): Json {
    return {
        kind: color.kind,
        ...(color.kind === 'automatic' ? {} : { value: color.kind === 'rgb' ? hex(color.value) : color.value }),
        ...(color.tint === 0 ? {} : { tint: color.tint }),
    };
}

/** What a worksheet says about its cells as read, as a case expects it: the model's shape, each cell by its place. */
function commentsAnswer({ notes, threads, notRead }: XlsxCommentsRead): Json {
    return {
        notes: notes.map(({ row, column, ...note }) => ({ at: formatCell(row, column), ...note })),
        threads: threads.map(({ row, column, comments, ...thread }) => ({
            at: formatCell(row, column), ...thread,
            comments: comments.map(({ author, ...comment }) => ({ ...comment, ...(author === undefined ? {} : { author: { ...author } }) })),
        })),
        notRead: [...notRead],
    };
}

/** A Note as a case writes it, the shape `commentsAnswer` gives one. */
export function noteInput(value: Json): XlsxNote {
    const note = object(value);
    known(note, 'at', 'author', 'text', 'isOpen');
    return {
        ...commentPlace(note), author: text(key(note, 'author')), text: text(key(note, 'text')),
        ...(note['isOpen'] === undefined ? {} : { isOpen: flag(note['isOpen']) }),
    };
}

/** A thread as a case writes it, the shape `commentsAnswer` gives one. */
export function threadInput(value: Json): XlsxCommentThread {
    const thread = object(value);
    known(thread, 'at', 'comments', 'isResolved');
    return {
        ...commentPlace(thread), comments: list(key(thread, 'comments')).map(commentInput),
        ...(thread['isResolved'] === undefined ? {} : { isResolved: flag(thread['isResolved']) }),
    };
}

function commentInput(value: Json): XlsxComment {
    const { author, posted, text: said, id, ...rest } = object(value);
    known(rest);
    return {
        ...(author === undefined ? {} : { author: personInput(author) }),
        ...(posted === undefined ? {} : { posted: string(posted) }),
        text: text(must(said)),
        ...(id === undefined ? {} : { id: string(id) }),
    };
}

function personInput(value: Json): XlsxPerson {
    const { name, userId, providerId, ...rest } = object(value);
    known(rest);
    return {
        name: text(must(name)),
        ...(userId === undefined ? {} : { userId: text(userId) }),
        ...(providerId === undefined ? {} : { providerId: text(providerId) }),
    };
}

/** The cell a Note or a thread is on: its `at`, or a `[row, column]` no sheet has. */
function commentPlace(on: JsonObject): { row: number; column: number } {
    const at = key(on, 'at');
    if (!Array.isArray(at)) return defined(parseCell(string(at)), `the cell ${string(at)}`);
    const [row, column] = at.map(number);
    return { row: defined(row, 'a row'), column: defined(column, 'a column') };
}

/** A worksheet's data validations as read, as a case expects them: the model's shape, what one leaves out left out. */
function dataValidationsAnswer({ validations, notRead }: XlsxDataValidationsRead): Json {
    return {
        validations: validations.map(({ formulas, ...rest }) => ({ ...rest, ...(formulas === undefined ? {} : { formulas: [...formulas] }) })),
        notRead: [...notRead],
    };
}

/** A data validation as a case writes it, the model's shape as `dataValidationsAnswer` writes it. */
export function dataValidationInput(value: Json): XlsxDataValidation {
    const validation = object(value);
    known(validation, 'reference', 'type', 'operator', 'formulas', 'allowBlank', 'hidesDropDown', 'showsInputMessage', 'showsErrorMessage',
        'errorStyle', 'errorTitle', 'error', 'promptTitle', 'prompt', 'imeMode', 'isExtension');
    const { reference, type, formulas, errorTitle, error, promptTitle, prompt, ...rest } = validation;
    return {
        ...rest,
        reference: text(must(reference)), type: string(must(type)) as XlsxDataValidationType,
        ...(formulas === undefined ? {} : { formulas: list(formulas).map(text) }),
        ...(errorTitle === undefined ? {} : { errorTitle: text(errorTitle) }), ...(error === undefined ? {} : { error: text(error) }),
        ...(promptTitle === undefined ? {} : { promptTitle: text(promptTitle) }), ...(prompt === undefined ? {} : { prompt: text(prompt) }),
    };
}

/** A worksheet's conditional formats as read, as a case expects them: the model's shape, what a rule leaves out left out. */
function conditionalFormatsAnswer({ formats, notRead }: XlsxConditionalFormatsRead): Json {
    return { formats: formats.map(conditionalFormatAnswer), notRead: [...notRead] };
}

function conditionalFormatAnswer({ formulas, colorScale, dataBar, iconSet, format, ...rest }: XlsxConditionalFormat): Json {
    return {
        ...rest,
        ...(dataBar === undefined ? {} : { dataBar: dataBarAnswer(dataBar) }),
        ...(iconSet === undefined ? {} : { iconSet: iconSetAnswer(iconSet) }),
        ...(formulas === undefined ? {} : { formulas: [...formulas] }),
        ...(colorScale === undefined ? {} : { colorScale: colorScale.map(point => ({ ...point, color: colorAnswer(point.color) })) }),
        ...(format === undefined ? {} : { format: differentialAnswer(format) }),
    };
}

function iconSetAnswer({ values, icons, ...rest }: XlsxIconSet): Json {
    return {
        ...rest, values: values.map(value => ({ ...value })), ...(icons === undefined ? {} : { icons: icons.map(icon => (icon === null ? null : { ...icon })) }),
    };
}

const dataBarColors = ['color', 'borderColor', 'negativeColor', 'negativeBorderColor', 'axisColor'] as const;

function dataBarAnswer(bar: XlsxDataBar): Json {
    return {
        ...(bar as unknown as JsonObject), min: { ...bar.min }, max: { ...bar.max },
        ...Object.fromEntries(dataBarColors.flatMap(name => (bar[name] === undefined ? [] : [[name, colorAnswer(bar[name])]]))),
    };
}

function dataBarInput(bar: JsonObject): XlsxDataBar {
    known(bar, 'min', 'max', 'minLength', 'maxLength', 'showValue', 'gradient', 'axisPosition', 'direction', ...dataBarColors);
    return {
        ...bar, ...Object.fromEntries(dataBarColors.flatMap(name => (bar[name] === undefined ? [] : [[name, colorInput(bar[name])]]))),
    } as unknown as XlsxDataBar;
}

function differentialAnswer({ numberFormat, font, fill, border }: XlsxDifferentialFormat): Json {
    const edge = (e: XlsxBorderEdge): Json => (e.color === null ? { style: e.style } : { style: e.style, color: colorAnswer(e.color) });
    return {
        ...(numberFormat === undefined ? {} : { numberFormat }),
        ...(font === undefined ? {} : { font: fontAnswer(font) }),
        ...(fill === undefined ? {} : {
            fill: {
                pattern: fill.pattern,
                ...(fill.foreground === null ? {} : { foreground: colorAnswer(fill.foreground) }),
                ...(fill.background === null ? {} : { background: colorAnswer(fill.background) }),
                ...(fill.isGradient ? { gradient: true } : {}),
            },
        }),
        ...(border === undefined ? {} : {
            border: {
                left: edge(border.left), right: edge(border.right), top: edge(border.top), bottom: edge(border.bottom), diagonal: edge(border.diagonal),
                ...(border.diagonalUp ? { diagonalUp: true } : {}), ...(border.diagonalDown ? { diagonalDown: true } : {}),
            },
        }),
    };
}

function fontAnswer({ color, ...parts }: XlsxDifferentialFont): Json {
    return { ...parts, ...(color === undefined ? {} : { color: colorAnswer(color) }) };
}

function fontInput({ color, ...parts }: JsonObject): XlsxDifferentialFont {
    return { ...parts, ...(color === undefined ? {} : { color: colorInput(color) }) };
}

/** A conditional format as a case writes it, the model's shape as `conditionalFormatAnswer` writes it. */
export function conditionalFormatInput(value: Json): XlsxConditionalFormat {
    const rule = object(value);
    known(rule, 'reference', 'type', 'priority', 'stopIfTrue', 'operator', 'formulas', 'text', 'timePeriod', 'rank', 'percent', 'bottom',
        'aboveAverage', 'equalAverage', 'stdDev', 'colorScale', 'dataBar', 'iconSet', 'format', 'isExtension');
    const { reference, type, priority, formulas, text: sought, colorScale, dataBar, iconSet, format, ...rest } = rule;
    return {
        ...rest,
        ...(dataBar === undefined ? {} : { dataBar: dataBarInput(object(dataBar)) }),
        ...(iconSet === undefined ? {} : { iconSet: object(iconSet) as unknown as XlsxIconSet }),
        reference: text(must(reference)), type: string(must(type)) as XlsxConditionalFormatType, priority: number(must(priority)),
        ...(formulas === undefined ? {} : { formulas: list(formulas).map(text) }),
        ...(sought === undefined ? {} : { text: text(sought) }),
        ...(colorScale === undefined ? {} : {
            colorScale: list(colorScale).map(object).map((point): XlsxColorScalePoint => ({
                type: string(key(point, 'type')) as XlsxColorScalePointType,
                ...(point['value'] === undefined ? {} : { value: text(point['value']) }),
                color: colorInput(key(point, 'color')),
            })),
        }),
        ...(format === undefined ? {} : { format: differentialInput(object(format)) }),
    };
}

function must(value: Json | undefined): Json {
    if (value === undefined) throw new Error('The case names no reference, type or priority.');
    return value;
}

function differentialInput(format: JsonObject): XlsxDifferentialFormat {
    known(format, 'numberFormat', 'font', 'fill', 'border');
    const { numberFormat, font, fill, border } = format;
    return {
        ...(numberFormat === undefined ? {} : { numberFormat: text(numberFormat) }),
        ...(font === undefined ? {} : { font: fontInput(object(font)) }),
        ...(fill === undefined ? {} : { fill: fillInput(object(fill)) }),
        ...(border === undefined ? {} : { border: borderInput(object(border)) }),
    };
}
/** A Merged Cell as a case writes it: `[first row, first column, last row, last column]`, from zero. */
export function mergedCellInput(value: Json): XlsxMergedCell {
    const [firstRow, firstColumn, lastRow, lastColumn] = list(value).map(number);
    if (firstRow === undefined || firstColumn === undefined || lastRow === undefined || lastColumn === undefined) {
        throw new Error(`${JSON.stringify(value)} is not a Merged Cell's four corners.`);
    }
    return { firstRow, firstColumn, lastRow, lastColumn };
}

/** An AutoFilter as a case writes it, the model's shape: each column's filter with its `kind`. */
export function autoFilterInput(value: Json): XlsxAutoFilter {
    const filter = object(value);
    return {
        headerRow: number(key(filter, 'headerRow')),
        firstColumn: number(key(filter, 'firstColumn')),
        lastRow: number(key(filter, 'lastRow')),
        lastColumn: number(key(filter, 'lastColumn')),
        columns: list(key(filter, 'columns')).map((item): XlsxFilterColumn => {
            const column = object(item);
            const kind = text(key(column, 'kind'));
            if (kind === 'values') {
                return { kind, column: number(key(column, 'column')), values: list(key(column, 'values')).map(text), blanks: flag(key(column, 'blanks')) };
            }
            if (kind === 'custom') {
                return {
                    kind, column: number(key(column, 'column')), and: flag(key(column, 'and')),
                    conditions: list(key(column, 'conditions')).map(c => {
                        const condition = object(c);
                        return { operator: text(key(condition, 'operator')) as XlsxFilterOperator, value: text(key(condition, 'value')) };
                    }),
                };
            }
            throw new Error(`'${kind}' is no kind of AutoFilter column.`);
        }),
    };
}

/** Styles as a case writes them, a list it leaves out taken from `defaultStyles`. */
function stylesInput(styles: JsonObject): XlsxStyles {
    known(styles, 'numberFormats', 'fonts', 'fills', 'borders', 'cellFormats', 'indexedColors');
    return {
        numberFormats: optional(styles, 'numberFormats', v => new Map(Object.entries(object(v)).map(([id, code]) => [Number(id), text(code)])), defaultStyles.numberFormats),
        fonts: optional(styles, 'fonts', v => list(v).map(object).map(f => ({
            name: optional<string | null>(f, 'name', text, null),
            size: optional<number | null>(f, 'size', number, null),
            bold: optional(f, 'bold', flag, false),
            italic: optional(f, 'italic', flag, false),
            underline: optional<XlsxUnderline>(f, 'underline', u => string(u) as XlsxUnderline, 'none'),
            strike: optional(f, 'strike', flag, false),
            color: optional<XlsxColor | null>(f, 'color', colorInput, null),
        })), defaultStyles.fonts),
        fills: optional(styles, 'fills', v => list(v).map(object).map(fillInput), defaultStyles.fills),
        borders: optional(styles, 'borders', v => list(v).map(object).map(borderInput), defaultStyles.borders),
        cellFormats: optional(styles, 'cellFormats', v => list(v).map(object).map(x => ({
            numberFormatId: optional(x, 'numberFormat', number, 0),
            fontId: optional(x, 'font', number, 0),
            fillId: optional(x, 'fill', number, 0),
            borderId: optional(x, 'border', number, 0),
            alignment: optional<XlsxAlignment | null>(x, 'alignment', a => alignmentInput(object(a)), null),
            protection: optional<XlsxProtection | null>(x, 'protection', p => ({
                locked: optional(object(p), 'locked', flag, true), hidden: optional(object(p), 'hidden', flag, false),
            }), null),
        })), defaultStyles.cellFormats),
        indexedColors: optional<readonly number[] | null>(styles, 'indexedColors', v => (v === null ? null : list(v).map(parseHex)), defaultStyles.indexedColors),
    };
}

function fillInput(f: JsonObject): XlsxFill {
    return {
        pattern: key(f, 'pattern') === null ? null : string(key(f, 'pattern')),
        foreground: optional<XlsxColor | null>(f, 'foreground', colorInput, null),
        background: optional<XlsxColor | null>(f, 'background', colorInput, null),
        isGradient: optional(f, 'gradient', flag, false),
    };
}

function borderInput(b: JsonObject): XlsxBorder {
    return {
        left: edgeInput(key(b, 'left')), right: edgeInput(key(b, 'right')), top: edgeInput(key(b, 'top')),
        bottom: edgeInput(key(b, 'bottom')), diagonal: edgeInput(key(b, 'diagonal')),
        diagonalUp: optional(b, 'diagonalUp', flag, false), diagonalDown: optional(b, 'diagonalDown', flag, false),
    };
}

function alignmentInput(a: JsonObject): XlsxAlignment {
    return {
        horizontal: optional<XlsxHorizontalAlignment>(a, 'horizontal', h => string(h) as XlsxHorizontalAlignment, 'general'),
        vertical: optional<XlsxVerticalAlignment>(a, 'vertical', v => string(v) as XlsxVerticalAlignment, 'bottom'),
        wrapText: optional(a, 'wrapText', flag, false),
        indent: optional(a, 'indent', number, 0),
        textRotation: optional(a, 'textRotation', number, 0),
        shrinkToFit: optional(a, 'shrinkToFit', flag, false),
    };
}

function edgeInput(value: Json): XlsxBorderEdge {
    const edge = object(value);
    return { style: string(key(edge, 'style')) as XlsxBorderStyle, color: optional<XlsxColor | null>(edge, 'color', colorInput, null) };
}

export function colorInput(value: Json): XlsxColor {
    const color = object(value);
    const tint = optional(color, 'tint', number, 0);
    const kind = string(key(color, 'kind'));
    switch (kind) {
        case 'automatic': return automaticColor;
        case 'rgb': return rgbColor(parseHex(key(color, 'value')), tint);
        case 'theme': return themeColor(number(key(color, 'value')), tint);
        case 'indexed': return indexedColor(number(key(color, 'value')), tint);
        default: throw new Error(`'${kind}' is not a colour's kind.`);
    }
}
