# 0.1.0 is grown on a release branch, rehearsed by release candidates, and signed off before its tag

*(Decided with the user on 2026-10-11. It rewrites
[ADR-0042](./0042-prereleases-ship-before-sign-off-and-only-a-stable-version-waits-for-it.md)'s "How a
version is published" for stable versions, and amends
[ADR-0190](./0190-release-notes-are-written-with-each-change-and-published-from-the-repository.md)
(where a tag goes, what a stable version's notes carry) and
[ADR-0110](./0110-the-docs-site-is-a-webassembly-app-on-github-pages-and-its-examples-show-the-code-they-run.md)
(what a prerelease publishes).)*

A tag runs the `release.yml` of the commit it names. Today's refuses a version without a suffix, and
ADR-0042 lets that refusal come out only in the change that rewrites it at sign-off. So the commit that
was verified cannot be the one that is tagged: something must be added after the sign-off, and whatever
is added was not verified.

Signing off takes days of runs by hand — Windows, a real IME, the Citrix PC, macOS, Excel beside the
grid — while five or more branches are being built at once. Holding `main` still for those days would
stop all of them; letting `main` move would leave the sign-off describing a commit nobody tags.

The user asked whether a branch that is cut, grown with the fixes the sign-off needs, and then
released, is a poor process. It is the ordinary one — a release branch, with release candidates.

## The decision

### The release branch

- **When everything `0.1.0` needs has merged, `release/0.1` is cut from `main`.** From then on the branch
  takes fixes only. `main` goes on.
- **A fix is made on `main` first and taken to the branch**, with its Change Note, so that nothing the
  branch ships is missing from `main`. A fix that only the branch needs (its records, its notes) is made
  there.
- **The branch carries the stable path from the start**: this ADR's `release.yml`, ADR-0042 rewritten,
  and package readmes worded for any version (no "beta" in them, and no `--prerelease` they would have
  to drop).
- **Release candidates** — `v0.1.0-rc.1`, `rc.2`, … — are tagged on the branch. Each publishes to
  nuget.org as a prerelease, through the same workflow and the same checks a stable tag runs, so the
  stable path is rehearsed before it is used. A fix found during the sign-off makes the next candidate.
  *(2026-10-12, decided with the user: the rehearsal includes the stable version's release notes. A
  release candidate's notes carry the blocks a stable version's must (ADR-0190's note of this date),
  checked as a stable version's are, so the text the GitHub release will show is seen before the tag.)*
  *(2026-10-12, decided with the user: **two checks are a stable tag's only**, the two that read a
  sign-off, since a candidate has none yet. They are the Signed off block read in full — the
  `results.md` at the tag, X in full, the record naming X, X the commit a candidate of the version was
  tagged on — and the structural check, that the tag is X plus only `verification/` and
  `docs/releases/`. A candidate's Signed off block takes a pending form of its own, saying that the
  sign-off is being made against this candidate, and the workflow reads a candidate's blocks by form
  only, through the Docs Site's build. A candidate's GitHub release and its section on the site open
  with a note of its own, not the prerelease note. ADR-0202's "the eighteenth run … on `0.1.0-rc.1`
  itself" stays: that run is made at the candidate's commit, which the sign-off is made against.)*
  *(2026-10-18, decided with the user, ADR-0208's note of this date: the run is made before the tag, at the head of
  `release/0.1`, and the candidate is tagged on the commit that adds its records.)*
- **The sign-off is made against a commit of the branch, X.** Every step of the Definition of Done's §22
  runs at X; `results.md` names X.
  *(2026-10-12, decided with the user: X is the commit a release candidate was tagged on. The sign-off
  is made against that candidate, whose notes say so, and the release workflow refuses a stable tag
  whose X no `-rc.N` of the same version was tagged on.)*
- **The stable tag goes on Y, which is X plus only the records and the notes**: the
  `verification/<date>/` directory and `docs/releases/0.1.0.md`. The release workflow reads X from the
  notes' "Signed off" block and **refuses the tag if X..Y touches anything else**. A fix after X is a new
  X and a new sign-off of what it touches.
- **Afterwards the branch is merged into `main`** (one merge commit), so the records, the notes and any
  branch-only fix are on `main`. The Change Notes the cut gathered are deleted on `main` by that merge.

### What the release workflow does

- **It accepts a tag on `main` or on a `release/*` branch.** ADR-0042's "on `main`" becomes "on `main` or
  a release branch".
- **The refusal of an unsuffixed version is replaced by a structural check, not removed.** An unsuffixed
  tag is refused unless its notes have a "Signed off" block naming a `verification/<date>/results.md`
  that exists at the tag and the commit X it was made against, and X..tag touches only `verification/`
  and `docs/releases/`. The Definition of Done's gate stays enforced by the workflow; it now reads the
  sign-off instead of refusing until someone deletes a line.
- **An unsuffixed tag, and a release candidate, run CI's long run** (`long: true`): the soak on both
  browsers and both hosts and ST-1 at 10⁶ rows. If it fails, nothing is published. The records are still
  the Definition of Done's — a watched Step 4 and a local Step 5 (ADR-0041); the long run is the tag's
  own proof at the commit it publishes.
- **The GitHub release of an unsuffixed tag is a release, not a prerelease**, and carries no prerelease
  note.

### What a stable version's notes carry

Besides ADR-0190's headings and [ADR-0202](./0202-what-0-1-0-holds-of-exsheet-and-expivot-and-where-it-says-what-it-does-not-do.md)'s
"Known limitations", a version without a suffix carries:

- **Signed off**: the `results.md`, the commit X, and the toolchain, OS and browser versions used;
- **SHOULD criteria accepted failing**: each ID and its reason, or "None.";
- **Out of scope for this version**: the Definition of Done's §21 items accepted in writing as out of
  scope, each linked;
- **Supported**: the hosts (WebAssembly and Blazor Server), the browsers (Chrome and Edge, ADR-0017), the
  target framework and the packages.

The Docs Site's notes parser requires each of them of an unsuffixed version.
*(2026-10-12, decided with the user: they stand after the products, in the order above, each in the
form ADR-0190's note of this date gives, Known limitations standing after Behaviour changes. The parser
requires them of a release candidate too, whose notes rehearse them, its Signed off block in a pending
form of its own that says the sign-off is being made against this candidate, and refuses them on an
`-alpha` or a `-beta`.)*

### The Wrappers' MudBlazor range

- **Each Wrapper declares MudBlazor `[9.6.0,10.0.0)`.** A Consumer on MudBlazor 10 is told at restore
  (NU1608), as `Apache.Arrow`'s `[23,24)` already tells (ADR-0065).
  *(2026-10-12, decided with the user: the floor was 9.0.0, and is raised to 9.6.0. The Wrappers'
  layer-3 tests, run that day on Playwright's Chromium against a DemoHost at 9.0.0, failed on both
  hosts; bisected over 9.0.0 to 9.9.0, the lowest version at which they passed, but for two failures
  that are not MudBlazor's, was 9.6.0. Below 9.6.0 the filter panel's two operators have no role and
  no name on the element that takes the keyboard (MudBlazor #13080 put them there), and below 9.2.0
  ExPivot's Field Settings… opens with the keyboard on `<body>` whenever its focus request comes before
  MudSelect's second render (#12837 ended it). The Wrappers' layer-2 suites, run at every published
  9.x, found a third inside the old range and above its floor: from 9.3.0 to 9.5.0 a refused filter
  operand keeps Apply unavailable and loses its words (#12892, undone by #13312). ExPivot's and
  ExSheet's own selects, which show their text through `ToStringFunc`, are named from 9.4.0. Each is a
  Wrapper wrong in a way the screen does not show. Holding the Wrappers at 9.0.0 instead would have
  copied MudBlazor's ARIA wiring into them, still partial below 9.4.0, and bound every later Wrapper
  change to 9.0.0 as well as to the latest 9.x. The raise costs a Consumer on 9.0 to 9.5 one minor
  upgrade within 9: one that references an earlier 9.x is stopped at restore (NU1605, an error by
  default), where one on MudBlazor 10 is told (NU1608, a warning). The three Change Notes say so as
  Breaking. The Wrappers take their floor by ADR-0022's rule; ADR-0022's note of this date says why a
  `0.x` prerelease line may raise it. A layer-2 test in each Wrapper, named for WR-10, pins the role and
  name on the focusable element of every MudSelect it draws, and another pins a refused operand's words,
  so CI holds the floor on every push. The record is `verification/2026-10-12-linux-mudblazor-floor/`;
  it is not the floor run below. The options weighed are in `docs/agents/proposals/mudblazor-range.md`.)*
- **The floor is run once before the sign-off**: the Wrappers' layer-3 specs against a DemoHost pinned to
  the floor every Wrapper declares, recorded under `verification/`. Every other run stays on the version
  the DemoPages pin.
  *(2026-10-12, decided with the user: "once" is a record that still holds at X. A floor run's record
  holds while `src/*.MudBlazor/` and `samples/ExGrid.DemoPages/` are unchanged from the commit it was
  made at up to X, as a row checked by hand holds while its code is unchanged (ADR-0208); a change to
  either asks for the run again, at the floor then declared. The run is the Definition of Done's Step 4
  floor paragraph, on both hosts in installed Chrome and Edge, and WR-10 judges it. The record of
  2026-10-12 is a bisection on Playwright's bundled Chromium and does not discharge it. **The floor run,
  and the layer-2 runs recorded with it (the next notes), are the one automated run a record carries
  forward**: an exception to this ADR's note of 2026-10-11 under "After `0.1.0`", that every automated
  step of §22 still runs on every such version, and to ADR-0208's "every automated layer still runs in
  full on every candidate and every stable tag". The release workflow refuses a tag whose Wrappers or
  demo pages changed since their record, as it refuses one for a row checked by hand. Every other
  automated step still runs on every candidate and every version without a suffix.)*
  *(2026-10-12, decided with the user: a layer-2 run at a 9.x published after the floor record is a run
  of its own, and its record, which WR-10's entry names besides the floor record, is carried forward
  too.)*
  *(2026-10-12, decided with the user: beside the floor run, each Wrapper's layer-2 suite runs with
  MudBlazor pinned in its test project to every published version of the declared range, and is
  recorded with the floor run. A run at the floor alone cannot see what breaks between the ends of the
  range: the refused operand of 9.3.0 to 9.5.0 lay inside the old one. Layer 2 across the range can,
  for markup and a component's state. It sees no focus and no timing, so it adds to the floor run and
  replaces nothing.)*
  *(2026-10-12, decided with the user: **a MudBlazor 9.x published after the floor record and before X
  asks for the layer-2 runs at that version only.** The floor run (layer 3 at 9.6.0) holds while its paths
  are unchanged.)*
  *(2026-10-12, decided with the user: **an unlisted version is not asked for.** The release check reports
  it as out of the check because it is unlisted.)*
  *(2026-10-12, decided with the user: **a layer-2 run at a 9.x published after the floor record is a run
  of its own.** Its record goes in its own `verification/<date>-<name>/` directory, and the run tags the
  commit it verified `verified/` followed by that directory's name, as every run does. WR-10's entry in
  `verification/by-hand.json` names that record (commit, tag, path, verdict, the version it covered)
  besides the floor record. The release check reads every record WR-10's entry names: the floor record's
  paths hold since its commit, and each later record's tag names its commit.)*
  *(2026-10-12, how the release workflow holds the notes above: it refuses a tag when no record WR-10's
  entry names covers such a version, by
  [ADR-0208](./0208-a-question-to-excel-is-asked-when-its-feature-is-built-and-a-check-by-hand-is-repeated-only-when-its-code-changes.md)'s
  check of WR-10's records.)*
  *(2026-11-02, decided with the user,
  [ADR-0450](./0450-the-rows-once-checked-by-hand-run-on-ci-s-own-windows-and-macos-desktops.md)'s note of that
  date: the floor run and the layer-2 runs across the range are CI's long run's, at the commit being released,
  with the versions nuget.org lists that day, so the long run gates a release candidate and a version without a
  suffix on them. The record, its carrying forward, the later layer-2 records and the release check's reading of
  them, all in the notes above, went with WR-10's entry in the index.)*

### Where the records are kept

*(Added 2026-12-27, decided with the user, who found too many files here and had all of it moved.)* Until then every record was
filed whole under `verification/`: 12,787 files, 62% of the repository's files and 87% of a checkout's bytes, two thirds of
them pictures.

- **The records are in a repository of their own**, `exgrid/ex-grid-verification`, which is private. A run's folder goes
  there whole, at the path it has here, `verification/<date>-<platform>/`, so a path an ADR, a test or a comment names
  is the same path there.
- **This repository keeps what the release check reads, and nothing else of a record**: `verification/by-hand.json`,
  `verification/released-unasked.json` and, for each version without a suffix, the sign-off's `results.md`, committed
  between X and the tag as before. Should a row checked by hand return to the index
  ([ADR-0208](./0208-a-question-to-excel-is-asked-when-its-feature-is-built-and-a-check-by-hand-is-repeated-only-when-its-code-changes.md)),
  the one file its record names stays here too.
- **`results.md` links its logs, readings and pictures in the other repository, by commit**, so that folder is pushed
  there before `results.md` is committed here. A reader without access to it has the report and not the evidence beside
  it. That is the cost, accepted.
- **History is not rewritten.** Every record moved is still at the tags that held it and in every commit before the
  move, for anyone to read, so the move makes a checkout smaller and a full clone no smaller. A link that led to a
  record leads to it at `v0.7.0`.
- **What holds the products to Excel does not move.** A reading becomes an expected value in a test, committed here
  (ADR-0208), and CI judges it on every change. No test reads a record.

Moving the pictures and logs alone, and keeping every report and reading here, was weighed: it would have left some 2,200
files, and a record in two halves.

### After `0.1.0`

- **Every version without a suffix passes all of §22, a patch included.** The Definition of Done's "a
  criterion that could not be verified is not passed" is not narrowed for patches.
  *(2026-10-11, decided with the user, [ADR-0208](./0208-a-question-to-excel-is-asked-when-its-feature-is-built-and-a-check-by-hand-is-repeated-only-when-its-code-changes.md):
  every automated step of §22 still runs on every such version. The rows a person checks by hand are run
  again only when the code each names has changed since its last record, and a question to Excel is
  asked when its feature is built, never at a release.)*
- **An urgent fix ships first as a release candidate** from `release/0.1` (`0.1.1-rc.1`), the same day,
  and the stable patch follows its sign-off. Patches come from the release branch; new features go on
  `main` toward the next minor version, whose prereleases are `0.2.0-beta.N`.
- **Once a stable version exists, a prerelease does not publish the Docs Site.** The site describes the
  latest stable version; a prerelease's notes are on its GitHub release, and reach the site with the next
  stable publish. The on-demand publish of `main` or a `lab/*` branch stays, under its banner (ADR-0110).
  *(2026-10-12, decided with the user: nor does a version without a suffix that a stable tag is above by
  SemVer precedence, a patch to an older line, so `0.1.1` from `release/0.1` after `0.2.0` leaves
  `0.2.0`'s site in place. A stable version exists once the repository has a tag without a suffix.)*
  *(Rewritten 2026-11-03, decided with the user: **the site describes the newest version tagged.** A
  version, a prerelease included, publishes it when no tag is above it by SemVer 2's whole precedence,
  its suffix compared too; a version some tag is above publishes none. What the rule above did: from
  `v0.1.0` on 2026-10-18 the site stayed on 0.1.0 through `0.2.0-beta.1` to `beta.3`, which moved every
  product onto the TypeScript core and published React on npm for the first time, so a reader coming
  from npm met a site with no React in it. The reason it was taken, that the site would document what a
  stable Consumer cannot install, weighed less than a site that says nothing of the version npm installs.
  So `0.2.0-beta.3` publishes it over `0.1.0`'s, and `0.1.1` from `release/0.1` after `0.2.0-beta.3`
  publishes none, though it is still npm's `latest`, which stays the latest stable line's (ADR-0042).
  `docs.yml` also publishes a released tag on demand, run from `main` and given the tag, once nuget.org
  and npm have every package at its version: that is how `0.2.0-beta.3`, released under the rule above,
  takes the site (ADR-0110). A tag runs the `release.yml` and the release tool of the commit it names, so
  `release/0.1` and `release/0.2`, cut before this, would still publish a patch's site under the rule
  above: such a branch takes this change before its next tag.)*

## Considered options

- **Rewrite first, then hold `main` still from the sign-off to the tag.** One commit line and no merge
  commit, but every other branch waits for days of runs by hand.
- **A release branch without candidates.** The stable path would run for the first time on the real tag.
- **Sign off, then one commit that rewrites ADR-0042 and `release.yml`, tagged.** The least machinery,
  but the stable path is first run in earnest, and only a reader checks that the last commit changed
  nothing else.
- **CI's long-run artifacts as the record**, saving the watched soak. It would change ADR-0041's rule
  that a record is written from a run someone watched.
- **Patches verified only where their diff reaches.** Faster, but it narrows "not verified is not
  passed" for exactly the versions most often installed without reading. *(2026-10-11: still rejected
  for the automated layers. For the rows checked by hand it is taken, with each row naming its code,
  ADR-0208.)*
- **A prerelease republishing the site, or a second site under `/next/`.** The first documents
  parameters a stable Consumer cannot install, which ADR-0110 refused for `main`; the second doubles the
  publishing for a need nobody has yet. *(2026-11-03: the first is taken, for a prerelease above every
  tag, as the rewritten bullet above says. The second is still rejected.)*

## Consequences

- ADR-0042 is rewritten on the release branch, in the change that adds this `release.yml`, with what it
  said kept: its refusal is replaced as above, not quietly dropped. The Definition of Done's Step 7
  clause on the refusal says the same.
  *(2026-10-12, decided with the user: the rewrite and this `release.yml` go in on `main` before
  `release/0.1` is cut, so the branch carries them from its cut, as "The release branch" asks.)*
- ADR-0190 is amended: a stable version's tag goes on its release branch's Y, and its notes carry the
  blocks above. ADR-0110: a prerelease publishes no site once a stable version exists. *(2026-11-03: a
  version publishes it when no tag is above it, a prerelease's included.)*
- The package readmes are reworded for any version before `rc.1`. `check.sh`, PV-1 and the three Wrapper
  readmes state `[9.6.0,10.0.0)` *(`[9.0.0,10.0.0)` until the note of 2026-10-12 above)*.
  *(2026-10-12, decided with the user: the Definition of Done's Step 4 runs the floor and layer 2 across
  the range, and WR-10 judges both.)*
- `docs/agents/numbering.md` gains nothing: a release branch takes no numbers.
