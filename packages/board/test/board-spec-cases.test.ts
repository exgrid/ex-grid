// Runs the shared Board cases of tests/cases/board/ (kind boardSpec; ADR-0340, ADR-0370 section 3), which xUnit runs
// against ExBoard's reader as well: a Board read, held to what the case says it holds, or its refusal, path and
// words. tests/cases/README.md says what a file holds.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BoardRefusedError, decimalText, ticksText, type SnapshotKind } from '@ex-grid/data';
import type { Entry } from '@ex-grid/sheet-engine';
import { cases, integer, isObject, key, startingWith, text, type Json, type JsonObject } from '../../data/test/case-json';
import { readBoard, type BoardReading, type BoardValue, type BoardView, type FigureBound, type FigureMeasure, type FigurePart } from '../src/index';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../tests/cases/board');

function view(shown: BoardView): Json {
    const base = { id: shown.id, kind: shown.kind, title: shown.title, data: [...shown.data] };
    switch (shown.kind) {
        case 'grid':
            return { ...base, columns: shown.grid.columns.map(c => ({
                column: c.column, kind: c.kind, header: c.header, format: c.format === undefined ? null : c.format, ...(c.tone === undefined ? {} : { tone: c.tone }),
                ...(c.aggregation === undefined ? {} : { aggregation: c.aggregation }),
                ...(c.computed === undefined ? {} : { computed: c.computed.formula }),
            })), ...(shown.grid.groupBy.length === 0 ? {} : { groupBy: [...shown.grid.groupBy] }),
            ...(shown.grid.openLevels === 0 ? {} : { openLevels: shown.grid.openLevels }), ...(shown.grid.grandTotalRow ? { grandTotalRow: true } : {}) };
        case 'pivot':
            return {
                ...base, rows: shown.layout.rows.map(f => f.field), columns: shown.layout.columns.map(f => f.field), values: shown.layout.values.map(f => f.field),
            };
        case 'chart': return base;
        case 'pivotChart': return { ...base, chart: { ...shown.chart } };
        case 'figure': {
            const { format, tone, compare, trend } = shown.figure;
            return { ...base, figure: { ...part(shown.figure), format, ...(tone === undefined ? {} : { tone }),
                compare: compare.map(one => ({ label: one.label, ...part(one), ...(one.tone === undefined ? {} : { tone: one.tone }) })),
                ...(trend === undefined ? {} : { trend: { by: trend.by, ...(trend.every === undefined ? {} : { every: trend.every }), ...part(trend) } }) } };
        }
        case 'sheet': return { ...base, sheets: shown.sheet.sheets.map(sheet => ({
            name: sheet.name,
            cells: Object.fromEntries(sheet.cells.map(({ address, entry }) => [address.toString(), holds(entry)])),
            dates: Object.fromEntries(sheet.cells.flatMap(({ address, dateFormat }) => (dateFormat === undefined ? [] : [[address.toString(), dateFormat.code]]))),
            formats: sheet.formats.map(({ range }) => range.toString()),
            widths: sheet.widths.map(({ columns, width }) => [columns.toString(), width]),
            frozen: [sheet.frozenRows, sheet.frozenColumns],
        })) };
        default: throw new Error(`'${String(shown satisfies never)}' is not a view.`);
    }
}

// An Entry as a case writes it: a Formula's text, or a constant's value, a date its serial.
function holds({ formula, constant }: Entry): Json {
    if (formula !== undefined) return formula;
    if (constant === undefined) throw new Error('An Entry is a Formula or a constant.');
    switch (constant.kind) {
        case 'number': return constant.number;
        case 'boolean': return constant.boolean;
        case 'text': return { text: constant.text };
        case 'error': return { error: constant.error };
        default: throw new Error(`'${String(constant.kind satisfies never)}' is no kind.`);
    }
}

function part(figure: FigurePart): JsonObject {
    return { ...measure(figure), ...(figure.per === undefined ? {} : { per: measure(figure.per) }) };
}

function measure({ data, column, aggregation, where }: FigureMeasure): JsonObject {
    return { data, column, aggregation, where: where.map(condition => 'values' in condition
        ? { column: condition.column, values: condition.values.map(value => cell(value, condition.kind)) }
        : { column: condition.column, ...bound('from', condition.from, condition.kind), ...bound('to', condition.to, condition.kind) }) };
}

function bound(end: 'from' | 'to', at: FigureBound | undefined, kind: SnapshotKind): JsonObject {
    return at === undefined ? {} : { [end]: at.day ? { day: cell(at.value, kind) } : cell(at.value, kind) };
}

// A value as a boardInput case writes one of its kind.
function cell(value: BoardValue, kind: SnapshotKind): Json {
    if (typeof value === 'bigint') return kind === 'date' ? ticksText(value) : integer(value);
    return value !== null && typeof value === 'object' ? decimalText(value) : value;
}

/** What a Board holds, as tests/cases/README.md writes it under boardSpec. */
function summary(board: BoardReading): JsonObject {
    return {
        title: board.title,
        inputs: board.inputs.map(input => ({
            name: input.name, columns: input.columns.map(c => ({ name: c.name, type: c.kind })),
            ...(input.computed.length === 0 ? {} : { computed: input.computed.map(c => ({ name: c.name, formula: c.formula, type: c.kind })) }),
        })),
        views: board.views.map(view),
        layout: board.layout.map(row => ({ cells: row.cells.map(c => [c.view, c.width]), height: row.height })),
        links: board.links.map(l => ({ from: l.from, to: [...l.to], on: [...l.on], ...(l.by === 'filters' ? { by: l.by } : {}) })),
        outputs: board.outputs.map(o => ({ name: o.name, from: o.from, on: [...o.on], confirm: o.confirm, ...(o.entered ? { entered: true } : {}) })),
        ...(board.sync.length > 0 ? { sync: board.sync.map(together => [...together]) } : {}),
    };
}

const files = fs.readdirSync(root)
    .filter(name => name.endsWith('.json'))
    .toSorted()
    .map(name => ({ name, json: JSON.parse(fs.readFileSync(path.join(root, name), 'utf8')) as Json }))
    .filter(({ json }) => key(json, 'kind') === 'boardSpec');

for (const { name: file, json } of files) {
    describe(`board/${file}`, () => {
        for (const entry of cases(json)) {
            it(text(key(entry, 'name')), () => {
                expect.hasAssertions();
                const read = (): BoardReading => readBoard(text(key(entry, 'read')));
                const refused = entry['refused'];
                if (refused !== undefined) {
                    expect(read).toThrow(BoardRefusedError);
                    expect(read).toThrow(expect.objectContaining({ path: text(key(refused, 'path')) }));
                    const saying = isObject(refused) ? refused['saying'] : undefined;
                    // A message quoting a platform's own words is held to the words before them.
                    if (saying === undefined) expect(read).toThrow(expect.objectContaining({ message: text(key(refused, 'message')) }));
                    else expect(read).toThrow(startingWith(text(saying)));
                    return;
                }
                const held = summary(read());
                const expected = entry['expect'];
                if (expected !== undefined) {
                    expect(held).toEqual(expected);
                    return;
                }
                const keys = ['links', 'outputs', 'sync'].filter(k => entry[k] !== undefined);
                expect(keys.length).toBeGreaterThan(0);
                for (const k of keys) expect(held[k]).toEqual(entry[k]);
            });
        }
    });
}
