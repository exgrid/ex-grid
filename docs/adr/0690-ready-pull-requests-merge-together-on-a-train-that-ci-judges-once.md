# Ready pull requests merge together, on a train that CI judges once

*Asked for by the user on 2026-12-16, in the project chat: merging many pull requests, stacked ones too, took
"a ridiculous time", one CI wait after another ("PRをたくさん立てるとマージするまでアホみたいに時間かかるのおどうにかならんかな。スタックさせてたとしても毎回待たなきゃいけないの？"). GitHub's merge queue was proposed and approved, and the existing open
pull requests were to go in through it. The merge queue turned out not to be available to this repository
(Context); the train is what replaces it, put to the user on a card in the thread that wrote this ADR.
Status: **decided** once the pull request that adds it merges. **Retired on 2026-12-18**: the repository moved to
the organization `exgrid` and its ruleset asks for GitHub's merge queue, which replaces the train (below).*

## Context

- **A pull request's CI takes about thirty minutes**, and more when several run at once: each run is about
  thirty jobs, layer 3 sharded across runners (ADR-0041), and runs started together wait for each other's
  runners. On 2026-12-15 and 16 the runs of the pull requests that went in took 30 to 39 minutes each.
- **Each pull request was merged on its own.** A thread watched its own CI, merged with `gh api -X PUT
  …/pulls/<n>/merge` (a squash), and the next thread then took the new `main` into its branch, because
  "CI runs a pull request only while it merges cleanly with its base" (AGENTS.md) and the shared files —
  `docs/agents/numbering.md`, `PublicAPI.Unshipped.txt`, the Docs Site's navigation — conflict often. Each
  such push started its CI again. Five pull requests ready together took five waits in a row, and a
  stack of squash-merged pull requests made every one above the merged one take `main` again.
- **The rule on `main` does not ask a branch to be up to date** (the ruleset's
  `strict_required_status_checks_policy` is false), and it requires one check, the React host's layer-3
  verdict. The waits come from the conflicts and from the practice, not from the ruleset.
- **GitHub's merge queue is offered only to repositories an organization owns** ("Merge queues are
  available in any public repository owned by an organization, or in private repositories owned by
  organizations using GitHub Enterprise Cloud", GitHub's documentation, read 2026-12-16). This repository
  is owned by the user's own account, so its rulesets do not offer the rule.

## Options

1. **Move the repository to an organization and use the merge queue.** The queue is GitHub's, and takes
   any pull request at any time. But the move changes the repository's owner, and with it the Docs Site's
   address on GitHub Pages (which does not redirect), nuget.org's and npm's Trusted Publishing (each names
   the owner), and the access every session's GitHub connection was granted. Not ruled out; not taken
   here, because it is a change of its own with its own risks, and the train needs none of it.
2. **Auto-merge on each pull request.** Saves a thread's watching, not the waits: each pull request is
   still judged alone, and a conflict still starts its CI again.
3. **A train (chosen).** What the merge queue does, done by a script and one pull request.

## Decision

### 1. Pull requests that are ready go in together, on a train

A **train** is a branch named `claude/train-<something>`, started at `main`, onto which
`tools/scripts/train.sh` merges each ready pull request in the order given, each with a merge commit of its
own titled as its squash would have been: `<title> (#<number>)`. The train's own pull request is judged by
CI once, and merged with a merge commit.

- **Ready** is: open, not a draft, its base `main` or a pull request earlier in the same train, and CI green
  on its head as it stands. The script refuses anything else before it merges anything. A train carries
  only heads that CI judged alone, so the repeats of changed specs, which ran on each head, are not run
  again on the train (`browser-repeat` skips a `claude/train-` branch). A head whose run is red for a cause
  that is not its own (an artifact upload that timed out with every test passed, a job its diff cannot
  reach) rides only when the train is told so by number (`EXGRID_TRAIN_RED_NOT_ITS_OWN`) and its
  description names the failing job and the cause; the train's own run, every job of it, then judges that
  head. A test that fails on one run and passes on another is still a defect, recorded as ADR-0451 says,
  not waved through by riding a train.
- **A conflict is resolved in the train**, in the merge commit of the pull request that conflicts, never by
  pushing to that pull request's branch: a push there would start its CI again and make its head one the
  train does not carry. Who resolves it reads both pull requests; a conflict that is a decision (two ADRs
  taking one number, two changes to one rule) is put to the user, as "Working in parallel" says.
- **A conflict git does not see is fixed in a commit of the train's own**, after the merges and named in
  its description: a type one pull request widened and another builds, two pull requests' Examples that
  together pass a limit neither reaches alone. The first train met both (#644's cell-format protection
  missing from #643's and #642's cell formats; the Docs Site past the string heap's 16 MB, CS8103).
- **The train's CI is every job, not the required check alone.** It is merged when every job of its run is
  green or skipped by its own condition. A red train is never merged: the pull request that made it red is
  found, the train is rebuilt without it, and that pull request goes back to its thread.
- **It is merged with a merge commit** (`merge_method=merge`), never squashed: each pull request's head is
  then in `main`, and GitHub marks each one merged. `git log --first-parent main` reads one merge per pull
  request, titled as its squash was; the branches' own commits are kept behind them.
- **A stack goes in at once.** A pull request based on another's branch is taken after it in the same
  train, and the train's merge of its head brings both. Nothing above a merged pull request has to take
  `main` again. The script first makes `main` its base: GitHub marks a pull request merged only when its
  head reaches its own base, and refuses to retarget it once `main` holds every commit. On the first
  train (#652) #647 kept #643's branch as its base, stayed open with its head in `main`, and was closed by
  hand with a comment naming the commit.

### 2. What does not change

- **A release cut, a tag and a freeze.** The pull request that cuts a version is merged alone, as before,
  so the commit the sign-off names is the cut's own; no train is merged while a freeze holds `main`
  (from the cut's merge until its tag). `release.yml` and `tag.yml` (ADR-0670) run on tags and are not
  touched.
- **A single pull request** that is ready alone may still be merged alone, squashed, as before. The train is
  for two or more.
- **Each pull request's own CI**, on every push, is unchanged: a thread still makes its pull request green
  before it is ready.

## Consequences

- Five pull requests ready together take one CI wait, plus the time to resolve their conflicts once, in
  place of five waits in a row and a push to each.
- `main`'s history gains merge commits beside the squashes. The first-parent history keeps one commit per
  pull request with its number.
- The script and its rules are this repository's to keep, where the merge queue would have been GitHub's.
  If the repository moves to an organization (option 1), the merge queue replaces the train, and this ADR
  is rewritten to say so.
- *(Added 2026-12-18.)* The user chose to move the repository to an organization, `exgrid`, and bought the
  domain `ex-grid.com` for the Docs Site first, so that the move breaks no address (ADR-0110's note of
  2026-12-18). Ahead of the move, `ci.yml` runs on `merge_group`, which does nothing until a ruleset asks for
  the queue. Once the queue is on, this ADR is rewritten to retire the train.
- *(Added 2026-12-18, the queue on.)* `main` now takes changes through the merge queue alone (its ruleset), and a
  pull request enters it by its button or by GraphQL's `enqueuePullRequest`. An agent's session has GitHub's REST API
  only, so the user asked for a way in from there: `.github/workflows/queue.yml` queues a pull request from its own
  form, which REST's `dispatches` reaches, given the number and the head. (A label was the first trigger; GitHub
  refuses `pull_request_target` on a public repository by default, so it went. The entry is made with a maintainer's
  token, the secret `MERGE_QUEUE_TOKEN`: one made with the workflow's own token started no `merge_group` run and
  waited in the queue until it timed out, as #660's did.) It queues the head the
  asker saw, refused by the queue if the pull request moved since (the spine's sixth rule), and only for an admin or
  a maintainer. A thread still queues a pull request only on the user's word to merge it.

## The merge queue replaces the train (2026-12-18)

*Rewritten 2026-12-18, after the user transferred the repository to `exgrid/ex-grid` and turned on
**Require merge queue** in the ruleset `main` (id 24004334).* Option 1 is now taken, and the train is retired:

- **A ready pull request goes in through the queue**, alone or beside others: GitHub builds each group on a
  `gh-readonly-queue/main/…` branch, `ci.yml` runs on `merge_group`, and a group whose required check passes
  is merged. What the train did by hand, judging several heads together once, the queue does itself.
- **The ruleset's queue, as the user set it**: merge method squash, groups of one to five (`ALLGREEN`), five
  minutes' wait for a group to fill, sixty minutes for the required check to report. That check is still the
  React host's layer-3 verdict, which reported 29 minutes after its run started on #659. The other jobs run on
  `merge_group` too, but only the required check holds a group back, as it held a single pull request before;
  the train's rule that every job be green is not carried over. A red job that is not required is read and
  answered as on a pull request.
  *(Replaced on 2026-12-24 by
  [ADR-0920](./0920-layer-three-runs-in-lanes-and-a-tree-judged-green-is-not-judged-again.md): on the first stack the
  queue took, seven pull requests, it merged while the two Blazor hosts' shards were still running, and it built and
  judged, tree for tree, what each pull request's own run had just judged. The required check is now the verdict on
  every job of the run, and a tree a run judged green is not judged again. The sixty minutes became 180 on 2026-12-19
  and 360 on 2026-12-24.)*
- **How a pull request goes in.** A thread has GitHub's REST API only, so it cannot press **Merge when
  ready** nor call GraphQL's `enqueuePullRequest`. It queues a pull request with the label `merge-queue`
  (`.github/workflows/queue.yml`, the note above). The user also gave the role Repository admin a bypass of the
  ruleset for pull requests only (2026-12-19): a pull request whose CI is green on its head may be merged
  directly, squashed, as before the queue, and the queue is for when several are ready together. Either way, a
  thread merges or queues only on the user's word.
- **A conflict between two queued pull requests** removes the later one from the queue; its thread merges
  `main` into it, gets it green again, and queues it again. A conflict that is a decision is still the user's.
- **A stack** goes in from the bottom: a pull request is queued once its base is `main`, after the one below it
  merged and it was retargeted.
  *(Since 2026-12-24 a stack made with GitHub's stacked pull requests is queued as a whole, from its top, and merges in
  one go. ADR-0920 section 8 judges it once.)*
- **What does not change** (section 2): a release cut is queued alone, and nothing else is queued from the
  cut's merge until its tag, so the commit the sign-off names is the cut's own.
- **`tools/scripts/train.sh` is removed**, with `browser-repeat`'s exception for `claude/train-` branches.
  The first train, #652, and the history above stay as the record of why the queue was wanted.

