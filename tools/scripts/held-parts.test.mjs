// Holds held-parts.mjs to what it is for (ADR-0451): `npm test`, or `node --test tools/scripts/held-parts.test.mjs`. It
// reads the packages of this checkout, because a hold that reaches none of their parts would leave `npm test` green over a
// test that reads a part before it came, and nothing else would say so.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { transform } from 'esbuild';
import heldParts, { held } from '../test/held-parts.mjs';

const packages = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'packages');
const hold = (code, file) => heldParts().transform(code, file);

await test('every part a chart loads late is held, and named as it was (ADR-1024)', async () => {
    for (const name of ['late-parts.ts', 'late-surface.ts']) {
        const file = path.join(packages, 'chart', 'src', 'dom', name);
        const source = fs.readFileSync(file, 'utf8');
        const parts = source.match(/\bimport\('[^']+'\)/g);
        const { code } = await transform(source, { loader: 'ts' });
        const { code: text } = hold(code, file);
        assert.ok(parts.length > 0, `${name} loads nothing`);
        assert.deepEqual(text.match(/heldPart\(\(\) => import\("[^"]+"\)\)/g), parts.map(part => `heldPart(() => ${part.replaceAll('\'', '"')})`));
    }
});

await test('a part asked for has not come in the turns a test lets pass, and comes', async () => {
    const { load } = await import(`data:text/javascript,${encodeURIComponent(held('export const load = () => import(\'data:text/javascript,export default 1\');'))}`);
    let come = false;
    const part = load().then(({ default: value }) => { come = true; return value; });
    await new Promise(resolve => { setTimeout(resolve, 0); });
    assert.equal(come, false);
    assert.equal(await part, 1);
});

await test('a module that loads nothing as it runs is left as it is, and so is one outside the packages\' sources', () => {
    const inPackage = path.join(packages, 'chart', 'src', 'x.ts');
    const inTest = path.join(packages, 'chart', 'test', 'x.ts');
    assert.equal(hold('/* import(\'./a\') */ export const a = \'import(b)\';', inPackage), null);
    assert.equal(hold('export const a = () => import(\'./a\');', inTest), null);
    assert.notEqual(hold('export const a = () => import(\'./a\');', inPackage), null);
});
