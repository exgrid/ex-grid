// How evenly CI cut layer 3 into shards, and the numbers that would cut it more evenly (ADR-0920 section 9).
//
//   node shard-weights.mjs <run id>... [react=3] [wasm=4] [server=5] [--write]
//
// ci.yml's `browser` job gives each shard of a host a run of its tests, in the order Playwright lists them, and
// .github/layer3-shards.json says how many tests each takes. A test takes from a fifth of a second to twenty, so equal
// numbers are not equal times, and the run waits for the longest shard: as the suite grows, one outgrows the others.
// This reads the Chrome shards of the runs it is given with `gh`, takes this checkout's tests at the times they took
// there, plays them over the four lanes of each shard, and prints the numbers whose longest shard is the shortest.
// `--write` puts them in the file. A host keeps the shards it has there, or takes as many as its `=<n>` here says.
//
// Give it several runs, five where there are: one runner can be a third slower than another, and a single run would
// have its shard's tests down as the slow ones. A test takes the middle of its times. One that no run had takes what the
// others of its file took on average, and in a file that none had, what all of them did. What a file's beforeAll takes
// shows as a wait before its first test, and is the file's.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const LANES = 4;
/** What another lane pays to join a file whose tests are dealt out: the app's boot, in seconds. */
const BOOT = 3;
const REPOSITORY = process.env.GITHUB_REPOSITORY ?? 'exgrid/ex-grid';
const SHARDS = path.join(import.meta.dirname, '../../.github/layer3-shards.json');

const write = process.argv.includes('--write');
const runs = process.argv.slice(2).filter((each) => /^\d+$/.test(each));
const asked = process.argv.slice(2).filter((each) => each !== '--write' && !runs.includes(each));
if (runs.length === 0 || !asked.every((each) => /^(react|wasm|server)=[1-9]\d*$/.test(each))) {
    console.error('node shard-weights.mjs <run id>... [react=<shards>] [wasm=<shards>] [server=<shards>] [--write]');
    process.exit(2);
}
/** How many of a host's tests each of its shards takes. */
const shardsOf = JSON.parse(fs.readFileSync(SHARDS, 'utf8'));

const read = (command, args, env = {}) => execFileSync(command, args, {
    cwd: import.meta.dirname, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, ...env },
});
const seconds = (number, unit) => Number(number) * { ms: 0.001, s: 1, m: 60 }[unit];
/** A test's name without the tags at its end: the log writes there those its title does not. */
const untagged = (name) => name.replace(/( @[\w-]+)+$/, '');
const average = (all) => all.reduce((sum, each) => sum + each, 0) / all.length;
/** The middle one, or halfway between the two in the middle. */
const middle = (all) => average(all.toSorted((a, b) => a - b).slice(Math.ceil(all.length / 2) - 1, Math.floor(all.length / 2) + 1));

/** The tests one shard ran, from its log: when each ended, how long it took, its project, its file and its name. */
function ranIn(log) {
    // A test skipped is listed with a dash and no time.
    const line = /^(\S+)Z\s+[✓✘-]\s+\d+\s+\[([^\]]+)\] › ([^:]+):\d+:\d+ › (.*?)(?: \(([\d.]+)(ms|s|m)\))?$/;
    return log.replaceAll(/\x1b\[[\d;]*m/g, '').split('\n').flatMap((text) => {
        const found = line.exec(text.trimEnd());
        if (found === null) return [];
        const [, end, project, file, name, number, unit] = found;
        return [{ end: Date.parse(`${end.slice(0, 23)}Z`) / 1000, took: number === undefined ? 0 : seconds(number, unit), project, file, name: untagged(name) }];
    });
}

/** What a file of this checkout says, read once. */
const sources = new Map();
const source = (file) => sources.get(file) ?? sources.set(file, fs.readFileSync(path.join(import.meta.dirname, file), 'utf8')).get(file);

/** What each file's beforeAll took in a shard: how long the lane that ran the file's first test had stood without one. */
function waitsIn(ran) {
    const starts = ran.map((test) => ({ ...test, start: test.end - test.took })).toSorted((a, b) => a.start - b.start);
    const free = Array.from({ length: LANES }, () => starts[0].start);
    const waits = new Map();
    for (const { start, end, project, file } of starts) {
        // The lane that ended last before this test began; the times are rounded, so where none had, the first to end.
        const ended = free.filter((at) => at <= start + 0.1);
        const lane = free.indexOf(ended.length > 0 ? Math.max(...ended) : Math.min(...free));
        const key = `${project} ${file}`;
        if (source(file).includes('test.beforeAll(') && !waits.has(key)) waits.set(key, Math.max(0, start - free[lane]));
        free[lane] = end;
    }
    return waits;
}

/** This checkout's tests on a host, in the order the shards are cut from: project by project, file by file. */
function listed(host) {
    const listing = JSON.parse(read('npx', ['playwright', 'test', '--list', '--reporter=json', '--project=chrome', '--project=chrome-150'], { EXGRID_HOSTING: host }));
    if (listing.errors?.length > 0) throw new Error(listing.errors.map((error) => error.message).join('\n'));
    const tests = [];
    const walk = (suite, titles) => {
        for (const spec of suite.specs ?? []) {
            for (const { projectName } of spec.tests) tests.push({ project: projectName, file: spec.file, line: spec.line, name: untagged([...titles, spec.title].join(' › ')) });
        }
        for (const inner of suite.suites ?? []) walk(inner, inner.title === '' ? titles : [...titles, inner.title]);
    };
    for (const file of listing.suites) walk(file, []);
    const files = [...new Set(tests.map((test) => test.file))];
    return tests.toSorted((a, b) => Number(a.project !== 'chrome') - Number(b.project !== 'chrome') || files.indexOf(a.file) - files.indexOf(b.file) || a.line - b.line);
}

/** What goes to one lane at a time: a file's tests together, or each on its own where the file deals them out. */
function grouped(tests) {
    const groups = [];
    for (const test of tests) {
        const file = `${test.project} ${test.file}`;
        const last = groups.at(-1);
        const dealt = source(test.file).includes("\ntest.describe.configure({ mode: 'parallel' });");
        if (last?.file === file && !dealt) {
            last.tests += 1;
            last.took += test.took;
        } else {
            groups.push({ file, dealt, tests: 1, took: test.took + (last?.file === file ? 0 : test.wait) });
        }
    }
    return groups;
}

/** When the last of the lanes is done with these groups, each taken by the first lane that is free. */
function played(groups) {
    const lanes = Array.from({ length: LANES }, () => ({ free: 0, file: '' }));
    const begun = new Set();
    for (const { file, dealt, took } of groups) {
        const lane = lanes.reduce((best, each) => (each.free < best.free ? each : best));
        lane.free += took + (dealt && begun.has(file) && lane.file !== file ? BOOT : 0);
        lane.file = file;
        begun.add(file);
    }
    return Math.max(...lanes.map((lane) => lane.free));
}

/** The groups cut into runs, each as long as fits in `limit` seconds. */
function cut(groups, limit) {
    const shards = [[]];
    for (const group of groups) {
        if (shards.at(-1).length > 0 && played([...shards.at(-1), group]) > limit) shards.push([]);
        shards.at(-1).push(group);
    }
    return shards;
}

const jobsOf = new Map(runs.map((run) => [run, JSON.parse(read('gh', ['api', `repos/${REPOSITORY}/actions/runs/${run}/jobs?per_page=100`])).jobs]));
for (const host of Object.keys(shardsOf)) {
    const ran = runs.flatMap((run) => {
        const shards = jobsOf.get(run).map((job) => ({ job, name: /^Layer 3 against the (\w+) host on chrome, shard (\d+)\/(\d+) /.exec(job.name) }))
            .filter(({ name }) => name?.[1] === host).toSorted((a, b) => Number(a.name[2]) - Number(b.name[2]));
        if (shards.length === 0) throw new Error(`Run ${run} has no Chrome shard of the ${host} host.`);
        const inRun = shards.map(({ job }) => ranIn(read('gh', ['api', `repos/${REPOSITORY}/actions/jobs/${job.id}/logs`])));
        const spans = inRun.map((shard) => Math.max(...shard.map((test) => test.end)) - Math.min(...shard.map((test) => test.end - test.took)));
        console.log(`${host}, run ${run}: ${spans.length} shards took ${spans.map((span) => span.toFixed(0)).join(', ')} s from the first test to the last.`);
        return inRun;
    });
    const waits = Map.groupBy(ran.flatMap((tests) => [...waitsIn(tests)]), ([file]) => file);
    const took = Map.groupBy(ran.flat(), (test) => `${test.project} ${test.file} ${test.name}`);
    const byFile = Map.groupBy(ran.flat(), (test) => test.file);
    const times = (tests) => tests.map((test) => test.took);
    const all = average(times(ran.flat()));
    const tests = listed(host).map((test) => {
        const [mine, file, wait] = [took.get(`${test.project} ${test.file} ${test.name}`), byFile.get(test.file), waits.get(`${test.project} ${test.file}`)];
        return {
            ...test,
            took: mine !== undefined ? middle(times(mine)) : file !== undefined ? average(times(file)) : all,
            wait: wait === undefined ? 0 : middle(wait.map(([, seconds]) => seconds)),
        };
    });
    const groups = grouped(tests);
    const count = Number(asked.findLast((each) => each.startsWith(`${host}=`))?.split('=')[1] ?? shardsOf[host].length);
    // Halved until the limit is known to a tenth of a second: a longer limit never asks for more shards.
    let [low, high] = [0, tests.reduce((sum, test) => sum + test.took + test.wait, 0)];
    while (high - low > 0.1) {
        const limit = (low + high) / 2;
        const fits = cut(groups, limit);
        if (fits.length <= count && fits.every((shard) => played(shard) <= limit)) high = limit;
        else low = limit;
    }
    const best = cut(groups, high);
    const unmet = tests.filter((test) => !took.has(`${test.project} ${test.file} ${test.name}`)).length;
    shardsOf[host] = best.map((shard) => shard.reduce((sum, group) => sum + group.tests, 0));
    console.log(`  [${shardsOf[host].join(', ')}] would take ${best.map((shard) => played(shard).toFixed(0)).join(', ')} s`
        + `${unmet > 0 ? ` (${unmet} of ${tests.length} tests were in no run given)` : ''}.`);
}
if (write) {
    fs.writeFileSync(SHARDS, `{\n${Object.entries(shardsOf).map(([host, tests]) => `  "${host}": [${tests.join(', ')}]`).join(',\n')}\n}\n`);
    console.log(`Written: ${path.relative(process.cwd(), SHARDS)}`);
}
