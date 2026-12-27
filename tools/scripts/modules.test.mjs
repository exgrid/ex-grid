// Holds modules.mjs to what a package's dist/ is (ADR-1020): `npm test`, or `node --test tools/scripts/modules.test.mjs`.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { buildModules, followModules, importsOf } from './modules.mjs';

/** Writes `files` as a workspace's packages/, and gives `judge` the directory of its package `one`. */
async function workspaceOf(files, judge) {
    const packages = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ex-grid-modules-')));
    try {
        for (const [file, source] of Object.entries(files)) {
            fs.mkdirSync(path.dirname(path.join(packages, file)), { recursive: true });
            fs.writeFileSync(path.join(packages, file), source);
        }
        await judge(path.join(packages, 'one'));
    } finally {
        fs.rmSync(packages, { recursive: true, force: true });
    }
}

await test('ADR-1020: each module is a file of its own, and Node reads them as they stand', () => workspaceOf({
    'one/package.json': '{ "type": "module" }',
    'one/src/index.ts': "export { total } from './parts';\nexport { double } from './parts/double';\nexport type { Sum } from './types';\n",
    'one/src/types.ts': 'export type Sum = number;\n',
    'one/src/parts/index.ts': "import names from './names.json';\nimport { twice } from '../../../shared/src/twice';\nexport const total: number = twice(names.length);\n",
    'one/src/parts/names.json': '["a", "b"]',
    'one/src/parts/double.tsx': "import { twice } from '../../../shared/src/twice';\nexport const double = (value: number): number => twice(value);\n",
    'one/src/never-reached.ts': 'export const never = 1;\n',
    'shared/src/twice.ts': 'export const twice = (value: number): number => value * 2;\n',
}, async directory => {
    await buildModules(directory, []);
    const { files, missing } = followModules(directory, 'dist/index.js');
    assert.deepEqual(missing, []);
    const modules = ['dist/index.js', 'dist/parts/double.js', 'dist/parts/index.js', 'dist/shared/twice.js'];
    assert.deepEqual(new Set(files.keys()), new Set(modules));
    const written = fs.readdirSync(path.join(directory, 'dist'), { recursive: true, withFileTypes: true }).filter(entry => entry.isFile());
    assert.equal(written.length, modules.length * 2, 'each module and its source map, and nothing else');
    const { total, double } = await import(pathToFileURL(path.join(directory, 'dist/index.js')).href);
    assert.deepEqual([total, double(4)], [4, 8]);
}));

await test('ADR-1020: a package it takes stays an import, and one it does not declare is refused', () => workspaceOf({
    'one/src/index.ts': "export { other } from '@ex-grid/other';\nexport { given } from '../../two/src/given';\n",
    'two/src/given.ts': 'export const given = 1;\n',
}, async directory => {
    await assert.rejects(buildModules(directory, ['@ex-grid/other']), /name that package in its dependencies/);
    fs.writeFileSync(path.join(directory, 'src/index.ts'), "export { other } from '@ex-grid/other';\n");
    await buildModules(directory, ['@ex-grid/other']);
    assert.deepEqual([...followModules(directory, 'dist/index.js').files], [['dist/index.js', ['@ex-grid/other']]]);
}));

await test('A relative import that names no file is told, and every form of an import is read', () => workspaceOf({
    'one/dist/index.js': "import './a.js';\nexport * from './gone.js';\n",
    'one/dist/a.js': 'export const a = 1;\n',
}, directory => {
    assert.deepEqual(followModules(directory, 'dist/index.js').missing, [{ file: 'dist/index.js', specifier: './gone.js' }]);
    assert.deepEqual(importsOf([
        "import a, { b } from 'one';", "export * from 'two';", "import 'three';", "const c = await import('four');", "var d = __require('five');", '/// <reference types="six" />',
    ].join('\n')), ['one', 'two', 'three', 'four', 'five', 'six']);
}));
