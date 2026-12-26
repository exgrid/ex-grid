// A function a LAMBDA wrote (ADR-0845; C#'s Lambda.cs): its syntax, and the names that were in scope where it stands.
import type { FunctionDefinition } from './function-definition';
import { findFunction } from './function-library';
import type { FunctionNode, LambdaNode, LetBinding } from './nodes';
import type { Operand } from './operand';

/** A binding's one Value, once it has been read (ADR-0181), or the argument a call gave a parameter. */
export interface BindingSlot {
    value: Operand | undefined;
}

/** What a `LAMBDA` evaluates to: called, its calculation reads the names of `scope`, wherever the call stands. */
export interface Lambda {
    readonly node: LambdaNode;
    readonly scope: ReadonlyMap<LetBinding, BindingSlot>;
}

/** The functions Excel takes by name where a `LAMBDA` is asked for: those `GROUPBY` offers. No other has been asked for here (ADR-0845). */
const named: ReadonlySet<string> = new Set([
    'SUM', 'PERCENTOF', 'AVERAGE', 'MEDIAN', 'COUNT', 'COUNTA', 'MAX', 'MIN', 'PRODUCT', 'ARRAYTOTEXT', 'CONCAT',
    'STDEV.S', 'STDEV.P', 'VAR.S', 'VAR.P', 'MODE.SNGL',
]);

/** The function `name` stands for where a `LAMBDA` is asked for (`BYROW(A1:C2,SUM)`), or `undefined`. */
export function namedFunction(name: string): FunctionDefinition | undefined {
    const definition = findFunction(name);
    return definition !== undefined && named.has(definition.name) ? definition : undefined;
}

/** Whether argument `index` of a call, from 0, may name a function: where a `LAMBDA` is asked for, and in the `HSTACK` that gives `GROUPBY` several (ADR-0846). */
export function mayNameFunction(call: FunctionNode, index: number): boolean {
    if (call.function === undefined) return false;
    switch (call.function.name) {
        case 'BYROW': case 'BYCOL': return index === 1;
        case 'REDUCE': case 'SCAN': case 'MAKEARRAY': case 'GROUPBY': return index === 2;
        case 'PIVOTBY': return index === 3;
        case 'MAP': return index === call.arguments.length - 1;
        case 'HSTACK': return true;
        default: return false;
    }
}
