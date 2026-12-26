// What a Sheet's Conditional Formats show on each cell (C#'s ConditionalJudge.cs; ADR-0770 section 2): every rule judged
// against the Values one recalculation left, a cell's when it is first asked for, a rule's ranges once.
import { CellAddress } from './cell-address';
import { CellColour, CellFill } from './cell-format';
import type { CellRange } from './cell-range';
import { ConditionalLook, placesOf, type ColourScalePoint, type ConditionalFormat, type FormatCondition } from './conditional-format';
import { parseNumber } from './constant-parser';
import type { Culture } from './culture';
import { placedBar, type DataBar, type ShownDataBar } from './data-bar';
import { approximatelyEqual, atFifteenDigits } from './formulas/arithmetic';
import { textEqualityKey } from './formulas/text-order';
import type { IconSet, SetIcon } from './icon-set';
import { defined, elementAt, unreachable } from './must';
import type { Judging } from './ranged-rule';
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
    ruleAnswer(formula: Judging, at: CellAddress, rows: number, columns: number): Value | undefined;
}

/** What a Sheet's Conditional Formats draw in a cell besides its text (ADR-0772 section 4). */
export interface ShownDrawing {
    /** The bar of the first Data Bar that shows one on the cell, or `undefined`. */
    readonly bar: ShownDataBar | undefined;
    /** The icon of the first Icon Set that decides the cell, or `undefined`, which that Icon Set may say too. */
    readonly icon: SetIcon | undefined;
    /** Whether the cell's number is shown: not where the Data Bar or the Icon Set that decides hides it. */
    readonly showsValue: boolean;
}

/** What the rules show on one cell. */
interface Shown {
    readonly look: ConditionalLook;
    readonly drawing: ShownDrawing | undefined;
}

const nothing: Shown = { look: ConditionalLook.none, drawing: undefined };

/** What a rule that reads its ranges has gathered from them. */
type Gathered =
    | { readonly kind: 'counts'; readonly counts: ReadonlyMap<string, number> }
    | { readonly kind: 'threshold'; readonly threshold: number | undefined }
    | { readonly kind: 'average'; readonly average: number | undefined }
    // Where each place its condition names stands, in their order; `undefined` where one stands nowhere.
    | { readonly kind: 'places'; readonly places: readonly number[] | undefined };

/** Judges the Conditional Formats of one Sheet as it stands: a Sheet that has changed is judged by a new one. @internal */
export class ConditionalJudge {
    readonly #sheet: JudgedSheet;
    readonly #rules: readonly ConditionalFormat[];
    readonly #shown = new Map<number, Shown>();
    readonly #gathered = new Map<ConditionalFormat, Gathered>();

    constructor(sheet: JudgedSheet, rules: readonly ConditionalFormat[]) {
        this.#sheet = sheet;
        this.#rules = rules;
    }

    /** What the rules show on the cell at `address`: each part from the first rule that holds and sets it, down to one that stops. */
    lookAt(address: CellAddress): ConditionalLook {
        return this.#shownAt(address).look;
    }

    /** What the rules draw in the cell at `address`, or `undefined` for nothing: the first Data Bar's and the first Icon Set's, down to a rule that stops. */
    drawingAt(address: CellAddress): ShownDrawing | undefined {
        return this.#shownAt(address).drawing;
    }

    #shownAt(address: CellAddress): Shown {
        const known = this.#shown.get(address.key);
        if (known !== undefined) return known;
        let look = ConditionalLook.none;
        let bar: { readonly shown: ShownDataBar; readonly showsValue: boolean } | undefined;
        let icon: { readonly shown: SetIcon | undefined; readonly showsValue: boolean } | undefined;
        for (const rule of this.#rules) {
            if (!rule.covers(address)) continue;
            const { condition } = rule;
            if (condition.kind === 'dataBar') {
                const shown = bar === undefined ? this.#barOn(rule, condition.bar, address) : undefined;
                if (shown !== undefined) bar = { shown, showsValue: condition.bar.showsValue };
                continue;
            }
            if (condition.kind === 'iconSet') {
                const step = icon === undefined ? this.#stepOn(rule, condition.icons, address) : undefined;
                if (step !== undefined) icon = { shown: condition.icons.iconAt(step), showsValue: condition.icons.showsValue };
                continue;
            }
            const shown = this.#lookOf(rule, address);
            if (shown === undefined) continue;
            look = look.isEmpty ? shown : look.before(shown);
            if (rule.stopIfTrue) break;
        }
        const drawing = bar === undefined && icon === undefined ? undefined
            : Object.freeze({ bar: bar?.shown, icon: icon?.shown, showsValue: bar?.showsValue !== false && icon?.showsValue !== false });
        const shown = look.isEmpty && drawing === undefined ? nothing : { look, drawing };
        this.#shown.set(address.key, shown);
        return shown;
    }

    /** The bar of a cell a Data Bar covers, or `undefined` for a cell of no number, or ends that place none. */
    #barOn(rule: ConditionalFormat, bar: DataBar, address: CellAddress): ShownDataBar | undefined {
        const value = this.#sheet.getValue(address);
        if (value?.kind !== 'number') return undefined;
        const { places } = this.#gather(rule, 'places');
        return places === undefined ? undefined : placedBar(bar, value.number, elementAt(places, 0), elementAt(places, 1));
    }

    /** The last step the number of a cell an Icon Set covers has reached, 0 for none; `undefined` for a cell of no number, or a step that stands nowhere. */
    #stepOn(rule: ConditionalFormat, icons: IconSet, address: CellAddress): number | undefined {
        const value = this.#sheet.getValue(address);
        if (value?.kind !== 'number') return undefined;
        const { number } = value;
        const { places } = this.#gather(rule, 'places');
        if (places === undefined) return undefined;
        return 1 + icons.steps.findLastIndex((step, i) => {
            const place = elementAt(places, i);
            return approximatelyEqual(number, place) ? step.orEqual !== false : number > place;
        });
    }

    /** What a rule that sets a look shows on a cell it covers, or `undefined` where its condition does not hold. */
    #lookOf(rule: ConditionalFormat, address: CellAddress): ConditionalLook | undefined {
        const { condition } = rule;
        switch (condition.kind) {
            case 'dataBar':
            case 'iconSet':
                throw new Error(`Internal: a '${condition.kind}' condition sets no look.`);
            case 'colourScale': {
                const value = this.#sheet.getValue(address);
                if (value?.kind !== 'number') return undefined;
                const { places } = this.#gather(rule, 'places');
                return places === undefined ? undefined : new ConditionalLook({ fill: CellFill.solid(colourOn(condition.points, places, value.number)) });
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
            case 'colourScale':
            case 'dataBar':
            case 'iconSet':
                return { kind: 'places', places: this.#placesOf(rule, numbers.toSorted((a, b) => a - b)) };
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

    // Where each place the rule's condition names stands among the numbers, ascending. A Formula that answers no number
    // stands nowhere, and the rule shows nothing.
    #placesOf(rule: ConditionalFormat, numbers: readonly number[]): readonly number[] | undefined {
        const lowest = elementAt(numbers, 0);
        const highest = elementAt(numbers, numbers.length - 1);
        const places: number[] = [];
        for (const place of placesOf(rule.condition)) {
            switch (place.at) {
                // Only a Data Bar has one: its first end is the low one.
                case 'auto': places.push(places.length === 0 ? Math.min(0, lowest) : Math.max(0, highest)); break;
                case 'min': places.push(lowest); break;
                case 'max': places.push(highest); break;
                case 'number': places.push(place.value); break;
                case 'percent': places.push(lowest + ((highest - lowest) * place.value) / 100); break;
                case 'percentile': places.push(percentile(numbers, place.value)); break;
                case 'formula': {
                    const answer = this.#sheet.ruleAnswer(rule.pointOf(place.formula), rule.corner, 0, 0);
                    if (answer?.kind !== 'number') return undefined;
                    places.push(answer.number);
                    break;
                }
                default: return unreachable(place);
            }
        }
        return places;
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

// The colour of a number on a scale whose points stand at `places`: the first point's at it or below it, the last's at it
// or above it, and between two points as far between their colours as the number is between them.
function colourOn(points: readonly ColourScalePoint[], places: readonly number[], number: number): CellColour {
    const last = points.length - 1;
    if (number <= elementAt(places, 0)) return elementAt(points, 0).colour;
    if (number >= elementAt(places, last)) return elementAt(points, last).colour;
    for (let i = 1; i <= last; i++) {
        const low = elementAt(places, i - 1);
        const high = elementAt(places, i);
        if (number > high && i < last) continue;
        const { colour: from } = elementAt(points, i - 1);
        const { colour: to } = elementAt(points, i);
        if (high <= low) return to;
        const share = Math.min(1, Math.max(0, (number - low) / (high - low)));
        const part = (shift: number): number => {
            const start = (from.rgb >> shift) & 0xFF;
            const end = (to.rgb >> shift) & 0xFF;
            return Math.floor(start + (end - start) * share + 0.5);
        };
        return CellColour.fromParts(part(16), part(8), part(0));
    }
    throw new Error('Internal: a number between a scale\'s points is between two of them.');
}
