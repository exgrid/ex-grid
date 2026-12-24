// What a Sheet's Conditional Formats show on each cell (C#'s ConditionalJudge.cs; ADR-0770 section 2): every rule judged
// against the Values one recalculation left, a cell's when it is first asked for, a rule's ranges once.
import { CellAddress } from './cell-address';
import { CellColour, CellFill } from './cell-format';
import type { CellRange } from './cell-range';
import { ConditionalLook, type ColourScalePoint, type ConditionalFormat, type FormatCondition } from './conditional-format';
import { parseNumber } from './constant-parser';
import type { Culture } from './culture';
import { approximatelyEqual, atFifteenDigits } from './formulas/arithmetic';
import type { Node } from './formulas/nodes';
import { textEqualityKey } from './formulas/text-order';
import { defined, elementAt, unreachable } from './must';
import type { Value } from './value';

/** The Sheet as its rules read it, once a recalculation has published every Value. @internal */
export interface JudgedSheet {
    /** The culture its text is read as numbers under. */
    readonly culture: Culture;

    /** The cell's Value, or `undefined` for a blank. */
    getValue(address: CellAddress): Value | undefined;

    /** The Values of the cells in `ranges` that are not blank, each cell once, in row-major order. */
    valuesIn(ranges: readonly CellRange[]): Value[];

    /**
     * What a rule's Formula answers for the cell at `at`, its relative References moved `rows` down and `columns` across
     * from where they are written; `undefined` where it waits for data, meets a cycle or is refused.
     */
    ruleAnswer(formula: Node, at: CellAddress, rows: number, columns: number): Value | undefined;
}

/** A colour scale's points with where each stands, in the order of the points; `undefined` where one stands nowhere. */
type Scale = readonly { readonly at: number; readonly colour: CellColour }[] | undefined;

/** What a rule that reads its ranges has gathered from them. */
type Gathered =
    | { readonly kind: 'counts'; readonly counts: ReadonlyMap<string, number> }
    | { readonly kind: 'threshold'; readonly threshold: number | undefined }
    | { readonly kind: 'average'; readonly average: number | undefined }
    | { readonly kind: 'scale'; readonly scale: Scale };

/** Judges the Conditional Formats of one Sheet as it stands: a Sheet that has changed is judged by a new one. @internal */
export class ConditionalJudge {
    readonly #sheet: JudgedSheet;
    readonly #rules: readonly ConditionalFormat[];
    readonly #looks = new Map<number, ConditionalLook>();
    readonly #gathered = new Map<ConditionalFormat, Gathered>();

    constructor(sheet: JudgedSheet, rules: readonly ConditionalFormat[]) {
        this.#sheet = sheet;
        this.#rules = rules;
    }

    /** What the rules show on the cell at `address`: each part from the first rule that holds and sets it, down to one that stops. */
    lookAt(address: CellAddress): ConditionalLook {
        const known = this.#looks.get(address.key);
        if (known !== undefined) return known;
        let look = ConditionalLook.none;
        for (const rule of this.#rules) {
            if (!rule.covers(address)) continue;
            const shown = this.#shown(rule, address);
            if (shown === undefined) continue;
            look = look.isEmpty ? shown : look.before(shown);
            if (rule.stopIfTrue) break;
        }
        this.#looks.set(address.key, look);
        return look;
    }

    /** What one rule shows on a cell it covers, or `undefined` where its condition does not hold. */
    #shown(rule: ConditionalFormat, address: CellAddress): ConditionalLook | undefined {
        const { condition } = rule;
        switch (condition.kind) {
            case 'colourScale': {
                const value = this.#sheet.getValue(address);
                if (value?.kind !== 'number') return undefined;
                const { scale } = this.#gather(rule, 'scale');
                return scale === undefined ? undefined : new ConditionalLook({ fill: CellFill.solid(colourOn(scale, value.number)) });
            }
            case 'duplicate':
            case 'unique': {
                const key = this.#keyOf(this.#sheet.getValue(address));
                if (key === undefined) return undefined;
                const count = defined(this.#gather(rule, 'counts').counts.get(key), 'the count of a Value the rule covers');
                return (condition.kind === 'unique') === (count === 1) ? rule.look : undefined;
            }
            case 'top': {
                const value = this.#sheet.getValue(address);
                if (value?.kind !== 'number') return undefined;
                const threshold = defined(this.#gather(rule, 'threshold').threshold, 'the last number of a rule that covers one');
                return (condition.bottom ? value.number <= threshold : value.number >= threshold) ? rule.look : undefined;
            }
            case 'average': {
                const value = this.#sheet.getValue(address);
                if (value?.kind !== 'number') return undefined;
                const average = defined(this.#gather(rule, 'average').average, 'the average of a rule that covers a number');
                const holds = approximatelyEqual(value.number, average) ? condition.orEqual
                    : condition.below ? value.number < average : value.number > average;
                return holds ? rule.look : undefined;
            }
            case 'error':
            case 'notError': {
                // Every Error Value the cell shows, #CIRC! and a refusal among them; one that waits is not one yet (ADR-0770 section 2).
                const value = this.#sheet.getValue(address);
                if (value?.isError === true && value.error === '#GETTING_DATA') return undefined;
                return (value?.isError === true) === (condition.kind === 'error') ? rule.look : undefined;
            }
            case 'cell':
            case 'text':
            case 'date':
            case 'blank':
            case 'notBlank':
            case 'formula': {
                const { corner } = rule;
                const answer = this.#sheet.ruleAnswer(defined(rule.judged, 'the Formula of a rule judged on each cell'), address,
                    address.row - corner.row, address.column - corner.column);
                const holds = answer?.kind === 'boolean' ? answer.boolean : answer?.kind === 'number' && answer.number !== 0;
                return holds ? rule.look : undefined;
            }
            default: return unreachable(condition);
        }
    }

    #gather<K extends Gathered['kind']>(rule: ConditionalFormat, kind: K): Gathered & { readonly kind: K } {
        let gathered = this.#gathered.get(rule);
        if (gathered === undefined) {
            gathered = this.#gatherNow(rule, rule.condition);
            this.#gathered.set(rule, gathered);
        }
        if (!isKind(gathered, kind)) throw new Error(`Internal: a rule that gathers ${gathered.kind} was asked for ${kind}.`);
        return gathered;
    }

    #gatherNow(rule: ConditionalFormat, condition: FormatCondition): Gathered {
        const values = this.#sheet.valuesIn(rule.ranges);
        if (condition.kind === 'duplicate' || condition.kind === 'unique') {
            const counts = new Map<string, number>();
            for (const value of values) {
                const key = this.#keyOf(value);
                if (key === undefined) continue;
                const before = counts.get(key);
                counts.set(key, before === undefined ? 1 : before + 1);
            }
            return { kind: 'counts', counts };
        }
        const numbers = values.filter(value => value.kind === 'number').map(value => value.number);
        switch (condition.kind) {
            case 'average': {
                let sum = 0;
                for (const number of numbers) sum += number;
                return { kind: 'average', average: numbers.length === 0 ? undefined : sum / numbers.length };
            }
            case 'top': {
                const sorted = numbers.toSorted((a, b) => (condition.bottom ? a - b : b - a));
                // N percent is the whole part of that share of the numbers, and at least one.
                const rank = condition.percent ? Math.max(1, Math.floor((sorted.length * condition.rank) / 100)) : condition.rank;
                return { kind: 'threshold', threshold: sorted[Math.min(rank, sorted.length) - 1] };
            }
            case 'colourScale': return { kind: 'scale', scale: this.#scaleOf(rule, condition.points, numbers.toSorted((a, b) => a - b)) };
            case 'cell':
            case 'text':
            case 'date':
            case 'blank':
            case 'notBlank':
            case 'error':
            case 'notError':
            case 'formula':
                throw new Error(`Internal: a '${condition.kind}' condition reads the cell alone.`);
            default: return unreachable(condition.kind);
        }
    }

    // Where each point stands among the numbers, ascending. A Formula that answers no number places no point, and the scale shows nothing.
    #scaleOf(rule: ConditionalFormat, points: readonly ColourScalePoint[], numbers: readonly number[]): Scale {
        const lowest = elementAt(numbers, 0);
        const highest = elementAt(numbers, numbers.length - 1);
        const scale: { at: number; colour: CellColour }[] = [];
        for (const point of points) {
            let at: number;
            switch (point.at) {
                case 'min': at = lowest; break;
                case 'max': at = highest; break;
                case 'number': at = point.value; break;
                case 'percent': at = lowest + ((highest - lowest) * point.value) / 100; break;
                case 'percentile': at = percentile(numbers, point.value); break;
                case 'formula': {
                    const answer = this.#sheet.ruleAnswer(rule.nodeOf(point.formula), rule.corner, 0, 0);
                    if (answer?.kind !== 'number') return undefined;
                    at = answer.number;
                    break;
                }
                default: return unreachable(point);
            }
            scale.push({ at, colour: point.colour });
        }
        return scale;
    }

    // What makes two Values the same to COUNTIF: numbers at Excel's fifteen digits, text without regard to case and as the
    // number it reads as, booleans and Error Values as they are. None for a blank, or a cell that waits, is refused or is in a cycle.
    #keyOf(value: Value | undefined): string | undefined {
        if (value === undefined || value.isRefused) return undefined;
        switch (value.kind) {
            case 'number': return numberKey(value.number);
            case 'text': {
                const number = parseNumber(value.text, this.#sheet.culture);
                return number === undefined ? `t${textEqualityKey(value.text)}` : numberKey(number);
            }
            case 'boolean': return value.boolean ? 'true' : 'false';
            case 'error': return value.error === '#GETTING_DATA' || value.error === '#CIRC!' ? undefined : value.error;
            default: return unreachable(value.kind);
        }
    }
}

function isKind<K extends Gathered['kind']>(gathered: Gathered, kind: K): gathered is Gathered & { readonly kind: K } {
    return gathered.kind === kind;
}

function numberKey(number: number): string {
    return `n${String(atFifteenDigits(number))}`;
}

// PERCENTILE.INC over ascending numbers, one of them at least.
function percentile(numbers: readonly number[], percent: number): number {
    const rank = (percent / 100) * (numbers.length - 1);
    const below = Math.floor(rank);
    const low = elementAt(numbers, below);
    return below + 1 < numbers.length ? low + (elementAt(numbers, below + 1) - low) * (rank - below) : low;
}

// The colour of a number on a scale: the first point's at it or below it, the last's at it or above it, and between two
// points as far between their colours as the number is between them.
function colourOn(scale: NonNullable<Scale>, number: number): CellColour {
    const first = elementAt(scale, 0);
    const last = elementAt(scale, scale.length - 1);
    if (number <= first.at) return first.colour;
    if (number >= last.at) return last.colour;
    for (let i = 1; i < scale.length; i++) {
        const from = elementAt(scale, i - 1);
        const to = elementAt(scale, i);
        if (number > to.at && i < scale.length - 1) continue;
        if (to.at <= from.at) return to.colour;
        const share = Math.min(1, Math.max(0, (number - from.at) / (to.at - from.at)));
        const part = (shift: number): number => {
            const low = (from.colour.rgb >> shift) & 0xFF;
            const high = (to.colour.rgb >> shift) & 0xFF;
            return Math.floor(low + (high - low) * share + 0.5);
        };
        return CellColour.fromParts(part(16), part(8), part(0));
    }
    throw new Error('Internal: a number between a scale\'s points is between two of them.');
}
