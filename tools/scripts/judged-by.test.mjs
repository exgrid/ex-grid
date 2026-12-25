// Holds judged-by.mjs to ADR-0920 section 8 and ADR-0056 rule 4: `npm test`, or `node --test tools/scripts/judged-by.test.mjs`.
//
// The rule is run in a merge queue made up here, on a clock of its own, where every run asks at its own moment. This queue
// merges a pull request as soon as its run and those in front of it are green. GitHub's merges a stack in one go, which
// is the easier of the two for the rule, and nothing here leans on it.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';
import { conflictsOf, groupOf, HOSTS, LEFT, lookAtPull, lookInQueue, REPEATS, repeatedUpTo, repeatsPassed, waitForTop } from './judged-by.mjs';

const UNFINISHED = 5; // the groups GitHub has under way at once, by main's ruleset

/** Numbers from 0 to 1, the same for the same seed. @param {number} seed */
function randomOf(seed) {
    let state = seed;
    return () => {
        state = (state + 0x6d2b79f5) | 0;
        let t = Math.imul(state ^ (state >>> 15), state | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
    };
}

/**
 * Runs the queue until it is empty. The pull requests are numbered from 1, up the first stack and on through the next.
 * @typedef {object} Stack
 * @property {number} height
 * @property {Array<[number, number]>} joins when it joins the queue, in seconds, and up to which pull request of it
 * @property {number[]} [judged] the pull requests that a run found green on their own branches, main being where it is
 * @property {number} [breaks] the one that turns every tree it is in red
 * @property {number} [conflicts] the one that does not merge on what is in front of it in the queue
 * @property {[number, number]} [out] when a user takes one out of the queue, and which
 * @param {Stack[]} stacks @param {number} seed how long everything takes
 */
async function queueOf(stacks, seed) {
    const random = randomOf(seed);
    const clock = { now: 0, over: false };
    const timers = [];
    const delay = (from, to = from) => new Promise((resolve) => timers.push({ at: clock.now + from + random() * (to - from), resolve }));
    const pause = () => delay(15);
    const time = () => new Date(Date.UTC(2026, 11, 25) + clock.now * 1000).toISOString().slice(0, 19);

    const pulls = [];
    const joined = new Map(); // by pull request: when it joined the queue, null once it is out
    const runs = new Map(); // by a group's commit
    const judged = new Set(); // the trees that a run found green, each as the pull requests in it
    const broken = [];
    const conflicting = [];
    let queue = [];
    let main = { sha: 'main', tree: '' };
    let commits = 0;
    const result = { judging: 0, merged: [], unjudged: [], said: [], emptied: 0 };

    const answer = async (value) => {
        await delay(0.1, 1.5);
        return value();
    };
    const github = {
        pulls: () => answer(() => pulls.filter((pull) => pull.open).map((pull) => ({ ...pull }))),
        queued: (number) => answer(() => (joined.has(number) ? joined.get(number) : null)),
        groups: () => answer(() => queue.filter((group) => runs.has(group.sha)).map((group) => ({ ...group }))),
        run: (sha) => answer(() => (runs.has(sha) ? { ...runs.get(sha) } : null)),
        judged: (tree) => answer(() => (judged.has(tree) ? 'run' : null)),
        // Asked of any other than the one it stands on, it says nothing, and the queue here would stand still.
        conflicts: (_, under, above) => answer(() => (under === above - 1 && conflicting.includes(above) ? ['a file'] : null)),
    };

    /**
     * New commits for the groups from this place on, over what is in front of them now. One that conflicts gets none, nor
     * do those that stand on it: GitHub keeps them in the queue, says nothing, and builds the next one that merges.
     */
    const build = (from) => {
        /** @param {number} number @returns {boolean} */
        const merges = (number) => {
            if (conflicting.includes(number)) return false;
            const { base } = pulls.find((pull) => pull.number === number);
            return base === 'main' || merges(pulls.find((pull) => pull.branch === base).number);
        };
        const before = queue.slice(0, from);
        let front = before.findLast((group) => group.sha !== null) ?? main;
        queue = before.concat(queue.slice(from).map(({ number }) => {
            if (!merges(number)) return { number, sha: null };
            front = { number, parent: front.sha, sha: `commit ${++commits}`, tree: `${front.tree} ${number}` };
            return front;
        }));
    };
    const join = (numbers) => {
        for (const number of numbers) joined.set(number, time());
        queue.push(...numbers.map((number) => ({ number })));
        build(queue.length - numbers.length);
    };
    /** GitHub takes those that stand on it out with it. */
    const takeOut = (number) => {
        const out = [number];
        for (const pull of pulls) if (out.some((other) => pull.base === `of ${other}`)) out.push(pull.number);
        const place = queue.findIndex((group) => out.includes(group.number));
        queue = queue.filter((group) => !out.includes(group.number));
        for (const other of out) joined.set(other, null);
        build(place);
    };
    const start = async (group) => {
        const run = { number: group.number, began: time(), status: 'in_progress', conclusion: null, url: 'run', tree: group.tree };
        runs.set(group.sha, run);
        const own = { ...group };
        await delay(5, 60);
        const left = await lookInQueue(github, own, pause);
        let green = left !== null;
        if (left === null) {
            if (!judged.has(run.tree)) {
                result.judging++;
                await delay(400, 900);
                if (!run.tree.split(' ').some((number) => broken.includes(Number(number)))) judged.add(run.tree);
            }
            green = judged.has(run.tree);
        } else if (left.waits) {
            // It throws where the job would end red.
            const [end] = await Promise.allSettled([waitForTop(github, own, pause)]);
            green = end.status === 'fulfilled';
            if (end.status === 'rejected') result.said.push(end.reason.message);
        }
        Object.assign(run, { status: 'completed', conclusion: green ? 'success' : 'failure' });
    };
    const state = (group) => runs.get(group.sha)?.conclusion;
    const turn = () => {
        const red = queue.find((group) => state(group) === 'failure');
        if (red !== undefined) takeOut(red.number);
        // Once nothing is in front of it.
        if (queue[0]?.sha === null) takeOut(queue[0].number);
        while (queue.length > 0 && state(queue[0]) === 'success') {
            const [group] = queue.splice(0, 1);
            const pull = pulls.find((other) => other.number === group.number);
            pull.open = false;
            for (const above of pulls) if (above.base === pull.branch) above.base = 'main';
            joined.set(group.number, null);
            main = group;
            result.merged.push(group.number);
            if (![...judged].some((tree) => `${tree} `.startsWith(`${main.tree} `))) result.unjudged.push(group.number);
        }
        const free = UNFINISHED - queue.filter((group) => state(group) === null).length;
        for (const group of queue.filter((other) => other.sha !== null && !runs.has(other.sha)).slice(0, Math.max(free, 0))) void start(group);
    };

    const acts = [];
    for (const { height, joins, judged: before = [], breaks, conflicts, out } of stacks) {
        const numbers = Array.from({ length: height }, (_, i) => pulls.length + i + 1);
        for (const number of numbers) pulls.push({ number, branch: `of ${number}`, base: number === numbers[0] ? 'main' : `of ${number - 1}`, open: true });
        if (breaks !== undefined) broken.push(numbers[breaks - 1]);
        if (conflicts !== undefined) conflicting.push(numbers[conflicts - 1]);
        for (const top of before) if (breaks === undefined || top < breaks) judged.add(` ${numbers.slice(0, top).join(' ')}`);
        for (const [i, [at, upTo]] of joins.entries()) {
            const from = i === 0 ? 0 : joins[i - 1][1];
            // The rest of a stack joins while its first part is on the way or merged, not when that was thrown out.
            const act = () => {
                if (numbers.slice(0, from).every((number) => result.merged.includes(number) || queue.some((group) => group.number === number))) join(numbers.slice(from, upTo));
            };
            acts.push({ at, act });
        }
        if (out !== undefined) acts.push({ at: out[0], act: () => queue.some((group) => group.number === numbers[out[1] - 1]) && takeOut(numbers[out[1] - 1]) });
    }
    for (const { at, act } of acts) void delay(at).then(act);
    const last = Math.max(...acts.map(({ at }) => at));
    const turns = async () => {
        for (; clock.now <= last || queue.length > 0; await delay(3)) turn();
        result.emptied = clock.now;
        // Longer than any run judges: one that is still under way waits for what does not come.
        await delay(1000);
        clock.over = true;
    };
    void turns();
    for (;;) {
        // Until everything that goes on without the clock has gone on.
        await new Promise((resolve) => void setImmediate(resolve));
        if (clock.over) break;
        const next = timers.reduce((a, b) => (b.at < a.at ? b : a));
        timers.splice(timers.indexOf(next), 1);
        clock.now = next.at;
        assert.ok(clock.now < 6 * 3600, `The queue stands still: ${queue.map((group) => group.number).join(', ')}.`);
        next.resolve();
    }
    assert.deepEqual(result.unjudged, [], 'These reached main, and no run had judged them.');
    assert.deepEqual([...runs.values()].filter((run) => run.status !== 'completed'), [], 'These runs wait on with nothing in the queue.');
    return { ...result, mainIsJudged: main.tree === '' || judged.has(main.tree) };
}

const upTo = (count) => Array.from({ length: count }, (_, i) => i + 1);

await test('ADR-0920: a stack is judged once in the queue, at its top, and not at all where a run has judged the top already', async () => {
    const moved = await queueOf([{ height: 12, joins: [[0, 12]], judged: [] }], 1);
    assert.deepEqual([moved.merged, moved.judging], [upTo(12), 1]);
    // The first of a stack was the top once, and judged: it waits for the top all the same.
    const still = await queueOf([{ height: 12, joins: [[0, 12]], judged: [1, 12] }], 2);
    assert.deepEqual([still.merged, still.judging], [upTo(12), 0]);
    const part = await queueOf([{ height: 12, joins: [[0, 7]], judged: [12] }], 3);
    assert.deepEqual([part.merged, part.judging], [upTo(7), 1]);
});

await test('ADR-0920: nothing of a stack reaches main where its top is red', async () => {
    const red = await queueOf([{ height: 12, joins: [[0, 12]], judged: [1, 2, 3], breaks: 9 }], 4);
    assert.deepEqual([red.merged, red.judging], [[], 1]);
});

await test('ADR-0920: a stack of which one conflicts with what is in front of it is red at once, and says which one and where', async () => {
    // As #691 to #799 stood in the queue on 2026-12-25, the fourteenth conflicting, alone and with #803 behind them.
    for (let seed = 1; seed <= 20; seed++) {
        for (const behind of [[], [{ height: 1, joins: [[66, 1]] }]]) {
            const queue = await queueOf([{ height: 17, joins: [[0, 17]], conflicts: 14 }, ...behind], seed);
            assert.deepEqual(queue.merged, behind.map(() => 18));
            assert.match(queue.said[0], /^#14 conflicts with what is in front of it in the queue, in a file\./);
            if (behind.length === 0) assert.ok(queue.emptied < 600, `after ${queue.emptied} seconds`);
        }
    }
});

/**
 * A repository of its own, gone when `use` is done.
 * @param {(folder: string, git: (...args: string[]) => string, commit: (name: string, from: string, files: Record<string, string>) => string) => void} use
 */
function inRepository(use) {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'judged-by-'));
    /** @param {string[]} args */
    const git = (...args) => execFileSync('git', ['-C', folder, '-c', 'user.name=x', '-c', 'user.email=x@localhost', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8' }).trim();
    /** A branch named `name` on `from`, with one commit. @param {string} name @param {string} from @param {Record<string, string>} files */
    const commit = (name, from, files) => {
        git('checkout', '--quiet', ...(from === '' ? ['--orphan', name] : ['-b', name, from]));
        for (const [file, text] of Object.entries(files)) fs.writeFileSync(path.join(folder, file), text);
        git('add', '.');
        git('commit', '--quiet', '--message', name);
        return git('rev-parse', 'HEAD');
    };
    try {
        git('init', '--quiet');
        use(folder, git, commit);
    } finally {
        fs.rmSync(folder, { recursive: true });
    }
}

await test('ADR-0920: whether a pull request merges is asked of git as the queue asks it: what it changes over the one under it', () => {
    inRepository((folder, _, commit) => {
        const start = commit('start', '', { 'a.md': 'one\ntwo\n', 'b.md': 'one\n' });
        const under = commit('under', start, { 'a.md': 'first\ntwo\n' });
        const above = commit('above', under, { 'a.md': 'the first\ntwo\n' });
        // What the queue has in front of `above`: the one under it as one commit, on a main that changed something else, and
        // on one that changed what `above` changes.
        assert.deepEqual(conflictsOf(commit('beside', start, { 'a.md': 'first\ntwo\n', 'b.md': 'two\n' }), under, above, folder), null);
        const across = commit('across', start, { 'a.md': 'first of all\ntwo\n', 'b.md': 'two\n' });
        assert.deepEqual(conflictsOf(across, under, above, folder), ['a.md']);
        // One that git does not have is not one that conflicts, nor one that merges.
        assert.throws(() => conflictsOf(across, under, 'f'.repeat(40), folder), /^Error: git cannot merge f{40} on /);
    });
});

await test('ADR-0920: where one of a stack is taken out, those under it reach main only if one of them was judged for all', async () => {
    for (const [height, out] of [[2, 2], [12, 6], [12, 9], [12, 12]]) {
        for (let at = 10; at < 400; at += 10) {
            const queue = await queueOf([{ height, joins: [[0, height]], out: [at, out] }], at);
            assert.ok(queue.mainIsJudged, `#${out} of ${height}, taken out after ${at} seconds`);
        }
    }
});

await test('ADR-0920: whatever joins the queue and leaves it, nothing reaches main that no run has judged, and nothing stands still', async () => {
    for (let seed = 1; seed <= 200; seed++) {
        const random = randomOf(seed);
        const some = (count) => 1 + Math.floor(random() * count);
        const stacks = Array.from({ length: some(4) }, () => {
            const height = some(14);
            const at = random() * 900;
            /** @type {Stack} */
            const stack = { height, joins: [[at, height]], judged: random() < 0.5 ? [1, height] : [] };
            if (random() < 0.4) stack.joins = [[at, some(height)], [at + random() * 900, height]];
            if (random() < 0.3) stack.breaks = some(height);
            if (random() < 0.2) stack.conflicts = some(height);
            if (random() < 0.2) stack.out = [at + random() * 900, some(height)];
            return stack;
        });
        const queue = await queueOf(stacks, seed);
        // A top that a user takes out in the seconds between its green and the merge leaves main on what was judged with it.
        if (stacks.every((stack) => stack.out === undefined)) assert.ok(queue.mainIsJudged, `seed ${seed}`);
    }
});

/** What GitHub says of its open pull requests. @param {Array<[number, string, string]>} pulls number, branch and base */
const says = (pulls) => ({ pulls: async () => pulls.map(([number, branch, base]) => ({ number, branch, base })) });
const everywhere = () => true;

await test('ADR-0920: a pull request on its own branch is judged by the highest of its stack whose branch holds it', async () => {
    const github = says([[1, 'a', 'main'], [2, 'b', 'a'], [3, 'c', 'b']]);
    assert.deepEqual(await Promise.all([1, 2, 3].map((number) => lookAtPull(github, number, everywhere))), [3, 3, null]);
    // Pushed without those above it, and with the next one alone.
    assert.equal(await lookAtPull(github, 1, () => false), null);
    assert.equal(await lookAtPull(github, 1, (branch) => branch === 'b'), 2);
});

await test('ADR-0920: only a stack bound for main is judged at its top, and a fork is in none', async () => {
    assert.equal(await lookAtPull(says([[1, 'a', 'release/0.7'], [2, 'b', 'a']]), 1, everywhere), null);
    assert.equal(await lookAtPull(says([[1, 'a', 'main'], [2, 'b', 'a']]), 9, everywhere), null);
    assert.equal(await lookAtPull(says([[1, 'a', 'b'], [2, 'b', 'a']]), 1, everywhere), null);
    // main itself, on its way into a release branch, puts nothing under what is bound for main.
    assert.equal(await lookAtPull(says([[1, 'a', 'main'], [2, 'b', 'a'], [3, 'main', 'release/0.7']]), 1, everywhere), 2);
});

await test('ADR-0056: changed specs are repeated from the newest commit whose repeats passed, on the branch or on the nearest it stands on', async () => {
    const pulls = [[1, 'a', 'main'], [2, 'b', 'a'], [3, 'c', 'b']];
    /** Where the repeats passed on these branches, at a commit named for each. @param {string[]} branches */
    const where = (branches, all = pulls) => ({ ...says(all), repeated: async (branch) => (branches.includes(branch) ? `in ${branch}` : null) });
    assert.equal(await repeatedUpTo(where(['a', 'c']), 3), 'in c');
    assert.equal(await repeatedUpTo(where(['a', 'b']), 3), 'in b');
    assert.equal(await repeatedUpTo(where(['a']), 3), 'in a');
    // What stands above has seen more than this one holds, and what is on main is not the pull request's.
    assert.equal(await repeatedUpTo(where(['b', 'main']), 1), null);
    // A fork's is not among them, and a circle of bases ends.
    assert.equal(await repeatedUpTo(where(['a']), 9), null);
    assert.equal(await repeatedUpTo(where([], [[1, 'a', 'b'], [2, 'b', 'a']]), 1), null);
});

/** The jobs of a run whose hosts ended so, and whose repeats did. @param {string} hosts @param {string[]} repeats */
const ended = (hosts, ...repeats) => [
    { name: 'What the change touches', conclusion: 'success', steps: [{ name: LEFT, conclusion: 'success' }] },
    { name: `${HOSTS} in Release`, conclusion: hosts, steps: [] },
    ...repeats.map((conclusion) => ({ name: `${REPEATS}, against a host`, conclusion, steps: [] })),
];

await test('ADR-0056: a run counts as having repeated its specs only where they passed, or it had none and had built the hosts', () => {
    assert.equal(repeatsPassed(ended('success', 'success', 'success', 'success')), true);
    assert.equal(repeatsPassed(ended('success', 'skipped')), true);
    assert.equal(repeatsPassed(ended('success', 'success', 'failure', 'success')), false);
    assert.equal(repeatsPassed(ended('success', 'success', 'cancelled', 'success')), false);
    assert.equal(repeatsPassed(ended('failure', 'skipped')), false);
    assert.equal(repeatsPassed(ended('skipped', 'skipped')), false);
    // A job that is called something else is not one that passed.
    assert.equal(repeatsPassed(ended('success')), false);
    const workflow = fs.readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');
    for (const name of [HOSTS, REPEATS]) assert.match(workflow, new RegExp(`^    name: ${name}`, 'm'));
    assert.match(workflow, new RegExp(`^      - name: ${LEFT}$`, 'm'));
});

await test('ADR-0056: a run that repeated what one push had changed says nothing of the other specs, however green it is', () => {
    // As #787's on 2026-12-25 (run 51731536811): the top of a stack that changed five, and it repeated one.
    const [changes, ...others] = ended('success', 'success', 'success', 'success');
    assert.equal(repeatsPassed([{ ...changes, steps: [{ name: 'The spec files to repeat', conclusion: 'success' }] }, ...others]), false);
    // A run that has nothing for layer 3 to judge leaves the step out.
    assert.equal(repeatsPassed([{ ...changes, steps: [{ name: LEFT, conclusion: 'skipped' }] }, ...others]), false);
});

await test('ADR-0920: the required check is left out, and so passed, only where the first job passed and gave the judging to another run', () => {
    const workflow = fs.readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');
    const condition = /^ {2}verdict:$[^]*?^ {4}if: \$\{\{ (.+) \}\}$/m.exec(workflow)?.[1];
    assert.ok(condition !== undefined);
    /** GitHub reads these operators as JavaScript does. @param {string} result @param {string} rest @param {string} waits */
    const runs = (result, rest, waits, off = false) => vm.runInNewContext(condition, { cancelled: () => off, needs: { changes: { result, outputs: { rest, waits } } } });
    assert.equal(runs('success', 'false', ''), false);
    assert.equal(runs('success', 'false', 'true'), true);
    assert.equal(runs('success', 'true', ''), true);
    // A first job that failed may have written what it found before that, or nothing.
    for (const result of ['failure', 'skipped', 'abandoned']) for (const rest of ['', 'false', 'true']) assert.equal(runs(result, rest, ''), true);
    // A run that is called off says cancelled, which is not passed.
    assert.equal(runs('cancelled', '', '', true), false);
    assert.equal(runs('success', 'true', '', true), false);
});

await test('ADR-0920: what the top of a stack changes is counted from main, also where GitHub keeps the stack and calls main its base', () => {
    const workflow = fs.readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');
    const counted = /^ +(case "\$\{BASE\}" in .+ esac)$/m.exec(workflow)?.[1];
    assert.ok(counted !== undefined);
    inRepository((folder, git, commit) => {
        const start = commit('start', '', { 'a.md': 'one\n' });
        const lower = commit('lower', start, { 'b.md': 'one\n' });
        const top = commit('top', lower, { 'c.md': 'one\n' });
        // main has moved on since GitHub merged the lower one into it, and the top one into that.
        git('update-ref', 'refs/remotes/origin/main', commit('later', start, { 'd.md': 'one\n' }));
        git('checkout', '--quiet', start);
        git('merge', '--quiet', '--no-ff', '--message', 'the lower one', lower);
        const under = git('rev-parse', 'HEAD');
        git('merge', '--quiet', '--no-ff', '--message', 'the top one', top);
        /** @param {string} base */
        const from = (base) => execFileSync('bash', ['-ec', `${counted}; git rev-parse "$from"`], { cwd: folder, env: { ...process.env, BASE: base }, encoding: 'utf8' }).trim();
        assert.equal(from('main'), start);
        assert.equal(from('lower'), start);
        // A pull request into a release branch is judged by itself, against that branch.
        assert.equal(from('release/0.7'), under);
    });
});

await test('ADR-0920: a group is named for its pull request and the commit it stands on, and nothing else is read as one', () => {
    const parent = '2888eea03f702b07da1d1dd8922565d83d823bc7';
    assert.deepEqual(groupOf(`refs/heads/gh-readonly-queue/main/pr-761-${parent}`), { number: 761, parent });
    assert.throws(() => groupOf('refs/heads/main'), /is not what the merge queue names a group/);
});
