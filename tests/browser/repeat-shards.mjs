// The runners that repeat a pull request's changed specs three times (ci.yml's browser-repeat, ADR-0920 section 9):
//
//   node repeat-shards.mjs <spec files…>
//
// Prints them as that job's matrix, one `{ host, shard, shards }` a runner. A host that none of the files' tests is for
// has none. shard-files.mjs then says which of the tests each shard takes.
import { dealt, listed } from './listing.mjs';

// How many of a host's tests are some four minutes for one runner: three times over, in two browsers, in four lanes. A
// test takes a Blazor host nearly twice what one takes the React host (102 such jobs of 2026-12-25).
const TESTS = { react: 70, wasm: 40, server: 40 };
// How many tests one of these files' counts for. The differential runs its scenario twice behind a 150 ms round trip: 22
// seconds a test on the Server host and 8 on WebAssembly, where another takes four (three whole runs of 2026-12-26). Its
// thirty were given one runner, for eight minutes in each browser.
const COUNTS = { 'differential.spec.mjs': { react: 1, wasm: 2, server: 5 } };
// Every other job of the run wants one of the organization's twenty runners at the same time.
const MOST = 3;

const specs = process.argv.slice(2);
const runners = await Promise.all(Object.entries(TESTS).map(async ([host, share]) => {
    const tests = await listed([...specs, '--project=chrome'], { EXGRID_HOSTING: host });
    // What one shard cannot give a part of to another: a file, or a test of a file that deals its tests out.
    const pieces = new Set(tests.map(({ file, name }) => (dealt(file) ? `${file} › ${name}` : file)));
    const count = tests.reduce((sum, { file }) => sum + (COUNTS[file]?.[host] ?? 1), 0);
    const shards = Math.min(MOST, pieces.size, Math.ceil(count / share));
    console.error(`${host}: ${tests.length} tests, ${shards} shards.`);
    return Array.from({ length: shards }, (_, at) => ({ host, shard: at + 1, shards }));
}));
if (runners.flat().length === 0) {
    console.error(`repeat-shards.mjs: no host runs a test of these: ${specs.join(' ')}`);
    process.exit(1);
}
console.log(JSON.stringify(runners.flat()));
