# Layer 3 runs in lanes, and a tree judged green is not judged again

*Asked for by the user on 2026-12-24: there were too many open pull requests, CI was so slow that it held
development back, the merge queue and stacked pull requests had not helped, and the browser tests themselves
might need rethinking ("PRがめっちゃある。。。CIが遅すぎて開発に支障をきたしてる。… E2Eテストも見直す必要があるかしら？",
"マージキューやスタックPRを使うと効率良くなるかもと思ったのに全然なってなくてストレスフルだからさ"). Sections 1 to 6
drop no test and judge everything that reaches `main` as before; section 7 moves Edge's run from every change to every
day.*

## Context

All of it measured on 2026-12-24, from 500 runs and their jobs.

- **The organization's runners were the limit, not any one run.** GitHub's Free plan runs 20 jobs at once.
  One CI run took 217 job-minutes over 23 to 29 jobs, so all the threads together had about five and a half
  runs an hour. From 07:00 UTC every one of the 20 was busy, with 52 pull requests open, and a job waited up
  to forty minutes for a runner.
- **A run waited for a runner four times over**: `changes`, then the hosts, then the shards, then the
  verdicts, each a job that starts only after the one before it. With no other run about, a run took 29.5
  minutes, 26 of them its slowest shard.
- **Layer 3 was three quarters of a run, and it left the runner idle.** A runner has four cores. One worker
  drove one browser, and a test mostly waits: for a frame, for a circuit's round trip, for a minute to turn.
  Over four spec files of the React host it kept 0.9 of the four cores busy, and over three of the Server
  host's 0.7.
- **The merge queue judged again what had just been judged.** GitHub starts a run for every pull request of a
  stack, never one for the stack ([github/gh-stack discussion 607](https://github.com/github/gh-stack/discussions/607)).
  For the seven bar-chart pull requests that merged that day, each of the queue's seven runs built, file for
  file, the tree the pull request's own run had judged green, because nothing had reached `main` in between.
  The push to `main` then judged the last of those trees a third time. The seven spent 4 hours 17 minutes in
  the queue.
- **The queue merged on part of a run.** `main`'s ruleset asks for one check, which was the React host's
  verdict, and [ADR-0690](./0690-ready-pull-requests-merge-together-on-a-train-that-ci-judges-once.md) left the
  other jobs to be read afterwards. Those seven merged while shards of the two Blazor hosts were still running.
- **The daily hunt took 85 jobs, 35 hours of runners a night**, every runner the organization has for two
  hours, while pull requests waited.

## Decision

### 1. Layer 3 runs in lanes

**A runner drives four tests at once, each in a lane of its own.** A lane is what a run used to share on one
machine, given to one Playwright worker alone:

| What a run shares | A lane has its own |
|---|---|
| the OS clipboard, one a display, and the window that holds the keyboard | X display, which `lanes.sh` starts |
| the host, and the port it is on | host, ten ports from the next lane's |
| the demo API server, whose trades the tests change | server, over a directory of its own |
| the latency proxy's round trip, and the Server host's log | proxy and log |
| the records a run writes, `console.json` and `metrics.json` | nothing: they stay one file each, written one at a time under a lock |

[ADR-0056](./0056-layer-three-boots-once-per-spec-file.md) refused several workers on one machine for the first
four of these reasons, and they were right: a lane removes them rather than living with them. Its other reason,
that the boot is CPU-bound and a runner has four cores, was a prediction and did not hold. Measured in a Linux
container of four cores, the same tests in each lane:

| Host | One lane | Four lanes at once | Work done a minute |
|---|---|---|---|
| React, 100 tests | 107.4 s, 0.9 cores busy | 131.5 s, 2.8 cores | 3.3 times |
| Server, 83 tests | 151.4 s, 0.7 cores busy | 163.5 s, 2.3 cores | 3.7 times |

- **A lane exists only where it has a display.** `lanes.sh <n> <command>` starts the displays and names them in
  `EXGRID_DISPLAYS`; the config takes one worker for each, and a worker with no lane is refused by name rather
  than put beside another. Without `lanes.sh` a run has one lane on the machine's own display, as before, which
  is what a Mac, a Windows desktop and an edit-and-rerun loop have.
- **A spec file stays with one worker**, which boots its app once (ADR-0056). Two files are dealt out test by
  test, `differential.spec.mjs` and `sheet-toolbar.spec.mjs`: each outlasts the files around it, and kept whole
  it holds one lane while the others stand idle. *(Eight since 2026-12-25, section 9.)*
- **A runner takes the React host in a browser whole, or half of a Blazor host**, whose round trips or whose start
  make its run the longer. `chrome-150`'s few tests run beside Chrome's. Layer 3 is ten jobs, where it was sixteen
  with three verdicts after them. *(The first runs gave WebAssembly one runner a browser too. It took 11 minutes, two
  more than any other job, and the whole run waited for it. The shards are finer since: sections 7 and 9.)*

### 2. A tree judged green is not judged again

**A run that judged everything, and found it green, leaves an artifact named for the git tree it judged. A run
on that very tree judges nothing, and says which run did.** This holds for a pull request, the merge queue's
group and a push to `main`. A tree is every file, this workflow among them, so an equal tree means the same jobs
over the same files.

- The first stack in the queue merges as soon as the queue has looked, and `main`'s push after it runs only what
  the coverage badges read.
- A stack behind another is a new tree, because the queue puts it on top of what is in front of it, and is
  judged whole. So is anything whose base moved. That judgement is what the queue is for.
- The artifact lives three days: a runner's image and its browsers move, and a verdict on last week's Chrome is
  not one on this week's.
- An artifact a fork's run left is not believed, and a lookup that fails judges everything.
- The weekly run, a dispatch and a release always run. A release publishes what its own run judged (ADR-0042).

### 3. The required check is the whole run's

One job, `verdict`, is green only when every job of the run was, or was left out for a reason the `changes` job
gives. It carries the name the ruleset asks for, "Layer 3 on Chrome and Edge against the React host (Linux,
headed)", because a ruleset is changed by hand and every open pull request reports that name. It is renamed when
the ruleset is. The queue now waits for all three hosts, layers 1 and 2 and the packages, as
[ADR-0041](./0041-ci-runs-every-layer-and-layer-three-gates-on-linux.md)'s "all three gate" says. This replaces
ADR-0690's "a red job that is not required is read and answered": section 2 believes a verdict about a tree, so
the verdict has to be about all of it.

**A job that never got a machine was not judged, and the run is red.** GitHub's macOS machines have been short of what
is asked of them since November 2026 ([community discussion 211885](https://github.com/orgs/community/discussions/211885)):
a job that finds none in some twenty minutes ends cancelled with no step run, as the macOS desktop rows did on this
decision's own pull request. The verdict names it, and re-running the failed jobs runs that job and the verdict alone.

### 4. What no run has to do

- **Coverage is measured on `main`**, on the weekly run and on a dispatch: it gates nothing, and only the badges
  read it.
- **The repeats of changed specs start only when there is one to repeat** (ADR-0056 rule 4), a runner a host rather than
  one a host and browser. Six runners used to start on every pull request to say that nothing had changed.
- **The desktop rows and the MudBlazor floor run for a change to their own jobs**, not for any line of the workflow
  that holds them: the IME's rows alone took half an hour (ADR-0450 runs them so that a change to them is proved;
  since its note of 2026-12-25 they take ten minutes).
- **Layer 3's jobs leave `verification/` out of their checkout.** It is 746 MB of filed records, and each job
  uploaded all of it again with its own.
- **WebAssembly's host is published without its compressed copies.** What serves it here sends the plain files alone, and
  writing the `.br` and `.gz` beside them took 20 to 30 of the 40 to 50 seconds that the publish takes once the libraries
  are built, on the chain that every run waits for. The plain files come out the same, byte for byte.

### 5. The hunt keeps to its share

The hunt runs in lanes too, in 31 jobs where it had 85, and never more than six at once. It finds the same: every
test ten times over, and once widened.

*(2026-12-25)* **What the clock starts, it starts when the fewest are waiting.** The hunt was asked for at 04:23 UTC, the
weekly run on Monday at 03:17 and the Upstream Watch on Monday at 05:47, and Dependabot opened its pull requests of the
week on Tuesday at 08:25, a whole run each and all at once: all in hours in which pull requests are pushed. Over the three
weeks to that day the quietest seven hours in a row were 15:00 to 22:00 UTC: 53 of the 1,099 runs that the clock did not
start began in them, and 53 of 401 without the last and busiest day. All four now ask in those hours: the hunt at 15:23
every day, the weekly run on Sunday at 17:17, the Upstream Watch on Sunday at 19:47, and Dependabot on Monday at 16:30.
What they judge is the same. GitHub has started the hunt six to eight hours after its time since 2026-12-20, so it asks
at the beginning of those hours.

*(2026-12-25)* On a pull request that changes what the hunt runs through, its check of itself takes two runners where it
took six. Nothing waits for it, and its six stood in front of the pull request's own run: #877's had 22 jobs waiting for a
runner while its hunt's check held six.

### 6. Two branches do not write the same line

**A reservation of numbers is a file of its own** in `docs/agents/numbering/`, as a Change Note is
([ADR-0190](./0190-release-notes-are-written-with-each-change-and-published-from-the-repository.md)). It was a row in the tables of
`docs/agents/numbering.md`, which every branch wrote at the same place. With eleven stacks of pull requests open, 46 of
the 55 pairs of stacks conflicted, 23 of them in that file alone, and each conflict costs the later stack a push and a run
for every pull request in it. The tables stay as the record and take no new row.

**`PublicAPI.Unshipped.txt` merges by union** (`.gitattributes`), where a branch takes `main` with git: it is a list of
lines, and ten pairs conflicted in the grid's. Both branches' lines are kept, and one kept by mistake or twice fails the
build (RS0017, RS0025). GitHub's own merges do not read the attribute.

### 7. Every change is judged in Chrome, and Edge every day

*(Put to the user on 2026-12-24 with the figures below; merging this section is their decision.)*

**A pull request, the queue's group and `main`'s push run layer 3 in Chrome**, `chrome-150` beside it. **Edge runs every
test ten times a day in the hunt, and once more widened; and once in the weekly run, a dispatch and a release**, so
nothing is published that Edge has not judged. Layer 3 is then seven jobs for a change, none of them much over six
minutes: the runners Edge had are spent on finer shards, two for the React host and for WebAssembly and three for the
Server host, so a run that has its runners is done in about ten minutes. *(Twelve jobs since 2026-12-25, section 9.)*

- **What Edge found alone.** From 2026-11-20 to 2026-12-24, 265 runs of CI finished, 35 of them red, and none for a test
  that failed in Edge and passed in Chrome. Two runs had a red job in Edge alone: every test had passed, and GitHub refused
  the job's artifact. In the thirty-one hunts that finished, one test failed in Edge on nights it passed in Chrome, and
  on another night it failed in Chrome (ADR-0451, ExPivot's called-off questions). Edge took 42% of a run's machine time.
- **What it costs.** A defect only Edge shows is met by the next hunt, up to a day after it reached `main`, and is then
  `main`'s, under [ADR-0451](./0451-layer-three-reds-are-fixed-by-their-cause-and-the-cause-is-guarded.md). The hunt's
  reds have to be read each morning for that (its section 4). The scheduled task that did so last ran on 2026-11-10;
  since then a red was read when somebody came upon it, and two stood for weeks. The morning's reading is taken up
  again with this section.
- **Changed specs are still repeated in both browsers**, so a new test never meets Edge first in the hunt.
- **A pull request that changes how layer 3 runs is judged in both**: this workflow, the Playwright config, the hosts'
  start, the lanes. Edge's run is then proved before a release needs it.
- [ADR-0017](./0017-target-chromium-browsers-only.md)'s requirement stands: passing in one browser does not satisfy a
  criterion of the Definition of Done, and the sign-off reads both browsers' runs.

### 8. A stack is judged once, at its top

*(The user chose on 2026-12-25 that a stack's layer 3 runs once, at its top. Rewritten the same day, when the first
stack of twelve had gone through the queue: what was changed, and why, is at the end of this section. The rewrite was
put to the user with its figures; merging it is their decision.)*

**A pull request that another stands on, in a stack bound for `main`, judges nothing: the top of the stack is judged for
all of it**, because its tree holds every pull request under it. What the top changes is counted from `main`, so the
MudBlazor floor, the desktop rows and the repeats of changed specs see what the lower ones changed. Which pull request is
the top is said by `tools/scripts/judged-by.mjs`, in the first job of each run.

*(Mended after 0.7.0: in a stack that GitHub keeps, each pull request says that `main` is its base, and its merge commit
stands on those under it. Read as one that stands alone, the top saw its own files only. So when ExPivot's seventeen (#691
to #799) went into `main` on 2026-12-25, four of their spec files had not been repeated, and the fourteen files they change
in the Wrapper had not been run at the MudBlazor floor: the next stack's run did that, and a Hunt of `main` the repeats. No
other test was left out, because everything else is run on the whole tree. It is counted from `main` now, whatever the
base says.)*

- **On its own branch**, a pull request is judged by the highest of its stack whose branch holds its commit. One pushed
  without those above it is held by none of them, and judges itself. So does one whose stack does not reach `main` yet when
  it asks, some seconds after it is opened: all branches are pushed in one push, and the pull requests opened right after it
  from the bottom up. (Of 31 opened from the top down on 2026-12-25, six asked before the lowest was there.)
- **In the queue**, GitHub starts a run for every pull request of a stack, has five of them unfinished at a time, and
  merges none before those in front of it are green. So **the lowest waits for the run of the highest, and those between
  are green at once**, which lets the queue go on up the stack. One runner waits, however tall the stack is.
- **A run that judges nothing, and waits for nothing, is one job long.** Its verdict is skipped, and GitHub counts a
  required check whose job was left out by its condition as passed, without a runner. While every runner is busy each job is
  a wait for one: of the stack of seventeen that joined the queue on 2026-12-25 (#694 to #778), the fifteen between waited 26
  minutes in all for their first job and 31 for a verdict that said nothing, five at a time, and the top's run began
  eighteen and a half minutes after the stack had joined. The verdict is left out only where the `changes` job passed and
  said who judges. Where that job failed the check is red, and where the run was called off it is cancelled, which does not
  count as passed: tried on a scratch branch (runs 51735522398 and 51735522382), and held by a test of the condition as
  `ci.yml` has it.
- **`main` still takes nothing that nobody judged.** The lowest is green only when the top's run is green, the top is
  still in the queue, and a run has judged that very tree whole. Anything else makes it red, and GitHub takes the whole
  stack out. Where nothing above it is in the queue, a pull request judges itself. One gap of seconds is left: a top that
  a user takes out after its green and before the merge leaves `main` on what was judged with it, not by itself, and
  `main`'s own run then judges that tree whole.
- **The runs agree without a word between them.** Each asks at its own moment, and one that is green because the one
  under it waits, while that one does not, would let into `main` what nobody judged. So who judges for whom is read from
  two times that GitHub wrote down and never moves, when a pull request joined the queue and when a group's run began
  (the spine's sixth rule). `tools/scripts/judged-by.test.mjs` runs the rule in a made-up queue, where stacks join
  whole and in parts, are red, and lose a pull request on the way.
- **Where one of a stack conflicts with what is in front of it, the lowest says so.** GitHub builds no group for that one,
  nor for those that stand on it. It keeps them all in the queue, says nothing, and builds what was queued behind the
  stack in their place. That stopped a stack of seventeen twice on 2026-12-25 (#691 to #799): #802 had reached `main` in
  the minute the stack was queued, and #796 changes the same line. The first time the lowest found #803 where #796
  belonged and asked for the stack to be queued again as it was; the second time it waited for a top that could not come,
  and would have for three hours. So where the next of its stack has no group, the lowest merges it as the queue does,
  what it changes over the one under it (`git merge-tree`, which makes the same tree as each of the thirteen groups
  GitHub had built of that stack). Where that conflicts, its check is red and names the pull request and the files.
- **What it gives up.** A commit of `main` from inside a stack has passed nothing by itself, not even a build, which a
  `git bisect` may meet; and a red at the top does not say which pull request caused it. Each was judged on its own while
  it was the top, where it was pushed before the next one stood on it. The train had this rule (ADR-0690: ready pull
  requests merge together, and CI judges them once).
- **The check of a lower pull request is skipped, and says nothing of it.** Its run's summary names the one to read. The
  bypass, which merges a pull request green on its head, is for one that nothing stands on.
- **It is for stacks of this repository's branches bound for `main`**, because the queue stands behind it. A pull request
  into a release branch, or one that only a fork's stands on, judges itself.
- **The queue has to have two groups or more under way at once.** With one, the lowest of a stack would wait for a top
  that is never built, until its three hours are over.

**Why it is judged once.** On 2026-12-24 ten stacks of 37 pull requests were waiting. As sections 1 to 6 leave it, they
ask for 3,700 runner minutes, three hours of the organization's twenty runners, if one stack goes in after another; and
for 5,200 in four waves of stacks that do not conflict, since the queue judges again every stack of a wave but its first.

**What was changed on 2026-12-25.** As first merged, a lower pull request ran layers 1 and 2 and the packages, and left
layer 3 alone to the one above it; and in the queue each group waited for the group above, or was judged whole where that
was not built yet. The first tall stack to meet it had twelve pull requests (#729 to #761), stood on a `main` that had
not moved, and its top had been judged. It still took 31 minutes 44 seconds in the queue. GitHub had started five of the
twelve, so nothing stood on the fifth, and it was judged whole while the four under it waited; then the next five were
started. Four of the twelve were judged whole that way, one after another. On their own branches the lower eleven had
asked for 22 runner minutes each. The stacks on their way that day were 4 to 16 pull requests tall. The right column is
reckoned, from a run that judges everything (60 runner minutes) and one that judges nothing (under one):

| A stack of twelve | As first merged | Now |
|---|---|---|
| Runner minutes for a push of all of it | 300 | 70 |
| Trees judged in the queue, where `main` has not moved | 4 | none |
| Trees judged in the queue, where it has | 4 | 1 |

### 9. A run is as long as its longest chain, and nothing beside the chain outlasts it

*(Put to the user on 2026-12-25 with the figures below; merging this section is their decision. They asked that day that
speed not cost the product its quality: "速くするのはいいけど、ちゃんと製品の質を担保できるようにね". No test is dropped here, and
none can be lost where the suite is cut finer.)*

**Every run waits for one chain: `changes`, the hosts, the longest shard, the verdict.** Each link is made as short as
costs next to no runner time, and what runs beside the chain is cut to end before it does. Eleven runs of 2026-12-25 took
from 9.0 to 11.1 minutes that way before, 10.2 in the middle, and 63 runner minutes.

- **Layer 3 is twelve shards in Chrome, each of about two and a half minutes of tests**: three for the React host, four for
  WebAssembly, five for the Server host. A shard costs some 30 seconds besides its tests, for the checkout, .NET, the npm
  workspace and the hosts.
- **A shard is cut by how long its tests take, not by how many they are.** `.github/layer3-shards.json` says how many of a
  host's tests each shard takes, and `node tests/browser/shard-weights.mjs <run id>... --write` writes it from the times of
  the runs it is given: several, because one runner can be a third slower than another. The suite grows, one shard
  outgrows the others, and the tool is asked again.
- **No test is lost between two shards.** The workflow draws a shard for each number in that file. They were rows written by
  hand, where one left out, or one whose numbers differ from its neighbours', leaves tests that run nowhere with nothing
  to say so.
- **Eight spec files are dealt out test by test**, where it was two. Kept whole, `pivot.spec.mjs` held one lane of the
  Server host for two minutes after the other three had run out of tests.
- **The .NET solution is built and tested in two halves, side by side**: what ships with its tests, and the samples, the
  Docs Site and the tools with theirs. `tools/scripts/solution-half.mjs` reads from the project references which half a
  project is in, so a new one is in one of them without being named, and a test project the solution leaves out stops the
  job. Where coverage is measured one job takes the whole, because a product's figure counts the tests of both.
- **What is asked of the built npm packages is a job of its own**, beside the Script Core's own checks: an application
  takes them, and the C# engines are asked the questions they are.
- **The Server host is published without its compressed copies too** (section 4): writing them took 20 of its 26 seconds.
- **What a change to a Wrapper asks for besides is cut as well** (WR-10; added after 0.7.0). Layer 3 at the MudBlazor floor
  is two shards for each host, and the Wrappers' layer 2 at the versions of their range two halves. Each was one job of
  seven to eight minutes, after the three that the floor's hosts take, so a run with a Wrapper in it took 13.6 minutes
  (run 51751076558), and most stacks have one.
- **A run that another replaces ends at once.** GitHub starts no run of a pull request while the one before it is ending,
  and that one's verdict waited for a runner to say that it had been called off. Of 103 runs in sixteen hours 34 were held
  back so, by 26 seconds in the middle and by seven minutes at most. The verdict of a run called off is now cancelled with
  it, which a required check does not count as passed. After a job that ran out of time it still runs, and is red. (Both
  were tried on a scratch branch: a skipped check would have counted as passed.)
- **A download cut off half way is tried again**, in the .NET action and the Upstream Watch, and the check that installs
  the packages asks the registry for what it held an hour ago. A run turned red on each of these in the week of 2026-12-18
  and green when it was run again.
- **A checkout on a slow connection is given up after twenty seconds and tried again on another.** Of 2,960 checkouts of
  2026-12-25 ten took three to sixteen minutes, where ten seconds do, and each held up its whole run. They came at 0.18 to
  0.30 megabytes a second, and what the same job downloaded next came at its usual speed.
  `GIT_HTTP_LOW_SPEED_LIMIT` and `GIT_HTTP_LOW_SPEED_TIME`, at the top of the workflow, end a transfer that stays under a
  megabyte a second for twenty seconds, and actions/checkout then tries again, three times in all, what it fetches. What
  the checkout itself still has to fetch it asks for once, which is every file of a job that leaves some out; so such a
  job fetches them all with the rest (`filter`), in the same 8 to 10 seconds. Tried on a scratch branch behind a proxy
  whose first connection passed a quarter of a megabyte a second, a checkout was done after 43 and 51 seconds
  ([run 51812100864](https://github.com/exgrid/ex-grid/actions/runs/51812100864)).
  *This bullet first said that such a checkout went silent, and gave up what stayed under a thousand bytes a second. None
  had gone silent, so that limit would have ended none of the ten.*
- **Changed specs are repeated on up to three runners a host** (`tests/browser/repeat-shards.mjs`; ADR-0056 rule 4). On
  one, five of the 34 runs of 2026-12-25 that repeated any had a job of 17 to 20 minutes for it, each for a stack that
  changed 13 to 31 spec files. A runner takes some four minutes of them, 70 tests of the React host's or 40 of a Blazor
  host's, so most pushes ask for as many as before; and for fewer where a host has no test in the files, as one in seven
  of these jobs had none. The files are cut as the Hunt's are, and a file whose tests are dealt out to the lanes is now
  dealt out to the shards as well: those are the longest, and kept whole they would leave one shard at nine minutes where
  the others end at six. Thirteen files that had taken the three hosts 12.6, 14.8 and 17.1 minutes took 6.2, 8.1 and 9.2
  ([run 51814655522](https://github.com/exgrid/ex-grid/actions/runs/51814655522)). More than three a host end no sooner
  while there are twenty runners. *(2026-12-26:)* A test of `differential.spec.mjs` counts as five on the Server host and as
  two on WebAssembly, because it takes that much longer: its thirty had been given one runner, for sixteen minutes on the
  Server host, and are three runners' for six.
- **What a job takes before it begins, it takes side by side** (2026-12-25). Every job that runs .NET spent some 25 seconds
  on the SDK, the older runtime, Node and the npm workspace, one after the other, and layer 3's then fetched the hosts.
  None of these asks anything of another, so they are one `parallel` group of steps, which GitHub has had since June:
  12 to 17 seconds for all of them. An action cannot hold such a group, so what was one is two, `.github/actions/sdk` and
  `.github/actions/npm`; `.github/actions/dotnet` is still both, for the workflows nobody waits for. The older runtime was
  two downloads and is one, because ASP.NET Core's archive holds .NET's own as well.
  *(2026-12-30:)* An action from outside the repository is no step of such a group. The steps do have something in common: the
  file that holds the run's event, which the runner writes anew at the start of every step. An action that takes
  `@actions/github` in reads it as it starts, and beside another step it can find it empty. actions/download-artifact did in
  [run 52656673405](https://github.com/exgrid/ex-grid/actions/runs/52656673405): a shard of the Server host stopped at its
  fifth second with `Unexpected end of JSON input`, before its first test, on a change that has nothing to do with it. The
  runner's own mend, [actions/runner#4643](https://github.com/actions/runner/pull/4643), was not out. So the hosts are
  fetched before the group and handed on before they are started, and Node, whose actions/setup-node takes the same
  library in, is `.github/actions/node`, before the group too. By the times of nineteen finished jobs, one of layer 3 begins
  some 8 seconds later for it and any other that runs .NET some 6, and the hosts' job ends later by the upload as well, some
  14: a whole run, half a minute at most. `npm test` refuses an action from outside in a group, also behind one of the
  repository's own (`tools/scripts/parallel-steps.test.mjs`). When every runner has the mend, the groups can be what they
  were.
- **The hosts are built and published by one run of MSBuild** (`tests/browser/publish-hosts.sh`). Each was a `dotnet
  publish` of its own after the one before, though the three share nearly every project, and each ran the analyzers that
  the jobs beside it run on the whole solution. One run without them makes all three while Vite builds the React host.
  Built both ways from nothing and compared by content, every file is the same but the lists of endpoints, which differ in
  the times they give and, for the demo API server, in what they say of its compressed copies.
- **A published host is started before any job takes it** (`tests/browser/hosts-start.sh`), after the upload: one page of
  each paints a grid's rows. The first `publish-hosts.sh` built the hosts and then published them with `--no-build`, and
  the WebAssembly host's page kept the placeholders for the names of the scripts it starts, so nothing started it. The
  comparison made then was of the files' names and the assemblies, and did not show it. On its pull request
  ([run 51819085179](https://github.com/exgrid/ex-grid/actions/runs/51819085179)) thirteen runners sat for up to twelve
  minutes without a line, each in the 150 seconds a worker gives the first page and then in a test's own five minutes, and
  would have until their time was up, 45 minutes and more. A change to the product that keeps it from starting would have
  held all of layer 3 so. It is one red job now, a minute after the build, and says what the page said.
- **The packages' tests are one run under one configuration** (`tools/test/vitest.config.mjs`). They were a Vitest run a
  package, thirty-two in a row, of which most hold one to three test files and keep one processor of four busy, and each
  transformed the core's sources again. One run with a project a package was no quicker, for it transforms them again too.
  Under one configuration, put together from the packages' own, each source is transformed once: the 24,207 tests, the
  same by name, take 2.4 to 3.7 minutes, as fast as the runner is, where they took 3.9 to 5.6
  ([run 51818451750](https://github.com/exgrid/ex-grid/actions/runs/51818451750)). A test has thirty seconds now, as under
  coverage, because it no longer has the machine to itself.

**What it costs.** A run asks for seventeen of the organization's twenty runners at once, where it asked for ten, and for
some ten runner minutes more. Two that start together therefore wait for each other, and the pair ends about when it did
before. It is a run with nothing beside it that ends sooner, and section 8 is what makes room for one.

**What it came to**, on the pull request that brought this section
([run 51728067226](https://github.com/exgrid/ex-grid/actions/runs/51728067226)), whose runners were not quick ones: 7.2
minutes for the chain, 2.4 of them the hosts and 4.7 the longest shard, with the slowest job beside it done after 6.1; and
74 runner minutes, Edge aside. In Chrome it ran the tests that the run before it had run, by name: 998 against the React
host and 808 against each Blazor host.

## What it came to

Measured on this decision's own pull request ([run 51658107360](https://github.com/exgrid/ex-grid/actions/runs/51658107360)),
over the jobs every pull request has:

| | Before | After |
|---|---|---|
| Runner minutes, one run | 217 | 100: 36 for layer 3 in Chrome, 42 in Edge, 22 for the rest |
| A run with every runner it asks for | 29.5 min | 12 min: 2.8 for the hosts, then no layer 3 job over 9.0 |
| The same tree judged again, in the queue and on `main` | 217 runner minutes each | under a minute |

The run before it gave WebAssembly one runner a browser: 94 runner minutes, and 11.1 and 12.6 of them in one job.

## Rejected

- **Edge in the queue alone.** A pull request's own run would then never be the whole of what the queue asks, so section
  2 would never apply, and each stack would be judged again in full.
- **Playwright's shards alone, over more runners.** Runners are what there is none of.
- **Every test dealt out singly (`fullyParallel`).** Each worker would boot the app of nearly every file, four
  boots a file for one.
- **Fewer tests.** Nothing here needs it.
- **Every pull request under the top green at once in the queue, the lowest among them.** It would let them into `main`
  unjudged whenever the top falls out of the queue, so the lowest waits (section 8).
- **Each pull request in the queue waiting for the one above it**, as section 8 had it at first. Five waiting ones are all
  that GitHub has under way at once, so a taller stack never got to its top.
- **More groups under way at once, by the queue's own setting.** A stack one taller than the number would stand still
  again, and every stack in the queue would be judged at the same moment, on runners there are twenty of.
- **A lower pull request's own check waiting for the top's as well.** A push to a stack starts all of its runs at once, and
  a few stacks pushed together would hold every runner the organization has, waiting for runs that then find none.
- **More shards than twelve.** Each costs its 40 seconds and shortens one link of the chain, and one more a host would ask
  for every runner the organization has.

## Consequences

- **A test now meets a busy machine.** A race that needed a slow runner is met more often, in CI as in the hunt,
  and by [ADR-0220](./0220-a-test-reads-once-the-grid-says-it-has-settled-and-a-red-is-never-settled-by-a-re-run.md)
  it is a defect of the product or of the test.
- **The observational numbers CI records are taken beside three other browsers**, and do not compare with those
  recorded before 2026-12-24. They never gated (ADR-0026), and the sign-off measures its own.
- **A run by hand on Linux can use lanes too**: `./lanes.sh 4 npx playwright test --project=chrome` from
  `tests/browser`.
