// What crosses between .NET and the Sheet in the browser, for Blazor's adapter (ADR-0370 section 1): a Sheet Edit, a
// Cell Format change and a Linked Table's rows read from the JSON ExSheet.Engine's SheetWire writes, and a Cell Format
// and a refused snapshot written as it reads them. The vocabulary is the one the shared cases of both engines write
// edits, changes and Values in (tests/cases/sheet), so an edit means the same on both sides; the shared cases read
// their edits through this reader.
import { CellAddress } from './cell-address';
import {
    borderLineStyles, BorderLine, horizontalAlignments, CellBorders, CellColour, CellFill, CellFont, TextPlacement, type BorderLineStyle, type CellFormat, type VerticalAlignment,
} from './cell-format';
import { BorderChange, CellFormatChange, CellState } from './cell-format-change';
import { CellRange } from './cell-range';
import type { ConditionalFormat } from './conditional-format';
import { readConditionalFormat, readConditionalFormats } from './conditional-format-json';
import { Annotations } from './annotation';
import { readAnnotatedCell, readAnnotations } from './annotation-json';
import { readDataValidation, readDataValidations } from './data-validation-json';
import { Entry } from './entry';
import { FormatError } from './format-error';
import { JsonSyntaxError, parseJson, type JsonElement } from './json-element';
import { NumberFormat } from './number-format';
import { SheetBlock, type EntryOfCell, type FillDirection, type TypedCell } from './sheet';
import type { RepeatedKeyError, SheetChange } from './sheet-change';
import { SheetDocumentError } from './sheet-document-parts';
import { SheetEdit } from './sheet-edit';
import { unreadEntered, UnreadFormula, unreadReasons } from './unread-formula';
import { parseWrittenError, Value } from './value';
import type { Workbook } from './workbook';

type JsonObject = JsonElement & { kind: 'object' };

const verticalAlignments: readonly VerticalAlignment[] = ['top', 'center', 'bottom'];
const directions: readonly FillDirection[] = ['down', 'right', 'up', 'left'];
const changeParts = new Set(['numberFormat', 'alignment', 'fontColour', 'bold', 'italic', 'underline', 'strikethrough', 'fontName', 'fontSize', 'fontSizeBy', 'fill', 'borders', 'locked', 'verticalAlignment', 'wrap', 'indent', 'indentBy']);
const edges = new Set(['top', 'bottom', 'left', 'right', 'insideHorizontal', 'insideVertical']);

/**
 * A Sheet Edit read from its JSON: an object of one key, the factory, and its arguments as the factory takes them
 * (ADR-0370 section 1). The factory checks them as it checks any caller's; what is not an edit so written is refused
 * with a `FormatError`.
 */
export function readSheetEdit(json: string): SheetEdit {
    return editOf(parse(json));
}

/** A Cell Format change read from its JSON: each part it sets, by its name. */
export function readCellFormatChange(json: string): CellFormatChange {
    return changeOf(parse(json));
}

/** A Linked Table's snapshot read from its JSON: rows of Values, a blank as `null`. */
export function readLinkedRows(json: string): (Value | undefined)[][] {
    return items(parse(json), 'the rows').map(row => items(row, 'a row').map(valueOf));
}

/**
 * A Linked Table's snapshot as JSON, rows of Values, a blank as `null` and a refusal as one, as `readLinkedRows` and
 * .NET's `SheetWire.ReadRows` read it.
 */
export function writeLinkedRows(rows: Iterable<readonly (Value | undefined)[]>): string {
    return JSON.stringify([...rows].map(row => row.map(value => value === undefined ? null : rowValueJson(value))));
}

/**
 * What each Formula that calls a Custom Function shows (ADR-0843), as JSON: its Sheet, its cell and its Values, rows of them,
 * more than one where it spills. The application's code runs in this engine alone, so a copy of the Workbook in the
 * other is told its answers (.NET's `Workbook.TakeCustomFunctionResults`). A cell in a cycle is left out: the copy finds it.
 */
export function writeCustomFunctionResults(workbook: Workbook): string {
    return JSON.stringify(workbook.sheets.flatMap(sheet => sheet.customResults()
        .map(({ cell, rows }) => ({ sheet: sheet.name, cell: cell.toString(), rows: rows.map(row => row.map(rowValueJson)) }))));
}

/** A Cell Format as JSON: its Number Format's code, its alignment, its whole Font, its Fill, its four Borders, whether it is Locked and its Text Placement. */
export function writeCellFormat(format: CellFormat): string {
    return JSON.stringify({
        numberFormat: format.numberFormat.isUnread ? { unread: format.numberFormat.code } : format.numberFormat.code,
        alignment: format.alignment,
        font: fontJson(format.font),
        fill: fillText(format.fill),
        borders: bordersJson(format.borders),
        locked: format.locked,
        placement: { verticalAlignment: format.placement.verticalAlignment, wrap: format.placement.wrap, indent: format.placement.indent },
    });
}

/**
 * A refused snapshot as JSON (ADR-0049): the table, its key's columns, the key as its first and its second row hold
 * it, the two rows, and what the table's going back to waiting changed, so that .NET raises the refusal as the C#
 * Sheet raises it.
 */
export function writeRepeatedKey(error: RepeatedKeyError): string {
    return JSON.stringify({
        table: error.table,
        keyColumns: error.keyColumns,
        keys: error.keys.map(valueJson),
        firstRow: error.firstRow,
        repeats: error.repeats.map(valueJson),
        secondRow: error.secondRow,
        change: changeJson(error.change),
    });
}

function parse(json: string): JsonElement {
    // A text that is not JSON is refused as the reader refuses a text that is not an edit.
    try {
        return parseJson(json);
    } catch (error) {
        if (error instanceof JsonSyntaxError) throw new FormatError(`Not JSON: ${error.message}`);
        throw error;
    }
}

function editOf(element: JsonElement): SheetEdit {
    const edit = object(element, 'an edit');
    const only = edit.properties.length === 1 ? edit.properties[0] : undefined;
    if (only === undefined) throw new FormatError(`An edit names one operation: ${edit.raw}.`);
    const [name, argument] = only;
    switch (name) {
        case 'enter':
            return SheetEdit.enterMany(typedOf(argument));
        case 'setEntries':
            return SheetEdit.setEntries(entriesOf(argument));
        case 'setNumberFormat': {
            const args = object(argument, name);
            const code = member(args, 'format');
            const format = code.kind === 'null' ? undefined : numberFormatOf(code, 'format');
            const at = member(args, 'at');
            return at.kind === 'array'
                ? SheetEdit.setNumberFormatOf(at.items.map(addressOf), format)
                : SheetEdit.setNumberFormat(rangeOf(at), format);
        }
        case 'setAlignment': {
            const args = object(argument, name);
            const alignment = oneOf(horizontalAlignments, text(member(args, 'alignment'), 'alignment'), 'an alignment');
            const at = member(args, 'at');
            return at.kind === 'array'
                ? SheetEdit.setAlignmentOf(at.items.map(addressOf), alignment)
                : SheetEdit.setAlignment(rangeOf(at), alignment);
        }
        case 'setCellFormat': {
            const args = object(argument, name);
            return SheetEdit.setCellFormat(items(member(args, 'ranges'), 'ranges').map(rangeOf), changeOf(member(args, 'change')));
        }
        case 'insertRows':
            return SheetEdit.insertRows(...placeAndCount(argument));
        case 'deleteRows':
            return SheetEdit.deleteRows(...placeAndCount(argument));
        case 'insertColumns':
            return SheetEdit.insertColumns(...placeAndCount(argument));
        case 'deleteColumns':
            return SheetEdit.deleteColumns(...placeAndCount(argument));
        case 'setColumnWidth': {
            const args = object(argument, name);
            const width = member(args, 'width');
            return SheetEdit.setColumnWidth(rangeOf(member(args, 'columns')), width.kind === 'null' ? undefined : number(width, 'width'));
        }
        case 'setAutomaticColumnWidth': {
            const args = object(argument, name);
            return SheetEdit.setAutomaticColumnWidth(rangeOf(member(args, 'columns')), number(member(args, 'width'), 'width'));
        }
        case 'setRowHeight': {
            const args = object(argument, name);
            const height = member(args, 'height');
            return SheetEdit.setRowHeights(items(member(args, 'rows'), 'rows').map(rangeOf), height.kind === 'null' ? undefined : number(height, 'height'));
        }
        case 'mergeCells': {
            // {"mergeCells": {"ranges": ["A1:C1"], "across": false, "center": true, "discardOthers": false}} (ADR-0877)
            const args = object(argument, name);
            const chosen = (key: string): boolean => {
                const given = optional(args, key);
                return given !== undefined && flag(given, key);
            };
            return SheetEdit.mergeCells(items(member(args, 'ranges'), 'ranges').map(rangeOf),
                { across: chosen('across'), center: chosen('center'), discardOthers: chosen('discardOthers') });
        }
        case 'unmergeCells':
            return SheetEdit.unmergeCells(items(argument, 'unmergeCells').map(rangeOf));
        case 'fill':
        case 'fillCopy': {
            const args = object(argument, name);
            const source = rangeOf(member(args, 'source'));
            const target = rangeOf(member(args, 'target'));
            const direction = oneOf(directions, text(member(args, 'direction'), 'direction'), 'a fill direction');
            return name === 'fill' ? SheetEdit.fill(source, target, direction) : SheetEdit.fillCopy(source, target, direction);
        }
        case 'sort': {
            // {"sort": {"range": "A1:C9", "levels": [{"column": "B", "descending": false}], "header": true, "caseSensitive": false}} (ADR-0732)
            const args = object(argument, name);
            const levels = items(member(args, 'levels'), 'levels').map(level => {
                const parts = object(level, 'a sort level');
                const letters = text(member(parts, 'column'), 'a column');
                const column = CellAddress.tryParseColumn(letters);
                if (column === undefined) throw new FormatError(`'${letters}' is no column.`);
                return { column, descending: flag(member(parts, 'descending'), 'descending') };
            });
            const header = optional(args, 'header');
            const caseSensitive = optional(args, 'caseSensitive');
            return SheetEdit.sort(rangeOf(member(args, 'range')), levels, {
                header: header !== undefined && flag(header, 'header'),
                caseSensitive: caseSensitive !== undefined && flag(caseSensitive, 'caseSensitive'),
            });
        }
        case 'paste': {
            const args = object(argument, name);
            const block = blockOf(member(args, 'block'));
            const at = member(args, 'at');
            if (at.kind === 'array') return SheetEdit.paste(block, at.items.map(rangeOf));
            const target = text(at, 'at');
            return SheetEdit.paste(block, target.includes(':') ? CellRange.parse(target) : CellAddress.parse(target));
        }
        case 'pasteText': {
            const args = object(argument, name);
            return SheetEdit.pasteText(items(member(args, 'fields'), 'fields').map(row => items(row, 'a row').map(f => text(f, 'a field'))),
                addressOf(member(args, 'at')));
        }
        case 'pasteFields': {
            const args = object(argument, name);
            const entries = optional(args, 'entries');
            return SheetEdit.pasteFields(typedOf(member(args, 'typed')), entries === undefined ? undefined : entriesOf(entries));
        }
        case 'clear':
            return SheetEdit.clear(items(argument, 'clear').map(rangeOf));
        case 'enterInto': {
            const args = object(argument, name);
            return SheetEdit.enterInto(items(member(args, 'targets'), 'targets').map(rangeOf), addressOf(member(args, 'at')), text(member(args, 'typed'), 'typed'));
        }
        case 'setConditionalFormats':
            return SheetEdit.setConditionalFormats(rulesOf(argument));
        case 'addConditionalFormat':
            return SheetEdit.addConditionalFormat(asRules(() => readConditionalFormat(argument)));
        case 'clearConditionalFormats':
            // null clears the whole Sheet's.
            return SheetEdit.clearConditionalFormats(argument.kind === 'null' ? undefined : items(argument, name).map(rangeOf));
        case 'setDataValidations':
            return SheetEdit.setDataValidations(asRules(() => readDataValidations(argument)));
        case 'setDataValidation':
            return SheetEdit.setDataValidation(asRules(() => readDataValidation(argument)));
        case 'clearDataValidations':
            // null clears the whole Sheet's.
            return SheetEdit.clearDataValidations(argument.kind === 'null' ? undefined : items(argument, name).map(rangeOf));
        case 'annotate': {
            const { address, annotation } = asRules(() => readAnnotatedCell(argument));
            return SheetEdit.annotate(address, annotation);
        }
        case 'setAnnotations':
            return SheetEdit.setAnnotations(asRules(() => readAnnotations(argument)));
        case 'clearAnnotations':
            // null clears the whole Sheet's.
            return SheetEdit.clearAnnotations(argument.kind === 'null' ? undefined : items(argument, name).map(rangeOf));
        case 'rename':
            return SheetEdit.rename(text(argument, 'rename'));
        case 'insertSheet': {
            const args = object(argument, name);
            const sheetName = optional(args, 'name');
            const before = optional(args, 'before');
            return SheetEdit.insertSheet(sheetName === undefined || sheetName.kind === 'null' ? undefined : text(sheetName, 'name'),
                before === undefined ? false : flag(before, 'before'));
        }
        case 'defineName': {
            const args = object(argument, name);
            const ofSheet = optional(args, 'ofSheet');
            return SheetEdit.defineName(text(member(args, 'name'), 'name'), text(member(args, 'refersTo'), 'refersTo'), ofSheet !== undefined && flag(ofSheet, 'ofSheet'));
        }
        case 'deleteName': {
            const args = object(argument, name);
            const ofSheet = optional(args, 'ofSheet');
            return SheetEdit.deleteName(text(member(args, 'name'), 'name'), ofSheet !== undefined && flag(ofSheet, 'ofSheet'));
        }
        case 'defineTable': {
            const args = object(argument, name);
            const headers = optional(args, 'hasHeaders');
            const totals = optional(args, 'hasTotals');
            return SheetEdit.defineTable(text(member(args, 'name'), 'name'), rangeOf(member(args, 'range')), {
                ...(headers === undefined ? {} : { hasHeaders: flag(headers, 'hasHeaders') }), ...(totals === undefined ? {} : { hasTotals: flag(totals, 'hasTotals') }),
            });
        }
        case 'renameTable': {
            const args = object(argument, name);
            return SheetEdit.renameTable(text(member(args, 'name'), 'name'), text(member(args, 'newName'), 'newName'));
        }
        case 'deleteTable':
            return SheetEdit.deleteTable(text(argument, name));
        case 'deleteSheet':
            return SheetEdit.deleteSheet();
        case 'moveSheet':
            return SheetEdit.moveSheet(whole(argument, 'moveSheet'));
        case 'copySheet':
            return SheetEdit.copySheet(argument.kind === 'number' ? whole(argument, 'copySheet') : undefined);
        default:
            throw new FormatError(`'${name}' is no Sheet Edit.`);
    }
}

function changeOf(element: JsonElement): CellFormatChange {
    const parts = object(element, 'a Cell Format change');
    for (const [key] of parts.properties) {
        if (!changeParts.has(key)) throw new FormatError(`'${key}' is no part of a Cell Format change.`);
    }
    const part = (key: string): JsonElement | undefined => optional(parts, key);
    const numberFormat = part('numberFormat');
    const alignment = part('alignment');
    const fontColour = part('fontColour');
    const fontName = part('fontName');
    const fontSize = part('fontSize');
    const fontSizeBy = part('fontSizeBy');
    const fill = part('fill');
    const borders = part('borders');
    const vertical = part('verticalAlignment');
    const indent = part('indent');
    const indentBy = part('indentBy');
    const emphasis = (key: string): boolean | undefined => {
        const given = part(key);
        return given === undefined ? undefined : flag(given, key);
    };
    return new CellFormatChange({
        numberFormat: numberFormat === undefined ? undefined : numberFormatOf(numberFormat, 'numberFormat'),
        alignment: alignment === undefined ? undefined : oneOf(horizontalAlignments, text(alignment, 'alignment'), 'an alignment'),
        fontColour: fontColour === undefined ? undefined : colourOf(fontColour),
        bold: emphasis('bold'),
        italic: emphasis('italic'),
        underline: emphasis('underline'),
        strikethrough: emphasis('strikethrough'),
        fontName: fontName === undefined ? undefined : text(fontName, 'fontName'),
        fontSize: fontSize === undefined ? undefined : number(fontSize, 'fontSize'),
        fontSizeBy: fontSizeBy === undefined ? undefined : whole(fontSizeBy, 'fontSizeBy'),
        fill: fill === undefined ? undefined : fillOf(fill),
        borders: borders === undefined ? undefined : borderChangeOf(borders),
        locked: emphasis('locked'),
        verticalAlignment: vertical === undefined ? undefined : oneOf(verticalAlignments, text(vertical, 'verticalAlignment'), 'a vertical alignment'),
        wrap: emphasis('wrap'),
        indent: indent === undefined ? undefined : whole(indent, 'indent'),
        indentBy: indentBy === undefined ? undefined : whole(indentBy, 'indentBy'),
    });
}

function borderChangeOf(element: JsonElement): BorderChange {
    if (element.kind === 'string' && element.value === 'none') return BorderChange.none;
    const given = object(element, 'a Border change');
    const outline = optional(given, 'outline');
    if (given.properties.length === 1 && outline !== undefined) return BorderChange.outline(lineOf(outline));
    const inside = optional(given, 'inside');
    if (given.properties.length === 1 && inside !== undefined) return BorderChange.inside(lineOf(inside));
    for (const [key] of given.properties) {
        if (!edges.has(key)) throw new FormatError(`'${key}' is no edge of a Border change.`);
    }
    const edge = (key: string): BorderLine | undefined => {
        const line = optional(given, key);
        return line === undefined ? undefined : lineOf(line);
    };
    return new BorderChange({
        top: edge('top'), bottom: edge('bottom'), left: edge('left'), right: edge('right'),
        insideHorizontal: edge('insideHorizontal'), insideVertical: edge('insideVertical'),
    });
}

// A block copied inside ExSheet: the range it came from, each cell as copied, rows of columns, each part of its Cell
// Format written only where the cell records it (ADR-0048, ADR-0071), and the Conditional Formats, Data Validations and
// Annotations of its cells (ADR-0770, ADR-0773, ADR-0776).
function blockOf(element: JsonElement): SheetBlock {
    const block = object(element, 'a block');
    const source = rangeOf(member(block, 'source'));
    const rows = items(member(block, 'cells'), 'the cells');
    if (rows.length !== source.rowCount) throw new FormatError(`A block copied from ${source.toString()} holds ${String(source.rowCount)} row(s), not ${String(rows.length)}.`);
    const cells = rows.flatMap(row => {
        const columns = items(row, 'a row of the block');
        if (columns.length !== source.columnCount) throw new FormatError(`A row of a block copied from ${source.toString()} holds ${String(source.columnCount)} cell(s), not ${String(columns.length)}.`);
        return columns.map(stateOf);
    });
    const formats = optional(block, 'conditionalFormats');
    const validations = optional(block, 'dataValidations');
    const annotations = optional(block, 'annotations');
    const merged = optional(block, 'mergedCells');
    return new SheetBlock(source, cells, {
        formats: formats === undefined ? [] : rulesOf(formats),
        validations: validations === undefined ? [] : asRules(() => readDataValidations(validations)),
        annotations: annotations === undefined ? Annotations.none : Annotations.of(asRules(() => readAnnotations(annotations))),
    }, merged === undefined ? [] : items(merged, 'mergedCells').map(rangeOf));
}

function rulesOf(element: JsonElement): ConditionalFormat[] {
    return asRules(() => readConditionalFormats(element));
}

// The form is the document's, and what is not a rule so written is refused as this reader refuses anything else.
function asRules<T>(read: () => T): T {
    try {
        return read();
    } catch (error) {
        if (error instanceof SheetDocumentError) throw new FormatError(error.message);
        throw error;
    }
}

function stateOf(element: JsonElement): CellState {
    const cell = object(element, 'a cell of a block');
    for (const [key] of cell.properties) {
        if (!['entry', 'numberFormat', 'alignment', 'font', 'fill', 'borders', 'locked', 'placement'].includes(key)) throw new FormatError(`'${key}' is no part of a copied cell.`);
    }
    const entry = optional(cell, 'entry');
    const numberFormat = optional(cell, 'numberFormat');
    const alignment = optional(cell, 'alignment');
    const font = optional(cell, 'font');
    const fill = optional(cell, 'fill');
    const borders = optional(cell, 'borders');
    const locked = optional(cell, 'locked');
    const placement = optional(cell, 'placement');
    return new CellState(
        entry === undefined ? undefined : entryOf(entry),
        undefined,
        numberFormat === undefined ? undefined : numberFormatOf(numberFormat, 'numberFormat'),
        alignment === undefined ? undefined : oneOf(horizontalAlignments, text(alignment, 'alignment'), 'an alignment'),
        font === undefined ? undefined : fontOf(font),
        fill === undefined ? undefined : fillOf(fill),
        borders === undefined ? undefined : bordersOf(borders),
        locked === undefined ? undefined : flag(locked, 'locked'),
        placement === undefined ? undefined : placementOf(placement));
}

function placementOf(element: JsonElement): TextPlacement {
    const placement = object(element, 'a Text Placement');
    return new TextPlacement({
        verticalAlignment: oneOf(verticalAlignments, text(member(placement, 'verticalAlignment'), 'verticalAlignment'), 'a vertical alignment'),
        wrap: flag(member(placement, 'wrap'), 'wrap'),
        indent: whole(member(placement, 'indent'), 'indent'),
    });
}

/** A Number Format: its code, or `{"unread": code}` for one the engine does not read (ADR-0835). */
function numberFormatOf(element: JsonElement, name: string): NumberFormat {
    return element.kind === 'object' ? NumberFormat.unread(text(member(element, 'unread'), 'unread')) : NumberFormat.parse(text(element, name));
}

function fontOf(element: JsonElement): CellFont {
    const font = object(element, 'a Font');
    const name = optional(font, 'name');
    const size = optional(font, 'size');
    return new CellFont({
        colour: colourOf(member(font, 'colour')),
        bold: flag(member(font, 'bold'), 'bold'),
        italic: flag(member(font, 'italic'), 'italic'),
        underline: flag(member(font, 'underline'), 'underline'),
        strikethrough: flag(member(font, 'strikethrough'), 'strikethrough'),
        name: name === undefined ? undefined : text(name, 'name'),
        size: size === undefined ? undefined : number(size, 'size'),
    });
}

function bordersOf(element: JsonElement): CellBorders {
    const sides = object(element, 'the Borders');
    return new CellBorders({
        top: lineOf(member(sides, 'top')),
        bottom: lineOf(member(sides, 'bottom')),
        left: lineOf(member(sides, 'left')),
        right: lineOf(member(sides, 'right')),
    });
}

function lineOf(element: JsonElement): BorderLine {
    if (element.kind === 'string' && element.value === 'none') return BorderLine.none;
    const line = object(element, 'a line');
    const style: BorderLineStyle = oneOf(borderLineStyles, text(member(line, 'style'), 'style'), 'a line style');
    const colour = optional(line, 'colour');
    return new BorderLine(style, colour === undefined ? CellColour.automatic : colourOf(colour));
}

function colourOf(element: JsonElement): CellColour {
    const written = text(element, 'a colour');
    if (written === 'Automatic') return CellColour.automatic;
    const colour = CellColour.fromHex(written);
    if (colour === undefined) throw new FormatError(`'${written}' is no colour: Automatic, or #RRGGBB.`);
    return colour;
}

function fillOf(element: JsonElement): CellFill {
    return element.kind === 'string' && element.value === 'none' ? CellFill.none : CellFill.solid(colourOf(element));
}

function typedOf(element: JsonElement): TypedCell[] {
    // Each cell in its place in the list, as .NET wrote it: a cell named twice is typed twice, in order.
    return object(element, 'typed cells').properties.map(([at, typed]) => [CellAddress.parse(at), text(typed, at)] as const);
}

function entriesOf(element: JsonElement): EntryOfCell[] {
    return object(element, 'Entries').properties.map(([at, entry]) => [CellAddress.parse(at), entry.kind === 'null' ? undefined : entryOf(entry)] as const);
}

function entryOf(element: JsonElement): Entry {
    const entry = object(element, 'an Entry');
    const formula = optional(entry, 'formula');
    if (formula !== undefined && entry.properties.length === 1) return Entry.fromFormula(text(formula, 'formula'));
    const unread = optional(entry, 'unread');
    if (formula !== undefined && unread !== undefined && entry.properties.length === 2) return unreadOf(text(formula, 'formula'), unread);
    const constant = optional(entry, 'constant');
    if (constant !== undefined && entry.properties.length === 1) {
        const value = valueOf(constant);
        if (value === undefined) throw new FormatError('A constant is not blank.');
        return Entry.fromValue(value);
    }
    throw new FormatError(`${entry.raw} is no Entry: {"formula": text} or {"constant": value}.`);
}

/** An Unread Cell's Entry: why, how the file enters it, and the Values it saved, `null` where it saved none (ADR-0835). */
function unreadOf(formula: string, element: JsonElement): Entry {
    const unread = object(element, 'an Unread Cell');
    return Entry.fromUnread(formula, new UnreadFormula(
        oneOf(unreadReasons, text(member(unread, 'reason'), 'reason'), 'a reason'),
        items(member(unread, 'values'), 'the values').map(row => items(row, 'a row of values').map(valueOf)),
        oneOf(unreadEntered, text(member(unread, 'entered'), 'entered'), 'a way to enter a Formula')));
}

function valueOf(element: JsonElement): Value | undefined {
    switch (element.kind) {
        case 'null':
            return undefined;
        case 'string':
            return Value.fromText(element.value);
        case 'true':
            return Value.fromBoolean(true);
        case 'false':
            return Value.fromBoolean(false);
        case 'number':
            return Value.fromNumber(number(element, 'a number'));
        case 'object': {
            const written = optional(element, 'error');
            const refused = optional(element, 'refused');
            const code = written === undefined ? undefined : text(written, 'an Error Value');
            if (code !== undefined && refused !== undefined && element.properties.length === 2 && refused.kind === 'true') {
                // A refusal, as a Consumer holds one read from a refused cell: the engine refuses it where it is no data.
                if (code === '#VALUE!') return Value.refusal;
                if (code === '#NAME?') return Value.refusedName;
            }
            const error = code === '#CIRC!' || code === '#GETTING_DATA' ? code : code === undefined ? undefined : parseWrittenError(code);
            if (error !== undefined && element.properties.length === 1) return Value.fromError(error);
            throw new FormatError(`${element.raw} is no Value.`);
        }
        case 'array':
            throw new FormatError(`${element.raw} is no Value.`);
        default:
            throw new FormatError('Internal: no kind of JSON.');
    }
}

// A Value of a snapshot: a refusal a Consumer read from a refused cell crosses as one.
function rowValueJson(value: Value): unknown {
    return value.isRefused ? { error: value.error, refused: true } : valueJson(value);
}

function valueJson(value: Value): unknown {
    switch (value.kind) {
        case 'number':
            return value.number;
        case 'text':
            return value.text;
        case 'boolean':
            return value.boolean;
        case 'error':
            return { error: value.error };
        default:
            throw new Error('Internal: no kind of Value.');
    }
}

function changeJson(change: SheetChange): unknown {
    return {
        valueChanges: change.valueChanges.map(a => a.toString()),
        recalculated: change.recalculated.map(a => a.toString()),
        rows: change.rows,
        columns: change.columns,
        reformatsUnnamedRows: change.reformatsUnnamedRows,
        resizesRows: change.resizesRows,
        mergesCells: change.mergesCells,
    };
}

/** A Font whole, its name and its size each only where it names one (ADR-0875). */
function fontJson(font: CellFont): unknown {
    return { colour: font.colour.toString(), bold: font.bold, italic: font.italic, underline: font.underline, strikethrough: font.strikethrough,
        ...(font.name === undefined ? {} : { name: font.name }), ...(font.size === undefined ? {} : { size: font.size }) };
}

function fillText(fill: CellFill): string {
    return fill.colour === undefined ? 'none' : fill.colour.toString();
}

function lineJson(line: BorderLine): unknown {
    return line.isNone ? 'none' : { style: line.style, colour: line.colour.toString() };
}

function bordersJson(borders: CellBorders): unknown {
    return { top: lineJson(borders.top), bottom: lineJson(borders.bottom), left: lineJson(borders.left), right: lineJson(borders.right) };
}

function placeAndCount(element: JsonElement): [number, number] {
    const pair = items(element, 'a place and count');
    const [place, count] = pair;
    if (place === undefined || pair.length > 2) throw new FormatError(`${raw(element)} is no place and count.`);
    return [whole(place, 'a place'), count === undefined ? 1 : whole(count, 'a count')];
}

function raw(element: JsonElement): string {
    return element.kind === 'object' || element.kind === 'array' ? element.raw : JSON.stringify(element);
}

function oneOf<T extends string>(names: readonly T[], written: string, what: string): T {
    const found = names.find(name => name === written);
    if (found === undefined) throw new RangeError(`'${written}' is not ${what}.`);
    return found;
}

function addressOf(element: JsonElement): CellAddress {
    return CellAddress.parse(text(element, 'a cell'));
}

function rangeOf(element: JsonElement): CellRange {
    return CellRange.parse(text(element, 'a range'));
}

function object(element: JsonElement, what: string): JsonObject {
    if (element.kind !== 'object') throw new FormatError(`${what} is not an object.`);
    return element;
}

// A named argument, refused when it is written twice: one of the two would be ignored.
function optional(element: JsonObject, name: string): JsonElement | undefined {
    const found = element.properties.filter(([key]) => key === name);
    if (found.length > 1) throw new FormatError(`'${name}' is written twice in ${element.raw}.`);
    return found[0]?.[1];
}

function member(element: JsonObject, name: string): JsonElement {
    const found = optional(element, name);
    if (found === undefined) throw new FormatError(`'${name}' is missing from ${element.raw}.`);
    return found;
}

function items(element: JsonElement, what: string): readonly JsonElement[] {
    if (element.kind !== 'array') throw new FormatError(`${what} is not a list.`);
    return element.items;
}

function text(element: JsonElement, what: string): string {
    if (element.kind !== 'string') throw new FormatError(`${what} is not text.`);
    return element.value;
}

function flag(element: JsonElement, what: string): boolean {
    if (element.kind === 'true') return true;
    if (element.kind === 'false') return false;
    throw new FormatError(`${what} is not true or false.`);
}

function number(element: JsonElement, what: string): number {
    if (element.kind !== 'number') throw new FormatError(`${what} is not a number.`);
    const read = Number(element.raw);
    // A number JSON writes is finite; one written past a double's range is no Value .NET sent.
    if (!Number.isFinite(read)) throw new FormatError(`${element.raw} is no number a double holds.`);
    return read;
}

function whole(element: JsonElement, what: string): number {
    const read = number(element, what);
    if (!Number.isSafeInteger(read)) throw new FormatError(`${what} is not a whole number.`);
    return read;
}
