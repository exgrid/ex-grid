// Holds read-json.mjs to what CI's scripts ask of it: `npm test`, or `node --test tools/scripts/read-json.test.mjs`.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { readJson } from './read-json.mjs';

/** Asks a server that meets each question with the next of these, and gives `judge` the asking; says how many it got. */
async function questionsPut(answers, judge) {
    let questions = 0;
    const server = createServer((request, response) => {
        const answer = answers[questions++];
        if (answer === 'hangs up') request.socket.destroy();
        else response.writeHead(answer).end(answer === 200 ? '{"versions":["9.6.0"]}' : 'not this time');
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
        await judge(readJson(`http://127.0.0.1:${server.address().port}/index.json`, { again: [1, 1] }));
    } finally {
        server.close();
    }
    return questions;
}
const said = async (asking) => assert.deepEqual(await asking, { versions: ['9.6.0'] });

await test('A question that nothing answers is put again, and has the answer it gets then', async () => {
    assert.equal(await questionsPut(['hangs up', 503, 200], said), 3);
    assert.equal(await questionsPut([429, 200], said), 2);
});

await test('What a server answers is not asked again, a 404 among it', async () => {
    assert.equal(await questionsPut([404, 200], (asking) => assert.rejects(asking, /index\.json answered 404\.$/)), 1);
});

await test('A server that never answers refuses the run, which says who did not', async () => {
    assert.equal(await questionsPut(['hangs up', 'hangs up', 'hangs up', 200], (asking) => assert.rejects(asking, /index\.json did not answer: .+\.$/)), 3);
});
