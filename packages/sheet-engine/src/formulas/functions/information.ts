// The information functions and ADDRESS admitted from Microsoft's documentation (C#'s Functions.Information.cs;
// ADR-0840): N, T, TYPE, ISERR, ISEVEN, ISODD, ISLOGICAL, ISNONTEXT, ISREF, ISFORMULA, FORMULATEXT, TRUE, FALSE.
import { CellAddress, columnCount, rowCount } from '../../cell-address';
import { Value } from '../../value';
import type { FunctionCall } from '../function-definition';
import { Operand } from '../operand';
import { quoteSheetName } from '../reference';
import { inspect } from './logic';
import { booleanResult, isArray, numberArgument, numberResult, optionalNumber, scalarArgument, textArgument, truthOf, unlifted } from './shared';

export function trueFunction(): Operand {
    return booleanResult(true);
}

export function falseFunction(): Operand {
    return booleanResult(false);
}

/** ISERR: TRUE for any Error Value but `#N/A`. */
export function isErr(call: FunctionCall): Operand {
    return inspect(call, value => value?.isError === true && value.error !== '#N/A');
}

/** ISLOGICAL: TRUE for a boolean only. */
export function isLogical(call: FunctionCall): Operand {
    return inspect(call, value => value?.kind === 'boolean');
}

/** ISNONTEXT: TRUE for anything that is not text, a blank included. */
export function isNonText(call: FunctionCall): Operand {
    return inspect(call, value => value?.kind !== 'text');
}

export function isEven(call: FunctionCall): Operand {
    return parity(call, 0);
}

export function isOdd(call: FunctionCall): Operand {
    return parity(call, 1);
}

/** ISEVEN and ISODD: the number truncated; text that is no number is `#VALUE!`. Refused: a boolean. */
function parity(call: FunctionCall, remainder: 0 | 1): Operand {
    const value = scalarArgument(call, 0);
    if (value instanceof Operand) return value;
    if (value?.kind === 'boolean') return call.evaluator.refuse();
    const number = numberArgument(call, 0);
    if (number instanceof Operand) return number;
    return booleanResult(Math.abs(Math.trunc(number) % 2) === remainder);
}

/** N: a number itself, TRUE 1, an Error Value itself, and anything else 0. */
export function n(call: FunctionCall): Operand {
    const value = scalarArgument(call, 0);
    if (value instanceof Operand) return value;
    if (value?.kind === 'number') return Operand.of(value);
    return numberResult(value?.kind === 'boolean' && value.boolean ? 1 : 0);
}

/** T: text itself, an Error Value itself, and anything else empty text. */
export function t(call: FunctionCall): Operand {
    const value = scalarArgument(call, 0);
    if (value instanceof Operand) return value;
    return value?.kind === 'text' ? Operand.of(value) : Operand.of(Value.fromText(''));
}

/**
 * TYPE: 1 for a number, 2 for text, 4 for a boolean, 16 for an Error Value and 64 for an array; a blank cell is 1.
 * `#GETTING_DATA` and `#CIRC!` are given back, as the IS functions give them. Refused: a range of several cells,
 * which the documentation says is not one Value and gives no number for.
 */
export function type(call: FunctionCall): Operand {
    const operand = call.oneValue(0);
    if (operand.kind === 'array') return numberResult(64);
    if (isArray(operand)) return unlifted(call);
    const value = call.evaluator.scalarOf(operand);
    switch (value?.kind) {
        case undefined:
        case 'number': return numberResult(1);
        case 'text': return numberResult(2);
        case 'boolean': return numberResult(4);
        case 'error': return value.error === '#GETTING_DATA' || value.error === '#CIRC!' ? Operand.of(value) : numberResult(16);
        default: throw new Error('Internal: a kind of Value TYPE does not know.');
    }
}

/** ISREF: whether the argument is a Reference; one that names no place is `#REF!`, an Error Value, so FALSE. */
export function isRef(call: FunctionCall): Operand {
    const operand = call.operand(0);
    if (operand.kind === 'scalar' && operand.scalar?.isError === true && (operand.scalar.error === '#GETTING_DATA' || operand.scalar.error === '#CIRC!')) return operand;
    return booleanResult(operand.kind === 'area' || operand.kind === 'column');
}

/** The one cell ISFORMULA or FORMULATEXT asks about, `undefined` for a range of several; or the failure, `#VALUE!` for no Reference. */
function askedCell(call: FunctionCall, firstOfSeveral: boolean): { readonly own: string | undefined; readonly shown: boolean } | undefined | Operand {
    const operand = call.operand(0);
    if (operand.isError) return operand;
    if (operand.kind === 'column') return undefined;
    if (operand.kind !== 'area') return Operand.ofError('#VALUE!');
    if (!operand.area.isSingleCell && !firstOfSeveral) return undefined;
    const asked = new CellAddress(operand.area.row1, operand.area.column1);
    const cells = operand.cellsOf();
    return { own: cells.ownFormulaAt(asked), shown: cells.formulaAt(asked) !== undefined };
}

/**
 * ISFORMULA: whether the cell holds a Formula. An argument that is no Reference is `#VALUE!`. Refused: a range of
 * several cells, for which Excel spills, and a cell another cell's array covers, which the documentation does not
 * speak of.
 */
export function isFormula(call: FunctionCall): Operand {
    const cell = askedCell(call, false);
    if (cell instanceof Operand) return cell;
    if (cell === undefined) return unlifted(call);
    if (cell.own === undefined && cell.shown) return call.evaluator.refuse();
    return booleanResult(cell.own !== undefined);
}

/**
 * FORMULATEXT: the Formula of the cell, or of the first cell of a range, as the Formula Bar shows it; a cell
 * without one, or one longer than 8192 characters, is `#N/A`. Refused: a cell another cell's array covers, as
 * under ISFORMULA, and a Linked Table's column.
 */
export function formulaText(call: FunctionCall): Operand {
    const cell = askedCell(call, true);
    if (cell instanceof Operand) return cell;
    if (cell === undefined || (cell.own === undefined && cell.shown)) return call.evaluator.refuse();
    return cell.own === undefined || cell.own.length > 8192 ? Operand.ofError('#N/A') : Operand.of(Value.fromText(cell.own));
}

/**
 * ADDRESS: the text of the Reference to a row and a column, both truncated: `$C$2`, or by `abs_num` `C$2` (2),
 * `$C2` (3) and `C2` (4); in R1C1 style where `a1` is FALSE, a relative number in brackets; behind the Sheet's
 * name where `sheet_text` is given, quoted where a Formula would quote it. A row or column outside the Sheet, or
 * another `abs_num`, is `#VALUE!`. Refused: an empty `sheet_text`.
 */
export function address(call: FunctionCall): Operand {
    const rowGiven = numberArgument(call, 0);
    if (rowGiven instanceof Operand) return rowGiven;
    const columnGiven = numberArgument(call, 1);
    if (columnGiven instanceof Operand) return columnGiven;
    const absGiven = optionalNumber(call, 2, 1);
    if (absGiven instanceof Operand) return absGiven;
    let a1 = true;
    if (call.has(3)) {
        const style = scalarArgument(call, 3);
        if (style instanceof Operand) return style;
        const truth = style === undefined ? false : truthOf(style);
        if (truth === undefined) return Operand.ofError('#VALUE!');
        a1 = truth;
    }
    let sheet = '';
    if (call.has(4)) {
        const name = textArgument(call, 4);
        if (name instanceof Operand) return name;
        if (name === '') return call.evaluator.refuse();
        sheet = `${quoteSheetName(name)}!`;
    }
    const row = Math.trunc(rowGiven);
    const column = Math.trunc(columnGiven);
    const abs = Math.trunc(absGiven);
    if (row < 1 || row > rowCount || column < 1 || column > columnCount || abs < 1 || abs > 4) return Operand.ofError('#VALUE!');
    const rowFixed = abs <= 2;
    const columnFixed = abs % 2 === 1;
    const text = a1
        ? `${columnFixed ? '$' : ''}${CellAddress.columnName(column - 1)}${rowFixed ? '$' : ''}${String(row)}`
        : `R${rowFixed ? String(row) : `[${String(row)}]`}C${columnFixed ? String(column) : `[${String(column)}]`}`;
    return Operand.of(Value.fromText(sheet + text));
}
