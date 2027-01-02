# Texts are cut by delimiters and by PCRE2's patterns, which both engines read themselves

*(Decided on 2026-12-24 in building the newer text functions, under
[ADR-0840](0840-functions-are-admitted-from-microsofts-documentation-and-refused-where-it-leaves-a-case-open.md); not yet
read by the user.)*

## Context

`TEXTSPLIT`, `TEXTBEFORE` and `TEXTAFTER` cut a text by delimiters; `REGEXTEST`, `REGEXEXTRACT` and `REGEXREPLACE` by
a regular expression. Microsoft's pages say that the last three read PCRE2's patterns. JavaScript's `RegExp` and .NET's
`Regex` read others, each its own: `$`, `\d`, `\w`, `\s`, the case of letters, a group repeated, possessive repeats and
the place of a match all differ somewhere, and a pattern can run for hours in either. An answer that depends on the
language ExSheet runs in is what [ADR-0047](0047-the-formula-engine-is-exsheets-own-and-answers-as-excel-or-not-at-all.md) refuses first.

## Decision

**Both engines carry one small reader of PCRE2's patterns**, the same program step by step
(`regular-expression.ts`, `RegularExpression.cs`). It reads literals, sets and POSIX classes, `\d \w \s \b` and their
opposites, anchors, groups (capturing, named, plain, atomic), references to a group already closed, repeats that are
greedy, lazy or possessive, looks ahead and behind, and the options `i`, `m` and `s`.

**What it does not read is refused**, a pattern that is none among it: `\p{…}` and the scripts, `\R`, `\K`, `\G`, `\Q`,
verbs, conditions, recursion, a reference to a group still open.

**So is a character that PCRE2 takes one way or another by an option Excel does not publish**, when the match comes to
it:

- a letter past ASCII under `\w` or `\b`, and a digit or a space past ASCII under `\d` or `\s`: whether the classes are
  ASCII's or Unicode's. Japanese under `\d` is no digit either way, so `\d+` finds the 12 of 第12回; a set such as
  `[ァ-ヶー]` names its characters, and answers.
- without regard to case, a letter past ASCII. Japanese, Chinese and Korean writing has no case, and answers.
- a carriage return, or another line separator, under `.` or beside `$`; half a character outside the basic plane.

**A match takes at most 1,000,000 steps**, all of one call together, and is refused past them, at the same step in
either engine. Such a pattern (`(a+)+b`) would otherwise hold the page.

The rest follows PCRE2's defaults: `.` stops at a line feed, `^` and `$` are the ends of the text, and `$` also stands
before a last line feed. Each is asked of Excel in `ExcelCases/patterns.json`.

- `REGEXEXTRACT` gives every match, and the groups of the first, across a row; three accounts agree, and Microsoft's page
  shows it in a picture only.
- A replacement takes `$1`, `${1}`, `${name}` and `$$`. A backslash in one is refused: PCRE2 reads it by an option.
- **Refused: a match of nothing where every match counts.** What follows one is the caller's rule, not the pattern's.

**The delimiters.** Several at once are an array, a range of cells among them. Where two begin at one place the first
given is taken if it is the longest, and otherwise the case is refused. `TEXTBEFORE` of an empty text is refused:
Microsoft's page says empty text in one line and `#VALUE!` in another.

## How it is held

The two engines answer the same cases. `tests/cases/sheet/regular-expressions.json` holds 400 patterns made at random with
what PCRE2 itself found first. In the run that built it, 240,000 more were compared, every match and every group, with no
difference from PCRE2 10.42 with its optimiser off. With it on, three differed: that version gives up a match for a pattern
such as `a*(b){0,3}+a`, which is a defect of its own.

## Considered options

- **Each platform's own engine, for the part where they agree.** Knowing that part is this same reader, and neither has
  a limit on its steps that stops at the same one in both.
- **PCRE2 itself, as WebAssembly and as a native library.** The answers would be PCRE2's by construction. It is a binary
  for every platform the .NET package runs on, and several hundred kilobytes on every page that shows a sheet, for three
  functions; and its options would still be a guess.
- **Take Unicode's classes, or ASCII's.** One of them is right. A wrong `\w` cuts a customer's name at its accent and
  looks like an answer.
