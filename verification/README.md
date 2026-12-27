# Verification records

The record of each verification run (a stable version's sign-off, a run beside real Excel on Windows, a measurement)
is kept in [exgrid/ex-grid-verification](https://github.com/exgrid/ex-grid-verification), a private repository, and not
here (ADR-0205's note of 2026-12-27).

**A path that names a folder of this directory is the same path there.** An ADR, a test or a comment that says
`verification/2026-09-27-windows-excel/behaviours.md` means that file. This repository's history was not rewritten, so
every record up to 0.7.0's sign-off can also be read here at that version's tag:
[`verification/` at v0.7.0](https://github.com/exgrid/ex-grid/tree/v0.7.0/verification).

What this directory holds:

- `by-hand.json` and `released-unasked.json`, which the release check reads (ADR-0208);
- `<date>-<platform>-signoff/results.md`, one file for each stable version from the first sign-off after the move, which the
  release check looks for at the tag (ADR-0205). It links its logs and pictures in the other repository, by commit.

**A run still writes here.** Layer 3 and the Definition of Done's section 22 write into `verification/<date>/` of the
working tree, and git ignores all of it but a report (`*.md`) at the top of a run's folder. Once the run is over, push
its folder whole to `verification/` of the other repository.
