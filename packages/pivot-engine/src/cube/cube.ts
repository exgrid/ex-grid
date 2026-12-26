// The cube a report is laid out from (ADR-0060/0066): the answer's leaves as the first cells, each axis's
// tree of Items, and every total merged from the leaves beneath it — never a total of totals. The C#
// engine's PivotCube, AxisNode and ItemRef. The order totals are merged in is C#'s, leaf by leaf, each
// leaf into its row's ancestors and its column's, so a double total agrees with C#'s to the last bit.

import { evaluateExpression, type PivotExpression } from '../aggregates/expression';
import { PartColumns, emptyValue, type AggregateValue } from '../aggregates/parts';
import { fromPublicKey, itemValueOf, type ItemKey, type PivotItemKey } from '../items/item-key';
import { metasUnder } from '../fields/grouped-fields';
import type { FieldMeta, PivotOrderKeyValue } from '../fields/pivot-field';
import { groupNamed, sameGroupOf, type PivotFieldGroup } from '../layout/field-group';
import { hiddenPathsOf, samePaths, sameKeys, hidingFilters, levelQueryForLayout, levelsOfLayout, placedFields, readsOf, sameLevels, type PivotQuery, type PivotQueryField } from './query';
import { answerColumns, type PivotAnswer, type PivotAnswerAxis, type PivotRestSide } from './answer';
import type { PivotLayout, PivotFieldPlacement, PivotValueField } from '../layout/pivot-layout';
import { pivotAggregations, type PivotAggregation } from '../layout/pivot-enums';
import { defined, elementAt } from '../must';
import { inPieces, runWhole } from '../source/slicing';
import { describe, levelExpander } from '../levels/level-shown';
import { expandsBelow, levelSumsSteps } from '../levels/level-sums';

/** An Item as the report reads it: its key, the value an Order Key and a format read, and its public key. */
export class ItemRef {
    readonly key: ItemKey;
    readonly publicKey: PivotItemKey;
    /** The text of a text Item, the number of a number, the ticks of a date, the Boolean of a Boolean;
     * `undefined` for a Blank and for #NUM!. */
    readonly firstValue: string | number | bigint | boolean | undefined;
    #orderKey: PivotOrderKeyValue | undefined;
    #hasOrderKey = false;

    constructor(key: ItemKey, publicKey: PivotItemKey) {
        this.key = key;
        this.publicKey = publicKey;
        this.firstValue = itemValueOf(key);
    }

    /** The Item a public key names. */
    static of(publicKey: PivotItemKey): ItemRef {
        return new ItemRef(fromPublicKey(publicKey), publicKey);
    }

    /** Whether the Order Key was asked for this Item. */
    get hasOrderKey(): boolean {
        return this.#hasOrderKey;
    }

    /** The Order Key's answer for this Item, `undefined` for none. */
    get orderKey(): PivotOrderKeyValue | undefined {
        return this.#orderKey;
    }

    /** Keeps the Order Key's answer, asked once. */
    setOrderKey(key: PivotOrderKeyValue | undefined): void {
        this.#orderKey = key;
        this.#hasOrderKey = true;
    }
}

/** A node of an axis's tree: the root, or an Item under its parent's. */
export class AxisNode {
    readonly id: number;
    /** −1 for the root. */
    readonly level: number;
    readonly parent: AxisNode | undefined;
    readonly item: ItemRef | undefined;
    readonly children: AxisNode[] = [];
    readonly #childIndex = new Map<number, AxisNode>();

    constructor(id: number, level: number, parent: AxisNode | undefined, item: ItemRef | undefined) {
        this.id = id;
        this.level = level;
        this.parent = parent;
        this.item = item;
    }

    /** The child of the Item at `index` among the next level's Items, where it has been made. */
    childAt(index: number): AxisNode | undefined {
        return this.#childIndex.get(index);
    }

    /** The child of the Item at `index` among the next level's Items, made on first asking. */
    child(index: number, item: ItemRef, nodes: AxisNode[]): AxisNode {
        let child = this.#childIndex.get(index);
        if (child === undefined) {
            child = new AxisNode(nodes.length, this.level + 1, this, item);
            nodes.push(child);
            this.children.push(child);
            this.#childIndex.set(index, child);
        }
        return child;
    }
}

const nodeLimit = 67108864;

/** A cell by its row's and its column's node ids, each below 2^26, so the key is a safe integer: a cube of
 * more nodes than that holds more cells than a Map can. */
export function cellKey(row: number, column: number): number {
    if (row >= nodeLimit || column >= nodeLimit) throw new RangeError(`A cube holds at most ${nodeLimit} nodes an axis.`);
    return row * nodeLimit + column;
}

/** One axis of a cube as a report reads it: its root, and each node's children and present form. A cube built
 * from an answer holds its tree as it was made; a computation's later versions hold it under an overlay of the
 * nodes and child lists their updates wrote (ADR-0153). Not part of the public surface. */
export interface CubeAxis {
    readonly root: AxisNode;
    /** How many ids its nodes take, from 0: more than there are nodes where an update took some away. */
    readonly size: number;
    /** The node of an id. */
    node(id: number): AxisNode;
    /** The node as this version holds it: an Item relabelled since the node was made carries its new spelling. */
    nodeOf(node: AxisNode): AxisNode;
    /** A node's children as this version holds them, in the order they were made. */
    childrenOf(node: AxisNode): readonly AxisNode[];
    /** Whether an outer Item has nothing to lay out under it: one with no data over a field that shows only Items with
     * data (ADR-0885). */
    isBare(node: AxisNode): boolean;
}

/** A cube's cells, by the ids of their row's and their column's nodes. Not part of the public surface. */
export interface CubeCells {
    /** An Aggregation's answer at a cell, Empty where the cube holds none. */
    read(row: number, column: number, source: number, aggregation: PivotAggregation): AggregateValue;
}

/** Every Item of a field a layout places, over all the data, and whether a grouped field's numbers are whole
 * (ADR-0783). */
export type AllItems = (field: string, groups: readonly PivotFieldGroup[] | undefined) => { readonly keys: readonly ItemKey[]; readonly wholeNumbers: boolean };

/** The metas of the fields a layout places, over a cube's: a grouped field's as its groups make it (ADR-0783). */
export function placedMetas(parts: CubeParts, layout: PivotLayout): ReadonlyMap<string, FieldMeta> {
    return metasUnder(parts.meta, layout.groups, parts.wholeNumbers);
}

/** What the report reads of a cube: not part of the public surface. */
export interface CubeParts {
    /** The source's fields, none in its groups: a layout's are {@link placedMetas}. */
    readonly meta: ReadonlyMap<string, FieldMeta>;
    /** The groups the source found to hold whole numbers alone, by name (ADR-0783). */
    readonly wholeNumbers: ReadonlySet<string>;
    readonly rows: CubeAxis;
    readonly columns: CubeAxis;
    /** Each field in Values, by the answer's order. */
    readonly sources: readonly string[];
    /** Every Item of a field over all the data, where the cube was made from records it can read again. */
    readonly allItems: AllItems | undefined;
    readonly cells: CubeCells;
    /** The Sibling Windows a level answer holds, by their parent's row node id (ADR-0370 section 3). */
    readonly windows: ReadonlyMap<number, CubeWindow>;
    /** The cube as its answer made it, for one whose trees hold Items with no data too (ADR-0885). */
    readonly unfilled?: PivotCube;
}

/** A Sibling Window as the report lays it out: how many siblings come before the first shown and after the last,
 * each a Pending Row's worth, its margin among them. Its parent's children in the cube are the siblings shown and
 * the margins, which sort strictly beyond them. */
export interface CubeWindow {
    readonly before: number;
    readonly after: number;
}

/** What a cube's build made, for a computation that keeps the cube up to date (ADR-0153): each tree's nodes by
 * id, the nodes each of the answer's leaves stands at, in the answer's order, and the cells — the leaves first,
 * as the answer has them, then the totals. Nothing writes any of it once the cube is made. */
export interface CubeBuild {
    readonly rowNodes: readonly AxisNode[];
    readonly columnNodes: readonly AxisNode[];
    readonly rowLeaves: readonly AxisNode[];
    readonly columnLeaves: readonly AxisNode[];
    readonly cells: ReadonlyMap<number, number>;
    readonly values: readonly PartColumns[];
}

// An axis as its build made it.
class BuiltAxis implements CubeAxis {
    readonly root: AxisNode;
    readonly #nodes: readonly AxisNode[];

    constructor(nodes: readonly AxisNode[]) {
        this.root = elementAt(nodes, 0);
        this.#nodes = nodes;
    }

    get size(): number {
        return this.#nodes.length;
    }

    node(id: number): AxisNode {
        return elementAt(this.#nodes, id);
    }

    nodeOf(node: AxisNode): AxisNode {
        return node;
    }

    childrenOf(node: AxisNode): readonly AxisNode[] {
        return node.children;
    }

    isBare(): boolean {
        return false;
    }
}

// The cells as the build made them.
class BuiltCells implements CubeCells {
    readonly #cells: ReadonlyMap<number, number>;
    readonly #values: readonly PartColumns[];

    constructor(cells: ReadonlyMap<number, number>, values: readonly PartColumns[]) {
        this.#cells = cells;
        this.#values = values;
    }

    read(row: number, column: number, source: number, aggregation: PivotAggregation): AggregateValue {
        const cell = this.#cells.get(cellKey(row, column));
        return cell === undefined ? emptyValue : elementAt(this.#values, source).read(cell, aggregation);
    }
}

/** An Aggregation's answer at a row and a column of a cube. */
export function readCell(parts: CubeParts, row: AxisNode, column: AxisNode, source: number, aggregation: PivotAggregation): AggregateValue {
    return parts.cells.read(row.id, column.id, source, aggregation);
}

/** A Value Field's figure at a row and a column of a cube: its Aggregation's answer, or what it computes in its place, `computed`,
 * a Custom Aggregation's expression or a calculated field's (ADR-0888, ADR-0914), evaluated over the Aggregations read there. */
export function readValueField(parts: CubeParts, row: AxisNode, column: AxisNode, value: Pick<PivotValueField, 'field' | 'aggregation'>,
    computed: PivotExpression | undefined): AggregateValue {
    const read = (field: string, aggregation: PivotAggregation): AggregateValue => {
        const source = parts.sources.indexOf(field);
        if (source < 0) throw new Error(`Internal: the cube holds no '${field}'.`);
        return readCell(parts, row, column, source, aggregation);
    };
    return computed === undefined ? read(value.field, value.aggregation) : evaluateExpression(computed, value.field, read);
}

let partsOfCube: (cube: PivotCube) => CubeParts;
let makeCube: (query: PivotQuery, sourceVersion: string, included: number, parts: CubeParts, values: readonly PartColumns[], levels: boolean) => PivotCube;
let withCells: (cube: PivotCube, sourceVersion: string, included: number, rows: CubeAxis, columns: CubeAxis, cells: CubeCells) => PivotCube;
let fillCube: (cube: PivotCube, rows: CubeAxis, columns: CubeAxis) => PivotCube;
let fieldsHeld: (cube: PivotCube, layout: PivotLayout) => boolean;
let windowsHeld: (cube: PivotCube, layout: PivotLayout) => boolean;

/** The cube a report is laid out from (ADR-0060/0066): the answer's leaves, each axis's tree of Items, and
 * every total merged from the leaves beneath it. Made by {@link pivotCube} or {@link aggregatePivot}. */
export class PivotCube {
    /** The question the cube answers. */
    readonly query: PivotQuery;
    /** The Source Version its answer was computed at. */
    readonly sourceVersion: string;
    /** How many records its leaves hold: those no Hidden Item left out. */
    readonly includedRecordCount: number;
    /** Whether it was made from Level Aggregates (ADR-0370 section 3): it holds the groups the question's levels
     * show and no others, so a layout that shows others is asked again. */
    readonly isLevels: boolean;
    readonly #parts: CubeParts;
    readonly #values: readonly PartColumns[];

    private constructor(query: PivotQuery, sourceVersion: string, included: number, parts: CubeParts, values: readonly PartColumns[], levels: boolean) {
        this.query = query;
        this.sourceVersion = sourceVersion;
        this.includedRecordCount = included;
        this.isLevels = levels;
        this.#parts = parts;
        this.#values = values;
        Object.freeze(this);
    }

    static {
        partsOfCube = cube => cube.#parts;
        fieldsHeld = (cube, layout) => cube.#holdsFields(layout);
        windowsHeld = (cube, layout) => cube.#holdsWindows(layout);
        makeCube = (query, sourceVersion, included, parts, values, levels) => new PivotCube(query, sourceVersion, included, parts, values, levels);
        withCells = (cube, sourceVersion, included, rows, columns, cells) =>
            new PivotCube(cube.query, sourceVersion, included, Object.freeze({ ...cube.#parts, rows, columns, cells }), cube.#values, cube.isLevels);
        fillCube = (cube, rows, columns) => new PivotCube(cube.query, cube.sourceVersion, cube.includedRecordCount,
            Object.freeze({ ...cube.#parts, rows, columns, unfilled: cube }), cube.#values, cube.isLevels);
    }

    /** Whether the cube was aggregated under the layout's placed fields, Hidden Items and Value Fields, with
     * the parts each of its Aggregations reads; one made from Level Aggregates, also under the groups the layout
     * shows, and one that answered Sibling Windows, also under the orders and collapse the layout asks them by. */
    holds(layout: PivotLayout): boolean {
        // The Items with no data are the report's, not the answer's: another layout is laid out from the cube without them.
        const unfilled = this.#parts.unfilled;
        if (unfilled !== undefined) return unfilled.holds(layout);
        return this.#holdsFields(layout) && this.#showsGroups(layout) && this.#holdsWindows(layout);
    }

    // Whether the Sibling Windows answered are where the layout would ask for them (ADR-0370 section 3): a window
    // is cut by its set's order and laid out under the collapse it was asked with, so a layout that orders or
    // collapses otherwise asks again.
    #holdsWindows(layout: PivotLayout): boolean {
        const window = this.query.levels?.window;
        if (window === undefined || this.#parts.windows.size === 0) return true;
        return sameLevels(levelQueryForLayout(layout, this.query.maxLeaves, window).levels, this.query.levels);
    }

    // The fields, Hidden Items and parts the layout lays out.
    #holdsFields(layout: PivotLayout): boolean {
        const asked = [...layout.rows, ...layout.columns, ...hidingFilters(layout.filters)];
        if (!asked.every(placement => sameGroupOf(placement.field, layout.groups, this.query.groups))) return false;
        if (!sameFields(layout.rows, this.query.rows, true, layout)
            || !sameFields(layout.columns, this.query.columns, true, layout)
            || !sameFields(hidingFilters(layout.filters), this.query.filters.filter(f => f.hiddenItems.length > 0), false, layout)) {
            return false;
        }
        for (const value of layout.values) {
            for (const { field, aggregation } of readsOf(layout, value)) {
                const source = this.#parts.sources.indexOf(field);
                if (source < 0 || !pivotAggregations.includes(aggregation) || !elementAt(this.#values, source).answers(aggregation)) return false;
            }
        }
        return true;
    }

    // Whether every group the layout shows is one the cube holds: always, for a cube of leaves; for one of Level
    // Aggregates, where every group the layout expands, reached through groups it expands, the question expanded
    // too. A group the question expanded and the layout collapses is laid out from its own cell.
    #showsGroups(layout: PivotLayout): boolean {
        const asked = this.query.levels;
        if (!this.isLevels || asked === undefined) return true;
        const shown = levelsOfLayout(layout);
        const axes = [
            [this.#parts.rows, levelExpander(shown.rows), levelExpander(asked.rows), layout.rows.length],
            [this.#parts.columns, levelExpander(shown.columns), levelExpander(asked.columns), layout.columns.length],
        ] as const;
        return axes.every(([axis, shows, held, fields]) => {
            const pending = [axis.root];
            for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
                if (!expandsBelow(node, fields, shows)) continue;
                if (!expandsBelow(node, fields, held)) return false;
                pending.push(...axis.childrenOf(node));
            }
            return true;
        });
    }
}

/** Whether the cube holds the layout's fields, Hidden Items and parts, whichever groups it shows. */
export function cubeHoldsFields(cube: PivotCube, layout: PivotLayout): boolean {
    return fieldsHeld(cube, layout);
}

/** Whether the cube's Sibling Windows are where the layout would ask for them; not part of the public surface. */
export function cubeHoldsWindows(cube: PivotCube, layout: PivotLayout): boolean {
    return windowsHeld(cube, layout);
}

/** The parts of a cube the report reads. */
export function cubeParts(cube: PivotCube): CubeParts {
    return partsOfCube(cube);
}

/** `cube` with Items with no data in its trees (ADR-0885); not part of the public surface. */
export function filledCube(cube: PivotCube, rows: CubeAxis, columns: CubeAxis): PivotCube {
    return fillCube(cube, rows, columns);
}

/** The cube as its answer made it, without the Items with no data a report showed; not part of the public surface. */
export function unfilledCube(cube: PivotCube): PivotCube {
    return cubeParts(cube).unfilled ?? cube;
}

/** The cube a computation's update made of `cube` (ADR-0153): the same question, fields and Values, at another
 * Source Version, with the trees and cells the update holds. */
export function cubeWith(cube: PivotCube, sourceVersion: string, included: number, rows: CubeAxis, columns: CubeAxis, cells: CubeCells): PivotCube {
    return withCells(cube, sourceVersion, included, rows, columns, cells);
}

/** The cube of an answer to a question (ADR-0066): an answer to another question is refused by name, and so
 * is a field no declared Pivot Field names, or two leaves for one cell. */
export function buildCube(query: PivotQuery, answer: PivotAnswer, meta: ReadonlyMap<string, FieldMeta>, allItems?: AllItems): PivotCube {
    return runWhole(buildCubeSteps(query, answer, meta, allItems));
}

/** {@link buildCube}, a step at a time (PV-40): the trees, the leaves' cells, every total merged and every exact
 * value written in one form, each over its leaves or cells a piece at a time, yielding after each piece for a
 * caller to slice. The answer is only read. `made` is handed what the build made, for a computation that keeps
 * the cube up to date (ADR-0153). */
export function* buildCubeSteps(query: PivotQuery, answer: PivotAnswer, meta: ReadonlyMap<string, FieldMeta>,
    allItems?: AllItems, made?: (build: CubeBuild) => void): Generator<void, PivotCube> {
    const mismatch = answer.mismatch(query);
    if (mismatch !== undefined) throw new Error(`The answer does not answer the question: ${mismatch} (ADR-0066).`);
    for (const field of [...placedFields(query).map(f => groupNamed(query.groups, f.field)?.field ?? f.field), ...query.values.map(v => v.field)]) {
        if (!meta.has(field)) throw new Error(`The question names '${field}', and no Pivot Field of that name is declared (ADR-0060).`);
    }
    const leafCount = answer.leafCount;
    const rowTree = yield* tree(answer.rows, leafCount);
    const columnTree = yield* tree(answer.columns, leafCount);
    const rowLeaves = rowTree.leaves;
    const columnLeaves = columnTree.leaves;

    const sources = answer.values.map(v => v.field);
    const values: PartColumns[] = [];
    for (const answered of answer.values) {
        const held = answerColumns(answered);
        const columns = new PartColumns(held.parts, held.figures);
        // A level answer's double sums carry their magnitudes, which its check reads.
        if (held.absolutes !== undefined) columns.trackAbsolutes();
        yield* inPieces(leafCount, 1, (from, to) => {
            for (let leaf = from; leaf < to; leaf++) columns.copyCell(held, leaf);
        });
        values.push(columns);
    }

    // The leaves are the first cells, as the source answered them; a level answer's cells are all of them but
    // its Rest Cells, which stand beside their parents' children and are no group of their own.
    const cells = new Map<number, number>();
    const rests = answer.isLevels ? answer.windows.map(() => new Map<PivotRestSide, Map<AxisNode, number>>()) : [];
    let included = 0;
    yield* inPieces(leafCount, 2, (from, to) => {
        for (let leaf = from; leaf < to; leaf++) {
            const rest = answer.isLevels ? answer.restAt(leaf) : undefined;
            if (rest !== undefined) {
                const sides = elementAt(rests, rest.window);
                let side = sides.get(rest.side);
                if (side === undefined) {
                    side = new Map();
                    sides.set(rest.side, side);
                }
                side.set(elementAt(columnLeaves, leaf), leaf);
                continue;
            }
            const key = cellKey(elementAt(rowLeaves, leaf).id, elementAt(columnLeaves, leaf).id);
            if (cells.has(key)) {
                throw new Error(`The answer has two leaves for one cell (leaf ${leaf}); a source answers each combination of Items once (ADR-0066).`);
            }
            cells.set(key, leaf);
            if (!answer.isLevels) included += answer.recordsAt(leaf);
        }
    });

    const levels = query.levels;
    const windows = new Map<number, CubeWindow>();
    if (answer.isLevels) {
        if (levels === undefined) throw new Error('Internal: a level answer is laid out only for a question with levels.');
        // Level Aggregates (ADR-0370 section 3): every total is the server's, and is checked against the groups
        // below it rather than merged from them; the grand total, at both roots (id 0), holds every record included.
        const total = cells.get(cellKey(0, 0));
        if (total !== undefined) included = answer.recordsAt(total);
        const checked = answer.windows.map((window, w) => ({
            parent: window.parent.reduce<AxisNode>((node, item) => defined(node.childAt(item), "a window's parent, as the answer was checked"), elementAt(rowTree.nodes, 0)),
            before: window.before,
            after: window.after,
            rests: elementAt(rests, w),
        }));
        yield* levelSumsSteps({
            levels,
            rowFields: answer.rows.length,
            columnFields: answer.columns.length,
            rowOf: rowLeaves,
            columnOf: columnLeaves,
            cellAt: (row, column) => cells.get(cellKey(row.id, column.id)),
            records: cell => answer.recordsAt(cell),
            values: values.map((columns, v) => ({ field: elementAt(sources, v), columns })),
            describe: cell => describe(answer, cell),
            columnRoot: elementAt(columnTree.nodes, 0),
            windows: checked,
            isRest: cell => answer.restAt(cell) !== undefined,
        });
        for (const window of checked) windows.set(window.parent.id, Object.freeze({ before: window.before, after: window.after }));
    } else if (values.length > 0) {
        // Every total from its leaves (ADR-0060): each leaf is merged into every cell whose row and column
        // are its own or their ancestors. An ancestor's cell is never a leaf's, so nothing is counted twice.
        // What one leaf costs: a cell looked up, and every field merged into it, for each pair of its row and
        // column or their ancestors.
        const weight = (answer.rows.length + 1) * (answer.columns.length + 1) * (1 + values.length);
        yield* inPieces(leafCount, weight, (from, to) => {
            for (let leaf = from; leaf < to; leaf++) {
                const rowLeaf = elementAt(rowLeaves, leaf);
                const columnLeaf = elementAt(columnLeaves, leaf);
                for (let row: AxisNode | undefined = rowLeaf; row !== undefined; row = row.parent) {
                    for (let column: AxisNode | undefined = columnLeaf; column !== undefined; column = column.parent) {
                        if (row === rowLeaf && column === columnLeaf) continue;
                        const key = cellKey(row.id, column.id);
                        let cell = cells.get(key);
                        if (cell === undefined) {
                            cell = elementAt(values, 0).count;
                            cells.set(key, cell);
                            for (const columns of values) columns.addCell();
                        }
                        for (const columns of values) columns.merge(cell, columns, leaf);
                    }
                }
            }
        });
    }

    // One form for each exact value (ADR-0064): decimal addition keeps the larger scale.
    for (const columns of values) yield* inPieces(columns.count, 1, (from, to) => columns.canonicalize(from, to));
    const parts: CubeParts = Object.freeze({
        meta, sources, allItems,
        wholeNumbers: new Set([...answer.rows, ...answer.columns].filter(axis => axis.wholeNumbers).map(axis => axis.field)),
        rows: new BuiltAxis(rowTree.nodes),
        columns: new BuiltAxis(columnTree.nodes),
        cells: new BuiltCells(cells, values),
        windows,
    });
    made?.(Object.freeze({ rowNodes: rowTree.nodes, columnNodes: columnTree.nodes, rowLeaves, columnLeaves, cells, values }));
    return makeCube(query, answer.sourceVersion, included, parts, values, answer.isLevels);
}

function sameFields(placements: readonly PivotFieldPlacement[], held: readonly PivotQueryField[], ordered: boolean, layout: PivotLayout): boolean {
    if (placements.length !== held.length) return false;
    return placements.every((mine, i) => {
        const theirs = ordered ? held[i] : held.find(f => f.field === mine.field);
        // A filter the engine has not judged is held by no cube: the cube's question said what it hid (ADR-0641).
        return theirs !== undefined && theirs.field === mine.field && mine.labelFilter === undefined && mine.valueFilter === undefined && mine.dateFilter === undefined
            && sameKeys(mine.hiddenItems, theirs.hiddenItems)
            && samePaths(hiddenPathsOf(layout, mine.field), theirs.hiddenPaths ?? []); // oxlint-disable-line ex-grid/no-stand-in-default -- a question that hides no path of the field hides none
    });
}

// One axis's tree from the leaves' Items, level by level, a piece of leaves at a time: its nodes by id, and the
// node each leaf ends at. A level answer's cell ends at the group it names, above the first level it names none
// of.
function* tree(axes: readonly PivotAnswerAxis[], leafCount: number): Generator<void, { readonly nodes: AxisNode[]; readonly leaves: AxisNode[] }> {
    const root = new AxisNode(0, -1, undefined, undefined);
    const nodes: AxisNode[] = [root];
    const refs: ItemRef[][] = [];
    for (const axis of axes) {
        const level: ItemRef[] = [];
        yield* inPieces(axis.items.length, 1, (from, to) => {
            for (let item = from; item < to; item++) level.push(ItemRef.of(elementAt(axis.items, item)));
        });
        refs.push(level);
    }
    const leaves: AxisNode[] = [];
    yield* inPieces(leafCount, Math.max(1, axes.length), (from, to) => {
        for (let leaf = from; leaf < to; leaf++) {
            let node = root;
            for (let level = 0; level < axes.length; level++) {
                const item = elementAt(axes, level).itemAt(leaf);
                if (item < 0) break;
                node = node.child(item, elementAt(elementAt(refs, level), item), nodes);
            }
            leaves.push(node);
        }
    });
    return { nodes, leaves };
}
