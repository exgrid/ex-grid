// A Sheet's Conditional Formats (C#'s ConditionalFormat.cs; ADR-0770): one rule each, over ranges, with a condition the
// engine judges by the Formula Excel writes for it, and the parts of a Cell Format it shows where the condition holds.
// Immutable: a rule over other ranges, or with another look, is another rule.

import type { CellAddress } from './cell-address';
import { BorderLine, CellColour, CellFill } from './cell-format';
import type { CellRange } from './cell-range';
import type { Culture } from './culture';
import { DataBar, type DataBarEnd } from './data-bar';
import { namesRead } from './formulas/defined-name';
import type { Reference } from './formulas/reference';
import { wrapReference } from './formulas/reference-shift';
import type { LocalReferences, StructuralEdit } from './formulas/structural-edit';
import { IconSet } from './icon-set';
import { elementAt, unreachable } from './must';
import type { NumberFormat } from './number-format';
import { checkedRuleFormula, cornerOf, distinctRanges, parsedFormula, restructuredRule, rewrittenFormula, ruleWithout, type Judging } from './ranged-rule';

/** How a `cell` condition compares the cell with its operands (ADR-0770), Excel's Highlight Cells operators. */
export type ConditionOperator =
    | 'equal' | 'notEqual' | 'greaterThan' | 'lessThan' | 'greaterThanOrEqual' | 'lessThanOrEqual' | 'between' | 'notBetween';

/** The operators of a `cell` condition, in the order Excel lists them. */
export const conditionOperators: readonly ConditionOperator[] = Object.freeze([
    'between', 'notBetween', 'equal', 'notEqual', 'greaterThan', 'lessThan', 'greaterThanOrEqual', 'lessThanOrEqual',
]);

/** How a `text` condition looks for its text in the cell's (ADR-0770). */
export type ConditionTextOperator = 'contains' | 'notContains' | 'beginsWith' | 'endsWith';

/** The operators of a `text` condition, in the order Excel lists them. */
export const conditionTextOperators: readonly ConditionTextOperator[] = Object.freeze(['contains', 'notContains', 'beginsWith', 'endsWith']);

/** The days a `date` condition holds on (ADR-0770), counted from the Sheet Day; a week begins on Sunday, as Excel's does here. */
export type ConditionPeriod =
    | 'yesterday' | 'today' | 'tomorrow' | 'last7Days' | 'lastWeek' | 'thisWeek' | 'nextWeek' | 'lastMonth' | 'thisMonth' | 'nextMonth';

/** The periods of a `date` condition, in the order Excel lists them. */
export const conditionPeriods: readonly ConditionPeriod[] = Object.freeze([
    'yesterday', 'today', 'tomorrow', 'last7Days', 'lastWeek', 'thisWeek', 'nextWeek', 'lastMonth', 'thisMonth', 'nextMonth',
]);

/**
 * A point of a colour scale (ADR-0770): where it stands, and the colour of a number there. `min` and `max` are the lowest
 * and the highest number of the rule's ranges, `number` a number, `percent` that far between the lowest and the highest,
 * `percentile` as `PERCENTILE.INC` answers it, 0 to 100 both, and `formula` what a Formula answers.
 */
export type ColourScalePoint =
    | { readonly at: 'min' | 'max'; readonly colour: CellColour }
    | { readonly at: 'number' | 'percent' | 'percentile'; readonly value: number; readonly colour: CellColour }
    | { readonly at: 'formula'; readonly formula: string; readonly colour: CellColour };

/**
 * What a Conditional Format asks of each cell it applies to (ADR-0770). An operand, `first` and `second`, and a `formula`
 * are Formulas in invariant syntax, beginning with `=`: `=5`, `="late"`, `=$B$1`. A relative Reference in one is written
 * for the top-left corner of the rule's ranges taken together, and follows each cell from there.
 *
 * - `cell`: the cell compared with one operand, or with two for `between` and `notBetween`.
 * - `text`: the cell's text contains, does not contain, begins with or ends with `text`.
 * - `date`: the cell's day lies in `period`.
 * - `blank`, `notBlank`, `error`, `notError`: as named; text of spaces alone is blank.
 * - `duplicate`, `unique`: the cell's Value stands in the ranges more than once, or once.
 * - `top`: the cell is among the `rank` highest numbers of the ranges, or the lowest where `bottom`; `rank` percent of them where `percent`.
 * - `average`: the cell is above the average of the ranges' numbers, or below it where `below`; equal to it too where `orEqual`.
 * - `formula`: the Formula answers TRUE, or a number other than 0.
 * - `colourScale`: every number, its Fill a colour between those of two or three points.
 * - `dataBar`: every number, a bar in its cell as long as it is large (ADR-0772).
 * - `iconSet`: every number, the icon of the step it has reached (ADR-0772).
 */
export type FormatCondition =
    | { readonly kind: 'cell'; readonly operator: ConditionOperator; readonly first: string; readonly second?: string }
    | { readonly kind: 'text'; readonly operator: ConditionTextOperator; readonly text: string }
    | { readonly kind: 'date'; readonly period: ConditionPeriod }
    | { readonly kind: 'blank' | 'notBlank' | 'error' | 'notError' | 'duplicate' | 'unique' }
    | { readonly kind: 'top'; readonly rank: number; readonly percent: boolean; readonly bottom: boolean }
    | { readonly kind: 'average'; readonly below: boolean; readonly orEqual: boolean }
    | { readonly kind: 'formula'; readonly formula: string }
    | { readonly kind: 'colourScale'; readonly points: readonly ColourScalePoint[] }
    | { readonly kind: 'dataBar'; readonly bar: DataBar }
    | { readonly kind: 'iconSet'; readonly icons: IconSet };

/** The parts a Conditional Look may set. */
export interface ConditionalLookParts {
    /** The Number Format the cell's text is written under. */
    readonly numberFormat?: NumberFormat | undefined;
    /** The Font's colour; Automatic sets none. */
    readonly fontColour?: CellColour | undefined;
    /** Bold on, or off. */
    readonly bold?: boolean | undefined;
    /** Italic on, or off. */
    readonly italic?: boolean | undefined;
    /** A single underline on, or off. */
    readonly underline?: boolean | undefined;
    /** Strikethrough on, or off. */
    readonly strikethrough?: boolean | undefined;
    /** The Fill; `CellFill.none` sets none. */
    readonly fill?: CellFill | undefined;
    /** The line on the cell's top side; `BorderLine.none` sets none, as on every side. */
    readonly top?: BorderLine | undefined;
    /** The line on the cell's right side. */
    readonly right?: BorderLine | undefined;
    /** The line on the cell's bottom side. */
    readonly bottom?: BorderLine | undefined;
    /** The line on the cell's left side. */
    readonly left?: BorderLine | undefined;
}

/**
 * What a Conditional Format shows on a cell its condition holds for (CONTEXT.md, Conditional Look; ADR-0770): the parts of
 * a Cell Format it sets, each `undefined` where it leaves the cell's own. Painted over the Cell Format, never recorded in it.
 */
export class ConditionalLook implements ConditionalLookParts {
    /** {@inheritDoc ConditionalLookParts.numberFormat} */
    readonly numberFormat: NumberFormat | undefined;
    /** {@inheritDoc ConditionalLookParts.fontColour} */
    readonly fontColour: CellColour | undefined;
    /** {@inheritDoc ConditionalLookParts.bold} */
    readonly bold: boolean | undefined;
    /** {@inheritDoc ConditionalLookParts.italic} */
    readonly italic: boolean | undefined;
    /** {@inheritDoc ConditionalLookParts.underline} */
    readonly underline: boolean | undefined;
    /** {@inheritDoc ConditionalLookParts.strikethrough} */
    readonly strikethrough: boolean | undefined;
    /** {@inheritDoc ConditionalLookParts.fill} */
    readonly fill: CellFill | undefined;
    /** {@inheritDoc ConditionalLookParts.top} */
    readonly top: BorderLine | undefined;
    /** {@inheritDoc ConditionalLookParts.right} */
    readonly right: BorderLine | undefined;
    /** {@inheritDoc ConditionalLookParts.bottom} */
    readonly bottom: BorderLine | undefined;
    /** {@inheritDoc ConditionalLookParts.left} */
    readonly left: BorderLine | undefined;

    /** A look of the parts given. An Automatic colour, no Fill and no line are parts left as the cell's own. */
    constructor(parts: ConditionalLookParts = {}) {
        this.numberFormat = parts.numberFormat;
        this.fontColour = parts.fontColour?.isAutomatic === true ? undefined : parts.fontColour;
        this.bold = parts.bold;
        this.italic = parts.italic;
        this.underline = parts.underline;
        this.strikethrough = parts.strikethrough;
        this.fill = parts.fill?.isNone === true ? undefined : parts.fill;
        this.top = lineOrNone(parts.top);
        this.right = lineOrNone(parts.right);
        this.bottom = lineOrNone(parts.bottom);
        this.left = lineOrNone(parts.left);
    }

    /** The look that sets nothing. */
    static readonly none = new ConditionalLook();

    /** Whether it sets no part. */
    get isEmpty(): boolean {
        return this.numberFormat === undefined && this.fontColour === undefined && this.bold === undefined && this.italic === undefined
            && this.underline === undefined && this.strikethrough === undefined && this.fill === undefined && !this.setsBorders;
    }

    /** Whether it sets a line on any side. */
    get setsBorders(): boolean {
        return this.top !== undefined || this.right !== undefined || this.bottom !== undefined || this.left !== undefined;
    }

    /** This look, with each part it leaves taken from `later`: the first rule to set a part decides it (ADR-0770 section 2). */
    before(later: ConditionalLookParts): ConditionalLook {
        return new ConditionalLook({
            numberFormat: this.numberFormat ?? later.numberFormat,
            fontColour: this.fontColour ?? later.fontColour,
            bold: this.bold ?? later.bold,
            italic: this.italic ?? later.italic,
            underline: this.underline ?? later.underline,
            strikethrough: this.strikethrough ?? later.strikethrough,
            fill: this.fill ?? later.fill,
            top: this.top ?? later.top,
            right: this.right ?? later.right,
            bottom: this.bottom ?? later.bottom,
            left: this.left ?? later.left,
        });
    }

    /** Whether two looks set the same parts to the same. */
    equals(other: ConditionalLook): boolean {
        return same(this.numberFormat, other.numberFormat) && same(this.fontColour, other.fontColour) && this.bold === other.bold
            && this.italic === other.italic && this.underline === other.underline && this.strikethrough === other.strikethrough
            && same(this.fill, other.fill) && same(this.top, other.top) && same(this.right, other.right)
            && same(this.bottom, other.bottom) && same(this.left, other.left);
    }
}

function lineOrNone(side: BorderLine | undefined): BorderLine | undefined {
    return side?.isNone === true ? undefined : side;
}

/** Whether it shows something of its own on every number, and so has no look (ADR-0770, ADR-0772). */
function showsEveryNumber(condition: FormatCondition): boolean {
    return condition.kind === 'colourScale' || condition.kind === 'dataBar' || condition.kind === 'iconSet';
}

/** The places among the numbers of its ranges a condition names, in order: a scale's points, a bar's ends, an Icon Set's steps. @internal */
export function placesOf(condition: FormatCondition): readonly DataBarEnd[] {
    if (condition.kind === 'colourScale') return condition.points;
    if (condition.kind === 'dataBar') return [condition.bar.min, condition.bar.max];
    return condition.kind === 'iconSet' ? condition.icons.steps : [];
}

/** What a Conditional Format is besides its ranges and its condition. */
export interface ConditionalFormatOptions {
    /** What it shows; nothing unless given. A colour scale, a Data Bar and an Icon Set have no look of their own. */
    readonly look?: ConditionalLook | undefined;
    /** Excel's Stop If True: no rule after it is asked for a cell it holds on; not, unless `true`. */
    readonly stopIfTrue?: boolean | undefined;
}

/**
 * A Conditional Format (CONTEXT.md; ADR-0770): one rule of a Sheet, over one or more ranges. The Sheet holds them in the
 * order of their precedence, the first first.
 */
export class ConditionalFormat {
    /** The ranges it applies to, in the order given, each once. */
    readonly ranges: readonly CellRange[];

    /** What it asks of each cell; its Formulas as the engine writes them. */
    readonly condition: FormatCondition;

    /** What it shows on a cell the condition holds for; `ConditionalLook.none` for a colour scale, a Data Bar and an Icon Set. */
    readonly look: ConditionalLook;

    /** Whether no rule after it is asked for a cell it holds on. */
    readonly stopIfTrue: boolean;

    /** The top-left corner of its ranges taken together: the cell its relative References are written for. */
    readonly corner: CellAddress;

    #judged: Judging | undefined;

    /** The Formulas a colour scale's points, a Data Bar's ends and an Icon Set's steps stand at, parsed. */
    readonly #points = new Map<string, Judging>();

    private constructor(ranges: readonly CellRange[], condition: FormatCondition, look: ConditionalLook, stopIfTrue: boolean) {
        this.ranges = ranges;
        this.corner = cornerOf(ranges);
        this.condition = condition;
        this.look = look;
        this.stopIfTrue = stopIfTrue;
    }

    /**
     * A rule over `ranges`, checked. Throws a RangeError for no range, a rank outside Excel's 1 to 1000 (1 to 100 percent), a
     * colour scale of fewer than two or more than three points or a percent outside 0 to 100, a look or Stop If True on a
     * colour scale, a Data Bar or an Icon Set, and a Formula that names a Linked Table, which a rule cannot read; a FormulaSyntaxError for a Formula that
     * cannot be read; a TypeError for a condition that is not one.
     */
    static of(ranges: Iterable<CellRange>, condition: FormatCondition, options: ConditionalFormatOptions = {}): ConditionalFormat {
        const distinct = distinctRanges(ranges, 'A Conditional Format');
        const checked = checkedCondition(condition);
        const look = options.look ?? ConditionalLook.none;
        const stopIfTrue = options.stopIfTrue === true;
        if (showsEveryNumber(checked) && (!look.isEmpty || stopIfTrue)) {
            throw new RangeError('A colour scale, a Data Bar and an Icon Set have no look of their own, and stop no rule after them.');
        }
        return new ConditionalFormat(distinct, checked, look, stopIfTrue);
    }

    /** This rule with the parts given in place of its own; its Formulas are read as written for the ranges it then has. */
    with(parts: { readonly ranges?: Iterable<CellRange>; readonly condition?: FormatCondition } & ConditionalFormatOptions): ConditionalFormat {
        return ConditionalFormat.of(parts.ranges ?? this.ranges, parts.condition ?? this.condition,
            { look: 'look' in parts ? parts.look : this.look, stopIfTrue: 'stopIfTrue' in parts ? parts.stopIfTrue : this.stopIfTrue });
    }

    /** Whether its condition reads all the ranges it applies to: duplicates, top and bottom, the average, a colour scale, a Data Bar, an Icon Set. */
    get readsItsRanges(): boolean {
        const { kind } = this.condition;
        return kind === 'duplicate' || kind === 'unique' || kind === 'top' || kind === 'average' || showsEveryNumber(this.condition);
    }

    /**
     * The Formula that judges its condition for the cell at `corner`, as Excel writes it: `=NOT(ISERROR(SEARCH("late",B2)))`,
     * `=INT(B2)=TODAY()`; `undefined` for a condition that reads all its ranges, which no Formula of one cell judges.
     */
    get judgedBy(): string | undefined {
        return this.#judging()?.formula;
    }

    /** `judgedBy`, parsed. @internal */
    get judged(): Judging | undefined {
        return this.#judging();
    }

    /** The Formula of one of its places among the numbers, parsed. @internal */
    pointOf(formula: string): Judging {
        const known = this.#points.get(formula);
        if (known !== undefined) return known;
        const point = parsedFormula(formula);
        this.#points.set(formula, point);
        return point;
    }

    /** Every Formula it holds or is judged by, parsed: what its look waits on besides the cells it covers. @internal */
    get formulas(): Judging[] {
        const { judged } = this;
        const points = placesOf(this.condition).flatMap(place => (place.at === 'formula' ? [this.pointOf(place.formula)] : []));
        return judged === undefined ? points : [judged, ...points];
    }

    /** Whether it applies to the cell at `address`. */
    covers(address: CellAddress): boolean {
        return this.ranges.some(range => range.contains(address));
    }

    /** Whether two rules are the same condition and look over the same ranges in the same order. */
    equals(other: ConditionalFormat): boolean {
        return this.coversExactly(other.ranges) && this.#sameRule(other);
    }

    /** Whether its ranges are `ranges`, in the same order. @internal */
    coversExactly(ranges: readonly CellRange[]): boolean {
        return this.ranges.length === ranges.length && this.ranges.every((range, i) => range.equals(elementAt(ranges, i)));
    }

    /**
     * This rule over other ranges, asking of each cell what it asked before: its relative References follow the corner.
     * @internal
     */
    over(ranges: readonly CellRange[]): ConditionalFormat {
        const from = this.corner;
        const to = cornerOf(ranges);
        return ConditionalFormat.of(ranges, movedCondition(this.condition, to.row - from.row, to.column - from.column), { look: this.look, stopIfTrue: this.stopIfTrue });
    }

    /** Whether `other`, wherever it applies, asks of a cell what this rule would and shows the same there. @internal */
    saysAs(other: ConditionalFormat): boolean {
        return this.condition.kind === other.condition.kind && this.over(other.ranges).#sameRule(other);
    }

    /** This rule with its Formulas' References mapped as a cell's Formula's are (`Entry.rewrite`); this instance where nothing changed. @internal */
    rewritten(map: (reference: Reference) => Reference | undefined, requalify?: (sheet: string) => string | undefined): ConditionalFormat {
        const condition = mapFormulas(this.condition, formula => rewrittenFormula(formula, map, requalify));
        return condition === this.condition ? this : ConditionalFormat.of(this.ranges, condition, { look: this.look, stopIfTrue: this.stopIfTrue });
    }

    /** This rule after rows or columns are inserted or deleted (ADR-0770 section 4); `undefined` where no cell is left. @internal */
    restructured(edit: StructuralEdit, sheet: LocalReferences): ConditionalFormat | undefined {
        return restructuredRule<ConditionalFormat>(this, edit, sheet);
    }

    /** This rule with its look's Number Format as a document of `culture` opens it (`NumberFormat.openedIn`). @internal */
    openedIn(culture: Culture): ConditionalFormat {
        const { numberFormat } = this.look;
        const opened = numberFormat?.openedIn(culture);
        return opened === undefined || opened === numberFormat ? this
            : new ConditionalFormat(this.ranges, this.condition, new ConditionalLook({ numberFormat: opened }).before(this.look), this.stopIfTrue);
    }

    /** This rule without the cells of `cut`; this instance where it covered none, `undefined` where none is left. @internal */
    without(cut: CellRange): ConditionalFormat | undefined {
        return ruleWithout<ConditionalFormat>(this, cut);
    }

    #sameRule(other: ConditionalFormat): boolean {
        return this.stopIfTrue === other.stopIfTrue && this.look.equals(other.look) && sameCondition(this.condition, other.condition);
    }

    #judging(): Judging | undefined {
        if (this.#judged !== undefined) return this.#judged;
        const formula = judgingFormula(this.condition, this.corner.toString());
        if (formula === undefined) return undefined;
        this.#judged = parsedFormula(formula);
        return this.#judged;
    }
}

// The Formula Excel writes in the file for a condition on the cell alone, `cell` being the cell judged.
function judgingFormula(condition: FormatCondition, cell: string): string | undefined {
    switch (condition.kind) {
        case 'cell': return comparison(condition, cell);
        case 'text': {
            const { operator } = condition;
            const text = `"${condition.text.replaceAll('"', '""')}"`;
            switch (operator) {
                case 'contains': return `=NOT(ISERROR(SEARCH(${text},${cell})))`;
                case 'notContains': return `=ISERROR(SEARCH(${text},${cell}))`;
                case 'beginsWith': return `=LEFT(${cell},LEN(${text}))=${text}`;
                case 'endsWith': return `=RIGHT(${cell},LEN(${text}))=${text}`;
                default: return unreachable(operator);
            }
        }
        case 'date': return periodFormula(condition.period, cell);
        case 'blank': return `=LEN(TRIM(${cell}))=0`;
        case 'notBlank': return `=LEN(TRIM(${cell}))>0`;
        case 'error': return `=ISERROR(${cell})`;
        case 'notError': return `=NOT(ISERROR(${cell}))`;
        case 'formula': return condition.formula;
        case 'duplicate':
        case 'unique':
        case 'top':
        case 'average':
        case 'colourScale':
        case 'dataBar':
        case 'iconSet':
            return undefined;
        default: return unreachable(condition);
    }
}

// Between holds between the two operands whichever is the larger (ADR-0770 section 2).
function comparison(condition: FormatCondition & { readonly kind: 'cell' }, cell: string): string {
    const first = `(${condition.first.slice(1)})`;
    const second = condition.second === undefined ? '' : `(${condition.second.slice(1)})`;
    const between = `OR(AND(${cell}>=${first},${cell}<=${second}),AND(${cell}>=${second},${cell}<=${first}))`;
    switch (condition.operator) {
        case 'equal': return `=${cell}=${first}`;
        case 'notEqual': return `=${cell}<>${first}`;
        case 'greaterThan': return `=${cell}>${first}`;
        case 'lessThan': return `=${cell}<${first}`;
        case 'greaterThanOrEqual': return `=${cell}>=${first}`;
        case 'lessThanOrEqual': return `=${cell}<=${first}`;
        case 'between': return `=${between}`;
        case 'notBetween': return `=NOT(${between})`;
        default: return unreachable(condition.operator);
    }
}

function periodFormula(period: ConditionPeriod, cell: string): string {
    switch (period) {
        case 'yesterday': return `=INT(${cell})=TODAY()-1`;
        case 'today': return `=INT(${cell})=TODAY()`;
        case 'tomorrow': return `=INT(${cell})=TODAY()+1`;
        case 'last7Days': return `=AND(TODAY()-INT(${cell})<=6,INT(${cell})<=TODAY())`;
        case 'lastWeek': return `=AND(TODAY()-ROUNDDOWN(${cell},0)>=(WEEKDAY(TODAY())),TODAY()-ROUNDDOWN(${cell},0)<(WEEKDAY(TODAY())+7))`;
        case 'thisWeek': return `=AND(TODAY()-ROUNDDOWN(${cell},0)<=WEEKDAY(TODAY())-1,ROUNDDOWN(${cell},0)-TODAY()<=7-WEEKDAY(TODAY()))`;
        case 'nextWeek': return `=AND(ROUNDDOWN(${cell},0)-TODAY()>(7-WEEKDAY(TODAY())),ROUNDDOWN(${cell},0)-TODAY()<(15-WEEKDAY(TODAY())))`;
        case 'lastMonth': return `=AND(MONTH(${cell})=MONTH(EDATE(TODAY(),0-1)),YEAR(${cell})=YEAR(EDATE(TODAY(),0-1)))`;
        case 'thisMonth': return `=AND(MONTH(${cell})=MONTH(TODAY()),YEAR(${cell})=YEAR(TODAY()))`;
        case 'nextMonth': return `=AND(MONTH(${cell})=MONTH(EDATE(TODAY(),0+1)),YEAR(${cell})=YEAR(EDATE(TODAY(),0+1)))`;
        default: return unreachable(period);
    }
}

// The condition with each Formula it holds mapped; the same instance where none changed.
function mapFormulas(condition: FormatCondition, map: (formula: string) => string): FormatCondition {
    switch (condition.kind) {
        case 'cell': {
            const first = map(condition.first);
            const second = condition.second === undefined ? undefined : map(condition.second);
            return first === condition.first && second === condition.second ? condition
                : { kind: 'cell', operator: condition.operator, first, ...(second === undefined ? {} : { second }) };
        }
        case 'formula': {
            const formula = map(condition.formula);
            return formula === condition.formula ? condition : { kind: 'formula', formula };
        }
        case 'colourScale': {
            const points = condition.points.map(point => {
                if (point.at !== 'formula') return point;
                const formula = map(point.formula);
                return formula === point.formula ? point : { ...point, formula };
            });
            return points.every((point, i) => point === condition.points[i]) ? condition : { kind: 'colourScale', points };
        }
        case 'dataBar': {
            const bar = condition.bar.mapFormulas(map);
            return bar === condition.bar ? condition : { kind: 'dataBar', bar };
        }
        case 'iconSet': {
            const icons = condition.icons.mapFormulas(map);
            return icons === condition.icons ? condition : { kind: 'iconSet', icons };
        }
        case 'text':
        case 'date':
        case 'blank':
        case 'notBlank':
        case 'error':
        case 'notError':
        case 'duplicate':
        case 'unique':
        case 'top':
        case 'average':
            return condition;
        default: return unreachable(condition);
    }
}

function movedCondition(condition: FormatCondition, rows: number, columns: number): FormatCondition {
    return rows === 0 && columns === 0 ? condition
        : mapFormulas(condition, formula => rewrittenFormula(formula, reference => wrapReference(reference, rows, columns)));
}

function sameCondition(a: FormatCondition, b: FormatCondition): boolean {
    if (a.kind === 'cell' && b.kind === 'cell') return a.operator === b.operator && a.first === b.first && a.second === b.second;
    if (a.kind === 'text' && b.kind === 'text') return a.operator === b.operator && a.text === b.text;
    if (a.kind === 'date' && b.kind === 'date') return a.period === b.period;
    if (a.kind === 'top' && b.kind === 'top') return a.rank === b.rank && a.percent === b.percent && a.bottom === b.bottom;
    if (a.kind === 'average' && b.kind === 'average') return a.below === b.below && a.orEqual === b.orEqual;
    if (a.kind === 'formula' && b.kind === 'formula') return a.formula === b.formula;
    if (a.kind === 'colourScale' && b.kind === 'colourScale') {
        return a.points.length === b.points.length && a.points.every((point, i) => samePoint(point, elementAt(b.points, i)));
    }
    if (a.kind === 'dataBar' && b.kind === 'dataBar') return a.bar.equals(b.bar);
    if (a.kind === 'iconSet' && b.kind === 'iconSet') return a.icons.equals(b.icons);
    return a.kind === b.kind;
}

function samePoint(a: ColourScalePoint, b: ColourScalePoint): boolean {
    if (a.at !== b.at || !a.colour.equals(b.colour)) return false;
    if (a.at === 'formula' || b.at === 'formula') return a.at === b.at && 'formula' in a && 'formula' in b && a.formula === b.formula;
    return ('value' in a ? a.value : undefined) === ('value' in b ? b.value : undefined);
}

// ---- Checks, of what an untyped caller may hand ----

function checkedCondition(condition: FormatCondition): FormatCondition {
    // Checked as an untyped caller may hand it.
    const given: { readonly [part: string]: unknown } = { ...condition };
    const flag = (name: string): boolean => {
        const value = given[name];
        if (typeof value !== 'boolean') throw new TypeError(`A '${condition.kind}' condition says whether it is '${name}'.`);
        return value;
    };
    switch (condition.kind) {
        case 'cell': {
            const operator = oneOf(conditionOperators, given['operator'], 'operator');
            const first = checkedFormula(given['first']);
            if (operator !== 'between' && operator !== 'notBetween') {
                if (given['second'] !== undefined) throw new TypeError(`'${operator}' compares with one operand.`);
                return Object.freeze({ kind: 'cell', operator, first });
            }
            if (given['second'] === undefined) throw new TypeError(`'${operator}' compares with two operands.`);
            return Object.freeze({ kind: 'cell', operator, first, second: checkedFormula(given['second']) });
        }
        case 'text': {
            const operator = oneOf(conditionTextOperators, given['operator'], 'operator');
            const text = given['text'];
            if (typeof text !== 'string') throw new TypeError('A \'text\' condition names its text.');
            if (text === '') throw new RangeError('A \'text\' condition looks for a text that is not empty.');
            return Object.freeze({ kind: 'text', operator, text });
        }
        case 'date': return Object.freeze({ kind: 'date', period: oneOf(conditionPeriods, given['period'], 'period') });
        case 'blank':
        case 'notBlank':
        case 'error':
        case 'notError':
        case 'duplicate':
        case 'unique':
            return Object.freeze({ kind: condition.kind });
        case 'top': {
            const percent = flag('percent');
            const rank = given['rank'];
            const most = percent ? 100 : 1000;
            if (typeof rank !== 'number' || !Number.isInteger(rank) || rank < 1 || rank > most) throw new RangeError(`A '${percent ? 'percent' : 'top'}' rank is a whole number from 1 to ${String(most)}.`);
            return Object.freeze({ kind: 'top', rank, percent, bottom: flag('bottom') });
        }
        case 'average': return Object.freeze({ kind: 'average', below: flag('below'), orEqual: flag('orEqual') });
        case 'formula': return Object.freeze({ kind: 'formula', formula: checkedFormula(given['formula']) });
        case 'colourScale': {
            const points = given['points'];
            if (!Array.isArray(points)) throw new TypeError('A colour scale is its points.');
            if (points.length < 2 || points.length > 3) throw new RangeError('A colour scale has two points or three.');
            return Object.freeze({ kind: 'colourScale', points: Object.freeze(condition.points.map(checkedPoint)) });
        }
        case 'dataBar': {
            if (!(given['bar'] instanceof DataBar)) throw new TypeError('A \'dataBar\' condition is a DataBar.');
            return Object.freeze({ kind: 'dataBar', bar: condition.bar.mapFormulas(checkedFormula) });
        }
        case 'iconSet': {
            if (!(given['icons'] instanceof IconSet)) throw new TypeError('An \'iconSet\' condition is an IconSet.');
            return Object.freeze({ kind: 'iconSet', icons: condition.icons.mapFormulas(checkedFormula) });
        }
        default: throw new TypeError(`${JSON.stringify(given['kind'])} is no condition of a Conditional Format.`);
    }
}

function checkedPoint(point: ColourScalePoint): ColourScalePoint {
    if (!(point.colour instanceof CellColour) || point.colour.isAutomatic) throw new RangeError('A colour scale\'s point has a colour of its own.');
    switch (point.at) {
        case 'min':
        case 'max':
            return Object.freeze({ at: point.at, colour: point.colour });
        case 'number':
        case 'percent':
        case 'percentile':
            if (!Number.isFinite(point.value)) throw new RangeError('A colour scale\'s point stands at a finite number.');
            if (point.at !== 'number' && (point.value < 0 || point.value > 100)) throw new RangeError(`A colour scale's ${point.at} is from 0 to 100.`);
            return Object.freeze({ at: point.at, value: point.value, colour: point.colour });
        case 'formula': return Object.freeze({ at: 'formula', formula: checkedFormula(point.formula), colour: point.colour });
        default: throw new TypeError('A colour scale\'s point stands at min, max, a number, a percent, a percentile or a formula.');
    }
}

function checkedFormula(formula: unknown): string {
    return checkedRuleFormula(formula, 'A Conditional Format', 'ADR-0770');
}

function oneOf<T extends string>(all: readonly T[], given: unknown, what: string): T {
    const found = all.find(each => each === given);
    if (found === undefined) throw new TypeError(`${JSON.stringify(given)} is no ${what} of a Conditional Format's condition.`);
    return found;
}

function same<T extends { equals(other: T): boolean }>(a: T | undefined, b: T | undefined): boolean {
    return a === undefined || b === undefined ? a === b : a.equals(b);
}

/**
 * Whether what the rule says of a cell can move with a cell of another row (ADR-0770 section 3): it reads its ranges, a
 * cell of another row, another Sheet, the clock or a draw, or it sets a line on a side shared with another row.
 * @internal
 */
export function readsBeyondItsRow(rule: ConditionalFormat): boolean {
    if (rule.look.top !== undefined || rule.look.bottom !== undefined) return true;
    if (rule.judged === undefined) return true;
    const { node: judged } = rule.judged;
    // What a Defined Name stands for is anywhere (ADR-0832), and it may be defined yet.
    if (namesRead(judged).length > 0) return true;
    const { row } = rule.corner;
    for (const reference of judged.references()) {
        if (reference.sheetName !== undefined || reference.spilled || reference.shape === 'columns' || reference.shape === 'rows'
            || reference.row1Absolute || reference.row2Absolute || reference.row1 !== row || reference.row2 !== row) return true;
    }
    // A Custom Function answers another way when the application declares it, or says its data has come (ADR-0843).
    for (const call of judged.calls()) if (call.function === undefined || movesAlone.has(call.name)) return true;
    return false;
}

/** The functions whose answer moves though no cell they name does. */
const movesAlone = new Set(['TODAY', 'NOW', 'RAND', 'RANDBETWEEN', 'RANDARRAY', 'OFFSET', 'INDIRECT', 'SUBTOTAL', 'AGGREGATE']);

