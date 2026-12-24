// A Formula of a file that was entered before arrays spilled, or stored as if it were, given the `@` that says so (C#'s
// ImplicitIntersection.cs; ADR-0834). Such a Formula takes one Value wherever one is wanted: of a range, the cell on the
// Formula's own row or column; of an array, the first. ExSheet's Formulas spill (ADR-0125), so read as it stands it would
// answer otherwise. Excel shows such a Formula with `@` where it takes one Value, and so does this.
import { isUndeclaredExcelFunction } from './excel-function-names';
import type { FunctionDefinition } from './function-definition';
import { knownShape } from './known-shape';
import { sharedArea, type FunctionNode, type NameNode, type Node } from './nodes';
import type { Span } from './parser';
import type { Area } from './reference';

/** What a Defined Name a Formula reads stands for, parsed; `undefined` where that is not known. */
export type NameReading = (name: string, sheetName: string | undefined) => Node | undefined;

/**
 * What an argument is taken as: `one` Value; a `range`, whose cells the function reads, though an operator inside it still
 * takes one Value; an `array`, inside which nothing takes one; or what the call itself stands for (`same`).
 */
type Taken = 'one' | 'range' | 'array' | 'same';

/**
 * The functions whose arguments are not told by how each reads a 3D Reference: those that take arrays, those Microsoft's page
 * gives a range or an array for some arguments, and the Analysis ToolPak's, which intersect nothing. Any other argument is one Value.
 */
const takenBy: ReadonlyMap<string, (index: number) => Taken> = new Map([
    ...taking(() => 'array', [
        'SUMPRODUCT', 'TRANSPOSE', 'FILTER', 'SORT', 'SORTBY', 'UNIQUE', 'MMULT', 'MDETERM', 'MINVERSE', 'CORREL', 'COVAR',
        'COVARIANCE.P', 'COVARIANCE.S', 'PEARSON', 'RSQ', 'SLOPE', 'INTERCEPT', 'STEYX', 'SUMX2MY2', 'SUMX2PY2', 'SUMXMY2',
        'CHITEST', 'CHISQ.TEST', 'FTEST', 'F.TEST', 'MODE', 'MODE.SNGL', 'MODE.MULT', 'CHOOSECOLS', 'CHOOSEROWS', 'HSTACK',
        'VSTACK', 'PERCENTOF', 'GROUPBY', 'PIVOTBY', 'BYROW', 'BYCOL', 'MAKEARRAY', 'MAP', 'REDUCE', 'SCAN', 'LAMBDA',
        'ISOMITTED',
    ]),
    ...taking(index => index === 0 ? 'array' : 'one', [
        'INDEX', 'TAKE', 'DROP', 'EXPAND', 'TOCOL', 'TOROW', 'WRAPCOLS', 'WRAPROWS', 'ARRAYTOTEXT',
    ]),
    ...taking(index => index < 2 ? 'array' : 'one', ['PROB', 'TTEST', 'T.TEST']),
    // LOOKUP(2,1/(A1:A9=B1),C1:C9) computes its array however it was entered.
    ...taking(index => index === 0 ? 'one' : 'array', [
        'LOOKUP', 'FORECAST', 'FORECAST.LINEAR', 'TEXTSPLIT',
    ]),
    ...taking(index => index === 1 || index === 2 ? 'array' : 'one', ['XLOOKUP']),
    ...taking(index => index === 1 ? 'array' : 'one', ['XMATCH', 'TEXTBEFORE', 'TEXTAFTER']),
    ...taking(index => index >= 2 ? 'array' : 'one', ['AGGREGATE']),
    ...taking(() => 'range', [
        'AVEDEV', 'DEVSQ', 'GEOMEAN', 'HARMEAN', 'KURT', 'SKEW', 'SKEW.P', 'SUMSQ', 'FREQUENCY', 'DSUM', 'DAVERAGE',
        'DCOUNT', 'DCOUNTA', 'DGET', 'DMAX', 'DMIN', 'DPRODUCT', 'DSTDEV', 'DSTDEVP', 'DVAR', 'DVARP', 'ISREF', 'ISFORMULA',
        'FORMULATEXT', 'N', 'T',
    ]),
    // The Analysis ToolPak's.
    ...taking(() => 'range', [
        'MROUND', 'YEARFRAC', 'EOMONTH', 'EDATE', 'NETWORKDAYS', 'WORKDAY', 'XNPV', 'RANDBETWEEN', 'ACCRINT', 'ACCRINTM',
        'AMORDEGRC', 'AMORLINC', 'BIN2DEC', 'BIN2HEX', 'BIN2OCT', 'COUPDAYBS', 'COUPDAYS', 'COUPDAYSNC', 'COUPNCD',
        'COUPNUM', 'COUPPCD', 'CUMIPMT', 'CUMPRINC', 'DEC2BIN', 'DEC2HEX', 'DEC2OCT', 'DELTA', 'DISC', 'DOLLARDE',
        'DOLLARFR', 'DURATION', 'EFFECT', 'ERF', 'ERFC', 'FACTDOUBLE', 'FVSCHEDULE', 'GCD', 'GESTEP', 'HEX2BIN', 'HEX2DEC',
        'HEX2OCT', 'INTRATE', 'ISEVEN', 'ISODD', 'LCM', 'MDURATION', 'MULTINOMIAL', 'NOMINAL', 'OCT2BIN', 'OCT2DEC',
        'OCT2HEX', 'ODDFPRICE', 'ODDFYIELD', 'ODDLPRICE', 'ODDLYIELD', 'PRICE', 'PRICEDISC', 'PRICEMAT', 'QUOTIENT',
        'RECEIVED', 'SERIESSUM', 'SQRTPI', 'TBILLEQ', 'TBILLPRICE', 'TBILLYIELD', 'WEEKNUM', 'XIRR', 'YIELD', 'YIELDDISC',
        'YIELDMAT',
    ]),
    ...taking(index => index === 0 ? 'range' : 'one', [
        'PERCENTILE', 'PERCENTILE.INC', 'PERCENTILE.EXC', 'QUARTILE', 'QUARTILE.INC', 'QUARTILE.EXC', 'PERCENTRANK',
        'PERCENTRANK.INC', 'PERCENTRANK.EXC', 'TRIMMEAN', 'ZTEST', 'Z.TEST', 'IRR', 'MIRR', 'TRIMRANGE',
    ]),
    // Excel answers a 3D Reference given as a lookup's index as it does one given as the table, but an index is one Value.
    ...taking(index => index === 1 ? 'range' : 'one', ['VLOOKUP', 'HLOOKUP', 'RANK.AVG']),
    ...taking(index => index < 2 ? 'range' : 'one', ['LINEST', 'LOGEST']),
    ...taking(index => index < 3 ? 'range' : 'one', ['TREND', 'GROWTH']),
    ...taking(index => index === 3 ? 'range' : 'one', ['NETWORKDAYS.INTL', 'WORKDAY.INTL']),
    ...taking(index => index === 0 ? 'one' : 'range', ['NPV']),
    ...taking(index => index % 2 === 1 ? 'same' : 'one', ['IFS']),
    ...taking(index => index === 0 ? 'one' : 'same', ['SWITCH']),
]);

function taking(as: (index: number) => Taken, names: readonly string[]): [string, (index: number) => Taken][] {
    return names.map(name => [name, as]);
}

/** The functions that can answer an array or a range from any arguments. */
const answersSeveral: ReadonlySet<string> = new Set([
    'FILTER', 'SORT', 'SORTBY', 'UNIQUE', 'SEQUENCE', 'TRANSPOSE', 'INDIRECT', 'RANDARRAY', 'FREQUENCY', 'MMULT',
    'MINVERSE', 'MUNIT', 'LINEST', 'LOGEST', 'TREND', 'GROWTH', 'MODE.MULT', 'CHOOSECOLS', 'CHOOSEROWS', 'TAKE', 'DROP',
    'EXPAND', 'HSTACK', 'VSTACK', 'TOCOL', 'TOROW', 'WRAPCOLS', 'WRAPROWS', 'TEXTSPLIT', 'TRIMRANGE', 'GROUPBY', 'PIVOTBY',
    'BYROW', 'BYCOL', 'MAKEARRAY', 'MAP', 'REDUCE', 'SCAN',
]);

function takenAs(definition: FunctionDefinition, index: number, count: number): Taken {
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

/** The functions that never answer 0, so that `INDEX` given one of them picks one row or column. */
const neverZero: ReadonlySet<string> = new Set(['MATCH', 'XMATCH', 'ROW', 'COLUMN', 'ROWS', 'COLUMNS']);

/** Where `@` goes in the text: before `start`, and around it all in parentheses where it binds looser than `@`. */
interface Insertion { readonly start: number; readonly end: number; readonly wrapped: boolean }

/** How many rows and columns a Reference's text shows it has; `undefined` for a count it does not show. */
interface Extent { readonly rows: number | undefined; readonly columns: number | undefined }

const unknownExtent: Extent = { rows: undefined, columns: undefined };

/** One Formula being read so, with what its names stand for. */
export class ImplicitIntersection {
    readonly #names: NameReading;

    constructor(names: NameReading) {
        this.#names = names;
    }

    /** `formula` with `@` where it takes one Value of several; the same text where it takes none. */
    write(formula: string, node: Node, spans: ReadonlyMap<Node, Span>): string {
        const found: Insertion[] = [];
        // An array constant, or what is computed from one, shows its first Value.
        if (this.#lifts(node)) found.push({ start: 1, end: formula.length, wrapped: true });
        else this.#insert(node, 'one', spans, found);
        let text = formula;
        for (const { start, end, wrapped } of found.toSorted((a, b) => b.start - a.start)) {
            text = wrapped ? `${text.slice(0, start)}@(${text.slice(start, end)})${text.slice(end)}` : `${text.slice(0, start)}@${text.slice(start)}`;
        }
        return text;
    }

    /**
     * The text ExSheet's spilling Formula of a Formula entered with Ctrl+Shift+Enter over `rows` by `columns` cells:
     * its own, where it answers one Value for one cell or its text shows that it spills over just those cells; with `@` around
     * it, where one cell shows the first Value of an array; `undefined` where the two would differ, or it is not known.
     */
    writeEntered(formula: string, node: Node, rows: number, columns: number): string | undefined {
        if (rows !== 1 || columns !== 1) {
            const shape = knownShape(node, () => true, () => true);
            return shape?.rows === rows && shape.columns === columns ? formula : undefined;
        }
        switch (this.#answers(node)) {
            case 'one': return formula;
            case 'array': return `=@(${formula.slice(1)})`;
            case 'reference': return undefined;
            default: throw new Error('Internal: a Formula answers one Value, an array or a Reference.');
        }
    }

    #insert(node: Node, taken: Exclude<Taken, 'same'>, spans: ReadonlyMap<Node, Span>, found: Insertion[]): void {
        if (taken === 'array') return;
        const into = (child: Node, as: Exclude<Taken, 'same'>): void => { this.#insert(child, as, spans, found); };
        const single = (wrapped: boolean): void => {
            if (taken !== 'one') return;
            const span = spans.get(node);
            if (span === undefined) throw new Error(`Internal: where a ${node.kind} stands is recorded as it is parsed.`);
            found.push({ start: span.start, end: span.end, wrapped });
        };
        switch (node.kind) {
            case 'number':
            case 'text':
            case 'boolean':
            case 'error':
            case 'array':
            case 'missing':
                return;
            case 'reference':
            case 'structuredReference':
            case 'name':
                if (this.#isSeveral(node)) single(false);
                return;
            case 'intersection':
            case 'range':
                if (this.#isSeveral(node)) single(node.kind === 'intersection');
                into(node.left, 'range');
                into(node.right, 'range');
                return;
            case 'union':
                for (const part of node.parts) into(part, 'range');
                return;
            case 'single':
                into(node.operand, 'range');
                return;
            case 'parentheses':
                into(node.inner, taken);
                return;
            case 'unary':
            case 'percent':
                into(node.operand, 'one');
                return;
            case 'binary':
                for (const operand of node.operands()) into(operand, 'one');
                return;
            case 'let':
                for (const binding of node.bindings) into(binding.value, 'range');
                into(node.calculation, taken);
                return;
            case 'function': {
                const definition = node.function;
                if (definition === undefined) {
                    if (isApplications(node)) single(false);
                    return;
                }
                if (this.#isSeveral(node)) single(false);
                node.arguments.forEach((argument, i) => {
                    const as = takenAs(definition, i, node.arguments.length);
                    into(argument, as === 'same' ? taken : as);
                });
                return;
            }
            case 'invoke':
                single(false);
                return;
            case 'lambda':
                return;
            default: throw new Error(`Internal: ${String(node)} is no kind of node.`);
        }
    }

    /** Whether a Reference, or a call by itself, can stand for more than one Value; `true` where its text does not say. */
    #isSeveral(node: Node): boolean {
        if (node.kind === 'function') return this.#callIsSeveral(node);
        if (node.kind === 'name') return this.#nameIsSeveral(node);
        // A 3D Reference is read across its Sheets or is an Error Value (ADR-0331 §7).
        if (node.kind === 'reference' && node.reference.isThreeD) return false;
        if (node.kind === 'intersection') {
            const [left, right] = [this.#areaOf(node.left), this.#areaOf(node.right)];
            // None shared is #NULL!, one Error Value.
            if (left !== undefined && right !== undefined) return sharedArea(left, right)?.isSingleCell === false;
        }
        const { rows, columns } = this.#extentOf(node);
        return rows !== 1 || columns !== 1;
    }

    #nameIsSeveral(node: NameNode): boolean {
        const value = this.#valueOf(node);
        if (value === undefined) return true;
        const area = this.#areaOf(value);
        return area === undefined ? this.#answers(value) !== 'one' : !area.isSingleCell;
    }

    /** What a name reads: what a `LET` binds it to, or what its Defined Name stands for. */
    #valueOf(node: NameNode): Node | undefined {
        return node.binding === undefined ? this.#names(node.name, node.sheetName) : node.binding.value;
    }

    #callIsSeveral(call: FunctionNode): boolean {
        if (answersSeveral.has(call.name)) return true;
        const [first, second, third] = call.arguments;
        switch (call.name) {
            case 'ROW':
            case 'COLUMN':
                return first !== undefined && first.kind !== 'missing' && this.#isManyCells(first);
            case 'OFFSET':
                return call.arguments.length > 3 || first === undefined || this.#isManyCells(first);
            case 'INDEX': {
                if (first === undefined || second === undefined || !isNeverZero(second)) return true;
                if (third !== undefined) return !isNeverZero(third);
                const { rows, columns } = this.#extentOf(first);
                return rows !== 1 && columns !== 1;
            }
            case 'XLOOKUP': {
                if (second === undefined || third === undefined) return true;
                const [sought, given] = [this.#extentOf(second), this.#extentOf(third)];
                return !((sought.columns === 1 && given.columns === 1) || (sought.rows === 1 && given.rows === 1));
            }
            case 'REGEXEXTRACT':
                return third !== undefined; // return_mode 1 and 2 give an array
            default:
                return false;
        }
    }

    #isManyCells(node: Node): boolean {
        const { rows, columns } = this.#extentOf(node);
        return rows !== 1 || columns !== 1;
    }

    #extentOf(node: Node): Extent {
        if (node.kind === 'structuredReference') {
            const { rows, column, lastColumn } = node.structured;
            return { rows: rows === 'thisRow' || rows === 'headers' || rows === 'totals' ? 1 : undefined, columns: column !== undefined && lastColumn === undefined ? 1 : undefined };
        }
        const area = this.#areaOf(node);
        return area === undefined ? unknownExtent : { rows: area.rows, columns: area.columns };
    }

    /** The cells a node's text names, whatever Sheet they are on; `undefined` where it does not name them. */
    #areaOf(node: Node): Area | undefined {
        switch (node.kind) {
            case 'reference': return node.reference.isThreeD || node.reference.spilled ? undefined : node.reference.area;
            case 'parentheses': return this.#areaOf(node.inner);
            case 'intersection': {
                const [left, right] = [this.#areaOf(node.left), this.#areaOf(node.right)];
                return left === undefined || right === undefined ? undefined : sharedArea(left, right);
            }
            case 'name': {
                const value = this.#valueOf(node);
                return value === undefined ? undefined : this.#areaOf(value);
            }
            case 'number':
            case 'text':
            case 'boolean':
            case 'error':
            case 'array':
            case 'missing':
            case 'structuredReference':
            case 'let':
            case 'lambda':
            case 'invoke':
            case 'range':
            case 'union':
            case 'single':
            case 'function':
            case 'unary':
            case 'percent':
            case 'binary':
                return undefined;
            default: throw new Error(`Internal: ${String(node)} is no kind of node.`);
        }
    }

    /** Whether an array constant makes the Formula an array, as one does wherever one Value is wanted of it, however it was entered. */
    #lifts(node: Node): boolean {
        switch (node.kind) {
            case 'array': return !node.array.isSingle;
            case 'parentheses': return this.#lifts(node.inner);
            case 'unary':
            case 'percent':
                return this.#lifts(node.operand);
            case 'binary': return [...node.operands()].some(o => this.#lifts(o));
            case 'let': return this.#lifts(node.calculation);
            case 'name': return node.binding !== undefined && this.#lifts(node.binding.value);
            case 'function': return node.function !== undefined && this.#oneValues(node, node.function).some(a => this.#lifts(a));
            case 'number':
            case 'text':
            case 'boolean':
            case 'error':
            case 'missing':
            case 'reference':
            case 'structuredReference':
            case 'intersection':
            case 'range':
            case 'union':
            case 'single':
            case 'lambda':
            case 'invoke':
                return false;
            default: throw new Error(`Internal: ${String(node)} is no kind of node.`);
        }
    }

    /** The arguments of a call whose array makes the call an array. */
    #oneValues(call: FunctionNode, definition: FunctionDefinition): Node[] {
        return call.arguments.filter((_, i) => {
            const as = takenAs(definition, i, call.arguments.length);
            return as === 'one' || as === 'same';
        });
    }

    /** What a Formula computed as an array answers: one Value, an array, or a range or what may be one. */
    #answers(node: Node): 'one' | 'array' | 'reference' {
        switch (node.kind) {
            case 'number':
            case 'text':
            case 'boolean':
            case 'error':
            case 'missing':
            case 'single':
            case 'lambda':
                return 'one';
            case 'invoke':
                return 'reference';
            case 'array': return node.array.isSingle ? 'one' : 'array';
            case 'reference':
            case 'structuredReference':
            case 'intersection':
            case 'range':
            case 'union':
                return this.#isSeveral(node) ? 'reference' : 'one';
            case 'name': {
                const value = this.#valueOf(node);
                return value === undefined ? 'reference' : this.#answers(value);
            }
            case 'parentheses': return this.#answers(node.inner);
            case 'let': return this.#answers(node.calculation);
            case 'unary':
            case 'percent':
                return this.#answers(node.operand) === 'one' ? 'one' : 'array';
            case 'binary': return [...node.operands()].every(o => this.#answers(o) === 'one') ? 'one' : 'array';
            case 'function': {
                const definition = node.function;
                if (definition === undefined) return isApplications(node) ? 'array' : 'one';
                if (this.#callIsSeveral(node)) return definition.returnsReference ? 'reference' : 'array';
                const count = node.arguments.length;
                const given = node.arguments.map((a, i) => ({ as: takenAs(definition, i, count), answer: this.#answers(a) }));
                if (given.some(g => g.as === 'one' && g.answer !== 'one')) return 'array';
                const handedOn = given.filter(g => g.as === 'same').map(g => g.answer);
                return handedOn.find(a => a === 'reference') ?? handedOn.find(a => a === 'array') ?? 'one'; // oxlint-disable-line ex-grid/no-stand-in-default -- every branch it can take answers one Value
            }
            default: throw new Error(`Internal: ${String(node)} is no kind of node.`);
        }
    }
}

/** Whether a call is of what may be a function of the application's own, whose answer may be an array: neither ExSheet's nor one of Excel's it does not declare (ADR-0843). */
function isApplications(call: FunctionNode): boolean {
    return call.function === undefined && !isUndeclaredExcelFunction(call.name);
}

function isNeverZero(node: Node): boolean {
    if (node.kind === 'parentheses') return isNeverZero(node.inner);
    return node.kind === 'number' ? node.number !== 0 : node.kind === 'function' && node.function !== undefined && neverZero.has(node.name);
}
