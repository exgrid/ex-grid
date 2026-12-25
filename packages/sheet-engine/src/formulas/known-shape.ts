// The shape of the array a refused Formula would spill, where its text alone settles it, whatever Values it reads
// (C#'s KnownShape.cs; 2026-10-13, decided with the user: a refused Anchor whose array shape is known spills
// refusals over that shape). Excel's array has that shape whatever the refused Values are, so each cell of it reads
// as refused; where the shape could depend on a Value, nothing is known and nothing spills.
//
// Known: a constant (one Value); a Reference the text names to a rectangle of this Sheet, not a Spill Range (`A1#`)
// and not one that names another Sheet or a Linked Table; an operator over those, which Excel applies to each Value
// and pairs by the larger extent, as the evaluator does; `TRANSPOSE` of a known shape; and a call whose every
// argument is one Value, of a function that cannot give a Reference or an array from one Value (not `SEQUENCE`, nor
// `INDIRECT`, `OFFSET` and the others that can give a Reference), or whose arguments that are applied to each Value of an
// array (`liftedAs`, ADR-0836) have known shapes, paired as an operator's are. Not known, among the rest: `FILTER` and `UNIQUE`,
// whose extent depends on the Values; `SORT` and `SORTBY`, which may answer one Error Value for an argument they
// refuse; `LET`; and a function given an array where it reads the whole of it as one.
import { equalsIgnoreCase } from '../dotnet';
import type { FunctionDefinition } from './function-definition';
import { arrayFromOneValue, liftedAs, makesArray, takenAs } from './lifting';
import type { FunctionNode, Node } from './nodes';
import type { Reference } from './reference';
import { ValueArray } from './value-array';

/** An array's extent. */
export interface Shape {
    readonly rows: number;
    readonly columns: number;
}

const one: Shape = { rows: 1, columns: 1 };

const pairedOperators = new Set(['+', '-', '*', '/', '^', '&', '=', '<>', '<', '>', '<=', '>=']);

/** The shape, or `undefined` where the text does not settle it. */
export function knownShape(node: Node, isLocal: (reference: Reference) => boolean, isCustom: (name: string) => boolean): Shape | undefined {
    switch (node.kind) {
        case 'number':
        case 'text':
        case 'boolean':
        case 'error':
        case 'missing':
            return one;
        case 'array':
            return { rows: node.array.rows, columns: node.array.columns };
        case 'single':
            return one;
        case 'reference': {
            const reference = node.reference;
            if (reference.spilled || reference.isThreeD || !isLocal(reference)) return undefined;
            const area = reference.area;
            return area.rows * area.columns <= ValueArray.mostCells ? { rows: area.rows, columns: area.columns } : undefined;
        }
        case 'parentheses':
            return knownShape(node.inner, isLocal, isCustom);
        case 'unary':
        case 'percent':
            return knownShape(node.operand, isLocal, isCustom);
        case 'binary': {
            // Along the chain of left operands in a loop, left to right: a long chain does not deepen the stack.
            const spine = node.spine;
            let shape: Shape | undefined = knownShape(node.leftmost, isLocal, isCustom);
            if (shape === undefined) return undefined;
            for (const binary of spine) {
                if (!pairedOperators.has(binary.operator)) return undefined;
                shape = within(paired(shape, knownShape(binary.right, isLocal, isCustom)));
                if (shape === undefined) return undefined;
            }
            return shape;
        }
        case 'function': {
            const definition = node.function;
            if (definition === undefined) return isCustom(node.name) ? undefined : one; // a Custom Function's answer is the application's to shape; #NAME? is one Value
            const first = node.arguments[0];
            if (equalsIgnoreCase(node.name, 'TRANSPOSE') && node.arguments.length === 1 && first !== undefined) {
                const inner = knownShape(first, isLocal, isCustom);
                return inner === undefined ? undefined : { rows: inner.columns, columns: inner.rows };
            }
            if (makesArray.has(definition.name)) return !definition.returnsReference && !arrayFromOneValue.has(definition.name) && node.arguments.every(a => isOne(knownShape(a, isLocal, isCustom))) ? one : undefined;
            return liftedShape(node, definition, isLocal, isCustom);
        }
        case 'name':
        case 'let':
        case 'lambda':
        case 'invoke':
        case 'intersection':
        case 'range':
        case 'union':
        case 'structuredReference':
            return undefined;
        default:
            throw new Error(`Internal: ${String(node)} is no kind of node.`);
    }
}

function isOne(shape: Shape | undefined): boolean {
    return shape !== undefined && shape.rows === 1 && shape.columns === 1;
}

/**
 * The shape a call has by the arguments it is applied over (ADR-0836): one Value where each is, but for a function that can give
 * a Reference. What a call hands on, as IF its values, is part of the shape where the call is applied to several Values.
 */
function liftedShape(call: FunctionNode, definition: FunctionDefinition, isLocal: (reference: Reference) => boolean, isCustom: (name: string) => boolean): Shape | undefined {
    let shape: Shape | undefined = one;
    let handedOn: Shape | undefined = one;
    for (const [i, argument] of call.arguments.entries()) {
        const lifted = liftedAs(definition, i, call.arguments.length);
        // A range the function reads makes no array of the call.
        if (lifted === 'whole' && takenAs(definition, i, call.arguments.length) === 'range') continue;
        const given = knownShape(argument, isLocal, isCustom);
        if (lifted === 'handedOn') {
            handedOn = within(paired(handedOn, given));
            if (handedOn === undefined) return undefined;
            continue;
        }
        if (lifted !== 'each' && !isOne(given)) return undefined;
        shape = within(paired(shape, given));
        if (shape === undefined) return undefined;
    }
    if (!isOne(shape)) return within(paired(shape, handedOn));
    return isOne(handedOn) && !definition.returnsReference ? one : undefined;
}

/** The extent two arrays pair to, as an operator pairs them; `undefined` where one is not known. */
export function paired(a: Shape, b: Shape | undefined): Shape | undefined {
    if (b === undefined) return undefined;
    return {
        rows: a.rows === 1 ? b.rows : b.rows === 1 ? a.rows : Math.max(a.rows, b.rows),
        columns: a.columns === 1 ? b.columns : b.columns === 1 ? a.columns : Math.max(a.columns, b.columns),
    };
}

function within(shape: Shape | undefined): Shape | undefined {
    return shape === undefined || shape.rows * shape.columns > ValueArray.mostCells ? undefined : shape;
}
