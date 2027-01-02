// Holds the packages to one writing of what more than one of them needs: `npm test`, or
// `node --test tools/scripts/written-twice.test.mjs`. It reads the packages of this checkout.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { functionsOf, writtenTwice } from './written-twice.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** What is written twice on purpose, and why one writing would not do. */
const onPurpose = new Map([
    [['core/src/must.ts#numberAt', 'shared/src/must.ts#elementAt'],
        'read for each row drawn, from typed arrays alone, where elementAt is handed lists of every kind'],
    [['board/src/board-spec.ts#member', 'board/src/sheet-view-spec.ts#member', 'core/src/view-state/view-state-json.ts#memberValue', 'data/src/json.ts#memberOf'],
        'over the JSON reader of @ex-grid/data, which would have to offer it to every Consumer'],
    [['data/src/json.ts#isJsonObject', 'pivot-engine/src/json/json-text.ts#isObject'],
        'each tells an object from the JsonNumber of its own reader: the two are two classes'],
    [['pivot-engine/src/layout/layout-edits.ts#lastFieldIndex', 'pivot/src/field-list.ts#lastFieldPlace'],
        'over the layout of @ex-grid/pivot-engine, which would have to offer it to every Consumer'],
    [['sheet-engine/src/workbook.ts#filterRange', 'sheet-xlsx/src/excel-tables.ts#filterRange'],
        'makes a CellRange of @ex-grid/sheet-engine, which would have to offer it to every Consumer'],
]);

await test('A function two packages need is written once', () => {
    const files = execFileSync('git', ['ls-files', '--', 'packages/*/src/*.ts', 'packages/*/src/*.tsx'], { cwd: root, encoding: 'utf8' })
        .split('\n').filter(file => file !== '' && fs.existsSync(path.join(root, file)));
    assert.ok(files.length > 500, `only ${files.length} sources were found`);
    const found = new Set(writtenTwice(files.map(file => [file.slice('packages/'.length), fs.readFileSync(path.join(root, file), 'utf8')])).map(group => group.join('\n')));
    const told = new Set([...onPurpose.keys()].map(group => group.join('\n')));
    assert.deepEqual([...found.difference(told)], [], 'write it once in packages/shared/src and take it from there by its relative path');
    assert.deepEqual([...told.difference(found)], [], 'no longer written twice: take it off the list above');
});

const body = `    const whole = Math.floor(value);
    const fraction = value - whole; // what is left
    // A tie goes to the even one.
    return fraction > 0.5 || (fraction === 0.5 && whole % 2 === 1) ? whole + 1 : whole;
}
`;

await test('Two packages that write one body are found by it, whatever they name it and say of it', () => {
    const sources = [
        ['chart/src/a.ts', `import { b } from './b';\n\n/** One. */\nexport function rounded(value: number): number {\n${body}`],
        ['core/src/b.ts', `const a = 1;\nfunction nearest(\n    value: number,\n): number {\n${body.replace('    // A tie goes to the even one.\n', '')}`],
        ['core/src/c.ts', `function other(value: number): number {\n${body.replace('0.5 &&', '0.25 &&')}`],
    ];
    assert.deepEqual(writtenTwice(sources), [['chart/src/a.ts#rounded', 'core/src/b.ts#nearest']]);
    assert.deepEqual(functionsOf(sources[1][1]).map(({ name }) => name), ['nearest']);
});

await test('One package, a Wrapper and a short function are not held to it', () => {
    const rounded = `function rounded(value: number): number {\n${body}`;
    const short = 'function isNone(value: number): boolean {\n    return value === 0;\n}\n';
    assert.deepEqual(writtenTwice([['core/src/a.ts', rounded + short], ['core/src/b.ts', rounded], ['chart-mui/src/a.ts', rounded], ['data/src/a.ts', short]]), []);
});
