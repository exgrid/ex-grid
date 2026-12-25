// Which run judges a change (ADR-0920 sections 2 and 8). A tree is judged once: a run on a tree that another run found
// green judges nothing, and a stack of pull requests is judged at its top, whose tree holds every one under it.
//
//     node tools/scripts/judged-by.mjs look    in a run's first job: whether this run judges its tree, and where it does
//                                              not, who does. Written as the step's outputs:
//                                                tree    the git tree checked out
//                                                judged  the run that found this very tree green
//                                                above   the pull request whose run judges this one with its own
//                                                waits   'true' where this run is green only once that one is
//     node tools/scripts/judged-by.mjs wait    in the last job of a run that waits: until the stack's top is judged, or
//                                              one of the stack is found not to merge
//     node tools/scripts/judged-by.mjs repeated    in the first job of a pull request's run: the commit up to which the
//                                              spec files it changes have passed their repeats (ADR-0056), printed
//                                              alone; nothing where there is none
//
// In the merge queue GitHub starts a run for every pull request of a stack, has five of them unfinished at a time, and
// merges a pull request once its run and those of all in front of it are green. So the lowest of a stack waits for the
// highest, and those between are green at once, which lets the queue go on up the stack: nothing of it is merged before
// its top is judged, and one runner waits, however tall it is.
//
// Every run asks for itself, at a moment of its own, and all of them have to agree: one that is green because the one
// under it waits, while that one does not, lets into main what nobody judged. So who judges for whom is read from two
// times that GitHub wrote down and never moves: when a pull request joined the queue, and when a group's run was started.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

/**
 * @typedef {{ number: number, branch: string, base: string }} Pull an open pull request from this repository's own branches
 * @typedef {{ number: number, parent: string, sha: string }} Group a pull request in the queue, as a commit on what is in front of it
 * @typedef {{ number: number, began: string, status: string, conclusion: string | null, url: string, tree: string }} Run a group's
 * @typedef {object} GitHub
 * @property {() => Promise<Pull[]>} pulls
 * @property {(number: number) => Promise<string | null>} queued when a pull request joined the queue, null where it is not in it
 * @property {() => Promise<Group[]>} groups those the queue has started a run for, and neither merged nor dropped
 * @property {(sha: string) => Promise<Run | null>} run what the queue started on a group's commit, null until it has
 * @property {(on: string, under: number, above: number) => Promise<string[] | null>} conflicts the files in which a pull request conflicts with a commit, as what it changes over the one under it; null where it merges
 * @property {(tree: string) => Promise<string | null>} judged the address of a run that judged the whole of a tree, and found it green
 * @property {(branch: string) => Promise<string | null>} repeated the newest commit of a branch whose run on its pull request ended with the repeats passed
 */

/** @typedef {{ name: string, conclusion: string | null }} Step */
/** @typedef {Step & { steps: Step[] }} Job */

/**
 * The pull request that judges `number` in the queue: the one standing on it, where that was in the queue before the run
 * of `number`'s own group began. One that joined later is judged apart from it.
 * @param {GitHub} github @param {Pull[]} pulls @param {number} number @param {string} began @returns {Promise<number | null>}
 */
async function judgeOf(github, pulls, number, began) {
    const pull = pulls.find((other) => other.number === number);
    for (const above of pulls.filter((other) => other.base === pull?.branch)) {
        const queued = await github.queued(above.number);
        if (queued !== null && queued <= began) return above.number;
    }
    return null;
}

/** @param {GitHub} github @param {string} sha @param {() => Promise<unknown>} pause @returns {Promise<Run>} */
async function started(github, sha, pause) {
    for (;;) {
        const run = await github.run(sha);
        if (run !== null) return run;
        await pause();
    }
}

/**
 * Who judges a group of the queue, and whether it is the one of its stack that waits; null where it judges itself.
 * @param {GitHub} github @param {Group} group @param {() => Promise<unknown>} pause @returns {Promise<{ above: number, waits: boolean } | null>}
 */
export async function lookInQueue(github, { number, parent, sha }, pause) {
    const pulls = await github.pulls();
    const above = await judgeOf(github, pulls, number, (await started(github, sha, pause)).began);
    if (above === null) return null;
    // It waits, unless the one it stands on has left its judging to this one: then that one waits, or one further down.
    const below = pulls.find((other) => other.branch === pulls.find((pull) => pull.number === number)?.base);
    if (below === undefined) return { above, waits: true };
    const under = await started(github, parent, pause);
    return { above, waits: under.number !== below.number || (await judgeOf(github, pulls, under.number, under.began)) !== number };
}

/**
 * Who judges a pull request on its own branch: the highest one of its stack whose branch `holds` this one's head; null
 * where it judges itself. One that is pushed without those above it is held by none of them. Only a stack bound for main
 * is judged at its top, because the queue stands behind it.
 * @param {GitHub} github @param {number} number @param {(branch: string) => boolean} holds @returns {Promise<number | null>}
 */
export async function lookAtPull(github, number, holds) {
    const pulls = await github.pulls();
    /** @param {(pull: Pull) => Pull | undefined} next @returns {Pull | undefined} where the stack ends, from this one on */
    const end = (next) => {
        const seen = new Set();
        let pull = pulls.find((other) => other.number === number);
        for (let further = pull; further !== undefined && !seen.has(further); further = next(further)) seen.add((pull = further));
        return pull;
    };
    const lowest = end((pull) => (pull.base === 'main' ? undefined : pulls.find((other) => other.branch === pull.base)));
    const top = end((pull) => pulls.find((other) => other.base === pull.branch && holds(other.branch)));
    return lowest?.base !== 'main' || top === undefined || top.number === number ? null : top.number;
}

/**
 * The commit up to which the spec files a pull request changes have passed their repeats: the newest whose run saw that,
 * of its own branch or, where it has none, of the nearest one it stands on that has; null where none has. A run that was
 * replaced, or whose repeats failed, is no such run, so what it was to repeat is left to the next.
 * @param {GitHub} github @param {number} number @returns {Promise<string | null>}
 */
export async function repeatedUpTo(github, number) {
    const pulls = await github.pulls();
    const seen = new Set();
    let pull = pulls.find((other) => other.number === number);
    while (pull !== undefined && !seen.has(pull)) {
        seen.add(pull);
        const { branch, base } = pull;
        const sha = await github.repeated(branch);
        if (sha !== null) return sha;
        pull = base === 'main' ? undefined : pulls.find((other) => other.branch === base);
    }
    return null;
}

/** How ci.yml begins the names of the two jobs that `repeatsPassed` reads, and what it names the step that asks `repeated`. */
export const HOSTS = "Layer 3's hosts, published";
export const REPEATS = 'Changed specs, three times';
export const LEFT = 'The spec files still to repeat';

/**
 * Whether every spec file changed up to a run's commit has passed its repeats: this run's passed, or it had none left to
 * repeat, and they are then skipped with the hosts built. Skipped without the hosts, they were never asked for: the run
 * failed before them, or left its judging to another. A run without the step `LEFT` is from before 2026-12-25 and says
 * nothing of the others: it repeated what one push had changed.
 * @param {Job[]} jobs
 */
export function repeatsPassed(jobs) {
    const repeats = jobs.filter((job) => job.name.startsWith(REPEATS));
    return repeats.length > 0
        && repeats.every((job) => job.conclusion === 'success' || job.conclusion === 'skipped')
        && jobs.some((job) => job.name.startsWith(HOSTS) && job.conclusion === 'success')
        && jobs.some((job) => job.steps.some((step) => step.name === LEFT && step.conclusion === 'success'));
}

/**
 * Until the top of a group's stack is judged, and then its number and its run's address. Whatever keeps it from being
 * judged green throws: this group is then red, and GitHub takes the stack out of the queue.
 * @param {GitHub} github @param {Group} own @param {() => Promise<unknown>} pause @returns {Promise<{ number: number, url: string }>}
 */
export async function waitForTop(github, own, pause) {
    const pulls = await github.pulls();
    let { number, sha } = own;
    let run = await started(github, sha, pause);
    let merges = ''; // the group on which the next of the stack is known to merge
    for (;;) {
        const above = await judgeOf(github, pulls, number, run.began);
        if (above === null) break;
        const groups = await github.groups();
        if (!groups.some((group) => group.sha === own.sha)) throw new Error('The queue has dropped this group: it was taken out, or what is in front of it changed.');
        const next = groups.find((group) => group.parent === sha);
        if (next?.number !== above && merges !== sha) {
            // GitHub builds no group for one that conflicts, nor for those that stand on it. It says so nowhere, and builds
            // what was queued behind the stack in their place.
            const files = await github.conflicts(sha, number, above);
            if (files !== null) {
                throw new Error(`#${above} conflicts with what is in front of it in the queue, in ${files.join(', ')}. Put the stack on main as it is now, push it whole, and queue it when its top is green.`);
            }
            merges = sha;
        }
        if (next !== undefined && next.number !== above) {
            throw new Error(`The queue holds #${next.number} between #${number} and #${above}, which stands on it and merges there. Queue the stack again, as a whole.`);
        }
        const further = next === undefined ? null : await github.run(next.sha);
        if (next === undefined || further === null) {
            await pause();
        } else {
            ({ number, sha } = next);
            run = further;
        }
    }
    if (number === own.number) throw new Error('What stood on this pull request has left the queue, and nothing has judged this one. Queue it again.');
    for (; run.status !== 'completed'; run = await started(github, sha, pause)) await pause();
    if (run.conclusion !== 'success') throw new Error(`#${number}, the top of this stack, is not green: ${run.url}`);
    // The top may have been taken out while it was judged, and what stood on it before it asked.
    if ((await github.queued(number)) === null) throw new Error(`#${number}, the top of this stack, has left the queue. Queue the stack again.`);
    if ((await github.judged(run.tree)) === null) throw new Error(`What stood on #${number} has left the queue, and nothing has judged this stack. Queue it again.`);
    return { number, url: run.url };
}

/**
 * The files in which what changed from `base` to `head` conflicts with the commit `on`; null where it merges. It is merged
 * as GitHub's queue merges it: on 2026-12-25 git made of thirteen pull requests of a stack the very trees GitHub had made.
 * @param {string} on @param {string} base @param {string} head @param {string} folder a clone that holds the three @returns {string[] | null}
 */
export function conflictsOf(on, base, head, folder = '.') {
    const merged = git('-C', folder, 'merge-tree', '--write-tree', '--name-only', '--no-messages', `--merge-base=${base}`, on, head);
    const [tree, ...files] = merged.stdout.trim().split('\n');
    // It ends with 1 where they conflict, and also where it lacks one of the commits: then it has made no tree.
    if (!/^[0-9a-f]{40,}$/.test(tree)) throw new Error(`git cannot merge ${head} on ${on}: ${merged.stderr.trim()}`);
    return merged.status === 0 ? null : files;
}

/** What the queue names a group's branch: `gh-readonly-queue/main/pr-<number>-<the commit it stands on>`. @param {string} ref */
export function groupOf(ref) {
    const name = /\/pr-(\d+)-([0-9a-f]{40})$/.exec(ref);
    if (name === null) throw new Error(`'${ref}' is not what the merge queue names a group.`);
    return { number: Number(name[1]), parent: name[2] };
}

/**
 * GitHub, asked through the `gh` a runner has. A question it does not answer is put again, for a minute, and then refuses
 * the run: no answer is not the answer that there is nothing.
 * @param {string} repository @returns {GitHub}
 */
function gitHub(repository) {
    /** @param {string} path @param {string} filter jq's, one value a line @param {string[]} flags @returns {Promise<any[]>} */
    const ask = async (path, filter, ...flags) => {
        for (let attempt = 1; ; attempt++) {
            const answer = spawnSync('gh', ['api', ...flags, `repos/${repository}/${path}`, '--jq', `${filter} | tojson`], { encoding: 'utf8', maxBuffer: 2 ** 28 });
            if (answer.error !== undefined) throw answer.error;
            if (answer.status === 0) return answer.stdout.split('\n').filter((line) => line !== '').map((line) => JSON.parse(line));
            if (attempt === 6) throw new Error(`GitHub does not answer ${path}: ${answer.stderr.trim()}`);
            console.error(`${path}, asked again: ${answer.stderr.trim()}`);
            await sleep(2 ** attempt * 1000);
        }
    };
    return {
        // A fork names its branches as it likes: its pull requests are in no stack here.
        pulls: () => ask('pulls?state=open&per_page=100', `.[] | select(.head.repo.full_name == "${repository}") | {number, branch: .head.ref, base: .base.ref}`, '--paginate'),
        queued: async (number) => {
            const last = (await ask(`issues/${number}/events?per_page=100`, '.[] | select(.event | endswith("_merge_queue")) | {event, at: .created_at}', '--paginate')).at(-1);
            return last?.event === 'added_to_merge_queue' ? last.at : null;
        },
        groups: async () => (await ask('git/matching-refs/heads/gh-readonly-queue/main/pr-', '.[] | {ref, sha: .object.sha}')).map(({ ref, sha }) => ({ ...groupOf(ref), sha })),
        run: async (sha) => {
            const [run] = await ask(
                `actions/workflows/ci.yml/runs?event=merge_group&head_sha=${sha}&per_page=1`,
                '.workflow_runs[] | {ref: .head_branch, began: .created_at, status, conclusion, url: .html_url, tree: .head_commit.tree_id}',
            );
            return run === undefined ? null : { ...run, number: groupOf(run.ref).number };
        },
        conflicts: async (on, under, above) => {
            const [below] = await ask(`pulls/${under}`, '.head.sha');
            const [head] = await ask(`pulls/${above}`, '.head.sha');
            const [base] = await ask(`compare/${below}...${head}?per_page=1`, '.merge_base_commit.sha');
            // Three trees, and of their files only those that git has to merge line by line: about a second.
            const fetched = git('fetch', '--quiet', '--depth=1', '--filter=blob:none', 'origin', on, base, head);
            if (fetched.status !== 0) throw new Error(`#${above} and what is in front of it cannot be fetched: ${fetched.stderr.trim()}`);
            return conflictsOf(on, base, head);
        },
        // Such a run leaves an artifact named for the tree (ci.yml's verdict job), kept for three days: by then a runner's
        // image and its browsers may have moved. A fork's run is not believed, because its pull request writes what it likes.
        judged: async (tree) => {
            const [run] = await ask(
                `actions/artifacts?name=judged-${tree}&per_page=100`,
                '.artifacts[] | select(.expired | not) | .workflow_run | select(.head_repository_id == .repository_id) | .id',
            );
            return run === undefined ? null : `https://github.com/${repository}/actions/runs/${run}`;
        },
        // The newest ten that ended by themselves: with none of them, more is repeated than need be, and never less.
        repeated: async (branch) => {
            const runs = await ask(
                `actions/workflows/ci.yml/runs?event=pull_request&status=completed&branch=${encodeURIComponent(branch)}&per_page=50`,
                '.workflow_runs[] | select(.head_repository.id == .repository.id and (.conclusion == "success" or .conclusion == "failure")) | {id, sha: .head_sha}',
            );
            for (const { id, sha } of runs.slice(0, 10)) {
                const jobs = await ask(`actions/runs/${id}/jobs?per_page=100`, '.jobs[] | {name, conclusion, steps: [.steps[]? | {name, conclusion}]}');
                if (repeatsPassed(jobs)) return sha;
            }
            return null;
        },
    };
}

/** @param {string} name @returns {string} */
function given(name) {
    const value = process.env[name];
    if (value === undefined || value === '') throw new Error(`${name} is not set.`);
    return value;
}

/** @param {string[]} args */
const git = (...args) => spawnSync('git', args, { encoding: 'utf8' });
const pause = () => sleep(15_000);

/** @param {string} line said in the log, and on the run's page */
function say(line) {
    console.log(line);
    fs.appendFileSync(given('GITHUB_STEP_SUMMARY'), `${line}\n`);
}

/** @param {'tree' | 'judged' | 'above' | 'waits'} name @param {string | number | boolean} value */
const output = (name, value) => fs.appendFileSync(given('GITHUB_OUTPUT'), `${name}=${value}\n`);

/** @param {GitHub} github @param {string} event @param {Group | null} group */
async function look(github, event, group) {
    const tree = git('rev-parse', 'HEAD^{tree}').stdout.trim();
    output('tree', tree);
    // The weekly run, a dispatch and a release are asked to run, and judge everything.
    if (event !== 'pull_request' && event !== 'merge_group' && !(event === 'push' && given('GITHUB_REF') === 'refs/heads/main')) return;

    // Asked first: the lowest of a stack waits for the top even where a run has found its own tree green, because those
    // above it are green on its word.
    const left = group === null ? null : await lookInQueue(github, group, pause);
    if (left !== null) {
        output('above', left.above);
        if (left.waits) output('waits', true);
        say(`Judged at the top of its stack: #${left.above} stands on this one in the queue. ${left.waits ? 'This run waits for the top.' : 'The run of the lowest one waits for the top.'}`);
        return;
    }
    const judged = await github.judged(tree);
    if (judged !== null) {
        output('judged', judged);
        say(`Judged already: every job passed on this very tree, ${tree}, in [an earlier run](${judged}).`);
        return;
    }
    if (event !== 'pull_request') return;
    const head = given('HEAD');
    const top = await lookAtPull(github, Number(given('NUMBER')), (branch) => git('merge-base', '--is-ancestor', head, `origin/${branch}`).status === 0);
    if (top === null) return;
    output('above', top);
    say(`This run has judged nothing. #${top}, the top of this stack, is judged for all of it, and its branch holds this commit: read its run.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    process.on('uncaughtException', (error) => {
        console.log(`::error::${error.message}`);
        process.exit(1);
    });
    const [command] = process.argv.slice(2);
    const event = given('GITHUB_EVENT_NAME');
    const github = gitHub(given('GITHUB_REPOSITORY'));
    const group = event === 'merge_group' ? { ...groupOf(given('GITHUB_REF')), sha: given('GITHUB_SHA') } : null;
    if (command === 'look') {
        await look(github, event, group);
    } else if (command === 'wait' && group !== null) {
        const top = await waitForTop(github, group, pause);
        say(`Judged with #${top.number}, the top of this stack: [its run](${top.url}) is green.`);
    } else if (command === 'repeated' && event === 'pull_request') {
        const passed = await repeatedUpTo(github, Number(given('NUMBER')));
        if (passed !== null) console.log(passed);
    } else {
        throw new Error(`'${command}' is not 'look', nor 'wait' in the merge queue, nor 'repeated' on a pull request.`);
    }
}
