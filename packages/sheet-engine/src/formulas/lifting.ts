// How each argument of a declared function is taken, and which of them the call is applied over when it is given an array
// where it wants one Value (C#'s Lifting.cs; ADR-0834, ADR-0836).
import type { FunctionDefinition } from './function-definition';
import type { Node } from './nodes';

/**
 * What an argument is taken as: `one` Value; a `range`, whose cells the function reads, though an operator inside it still
 * takes one Value; an `array`, inside which nothing takes one; or what the call itself stands for (`same`).
 */
export type Taken = 'one' | 'range' | 'array' | 'same';

/**
 * The functions whose arguments are not told by how each reads a 3D Reference: those that take arrays, those Microsoft's page
 * gives a range or an array for some arguments, and the Analysis ToolPak's, which intersect nothing. Any other argument is one Value.
 */
const takenBy: ReadonlyMap<string, (index: number) => Taken> = new Map<string, (index: number) => Taken>([
    ...taking<Taken>(() => 'array', [
        'SUMPRODUCT', 'TRANSPOSE', 'FILTER', 'SORT', 'SORTBY', 'UNIQUE', 'MMULT', 'MDETERM', 'MINVERSE', 'CORREL', 'COVAR',
        'COVARIANCE.P', 'COVARIANCE.S', 'PEARSON', 'RSQ', 'SLOPE', 'INTERCEPT', 'STEYX', 'SUMX2MY2', 'SUMX2PY2', 'SUMXMY2',
        'CHITEST', 'CHISQ.TEST', 'FTEST', 'F.TEST', 'MODE', 'MODE.SNGL', 'MODE.MULT', 'CHOOSECOLS', 'CHOOSEROWS', 'HSTACK',
        'VSTACK', 'PERCENTOF', 'GROUPBY', 'PIVOTBY', 'BYROW', 'BYCOL', 'MAKEARRAY', 'MAP', 'REDUCE', 'SCAN', 'LAMBDA',
        'ISOMITTED',
    ]),
    ...taking<Taken>(index => index === 0 ? 'array' : 'one', [
        'INDEX', 'TAKE', 'DROP', 'EXPAND', 'TOCOL', 'TOROW', 'WRAPCOLS', 'WRAPROWS', 'ARRAYTOTEXT',
    ]),
    ...taking<Taken>(index => index < 2 ? 'array' : 'one', ['PROB', 'TTEST', 'T.TEST']),
    // LOOKUP(2,1/(A1:A9=B1),C1:C9) computes its array however it was entered.
    ...taking<Taken>(index => index === 0 ? 'one' : 'array', [
        'LOOKUP', 'FORECAST', 'FORECAST.LINEAR', 'TEXTSPLIT',
    ]),
    ...taking<Taken>(index => index === 1 || index === 2 ? 'array' : 'one', ['XLOOKUP']),
    ...taking<Taken>(index => index === 1 ? 'array' : 'one', ['XMATCH', 'TEXTBEFORE', 'TEXTAFTER']),
    ...taking<Taken>(index => index >= 2 ? 'array' : 'one', ['AGGREGATE']),
    ...taking<Taken>(() => 'range', [
        'AVEDEV', 'DEVSQ', 'GEOMEAN', 'HARMEAN', 'KURT', 'SKEW', 'SKEW.P', 'SUMSQ', 'FREQUENCY', 'DSUM', 'DAVERAGE',
        'DCOUNT', 'DCOUNTA', 'DGET', 'DMAX', 'DMIN', 'DPRODUCT', 'DSTDEV', 'DSTDEVP', 'DVAR', 'DVARP', 'ISREF', 'ISFORMULA',
        'FORMULATEXT', 'N', 'T',
    ]),
    // The Analysis ToolPak's.
    ...taking<Taken>(() => 'range', [
        'MROUND', 'YEARFRAC', 'EOMONTH', 'EDATE', 'NETWORKDAYS', 'WORKDAY', 'XNPV', 'RANDBETWEEN', 'ACCRINT', 'ACCRINTM',
        'AMORDEGRC', 'AMORLINC', 'BIN2DEC', 'BIN2HEX', 'BIN2OCT', 'COUPDAYBS', 'COUPDAYS', 'COUPDAYSNC', 'COUPNCD',
        'COUPNUM', 'COUPPCD', 'CUMIPMT', 'CUMPRINC', 'DEC2BIN', 'DEC2HEX', 'DEC2OCT', 'DELTA', 'DISC', 'DOLLARDE',
        'DOLLARFR', 'DURATION', 'EFFECT', 'ERF', 'ERFC', 'FACTDOUBLE', 'FVSCHEDULE', 'GCD', 'GESTEP', 'HEX2BIN', 'HEX2DEC',
        'HEX2OCT', 'INTRATE', 'ISEVEN', 'ISODD', 'LCM', 'MDURATION', 'MULTINOMIAL', 'NOMINAL', 'OCT2BIN', 'OCT2DEC',
        'OCT2HEX', 'ODDFPRICE', 'ODDFYIELD', 'ODDLPRICE', 'ODDLYIELD', 'PRICE', 'PRICEDISC', 'PRICEMAT', 'QUOTIENT',
        'RECEIVED', 'SERIESSUM', 'SQRTPI', 'TBILLEQ', 'TBILLPRICE', 'TBILLYIELD', 'WEEKNUM', 'XIRR', 'YIELD', 'YIELDDISC',
        'YIELDMAT',
    ]),
    ...taking<Taken>(index => index === 0 ? 'range' : 'one', [
        'PERCENTILE', 'PERCENTILE.INC', 'PERCENTILE.EXC', 'QUARTILE', 'QUARTILE.INC', 'QUARTILE.EXC', 'PERCENTRANK',
        'PERCENTRANK.INC', 'PERCENTRANK.EXC', 'TRIMMEAN', 'ZTEST', 'Z.TEST', 'IRR', 'MIRR', 'TRIMRANGE',
    ]),
    // Excel answers a 3D Reference given as a lookup's index as it does one given as the table, but an index is one Value.
    ...taking<Taken>(index => index === 1 ? 'range' : 'one', ['VLOOKUP', 'HLOOKUP', 'RANK.AVG']),
    ...taking<Taken>(index => index < 2 ? 'range' : 'one', ['LINEST', 'LOGEST']),
    ...taking<Taken>(index => index < 3 ? 'range' : 'one', ['TREND', 'GROWTH']),
    ...taking<Taken>(index => index === 3 ? 'range' : 'one', ['NETWORKDAYS.INTL', 'WORKDAY.INTL']),
    ...taking<Taken>(index => index === 0 ? 'one' : 'range', ['NPV']),
    ...taking<Taken>(index => index % 2 === 1 ? 'same' : 'one', ['IFS']),
    ...taking<Taken>(index => index === 0 ? 'one' : 'same', ['SWITCH']),
]);

/** Each of `names` with how it takes, or is applied over, an argument. */
function taking<T>(as: (index: number) => T, names: readonly string[]): [string, (index: number) => T][] {
    return names.map(name => [name, as]);
}

/** How `definition` takes argument `index` of `count`. */
export function takenAs(definition: FunctionDefinition, index: number, count: number): Taken {
    const known = takenBy.get(definition.name);
    if (known !== undefined) return known(index);
    switch (definition.threeD?.(index, count)) {
        case 'range':
        case 'textRange':
        case 'oneSheet':
            return 'range';
        case 'handOn':
            return 'same';
        case 'value':
        case 'valueError':
        case 'unasked':
        case undefined:
            return 'one';
        default: throw new Error(`Internal: ${definition.name} reads argument ${String(index)} in no known way.`);
    }
}

/**
 * What several Values given as an argument are to the call: the call is applied to each (`each`); applied to each of an
 * array's, but not of a range's, as the Analysis ToolPak's functions are (`eachOfArray`); one of what it hands on
 * (`handedOn`), which takes the shape the others give; or read by the function itself (`whole`).
 */
export type Lifted = 'each' | 'eachOfArray' | 'handedOn' | 'whole';

/** The functions whose array where one Value is wanted ExSheet reads otherwise than `takenAs` says, or does not read yet (ADR-0836). */
const liftedBy: ReadonlyMap<string, (index: number) => Lifted> = new Map<string, (index: number) => Lifted>([
    // The Analysis ToolPak's that take one Value each.
    ...taking<Lifted>(() => 'eachOfArray', [
        'MROUND', 'YEARFRAC', 'EOMONTH', 'EDATE', 'ACCRINT', 'ACCRINTM', 'AMORDEGRC', 'AMORLINC', 'BIN2DEC', 'BIN2HEX',
        'BIN2OCT', 'COUPDAYBS', 'COUPDAYS', 'COUPDAYSNC', 'COUPNCD', 'COUPNUM', 'COUPPCD', 'CUMIPMT', 'CUMPRINC',
        'DEC2BIN', 'DEC2HEX', 'DEC2OCT', 'DELTA', 'DISC', 'DOLLARDE', 'DOLLARFR', 'DURATION', 'EFFECT', 'ERF', 'ERFC',
        'FACTDOUBLE', 'GESTEP', 'HEX2BIN', 'HEX2DEC', 'HEX2OCT', 'INTRATE', 'ISEVEN', 'ISODD', 'MDURATION', 'NOMINAL',
        'OCT2BIN', 'OCT2DEC', 'OCT2HEX', 'ODDFPRICE', 'ODDFYIELD', 'ODDLPRICE', 'ODDLYIELD', 'PRICE', 'PRICEDISC',
        'PRICEMAT', 'QUOTIENT', 'RECEIVED', 'SQRTPI', 'TBILLEQ', 'TBILLPRICE', 'TBILLYIELD', 'WEEKNUM', 'YIELD',
        'YIELDDISC', 'YIELDMAT',
    ]),
    // Their holidays are read whole. Of the later two no page says what a range of dates is to them, so it stays refused.
    ...taking<Lifted>(index => index < 2 ? 'eachOfArray' : 'whole', ['NETWORKDAYS', 'WORKDAY']),
    ...taking<Lifted>(index => index < 3 ? 'eachOfArray' : 'whole', ['NETWORKDAYS.INTL', 'WORKDAY.INTL']),
    // LARGE's and SMALL's k: a range there is one more range of the reference form.
    ...taking<Lifted>(index => index === 3 ? 'eachOfArray' : index < 2 ? 'each' : 'whole', ['AGGREGATE']),
    ...taking<Lifted>(index => index === 0 ? 'each' : 'whole', ['XLOOKUP', 'XMATCH']),
    ...taking<Lifted>(() => 'whole', [
        // Its delimiters are taken in turn.
        'TEXTJOIN',
        // Each Value would give a Reference or an array of its own.
        'INDIRECT', 'OFFSET', 'SEQUENCE',
        'TAKE', 'DROP', 'EXPAND', 'TOCOL', 'TOROW', 'WRAPCOLS', 'WRAPROWS', 'MUNIT', 'RANDARRAY', 'TRIMRANGE', 'LINEST',
        'LOGEST', 'TREND', 'GROWTH', 'ARRAYTOTEXT', 'TEXTSPLIT',
        // Each Value would take a draw of its own.
        'RANDBETWEEN',
        // It says that an array is one.
        'TYPE',
    ]),
]);

export function liftedAs(definition: FunctionDefinition, index: number, count: number): Lifted {
    const known = liftedBy.get(definition.name);
    if (known !== undefined) return known(index);
    const taken = takenAs(definition, index, count);
    switch (taken) {
        case 'one': return 'each';
        case 'same': return 'handedOn';
        case 'range':
        case 'array':
            return 'whole';
        default: throw new Error(`Internal: ${String(taken)} is no way an argument is taken.`);
    }
}

/** The functions that make an array, or may, of arguments that are each one Value, or whose array the text does not show. */
export const makesArray: ReadonlySet<string> = new Set([
    'FILTER', 'SORT', 'SORTBY', 'UNIQUE', 'TRANSPOSE', 'SEQUENCE', 'XLOOKUP', 'INDIRECT', 'OFFSET', 'INDEX', 'BYCOL',
    'BYROW', 'CHOOSECOLS', 'CHOOSEROWS', 'DROP', 'EXPAND', 'FREQUENCY', 'GROUPBY', 'GROWTH', 'HSTACK', 'LINEST', 'LOGEST',
    'MAKEARRAY', 'MAP', 'MINVERSE', 'MMULT', 'MODE.MULT', 'MUNIT', 'PIVOTBY', 'RANDARRAY', 'REDUCE', 'SCAN', 'TAKE',
    'TEXTSPLIT', 'TOCOL', 'TOROW', 'TREND', 'TRIMRANGE', 'VSTACK', 'WRAPCOLS', 'WRAPROWS', 'REGEXEXTRACT',
]);

/** Of those, the functions that can give an array from arguments of one Value each. */
export const arrayFromOneValue: ReadonlySet<string> = new Set([
    'SEQUENCE', 'FREQUENCY', 'MUNIT', 'RANDARRAY', 'EXPAND', 'VSTACK', 'HSTACK', 'CHOOSECOLS', 'CHOOSEROWS', 'TEXTSPLIT',
    'REGEXEXTRACT', 'LINEST', 'LOGEST',
]);

/** What `isSurelyOne` answered of a node before: a Formula is evaluated many times, and its text does not change. */
const surelyOne = new WeakMap<Node, boolean>();

/**
 * Whether a node's text shows that it is one Value, so that a call given it need not compute it before the function asks
 * for it: `IFERROR`'s fallback is computed only where it is read.
 */
export function isSurelyOne(node: Node): boolean {
    const known = surelyOne.get(node);
    if (known !== undefined) return known;
    const read = readsAsOne(node);
    surelyOne.set(node, read);
    return read;
}

function readsAsOne(node: Node): boolean {
    switch (node.kind) {
        case 'number':
        case 'text':
        case 'boolean':
        case 'error':
        case 'missing':
        case 'single':
        // A function, which is no array of them.
        case 'lambda':
            return true;
        case 'reference': return !node.reference.spilled && !node.reference.isThreeD && node.reference.area.isSingleCell;
        case 'array':
        case 'structuredReference':
        case 'intersection':
        case 'range':
        case 'union':
        // What a LAMBDA answers is its calculation's, for the arguments given.
        case 'invoke':
            return false;
        case 'name': return node.binding !== undefined && !node.binding.isParameter && isSurelyOne(node.binding.value);
        case 'let': return isSurelyOne(node.calculation);
        case 'parentheses': return isSurelyOne(node.inner);
        case 'unary':
        case 'percent':
            return isSurelyOne(node.operand);
        case 'binary':
            for (const operand of node.operands()) if (!isSurelyOne(operand)) return false;
            return true;
        case 'function': {
            const definition = node.function;
            // What an application's own function answers its text does not show.
            if (definition === undefined) return false;
            if (makesArray.has(definition.name)) return false;
            return node.arguments.every((a, i) => liftedAs(definition, i, node.arguments.length) === 'whole' || isSurelyOne(a));
        }
        default: throw new Error(`Internal: ${String(node)} is no kind of node.`);
    }
}
