// Layer 1: the layout cases (tests/cases/pivot; ADR-0370 sections 2 and 5), run against the Script Core's
// engine. Kind "pivotLayoutEdits": a layout and the Field List gestures and Layout menu choices made on it
// (ADR-0061), each answered by the layout it makes, `same` where it hands back the layout it was given, the
// refusal of an edit that may be refused, or what it throws; a step may also read the Layout menu and the
// report. Kind "pivotLayoutJson": a saved layout read and written again (ADR-0059), or what refuses it.
// dotnet/tests/ExPivot.Engine.Tests/Cases/PivotLayoutCaseTests.cs is the C# runner, and the one that writes the
// answers.
import { describe, expect, it } from 'vitest';
import {
    chooseLayout, clearFilters, computePivot, createPivotLayout, pivotRecordField, setDateFilter, setLabelFilter, setEmptyCells, setMultipleFilters, setShowItemsWithNoData, setSlicer, setValueFilter, isLayoutChosen, layoutChoiceChanges, moveEntry, pivotLayoutChoices, placeField, readPivotLayoutJson,
    refusalWord, removeEntry, setCollapsed, setFieldCollapsed, setHiddenItems, setSort, setSubtotals, setValueField, tickField, groupingOf, pivotDateUnits, pivotFieldsUnder, pivotSlicers, setGrouping, type PivotGrouping,
    untickField, valuesPseudoField, writePivotLayoutJson, type PivotArea, type PivotEditResult, type PivotEntry, type PivotFieldInfo,
    type PivotLayout, type PivotLayoutChoice, type PivotOptions, type PivotValueFieldInput,
} from '../src/index';
import { defined } from '../src/must';
import { englishWordFor } from '../src/words/pivot-words';
import { array, caseFiles, dataSet, itemKeyOf, layoutOf, must, object, optionsOf, orNull, parseJson, refusalOf, text, type DataSet, type Json, type JsonObject } from './cases';
import { read } from './readings';

const areas: readonly PivotArea[] = ['filters', 'rows', 'columns', 'values'];

function areaOf(name: Json): PivotArea {
    const found = areas.find(a => a === name);
    if (found === undefined) throw new Error(`${JSON.stringify(name)} is not an Area.`);
    return found;
}

function choiceOf(name: Json): PivotLayoutChoice {
    const found = pivotLayoutChoices.find(c => c === name);
    if (found === undefined) throw new Error(`${JSON.stringify(name)} is not a Layout menu choice.`);
    return found;
}

function numberOf(written: Json): number {
    if (typeof written !== 'number') throw new TypeError(`${JSON.stringify(written)} is not a number.`);
    return written;
}

function booleanOf(written: Json): boolean {
    if (typeof written !== 'boolean') throw new TypeError(`${JSON.stringify(written)} is not true or false.`);
    return written;
}

// The layout as a case writes it: the layout's JSON without its version.
function layoutJson(layout: PivotLayout): Json {
    const { version: _, ...rest } = object(parseJson(writePivotLayoutJson(layout)));
    return rest;
}

// What Group… is given, as a case writes it: `{"kind": "range", "width": 10, "start": 0}`, `{"kind": "date", "units": ["month"]}`.
function groupingFrom(written: JsonObject): PivotGrouping {
    const given = (name: string): Json | undefined => written[name];
    const [start, end, days] = [given('start'), given('end'), given('days')];
    if (must(written, 'kind') === 'range') {
        return { kind: 'range', width: numberOf(must(written, 'width')), ...(start === undefined ? {} : { start: numberOf(start) }), ...(end === undefined ? {} : { end: numberOf(end) }) };
    }
    const units = array(must(written, 'units')).map(name => defined(pivotDateUnits.find(unit => unit === name), 'a unit of dates'));
    return {
        kind: 'date', units, ...(days === undefined ? {} : { days: numberOf(days) }), ...(start === undefined ? {} : { start: text(start) }), ...(end === undefined ? {} : { end: text(end) }),
    };
}

// The same, as Group… opens with it: null for a field in no groups.
function groupingWritten(grouping: PivotGrouping | undefined): Json {
    if (grouping === undefined) return null;
    const { start, end } = grouping;
    const bounds = { ...(start === undefined ? {} : { start }), ...(end === undefined ? {} : { end }) };
    if (grouping.kind === 'range') return { kind: 'range', width: grouping.width, ...bounds };
    return { kind: 'date', units: [...grouping.units], ...(grouping.days === undefined ? {} : { days: grouping.days }), ...bounds };
}

// An edit as a step writes it: its gesture's name, the field or entry it is made on, and its arguments.
function apply(layout: PivotLayout, step: JsonObject, infos: ReadonlyMap<string, PivotFieldInfo>, data: DataSet, options: PivotOptions):
    { readonly made: PivotLayout; readonly result?: PivotEditResult } {
    const info = (field: Json): PivotFieldInfo => {
        // A group with a name of its own is placed as a field is (ADR-0783).
        const group = pivotFieldsUnder(data.fields, layout.groups, layout.calculatedFields).find(f => f.name === field && (f.group ?? f.calculated) !== undefined);
        const found = group === undefined ? infos.get(text(field)) : { name: group.name, caption: group.caption, type: group.type };
        if (found === undefined) throw new Error(`The data set declares no field ${JSON.stringify(field)}.`);
        return found;
    };
    const entry = (written: Json): PivotEntry => (typeof written === 'string'
        ? valuesPseudoField(layout.valuesAxis)
        : { area: areaOf(must(object(written), 'area')), index: numberOf(must(object(written), 'index')) });
    const tick = step['tick'];
    if (tick !== undefined) return { made: tickField(layout, info(tick)) };
    const untick = step['untick'];
    if (untick !== undefined) return { made: untickField(layout, text(untick)) };
    const place = step['place'];
    if (place !== undefined) return { made: placeField(layout, info(place), areaOf(must(step, 'area')), numberOf(must(step, 'index'))) };
    const move = step['move'];
    if (move !== undefined) {
        const field = step['field'];
        return { made: moveEntry(layout, entry(move), areaOf(must(step, 'to')), numberOf(must(step, 'index')), field === undefined ? undefined : info(field)) };
    }
    const remove = step['remove'];
    if (remove !== undefined) return { made: removeEntry(layout, entry(remove)) };
    const hide = step['setHiddenItems'];
    if (hide !== undefined) {
        const result = setHiddenItems(layout, text(hide), array(must(step, 'hidden')).map(itemKeyOf), array(must(step, 'items')).map(itemKeyOf));
        return { made: result.layout, result };
    }
    const labelled = step['setLabelFilter'];
    if (labelled !== undefined) {
        // The filter as a layout's JSON writes one, or null to clear it (ADR-0641).
        const written = step['filter'];
        const filter = written === undefined || written === null ? undefined : layoutOf({ rows: [{ field: 'f', labelFilter: written }] }).rows[0]?.labelFilter;
        return { made: setLabelFilter(layout, text(labelled), filter) };
    }
    const dated = step['setDateFilter'];
    if (dated !== undefined) {
        // The filter as a layout's JSON writes one, or null to clear it (ADR-0882).
        const written = step['filter'];
        const filter = written === undefined || written === null ? undefined : layoutOf({ rows: [{ field: 'f', dateFilter: written }] }).rows[0]?.dateFilter;
        return { made: setDateFilter(layout, text(dated), filter) };
    }
    const cleared = step['clearFilters'];
    if (cleared !== undefined) return { made: clearFilters(layout, text(cleared)) };
    const emptyCells = step['setEmptyCells'];
    if (emptyCells !== undefined) return { made: setEmptyCells(layout, text(emptyCells)) };
    const noData = step['setShowItemsWithNoData'];
    if (noData !== undefined) return { made: setShowItemsWithNoData(layout, text(noData), booleanOf(must(step, 'show'))) };
    const several = step['setMultipleFilters'];
    if (several !== undefined) return { made: setMultipleFilters(layout, booleanOf(several)) };
    const sliced = step['setSlicer'];
    if (sliced !== undefined) {
        const slicer = step['slicer'];
        return { made: setSlicer(layout, text(sliced), pivotSlicers.find(kind => kind === slicer)) };
    }
    const valued = step['setValueFilter'];
    if (valued !== undefined) {
        // The filter as a layout's JSON writes one, or null to clear it (ADR-0641).
        const written = step['filter'];
        const filter = written === undefined || written === null ? undefined : layoutOf({ rows: [{ field: 'f', valueFilter: written }] }).rows[0]?.valueFilter;
        return { made: setValueFilter(layout, text(valued), filter) };
    }
    const grouped = step['setGrouping'];
    if (grouped !== undefined) {
        const written = must(step, 'grouping');
        return { made: setGrouping(layout, text(grouped), written === null ? undefined : groupingFrom(object(written)), data.fields, options) };
    }
    const sort = step['setSort'];
    if (sort !== undefined) {
        const [placement] = layoutOf({ rows: [{ field: 'f', sort: must(step, 'sort') }] }).rows;
        if (placement === undefined) throw new Error('The sort reads as no placement.');
        return { made: setSort(layout, text(sort), placement.sort) };
    }
    const subtotals = step['setSubtotals'];
    if (subtotals !== undefined) return { made: setSubtotals(layout, text(subtotals), booleanOf(must(step, 'subtotals'))) };
    const collapse = step['setCollapsed'];
    if (collapse !== undefined) return { made: setCollapsed(layout, text(collapse), itemKeyOf(must(step, 'item')), booleanOf(must(step, 'collapsed'))) };
    const field = step['setFieldCollapsed'];
    if (field !== undefined) return { made: setFieldCollapsed(layout, text(field), booleanOf(must(step, 'collapsed'))) };
    const index = step['setValueField'];
    if (index !== undefined) {
        const [value] = layoutOf({ values: [must(step, 'value')] }).values;
        if (value === undefined) throw new Error('The Value Field reads as none.');
        const result = setValueField(layout, numberOf(index), value, data.fields, options);
        return { made: result.layout, result };
    }
    const choice = step['choose'];
    if (choice !== undefined) return { made: chooseLayout(layout, choiceOf(choice)) };
    throw new Error(`${JSON.stringify(step)} names no edit the cases make.`);
}

function edits(file: JsonObject, entry: JsonObject): Json {
    const data = dataSet(file, entry);
    const infos = new Map(data.fields.map(f => [f.name, { name: f.name, caption: f.caption, type: f.type }]));
    const options = optionsOf(file, entry);
    const start = layoutOf(must(entry, 'layout'));
    let previous = start;
    return array(must(entry, 'edits')).map(written => {
        const step = object(written);
        const on = step['on'] === 'previous' ? previous : start;
        try {
            const { made, result } = apply(on, step, infos, data, options);
            const answer: Record<string, Json> = {};
            const refusal = result?.refusal;
            if (refusal !== undefined) {
                answer['refused'] = refusal;
                answer['word'] = orNull(englishWordFor(refusalWord(refusal)));
            } else if (made === on) {
                answer['same'] = true;
            } else {
                answer['layout'] = layoutJson(made);
            }
            if (step['menu'] !== undefined) {
                answer['chosen'] = pivotLayoutChoices.filter(c => isLayoutChosen(made, c));
                answer['enabled'] = pivotLayoutChoices.filter(c => layoutChoiceChanges(made, c));
            }
            const opens = step['opens'];
            if (opens !== undefined) answer['grouping'] = groupingWritten(groupingOf(made, text(opens)));
            if (step['report'] !== undefined) answer['report'] = read(computePivot(data.records, data.fields, made, options), ['captions'], data);
            previous = made;
            return answer;
        } catch (error) { // oxlint-disable-line ex-grid/no-catch -- a refusal is the step's answer, compared below
            return refusalOf(error);
        }
    });
}

function layoutJsonAnswer(entry: JsonObject): Json {
    try {
        return writePivotLayoutJson(readPivotLayoutJson(text(must(entry, 'read'))));
    } catch (error) { // oxlint-disable-line ex-grid/no-catch -- a refusal is the document's answer, compared below
        return refusalOf(error);
    }
}

// What a case expects of the Script Core: a step's refusal that names the platform's own API, or that .NET
// splits from the value it refuses, says the Script Core's message in the step's `scriptSaying`; a whole
// answer that differs is the case's `scriptExpect`.
function expected(entry: JsonObject): Json {
    const whole = entry['scriptExpect'];
    if (whole !== undefined) return whole;
    const answer = must(entry, 'expect');
    const steps = entry['edits'];
    if (steps === undefined) return answer;
    return array(answer).map((step, i) => {
        const saying = object(defined(array(steps)[i], 'a step for each answer'))['scriptSaying'];
        return saying === undefined ? step : { ...object(step), saying };
    });
}

const kinds: readonly [string, (file: JsonObject, entry: JsonObject) => Json][] = [
    ['pivotLayoutEdits', edits],
    ['pivotLayoutJson', (_, entry) => layoutJsonAnswer(entry)],
];

for (const [name, answer] of kinds) {
    for (const file of caseFiles(name)) {
        describe(`pivot/${file.file}`, () => {
            for (const entry of file.cases) {
                it(text(must(entry, 'name')), () => {
                    expect(answer(file.document, entry)).toEqual(expected(entry));
                });
            }
        });
    }
}

describe('ADR-0780: what a calculation is made in and against', () => {
    const records = [{ region: 'East', amount: 1 }, { region: 'West', amount: 2 }];
    const fields = [
        pivotRecordField<(typeof records)[number]>({ name: 'Region', type: 'text', value: record => record.region }),
        pivotRecordField<(typeof records)[number]>({ name: 'Amount', type: 'number', value: record => record.amount }),
    ];
    const refused: readonly (readonly [Partial<PivotValueFieldInput>, string])[] = [
        [{ showValuesAs: 'differenceFrom', baseItem: 'next' }, "The Value Field of 'Amount' is shown as DifferenceFrom, which is calculated in a Base Field, and names none (ADR-0780)."],
        [{ showValuesAs: 'differenceFrom', baseField: 'Region' }, "The Value Field of 'Amount' is shown as DifferenceFrom, which is calculated against a Base Item, and names none (ADR-0780)."],
    ];

    it('ADR-0780: a layout made in code names the Base Field and the Base Item its calculation takes, or is refused', () => {
        for (const [value, saying] of refused) {
            const layout = createPivotLayout({ rows: ['Region'], values: [{ field: 'Amount', ...value }] });
            expect(() => computePivot(records, fields, layout)).toThrow(saying);
        }
    });
});
