// The calculated fields of a layout (ADR-0914): each a name and a formula the user wrote over the sums of fields. A Value Field
// of one computes the formula, every calculated field it reads written out in its place. The C# engine's PivotCalculatedField.

import { checkedExpression, expressionReads, expressionSize, usesLaterOperations, withReads, type PivotExpression } from '../aggregates/expression';
import { readPivotFormula } from '../aggregates/formula';
import { foldedText } from '../text/casing';
import { defined } from '../must';
import type { PivotLayout, PivotValueField } from './pivot-layout';

/** A calculated field of a layout (ADR-0914): it stands in Values, and computes its formula over the sums of each cell's own
 * records. */
export interface PivotCalculatedField {
    /** What it is called, on one line; a Value Field places it by this name. */
    readonly name: string;
    /** Its formula, beginning with `=`, each field in it by its name: `=Profit/Revenue`. */
    readonly formula: string;
}

/** The most parts a formula comes to once every calculated field it reads is written out: a guard on the time a cell takes. */
const mostParts = 1000;

const expressions = new WeakMap<PivotCalculatedField, PivotExpression>();

function expressionOf(field: PivotCalculatedField): PivotExpression {
    const known = expressions.get(field);
    if (known !== undefined) return known;
    // One a caller wrote into a layout by hand is read here, and refused as the reader refuses it.
    const checked = pivotCalculatedField(field);
    return defined(expressions.get(checked), `the calculated field '${field.name}' was read`);
}

/**
 * A calculated field, checked and frozen.
 * @throws TypeError The name is empty or more than one line, or the formula cannot be read, which the message says why.
 */
export function pivotCalculatedField(input: PivotCalculatedField): PivotCalculatedField {
    const { name, formula } = input;
    if (typeof name !== 'string' || name.trim() === '' || /[\r\n\t]/u.test(name)) throw new TypeError('A calculated field has a name, on one line (ADR-0914).');
    const reading = readPivotFormula(formula);
    if ('refusal' in reading) throw new TypeError(`The formula of the calculated field '${name}' is refused: ${reading.says} (ADR-0914).`);
    const field = Object.freeze({ name, formula });
    expressions.set(field, reading.expression);
    return field;
}

/** The calculated fields of a layout, checked and frozen, no two of one name. */
export function pivotCalculatedFields(inputs: readonly PivotCalculatedField[]): readonly PivotCalculatedField[] {
    if (!Array.isArray(inputs)) throw new TypeError('The calculated fields of a layout are a list (ADR-0914).');
    const taken = new Set<string>();
    return Object.freeze((inputs as readonly PivotCalculatedField[]).map(input => {
        const field = pivotCalculatedField(input);
        const folded = foldedText(field.name);
        if (taken.has(folded)) throw new TypeError(`Two calculated fields are named '${field.name}' (ADR-0914).`);
        taken.add(folded);
        return field;
    }));
}

/** Whether two lists of calculated fields are one, name by name and formula by formula as it is written. */
export function calculatedFieldsEqual(a: readonly PivotCalculatedField[] | undefined, b: readonly PivotCalculatedField[] | undefined): boolean {
    if (a === undefined || b === undefined) return a === b;
    return a.length === b.length && a.every((field, i) => field.name === b[i]?.name && field.formula === b[i].formula);
}

/** The calculated field of that name. */
export function calculatedNamed(fields: readonly PivotCalculatedField[] | undefined, name: string): PivotCalculatedField | undefined {
    return fields?.find(field => field.name === name);
}

// Each calculated field with every other it reads written out, or the sentence that says why it cannot be.
type WrittenOut = ReadonlyMap<string, { readonly expression: PivotExpression } | { readonly problem: string }>;

const writtenOut = new WeakMap<readonly PivotCalculatedField[], WrittenOut>();

function writeOut(fields: readonly PivotCalculatedField[]): WrittenOut {
    const known = writtenOut.get(fields);
    if (known !== undefined) return known;
    const done = new Map<string, { readonly expression: PivotExpression; readonly size: number } | { readonly problem: string }>();
    const visit = (field: PivotCalculatedField, above: readonly string[]): { readonly expression: PivotExpression; readonly size: number } | { readonly problem: string } => {
        const held = done.get(field.name);
        if (held !== undefined) return held;
        if (above.includes(field.name)) return { problem: `The calculated field '${field.name}' reads itself: ${[...above.slice(above.indexOf(field.name)), field.name].join(', ')} (ADR-0914).` };
        const own = expressionOf(field);
        let problem: string | undefined;
        let size = expressionSize(own);
        for (const { field: read } of expressionReads(own, field.name)) {
            const other = calculatedNamed(fields, read);
            if (other === undefined || problem !== undefined) continue;
            const inner = visit(other, [...above, field.name]);
            if ('problem' in inner) problem = inner.problem;
            else size += inner.size - 1;
        }
        if (problem === undefined && size > mostParts) problem = `The calculated field '${field.name}' comes to over ${mostParts} parts with those it reads (ADR-0914).`;
        let answer: { readonly expression: PivotExpression; readonly size: number } | { readonly problem: string };
        if (problem === undefined) {
            const whole = withReads(own, (sum, read) => {
                const inner = done.get(read);
                return inner === undefined || 'problem' in inner ? sum : inner.expression;
            });
            try {
                answer = { expression: checkedExpression(whole), size };
            } catch (error) { // oxlint-disable-line ex-grid/no-catch -- one too deep once written out is refused by its name
                if (!(error instanceof RangeError)) throw error;
                answer = { problem: `The calculated field '${field.name}' nests over 32 deep with those it reads (ADR-0914).` };
            }
        } else answer = { problem };
        done.set(field.name, answer);
        return answer;
    };
    for (const field of fields) visit(field, []);
    if (Object.isFrozen(fields)) writtenOut.set(fields, done);
    return done;
}

/** Why a calculated field cannot be computed whatever fields there are: it reads itself, or is too large; or `undefined`. */
export function calculatedProblem(fields: readonly PivotCalculatedField[], name: string): string | undefined {
    const out = defined(writeOut(fields).get(name), `the calculated field '${name}'`);
    return 'problem' in out ? out.problem : undefined;
}

/** The fields of the source a calculated field reads, itself or through another, each once. */
export function calculatedReads(fields: readonly PivotCalculatedField[], name: string): readonly string[] {
    const out = defined(writeOut(fields).get(name), `the calculated field '${name}'`);
    return 'problem' in out ? [] : [...new Set(expressionReads(out.expression, name).map(({ field }) => field))];
}

/** The calculated fields whose own formula names `name`. */
export function calculatedReading(fields: readonly PivotCalculatedField[], name: string): readonly PivotCalculatedField[] {
    return fields.filter(field => expressionReads(expressionOf(field), field.name).some(read => read.field === name));
}

/** What a Value Field computes in place of an Aggregation: its Custom Aggregation's expression, or its calculated field's
 * formula; `undefined` for an Aggregation. */
export function computedBy(layout: Pick<PivotLayout, 'calculatedFields'>, value: Pick<PivotValueField, 'field' | 'customAggregation'>): PivotExpression | undefined {
    if (value.customAggregation !== undefined) return value.customAggregation.expression;
    const fields = layout.calculatedFields;
    if (fields === undefined || calculatedNamed(fields, value.field) === undefined) return undefined;
    const out = defined(writeOut(fields).get(value.field), `the calculated field '${value.field}'`);
    if ('problem' in out) throw new Error(out.problem);
    return out.expression;
}

/** Whether a layout says what a reader of version 8 cannot (ADR-0914): a calculated field, or an operation it brought. */
export function saysCalculated(layout: PivotLayout): boolean {
    return layout.calculatedFields !== undefined
        || layout.values.some(({ customAggregation }) => customAggregation !== undefined && usesLaterOperations(customAggregation.expression));
}
