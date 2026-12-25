// What the Script Core's engine answers to a Pivot Source case (kind "pivotSource"; tests/cases/README.md): a
// source over a data set's records or a Snapshot its columns make, optionally behind a fetching source, asked
// for its fields, Leaf Aggregates, Items, the records behind a cell, or a report. The C# side is
// dotnet/tests/ExPivot.Engine.Tests/Cases/PivotSourceCases.cs, which writes the answers and which dotnet/tools/pivot-oracle
// runs for a differential run's random cases.
import { createChangeBatch, decimalText, decimalToNumber, SnapshotError, ticksText } from '@ex-grid/data';
import {
    datePartField, FetchingPivotSource, PivotJson, pivotAggregations, pivotCube, pivotDetailsQuery, pivotField, pivotItemsQuery, pivotParts, pivotQuery,
    pivotLeafBound, pivotReport, rowsShown, PivotItemCounts, PivotSourceFeatures, queryForLayout, RecordPivotSource, SnapshotPivotSource, type PivotAggregation, type PivotAnswer,
    type PivotAnswerAxis, type PivotDatePart, type PivotDetailValue, type PivotField, type PivotFieldGroup, type PivotFieldItem, type PivotFieldType,
    type PivotNumber, type PivotOptions, type PivotPart, type PivotLevelRuleInput, type PivotLevelWindowInput, type PivotQuery, type PivotQueryField, type PivotSource, type PivotSourceChanged, type PivotSourceRefusal,
} from '../src/index';
import { itemKeyText } from '../src/items/item-key';
import { isDecimal } from '../src/items/record-value';
import { defined, elementAt } from '../src/must';
import {
    array, caseValue, dataSet, itemKeyOf, layoutOf, must, object, optionsOf, refusalOf, rowsSnapshot, snapshotOf, snapshotShapeOf, text, type DataSet,
    type Json, type JsonObject,
} from './cases';
import { itemKey, read } from './readings';

// A source, how often its server was asked for Leaf Aggregates, the version of each answer, and the versions
// the source told of since the last batch; and the shape a batch's records are written in.
export interface Bench {
    source: PivotSource;
    readonly again: () => PivotSource;
    readonly data: DataSet;
    readonly shape: JsonObject | undefined;
    asked: number;
    version: string | undefined;
    counts: PivotItemCounts | undefined;
    readonly versions: string[];
    readonly told: string[];
}

function member<T extends string>(members: readonly T[], name: Json, what: string): T {
    const found = members.find(m => m === name);
    if (found === undefined) throw new Error(`${JSON.stringify(name)} is not ${what}.`);
    return found;
}

const fieldTypes: readonly PivotFieldType[] = ['text', 'number', 'date', 'boolean'];
const dateParts: readonly PivotDatePart[] = ['year', 'quarter', 'month'];

// A field declared over a Snapshot's columns: its name, type, caption, format, and the column it reads, or the
// part of a Date column it is.
function declared(written: JsonObject): PivotField {
    const name = text(must(written, 'name'));
    const caption = written['caption'];
    const part = written['datePart'];
    if (part !== undefined) {
        return datePartField(name, text(must(written, 'column')), member(dateParts, part, 'a date part'), caption === undefined ? undefined : text(caption));
    }
    const format = written['format'];
    const column = written['column'];
    return pivotField({
        name,
        type: member(fieldTypes, must(written, 'type'), 'a field type'),
        ...(caption === undefined ? {} : { caption: text(caption) }),
        ...(format === undefined ? {} : { format: text(format) }),
        ...(column === undefined ? {} : { column: text(column) }),
    });
}

/** The version a source over a Snapshot told of: it always names one, where a server's notice may not. */
export function versionOf(changed: PivotSourceChanged): string {
    return defined(changed.sourceVersion, 'the Source Version a source over a Snapshot tells of');
}

// The source a case asks: over the data set's Snapshot or its records, and behind a fetching source when the
// case names one.
export function open(file: JsonObject, entry: JsonObject): Bench {
    const snapshot = snapshotOf(file, entry);
    const data: DataSet = snapshot === undefined ? dataSet(file, entry) : { fields: [], records: [], keyCalls: [] };
    const fields = entry['declare'] === undefined ? undefined : array(entry['declare']).map(f => declared(object(f)));
    const bundled = (): PivotSource => {
        if (snapshot === undefined) return new RecordPivotSource(data.records, data.fields);
        const live = new SnapshotPivotSource(snapshot, fields);
        live.subscribe(changed => bench.told.push(versionOf(changed)));
        return live;
    };
    const fetch = entry['fetch'] === undefined ? undefined : object(entry['fetch']);
    const make = (): PivotSource => {
        const inner = bundled();
        if (fetch === undefined) return inner;
        const offers = fetch['offers'];
        const offered = offers === undefined ? inner.features.aggregations : array(offers).map(a => member<PivotAggregation>(pivotAggregations, a, 'an Aggregation'));
        const counts = fetch['counts'];
        const features = new PivotSourceFeatures(offered, inner.features.canRefresh, counts !== undefined, fetch['levels'] !== undefined, false, fetch['groups'] !== undefined);
        const answers = fetch['answers'];
        const instead = answers === undefined ? undefined : queryOf(object(answers));
        // "replies": the answer document the server sends, whatever it is asked.
        const replies = fetch['replies'] === undefined ? undefined : JSON.stringify(fetch['replies']);
        // Every question and answer crosses PivotJson, written and read back, as a server's would.
        return new FetchingPivotSource(inner.fields, features, {
            aggregate: async (query, signal) => {
                bench.asked++;
                const asked = PivotJson.readQuery(PivotJson.writeQuery(instead ?? query));
                if (replies !== undefined) return PivotJson.readAnswer(replies);
                return PivotJson.readAnswer(PivotJson.writeAnswer(await inner.aggregate(asked, signal)));
            },
            items: async (query, signal) =>
                PivotJson.readItemPage(PivotJson.writeItemPage(await inner.items(PivotJson.readItemsQuery(PivotJson.writeItemsQuery(query)), signal))),
            details: async (query, signal) =>
                PivotJson.readDetailPage(PivotJson.writeDetailPage(await inner.details(PivotJson.readDetailsQuery(PivotJson.writeDetailsQuery(query)), signal))),
            // "counts": true counts through the source behind; an object is what the server answers instead.
            ...(counts === undefined ? {} : {
                itemCounts: async (signal?: AbortSignal) => PivotJson.readItemCounts(PivotJson.writeItemCounts(await countedBy(inner, counts, signal))),
            }),
        });
    };
    const shape = snapshot === undefined ? undefined : snapshotShapeOf(file, entry);
    const bench: Bench = { source: make(), again: make, data, shape, asked: 0, version: undefined, counts: undefined, versions: [], told: [] };
    return bench;
}

/** The engine's answer to a source case: each step's answer, or the refusal that made the source. */
export async function sourceAnswer(file: JsonObject, entry: JsonObject): Promise<Json> {
    let bench: Bench;
    try {
        bench = open(file, entry);
    } catch (error) { // oxlint-disable-line ex-grid/no-catch -- a source refused at its making is the case's answer, compared below
        return refusalOf(error);
    }
    const options = optionsOf(file, entry);
    const steps: Json[] = [];
    for (const step of array(must(entry, 'asks'))) {
        try {
            steps.push(await ask(bench, object(step), options));
        } catch (error) { // oxlint-disable-line ex-grid/no-catch -- a refusal is the step's answer, compared below
            steps.push(refusalOf(error));
        }
    }
    return steps;
}

async function ask(bench: Bench, step: JsonObject, options: PivotOptions): Promise<Json> {
    const source = bench.source;
    if (step['fields'] !== undefined) return source.fields.map(fieldJson);
    const asked = step['aggregate'];
    if (asked !== undefined) {
        const answered = await source.aggregate(queryOf(object(asked)));
        if (answered.refusal !== undefined) return refused(answered.refusal, undefined);
        bench.version = answered.sourceVersion;
        bench.versions.push(answered.sourceVersion);
        const json = answerJson(answered);
        return step['order'] === 'any' ? inAnyOrder(json) : json;
    }
    const batch = step['apply'];
    if (batch !== undefined) return apply(bench, object(batch));
    const field = step['items'];
    if (field !== undefined) {
        const under = underOf(bench, step);
        const search = step['search'];
        const max = step['max'];
        const [group] = groupsOf(step['group'] === undefined ? undefined : [step['group']]);
        const page = await source.items(pivotItemsQuery({
            field: text(field), sourceVersion: under, ...(search === undefined ? {} : { search: text(search) }), ...(max === undefined ? {} : { max: whole(max) }),
            ...(group === undefined ? {} : { group }),
        }));
        if (page.refusal !== undefined) return refused(page.refusal, under);
        return { version: page.sourceVersion === under ? 'asked' : page.sourceVersion, total: page.total, items: page.items.map(itemKey), ...(page.wholeNumbers ? { wholeNumbers: true } : {}) };
    }
    if (step['itemCounts'] !== undefined) {
        if (source.itemCounts === undefined) throw new Error('The source asked to count its Items has no way to.');
        const counted = await source.itemCounts();
        bench.counts = counted;
        return { version: counted.sourceVersion === bench.version ? 'answered' : counted.sourceVersion, counts: Object.fromEntries(counted.counts) };
    }
    if (step['rowsShown'] !== undefined) {
        if (!(source instanceof SnapshotPivotSource)) throw new Error('The rows a layout shows are found in a Snapshot.');
        return { rows: [...rowsShown(source.snapshot, layoutOf(step['rowsShown']), options)] };
    }
    const bounded = step['leafBound'];
    if (bounded !== undefined) {
        if (bench.counts === undefined) throw new Error('A layout is bounded by the counts last answered, and none were asked for.');
        const bound = pivotLeafBound(layoutOf(bounded), bench.counts);
        return { bound: bound === undefined ? null : bound };
    }
    const cell = step['details'];
    if (cell !== undefined) {
        const under = underOf(bench, step);
        const page = await source.details(detailsOf(under, object(cell)));
        if (page.refusal !== undefined) return refused(page.refusal, under);
        return {
            version: page.sourceVersion === under ? 'asked' : page.sourceVersion,
            start: page.start,
            total: page.total,
            fields: page.fields.map(f => f.name),
            records: page.records.map(r => r.values.map(detailValue)),
        };
    }
    const written = step['report'];
    if (written !== undefined) {
        const layout = layoutOf(written);
        const query = queryForLayout(layout);
        const answered = await source.aggregate(query);
        if (answered.refusal !== undefined) return refused(answered.refusal, undefined);
        const report = pivotReport(pivotCube(query, answered, source.fields), layout, options);
        const also = step['also'] === undefined ? [] : array(step['also']).map(text);
        return read(report, also, bench.data);
    }
    const cubed = step['cube'];
    if (cubed !== undefined) {
        const answered = await source.aggregate(queryOf(object(must(step, 'from'))));
        pivotCube(queryOf(object(cubed)), answered, source.fields);
        return { built: true };
    }
    if (step['asked'] !== undefined) return bench.asked;
    if (step['refresh'] !== undefined) {
        bench.source = bench.again();
        return { refreshed: true };
    }
    throw new Error(`${JSON.stringify(step)} asks nothing the cases ask.`);
}

// What a fetching source's server counts: through the source behind it, or the counts the case writes.
function countedBy(inner: PivotSource, counts: Json, signal?: AbortSignal): Promise<PivotItemCounts> {
    if (counts === true) {
        if (inner.itemCounts === undefined) throw new Error('The source behind a fetching source counts its Items.');
        return inner.itemCounts(signal);
    }
    return Promise.resolve(new PivotItemCounts('server', Object.entries(object(counts)).map(([field, count]) => [field, whole(count)] as const)));
}

// The version a page is asked under: the last answer's, an earlier answer's by its number, the one a source
// over a Snapshot answers under now, or "stale", one no source held.
function underOf(bench: Bench, step: JsonObject): string {
    const under = step['under'];
    if (under === 'stale') return 'stale';
    if (under === 'current') {
        if (!(bench.source instanceof SnapshotPivotSource)) throw new Error('Only a source over a Snapshot is asked under its current version.');
        return bench.source.sourceVersion;
    }
    if (under !== undefined) {
        const earlier = bench.versions[whole(must(object(under), 'answer'))];
        if (earlier === undefined) throw new Error(`${JSON.stringify(under)} names no answer the source gave.`);
        return earlier;
    }
    if (bench.version === undefined) throw new Error('A page is asked for under an answer\'s version, and no question was answered yet.');
    return bench.version;
}

// A Change Batch applied to the source over a Snapshot (ADR-0067): the Snapshot version it made and the Source
// Versions the source told of, each written {version} where it is the one the source answers under now; or the
// Snapshot's refusal, and what was told.
function apply(bench: Bench, written: JsonObject): Json {
    const source = bench.source;
    const shape = bench.shape;
    if (!(source instanceof SnapshotPivotSource) || shape === undefined) throw new Error('A batch is applied to a source over a Snapshot.');
    const records = (role: string): { readonly [role]?: ReturnType<typeof rowsSnapshot> } => {
        const rows = written[role];
        return rows === undefined ? {} : { [role]: rowsSnapshot(shape, array(rows), undefined) };
    };
    const removed = written['removedKeys'];
    const batch = createChangeBatch({
        ...records('added'),
        ...records('changed'),
        ...(removed === undefined ? {} : { removedKeys: array(removed).map(removedKey) }),
    });
    bench.told.length = 0;
    let answer: JsonObject;
    try {
        answer = { applied: Number(source.apply(batch).after.version) };
    } catch (error) { // oxlint-disable-line ex-grid/no-catch -- a refused batch is the step's answer; anything else is rethrown
        if (!(error instanceof SnapshotError)) throw error;
        answer = refusalOf(error);
    }
    return { ...answer, told: bench.told.map(version => (version === source.sourceVersion ? '{version}' : version)) };
}

// A removed key as a case writes it: a string a Text key, a number or {"integer": "…"} an Integer key.
function removedKey(written: Json): string | bigint | number {
    const value = caseValue(written);
    if (typeof value === 'string' || typeof value === 'bigint' || typeof value === 'number') return value;
    throw new TypeError(`${JSON.stringify(written)} is no Record Key.`);
}

function whole(written: Json): number {
    if (typeof written !== 'number' || !Number.isSafeInteger(written)) throw new TypeError(`${JSON.stringify(written)} is not a whole number.`);
    return written;
}

// ---- What a case writes -------------------------------------------------------------------------

function placedOf(written: Json): PivotQueryField {
    if (typeof written === 'string') return { field: written, hiddenItems: [] };
    const placed = object(written);
    const hidden = placed['hiddenItems'];
    return { field: text(must(placed, 'field')), hiddenItems: hidden === undefined ? [] : array(hidden).map(itemKeyOf) };
}

// The Field Groups a question carries, as a layout's JSON writes them (ADR-0783).
function groupsOf(written: Json | undefined): readonly PivotFieldGroup[] {
    return written === undefined ? [] : defined(layoutOf({ groups: written }).groups, 'the groups a case writes');
}

// A question as a case writes it: each placed field by name, or with its Hidden Items; each value by name
// (its counts), or with the parts it asks for; the most leaves; and the Field Groups among its fields.
function queryOf(written: JsonObject): PivotQuery {
    const placed = (area: string): PivotQueryField[] => {
        const fields = written[area];
        return fields === undefined ? [] : array(fields).map(placedOf);
    };
    const values = written['values'] === undefined ? [] : array(written['values']).map(v => {
        if (typeof v === 'string') return { field: v, parts: [] };
        const value = object(v);
        const parts = value['parts'];
        return { field: text(must(value, 'field')), parts: parts === undefined ? [] : array(parts).map(p => member<PivotPart>(pivotParts, p, 'a part')) };
    });
    const maxLeaves = written['maxLeaves'];
    const levels = written['levels'] === undefined ? undefined : object(written['levels']);
    const rules = (axis: string): PivotLevelRuleInput[] => {
        const list = levels?.[axis];
        return list === undefined ? [] : array(list).map(r => {
            const rule = object(r);
            const toggled = rule['toggledItems'];
            const order = rule['order'];
            const input = { collapsed: rule['collapsed'] === true, toggledItems: toggled === undefined ? [] : array(toggled).map(itemKeyOf) };
            if (order === undefined) return input;
            const by = object(order);
            const descending = must(by, 'descending');
            if (typeof descending !== 'boolean') throw new Error("A case's order says whether it descends, true or false.");
            return {
                ...input,
                order: {
                    value: whole(must(by, 'value')),
                    aggregation: member<PivotAggregation>(pivotAggregations, must(by, 'aggregation'), 'an Aggregation'),
                    descending,
                },
            };
        });
    };
    // A window as a case writes it: its limit, and where it starts under each parent named by its Items.
    const windowOf = (given: Json): PivotLevelWindowInput => {
        const window = object(given);
        const starts = window['starts'];
        return {
            limit: whole(must(window, 'limit')),
            starts: starts === undefined ? [] : array(starts).map(s => ({ rows: array(must(object(s), 'rows')).map(itemKeyOf), start: whole(must(object(s), 'start')) })),
        };
    };
    const window = levels?.['window'];
    return pivotQuery({
        rows: placed('rows'), columns: placed('columns'), filters: placed('filters'), values,
        ...(maxLeaves === undefined ? {} : { maxLeaves: whole(maxLeaves) }),
        groups: groupsOf(written['groups']),
        ...(levels === undefined ? {} : {
            levels: window === undefined ? { rows: rules('rows'), columns: rules('columns') } : { rows: rules('rows'), columns: rules('columns'), window: windowOf(window) },
        }),
    });
}

// The records behind a cell as a case writes them: the row's and the column's Items, each a field and its
// Item's key, the Hidden Items of placed fields, the page, and the Field Groups among its fields.
function detailsOf(sourceVersion: string, written: JsonObject): ReturnType<typeof pivotDetailsQuery> {
    const path = (key: string): PivotFieldItem[] => {
        const steps = written[key];
        return steps === undefined ? [] : array(steps).map(s => ({ field: text(must(object(s), 'field')), item: itemKeyOf(must(object(s), 'item')) }));
    };
    const hidden = written['hiddenItems'];
    const start = written['start'];
    const count = written['count'];
    return pivotDetailsQuery({
        sourceVersion,
        rowItems: path('rows'),
        columnItems: path('columns'),
        hiddenItems: hidden === undefined ? [] : array(hidden).map(placedOf),
        groups: groupsOf(written['groups']),
        ...(start === undefined ? {} : { start: whole(start) }),
        ...(count === undefined ? {} : { count: whole(count) }),
    });
}

// ---- What a source says -------------------------------------------------------------------------

function fieldJson(field: PivotField): Json {
    return {
        name: field.name, caption: field.caption, type: field.type,
        ...(field.format === undefined ? {} : { format: field.format }),
        ...(field.column === undefined ? {} : { column: field.column }),
        ...(field.datePart === undefined ? {} : { datePart: field.datePart }),
    };
}

// A refusal by its kind, the field and the cap it names, and its message, the version asked under written
// {version} where it names it.
function refused(refusal: PivotSourceRefusal, under: string | undefined): Json {
    return {
        refused: refusal.kind,
        ...(refusal.field === undefined ? {} : { field: refusal.field }),
        ...(refusal.limit === undefined ? {} : { limit: refusal.limit }),
        saying: under === undefined ? refusal.message : refusal.message.replaceAll(under, '{version}'),
    };
}

function axes(list: readonly PivotAnswerAxis[]): Json {
    return list.map(a => ({ field: a.field, items: a.items.map(itemKey), ...(a.wholeNumbers ? { wholeNumbers: true } : {}) }));
}

// The Leaf Aggregates as a case writes them: the leaves, each axis's field and Items, each leaf's Item at
// every level (rows, then columns) and its records, and each value's parts and what it carries at every
// leaf, its numbers to the last bit.
export function answerJson(answered: PivotAnswer): Json {
    const levels = [...answered.rows, ...answered.columns];
    const leaves: number[] = Array.from({ length: answered.leafCount }, (_, leaf) => leaf);
    const json: Record<string, Json> = {
        leaves: answered.leafCount,
        rows: axes(answered.rows),
        columns: axes(answered.columns),
        leaf: leaves.map(leaf => {
            const rest = answered.isLevels ? answered.restAt(leaf) : undefined;
            const at = { at: levels.map(a => a.itemAt(leaf)), records: answered.recordsAt(leaf) };
            return rest === undefined ? at : { ...at, rest: { window: rest.window, side: rest.side } };
        }),
        values: answered.values.map(value => ({
            field: value.field,
            parts: value.parts,
            leaves: leaves.map(leaf => {
                const carried: Record<string, Json> = { values: value.valuesAt(leaf), numbers: value.numbersAt(leaf) };
                if (value.nonFiniteAt(leaf)) carried['nonFinite'] = true;
                if (value.parts.includes('sum')) {
                    carried['sum'] = numberJson(value.sumAt(leaf));
                    const absolute = value.absoluteSumAt(leaf);
                    if (absolute !== undefined) carried['absoluteSum'] = doubleJson(absolute);
                }
                if (value.parts.includes('extremes')) {
                    carried['min'] = numberJson(value.minAt(leaf));
                    carried['max'] = numberJson(value.maxAt(leaf));
                }
                if (value.parts.includes('product')) carried['product'] = doubleJson(value.productAt(leaf));
                if (value.parts.includes('variance')) {
                    carried['mean'] = doubleJson(value.meanAt(leaf));
                    carried['m2'] = doubleJson(value.m2At(leaf));
                }
                // A Tally whatever order its values were met in (ADR-0880); a level answer's cells carry the figures.
                if (value.parts.includes('itemTally')) {
                    carried['distinctCount'] = value.distinctCountAt(leaf);
                    if (!answered.isLevels) carried['itemTally'] = value.itemTallyAt(leaf).map(([item, count]) => `${itemKeyText(item)} x${count}`).toSorted(ordinal);
                }
                if (value.parts.includes('numberTally')) {
                    const median = value.medianAt(leaf);
                    if (median !== undefined) carried['median'] = numberJson(median);
                    if (!answered.isLevels) {
                        carried['numberTally'] = value.numberTallyAt(leaf)
                            .toSorted(([a], [b]) => tallied(a) - tallied(b)).map(([number, count]) => [numberJson(number), count]);
                    }
                }
                return carried;
            }),
        })),
    };
    // A level answer's cells (ADR-0370 section 3): an Item of −1 below a cell's depth.
    if (answered.isLevels) json['levels'] = true;
    // Its windows (ADR-0370 section 3): each parent's Items as indexes, and the siblings on either side.
    if (answered.isLevels && answered.windows.length > 0) {
        json['windows'] = answered.windows.map(window => ({ parent: [...window.parent], before: window.before, after: window.after }));
    }
    return json;
}

// An Item's key as the order of an answer in any order sorts it.
function spelled(key: Json): string {
    const item = object(key);
    const value = item['value'];
    return `${text(must(item, 'kind'))}\u0001${value === undefined ? '' : text(value)}`;
}

function tallied(number: PivotNumber): number {
    return number.kind === 'exact' ? decimalToNumber(number.value) : number.value;
}

function ordinal(a: string, b: string): number {
    return a < b ? -1 : a > b ? 1 : 0;
}

// Two leaves by their Items, level by level.
function byPath(a: readonly number[], b: readonly number[]): number {
    for (let i = 0; i < a.length; i++) if (elementAt(a, i) !== elementAt(b, i)) return elementAt(a, i) - elementAt(b, i);
    return 0;
}

// An axis with its Items sorted, and where each Item now stands.
function reorder(axis: Json): { readonly axis: Json; readonly at: readonly number[] } {
    const items = array(must(object(axis), 'items'));
    const order = items.map((_, i) => i).toSorted((a, b) => ordinal(spelled(elementAt(items, a)), spelled(elementAt(items, b))));
    const at = items.map(() => 0);
    order.forEach((item, place) => {
        at[item] = place;
    });
    return { axis: { ...object(axis), items: order.map(i => elementAt(items, i)) }, at };
}

/** An answer whatever order an engine met its records in: each axis's Items in the ordinal order of their kinds
 * and values, and the leaves in the order of their Items. After a Change Batch ExGrid.Data reads its rows in its
 * storage's order and the Script Core in the Snapshot's, and the cases hold what both say. */
function inAnyOrder(answer: Json): Json {
    const written = object(answer);
    const rows = array(must(written, 'rows')).map(reorder);
    const columns = array(must(written, 'columns')).map(reorder);
    const renumbered = [...rows, ...columns].map(axis => axis.at);
    const leaves = array(must(written, 'leaf')).map(object);
    const paths = leaves.map(leaf => array(must(leaf, 'at')).map((item, level) => elementAt(elementAt(renumbered, level), whole(item))));
    const leafOrder = leaves.map((_, l) => l).toSorted((a, b) => byPath(elementAt(paths, a), elementAt(paths, b)));
    return {
        ...written,
        rows: rows.map(axis => axis.axis),
        columns: columns.map(axis => axis.axis),
        leaf: leafOrder.map(l => ({ at: elementAt(paths, l), records: must(elementAt(leaves, l), 'records') })),
        values: array(must(written, 'values')).map(value => {
            const at = array(must(object(value), 'leaves'));
            return { ...object(value), leaves: leafOrder.map(l => elementAt(at, l)) };
        }),
    };
}

// An exact number as {"decimal": its value, trailing zeros dropped}, a double as a number, or as {"double": …}
// where JSON cannot hold it or would drop its sign (-0).
function numberJson(number: PivotNumber): Json {
    return number.kind === 'exact' ? exactJson(decimalText(number.value)) : doubleJson(number.value);
}

function exactJson(written: string): Json {
    return { decimal: written.includes('.') ? written.replace(/0+$/u, '').replace(/\.$/u, '') : written };
}

function doubleJson(number: number): Json {
    if (Object.is(number, -0)) return { double: '-0' };
    return Number.isFinite(number) ? number : { double: String(number) };
}

// A value a record behind a cell carries, as a case writes a value: a date, carried by its ticks (a whole
// number is carried as a decimal), as its text.
export function detailValue(value: PivotDetailValue): Json {
    if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
    if (typeof value === 'number') return doubleJson(value);
    if (isDecimal(value)) return exactJson(decimalText(value));
    const written = ticksText(value);
    return { date: written.endsWith('T00:00:00') ? written.slice(0, -'T00:00:00'.length) : written };
}
