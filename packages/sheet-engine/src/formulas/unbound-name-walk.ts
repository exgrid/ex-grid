// The names a parsed Formula reads that nothing in it binds (C#'s UnboundNameWalk.cs; `Entry.unboundNames`):
// every name node of the tree the parser has already built, less those a `LET` binds and those a `LAMBDA` takes as
// parameters (ADR-0330 §4), and less a function named where a `LAMBDA` is asked for (`BYROW(A1:C2,SUM)`; ADR-0845).
import { equalsIgnoreCase } from '../dotnet';
import { mayNameFunction, namedFunction } from './lambda';
import type { Node } from './nodes';

/** The unbound names of a Formula, in the text's order, each once without regard to case. */
export function unboundNames(formula: Node): readonly string[] {
    const found: string[] = [];
    walk(formula, found);
    return distinctIgnoringCase(found);
}

/** The texts, each once without regard to case, the first spelling kept, in their order. */
export function distinctIgnoringCase(texts: readonly string[]): string[] {
    const kept: string[] = [];
    for (const text of texts) if (!kept.some(k => equalsIgnoreCase(k, text))) kept.push(text);
    return kept;
}

function walk(node: Node, found: string[]): void {
    switch (node.kind) {
        case 'name':
            if (node.binding === undefined) found.push(node.name);
            return;
        case 'let':
            for (const binding of node.bindings) walk(binding.value, found);
            walk(node.calculation, found);
            return;
        case 'lambda':
            walk(node.calculation, found);
            return;
        case 'invoke':
            for (const part of [node.callee, ...node.arguments]) walk(part, found);
            return;
        case 'function':
            node.arguments.forEach((argument, i) => {
                // A function named where a LAMBDA is asked for is Excel's, and no name a workbook defines (ADR-0845).
                if (!mayNameFunction(node, i) || argument.kind !== 'name' || argument.binding !== undefined || namedFunction(argument.name) === undefined) walk(argument, found);
            });
            return;
        case 'intersection':
        case 'range':
            walk(node.left, found);
            walk(node.right, found);
            return;
        case 'union':
            for (const part of node.parts) walk(part, found);
            return;
        case 'binary':
            // Along the chain of left operands in a loop: a chain of thousands of operators does not deepen the stack.
            for (const operand of node.operands()) walk(operand, found);
            return;
        case 'parentheses':
            walk(node.inner, found);
            return;
        case 'single':
        case 'unary':
        case 'percent':
            walk(node.operand, found);
            return;
        case 'number':
        case 'text':
        case 'boolean':
        case 'error':
        case 'array':
        case 'missing':
        case 'reference':
        case 'structuredReference':
            return;
        default:
            throw new Error(`Internal: ${String(node)} is no kind of node.`);
    }
}
