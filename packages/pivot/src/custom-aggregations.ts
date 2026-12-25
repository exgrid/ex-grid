// The Custom Aggregations the Consumer offers (ADR-0888): what Value Field Settings… lists after Excel's own. Choosing one
// writes it whole into the layout, so the report needs the list no longer; the list is what may be chosen, never what is read.

import {
    pivotAggregations, pivotAggregationNameId, pivotCustomAggregation, pivotCustomAggregationsEqual, pivotExpressionReads, pivotNumberFormatProblem,
    type PivotAggregation, type PivotCustomAggregation, type PivotExpression, type PivotSourceFeatures, type PivotValueField,
} from '@ex-grid/pivot-engine';
import type { PivotAggregationChoice, PivotChoice } from './chrome';
import type { PivotScreenWords } from './words';

/** A Custom Aggregation the Consumer offers in Value Field Settings… (ADR-0888). */
export interface PivotOfferedAggregation {
    /** What it is called; no two of a list are alike. */
    readonly name: string;
    /** What it computes, as data. */
    readonly expression: PivotExpression;
    /** The Pivot Fields whose Value Fields it is offered on; left out, on every one. */
    readonly fields?: readonly string[];
    /** The number format a Value Field takes on choosing it, while the user has typed none; left out, it keeps its own. */
    readonly numberFormat?: string;
}

// A name and an expression given, neither read yet: `pivotCustomAggregation` refuses a name or an expression that is none.
function isOffer(given: unknown): given is PivotOfferedAggregation {
    return typeof given === 'object' && given !== null && 'name' in given && 'expression' in given;
}

/** `customAggregations` as a script may hand it: each a name given once and an expression that can be read. */
export function checkedCustomAggregations(given: unknown): void {
    if (given === undefined) return;
    if (!Array.isArray(given)) throw new TypeError('customAggregations is a list of Custom Aggregations, each a name and an expression (ADR-0888).');
    const names = new Set<string>();
    for (const offer of given as readonly unknown[]) {
        if (!isOffer(offer)) {
            throw new TypeError('A Custom Aggregation is a name and an expression (ADR-0888).');
        }
        const { name, expression, fields, numberFormat }: { [K in keyof PivotOfferedAggregation]: unknown } & PivotCustomAggregation = offer;
        pivotCustomAggregation({ name, expression });
        if (names.has(name)) throw new RangeError(`Two Custom Aggregations are named '${name}': a name names one (ADR-0888).`);
        names.add(name);
        if (fields !== undefined && !(Array.isArray(fields) && fields.every(field => typeof field === 'string'))) {
            throw new TypeError(`The Custom Aggregation '${name}' names the fields it is offered on in a list (ADR-0888).`);
        }
        if (numberFormat !== undefined) {
            const problem = typeof numberFormat === 'string' ? pivotNumberFormatProblem(numberFormat) : 'is not text';
            if (problem !== undefined) throw new TypeError(`The Custom Aggregation '${name}' has a number format that ${problem} (ADR-0888).`);
        }
    }
}

/** What a Value Field summarizes by: an Aggregation, or a Custom Aggregation in its place. */
export interface SummarizeBy {
    readonly aggregation: PivotAggregation;
    readonly custom: PivotCustomAggregation | undefined;
    readonly numberFormat: string | undefined;
}

/** The choices of "Summarize value field by" on one Value Field, and what each stands for; a calculated field's is Sum
 * alone (ADR-0914). */
export class SummarizeChoices {
    readonly choices: readonly PivotChoice<PivotAggregationChoice>[];
    /** The choice the Value Field stands on. */
    readonly held: PivotAggregationChoice;
    readonly #meant = new Map<string, SummarizeBy>();

    constructor(value: PivotValueField, offers: readonly PivotOfferedAggregation[], features: PivotSourceFeatures, words: PivotScreenWords, calculated: boolean) {
        const choices: PivotChoice<PivotAggregationChoice>[] = [];
        const add = (choice: PivotAggregationChoice, label: string, by: SummarizeBy): void => {
            const unanswered = unansweredBy(by, value.field, features);
            this.#meant.set(choice, by);
            choices.push(Object.freeze(unanswered === undefined
                ? { value: choice, label, enabled: true }
                : { value: choice, label, enabled: false, reason: words.fill('aggregation-not-offered', words.word(pivotAggregationNameId(unanswered))) }));
        };
        for (const aggregation of calculated ? ['sum'] as const : pivotAggregations) add(aggregation, words.word(pivotAggregationNameId(aggregation)), { aggregation, custom: undefined, numberFormat: undefined });
        const standing = value.customAggregation;
        let held: PivotAggregationChoice = value.aggregation;
        let named = false;
        for (const offer of calculated ? [] : offers) {
            const custom = pivotCustomAggregation({ name: offer.name, expression: offer.expression });
            const same = pivotCustomAggregationsEqual(custom, standing);
            if (!same && offer.fields !== undefined && !offer.fields.includes(value.field)) continue;
            const choice = `custom:${custom.name}` as const;
            add(choice, custom.name, { aggregation: value.aggregation, custom, numberFormat: offer.numberFormat });
            if (same) held = choice;
            else if (custom.name === standing?.name) named = true;
        }
        // One the layout carries and the list does not offer stays chosen: a report saved under an earlier list keeps its
        // figures until the user chooses another. Where the list has another of its name, the two are told apart.
        if (standing !== undefined && held === value.aggregation) {
            held = 'held';
            add(held, named ? words.fill('aggregation-as-saved', standing.name) : standing.name, { aggregation: value.aggregation, custom: standing, numberFormat: undefined });
        }
        this.held = held;
        this.choices = Object.freeze(choices);
    }

    /** What `choice` stands for; throws for one not listed. */
    of(choice: string): SummarizeBy {
        const by = this.#meant.get(choice);
        if (by === undefined) throw new RangeError(`'${choice}' is not an Aggregation the panel offers.`);
        return by;
    }
}

/** The first Aggregation `by` needs that the source does not answer; `undefined` where it answers all (ADR-0066). */
export function unansweredBy(by: SummarizeBy, field: string, features: PivotSourceFeatures): PivotAggregation | undefined {
    const needs = by.custom === undefined ? [by.aggregation] : pivotExpressionReads(by.custom.expression, field).map(read => read.aggregation);
    return needs.find(aggregation => !features.offers(aggregation));
}
