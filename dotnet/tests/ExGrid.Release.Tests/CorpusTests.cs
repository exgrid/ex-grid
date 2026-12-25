using Xunit;

namespace ExGrid.Release.Tests;

public class CorpusTests
{
    private static (IReadOnlyList<Corpus.OpenCase> Open, Report Report) Read(Repo repo, string commit)
    {
        var report = new Report();
        return (Corpus.Open(new CommitTree(repo.Git, commit), report), report);
    }

    [Fact] // ADR-0208: a case is open while it is uncertain or documented without a written reason it cannot be asked
    public void Uncertain_and_documented_cases_without_a_reason_are_open()
    {
        using var repo = new Repo();
        repo.Write($"{Fixture.Corpus}/abs.json", Fixture.Cases(
                ("ABS-001", "observed", null, null),
                ("ABS-002", "uncertain", null, null),
                ("ABS-003", "documented", null, null),
                ("ABS-004", "uncertain", "Excel's undo does not reach changes made through COM; ask by hand", null),
                ("ABS-005", "documented", null, "ADR-0048: renaming the Sheet is an undoable step"),
                ("ABS-006", "uncertain", "   ", null),
                ("ABS-007", null, null, null),
                ("ABS-008", "guessed", null, null),
                ("ABS-009", "observed", null, "ADR-0120: the engine answers otherwise, and Excel's answer is observed"),
                ("ABS-010", "documented", "Excel cannot be asked this through COM", "ADR-0048: and the engine differs")))
            .Write($"{Fixture.Corpus}/fixtures.json", "{\"functionData\": {}}");
        var commit = repo.Commit();

        var (open, report) = Read(repo, commit);

        Assert.Empty(report.Refusals);
        Assert.Equal(["ABS-002", "ABS-003", "ABS-005", "ABS-006", "ABS-007", "ABS-008"], open.Select(c => c.Id));
        Assert.All(open, c => Assert.Equal($"{Fixture.Corpus}/abs.json", c.File));
        Assert.All(open, c => Assert.False(c.ByKeys));
        Assert.Equal("(no source)", open.Single(c => c.Id == "ABS-007").Source);
    }

    [Fact] // ADR-0208: oracle.ps1 asks a case whose engine differs by decision, so engineDiffersByDecision excuses nothing
    public void A_case_the_engine_answers_otherwise_by_decision_is_open_until_Excel_is_asked()
    {
        using var repo = new Repo();
        repo.Write($"{Fixture.Corpus}/sort.json", Fixture.Cases(
            ("SORT-012", "uncertain", null, "ADR-0047: refused with #VALUE! until Excel is asked; recorded, so that a run reads Excel's answer"),
            ("SORT-013", "documented", null, "ADR-0120: the engine answers otherwise")));
        var commit = repo.Commit();

        var report = new Report();
        Corpus.Check(new CommitTree(repo.Git, commit), report);

        Assert.Contains("uncertain: SORT-012; documented: SORT-013", report.Refusals[0].Message);
        Assert.Contains("neither is engineDiffersByDecision", report.Refusals[^1].Message);
        Assert.Contains("oracle.ps1 -Area sort -Update", report.Refusals[^1].Message);
    }

    [Theory] // ADR-0208: an oracleSkip that says "ask by keys" is a case oracle.ps1 -Keys asks, so it is open
    [InlineData("A value set through COM never widens a column; typed with real keys, Excel was observed to give this answer; ask by keys")]
    [InlineData("Typed with real keys Excel formats the result as 0.0%; Ask By Keys")]
    public void A_case_to_ask_by_keys_is_open(string skip)
    {
        using var repo = new Repo();
        repo.Write($"{Fixture.Corpus}/column-widths.json", Fixture.Cases(
            ("CW-030", "uncertain", skip, null),
            ("CW-031", "documented", "Excel's undo does not reach changes made through COM; ask by hand", null)));
        var commit = repo.Commit();

        var (open, report) = Read(repo, commit);

        Assert.Empty(report.Refusals);
        var asked = Assert.Single(open);
        Assert.Equal("CW-030", asked.Id);
        Assert.True(asked.ByKeys);
    }

    [Fact] // ADR-0208: the remedy names -Keys for the files whose open cases oracle.ps1 asks by keys
    public void The_refusal_names_the_run_by_keys_for_the_cases_asked_by_keys()
    {
        using var repo = new Repo();
        repo.Write($"{Fixture.Corpus}/column-widths.json", Fixture.Cases(
                ("CW-029", "uncertain", null, null),
                ("CW-030", "uncertain", "A value set through COM never widens a column; ask by keys", null)))
            .Write($"{Fixture.Corpus}/dates.json", Fixture.Cases(("DATE-027", "uncertain", "A two-digit year typed with real keys; ask by keys", null)))
            .Write($"{Fixture.Corpus}/round.json", Fixture.Cases(("ROUND-001", "uncertain", null, null)));
        var commit = repo.Commit();

        var report = new Report();
        Corpus.Check(new CommitTree(repo.Git, commit), report);

        Assert.Equal(4, report.Refusals.Count);
        Assert.Contains("uncertain: CW-029, CW-030 (by keys)", report.Refusals[0].Message);
        Assert.Contains("uncertain: DATE-027 (by keys)", report.Refusals[1].Message);
        var remedy = report.Refusals[3].Message;
        Assert.Contains("4 of ExSheet's Excel cases, in 3 files", remedy);
        Assert.Contains("oracle.ps1 -Area column-widths,round -Update", remedy);
        Assert.Contains("oracle.ps1 -Area column-widths,dates -Keys -Update for the cases it asks by keys", remedy);
    }

    [Fact] // ADR-0208: the refusal names each file's open cases and the run of oracle.ps1 that answers them
    public void An_open_case_refuses_the_tag_and_says_how_to_ask()
    {
        using var repo = new Repo();
        repo.Write($"{Fixture.Corpus}/abs.json", Fixture.Cases(("ABS-001", "uncertain", null, null), ("ABS-002", "documented", null, null)))
            .Write($"{Fixture.Corpus}/round.json", Fixture.Cases(("ROUND-001", "uncertain", null, null)))
            .Write($"{Fixture.Corpus}/sum.json", Fixture.Cases(("SUM-001", "observed", null, null)));
        var commit = repo.Commit();

        var report = new Report();
        Corpus.Check(new CommitTree(repo.Git, commit), report);

        Assert.Equal(3, report.Refusals.Count);
        Assert.Equal($"{Fixture.Corpus}/abs.json", report.Refusals[0].File);
        Assert.Contains("2 cases in", report.Refusals[0].Message);
        Assert.Contains("uncertain: ABS-001; documented: ABS-002", report.Refusals[0].Message);
        Assert.Contains("1 case in", report.Refusals[1].Message);
        Assert.Contains("3 of ExSheet's Excel cases, in 2 files", report.Refusals[2].Message);
        Assert.Contains("oracle.ps1 -Area abs,round -Update.", report.Refusals[2].Message);
        Assert.DoesNotContain("-Keys", report.Refusals[2].Message);
    }

    [Fact] // ADR-0208: no case open, nothing refused
    public void A_corpus_with_every_question_answered_is_admitted()
    {
        using var repo = new Repo();
        repo.Write($"{Fixture.Corpus}/abs.json", Fixture.Cases(("ABS-001", "observed", null, null), ("ABS-002", "uncertain", "nothing to ask", null)));
        var commit = repo.Commit();

        var report = new Report();
        Corpus.Check(new CommitTree(repo.Git, commit), report);

        Assert.Empty(report.Refusals);
        Assert.Contains("Every case", Assert.Single(report.Notices));
    }

    [Fact] // ADR-0208, 2026-12-25: a case the user decided to release unasked refuses no tag, and one beside it does
    public void A_case_released_by_decision_before_Excel_is_asked_is_counted_and_not_refused()
    {
        using var repo = new Repo();
        repo.Write($"{Fixture.Corpus}/abs.json", Fixture.Cases(
                ("ABS-001", "uncertain", null, null), ("ABS-002", "documented", null, null), ("ABS-003", "observed", null, null)))
            .Write(Corpus.UnaskedPath, """{"decisions": [{"decided": "2026-12-25", "decision": "Release it.", "cases": {"abs": ["ABS-001", "ABS-003"]}}]}""");
        var commit = repo.Commit();

        var report = new Report();
        Corpus.Check(new CommitTree(repo.Git, commit), report);

        Assert.Contains("documented: ABS-002", report.Refusals[0].Message);
        Assert.DoesNotContain("ABS-001", report.Refusals[0].Message);
        Assert.Contains("1 of ExSheet's Excel cases, in 1 file,", report.Refusals[1].Message);
        Assert.StartsWith("1 of ExSheet's Excel cases are released before Excel is asked", Assert.Single(report.Notices));

        repo.Write(Corpus.UnaskedPath, """{"decisions": [{"decided": "2026-12-25", "decision": "Release it.", "cases": {"abs": ["ABS-001", "ABS-002"]}}]}""");
        var admitted = new Report();
        Corpus.Check(new CommitTree(repo.Git, repo.Commit()), admitted);

        Assert.Empty(admitted.Refusals);
        Assert.StartsWith("2 of ", Assert.Single(admitted.Notices));
    }

    [Theory] // ADR-0208, 2026-12-25: an index that cannot be read, or names no real case, releases nothing
    [InlineData("{", "is not JSON")]
    [InlineData("{}", "holds no 'decisions' array")]
    [InlineData("""{"decisions": [{"decision": "Release it.", "cases": {"abs": ["ABS-001"]}}]}""", "lacks its day")]
    [InlineData("""{"decisions": [{"decided": "2026-12-25", "decision": " ", "cases": {"abs": ["ABS-001"]}}]}""", "lacks its day")]
    [InlineData("""{"decisions": [{"decided": "2026-12-25", "decision": "Release it."}]}""", "lacks its day")]
    [InlineData("""{"decisions": [{"decided": "2026-12-25", "decision": "Release it.", "cases": {"abs": "ABS-001"}}]}""", "names no list of cases for abs")]
    [InlineData("""{"decisions": [{"decided": "2026-12-25", "decision": "Release it.", "cases": {"abs": ["ABS-009"]}}]}""", "names ABS-009, which")]
    [InlineData("""{"decisions": [{"decided": "2026-12-25", "decision": "Release it.", "cases": {"gone": ["ABS-001"]}}]}""", "names ABS-001, which")]
    public void A_malformed_index_of_released_cases_is_refused(string index, string because)
    {
        using var repo = new Repo();
        repo.Write($"{Fixture.Corpus}/abs.json", Fixture.Cases(("ABS-001", "uncertain", null, null)))
            .Write(Corpus.UnaskedPath, index);

        var report = new Report();
        Corpus.Check(new CommitTree(repo.Git, repo.Commit()), report);

        Assert.Contains(report.Refusals, r => r.File == Corpus.UnaskedPath && r.Message.Contains(because));
        Assert.Contains(report.Refusals, r => r.Message.Contains("uncertain: ABS-001"));
    }

    [Fact] // ADR-0208: a file that cannot be read is refused, never passed over
    public void A_file_that_cannot_be_read_is_refused()
    {
        using var repo = new Repo();
        repo.Write($"{Fixture.Corpus}/broken.json", "{ \"cases\": [ { \"id\": ")
            .Write($"{Fixture.Corpus}/shapeless.json", "{ \"area\": \"x\" }")
            .Write($"{Fixture.Corpus}/notes.md", "not a case file");
        var commit = repo.Commit();

        var (open, report) = Read(repo, commit);

        Assert.Empty(open);
        Assert.Equal(2, report.Refusals.Count);
        Assert.Contains("is not JSON", report.Refusals[0].Message);
        Assert.Contains("holds no 'cases' array", report.Refusals[1].Message);
    }

    [Fact] // ADR-0208: "could not check" is not a pass — a commit without the corpus is refused
    public void A_commit_without_the_corpus_is_refused()
    {
        using var repo = new Repo();
        var commit = repo.Write("README.md", "No corpus here.").Commit();

        var (_, report) = Read(repo, commit);

        Assert.Contains("has no case files under", Assert.Single(report.Refusals).Message);
    }

    [Fact] // ADR-0208: given a directory inside the working tree, the corpus is still found from the root
    public void The_corpus_is_found_from_a_subdirectory()
    {
        using var repo = new Repo();
        repo.Write($"{Fixture.Corpus}/abs.json", Fixture.Cases(("ABS-001", "uncertain", null, null)))
            .Write("tools/release/notes.md", "A directory to run from.");
        var commit = repo.Commit();
        var inside = new Git(Path.Combine(repo.Root, "tools", "release"));

        var report = new Report();
        var open = Corpus.Open(new CommitTree(inside, commit), report);

        Assert.Empty(report.Refusals);
        Assert.Equal("ABS-001", Assert.Single(open).Id);
    }

    [Fact] // The tag's tree is read, not the working tree
    public void The_commit_is_read_not_the_working_tree()
    {
        using var repo = new Repo();
        repo.Write($"{Fixture.Corpus}/abs.json", Fixture.Cases(("ABS-001", "uncertain", null, null)));
        var commit = repo.Commit();
        repo.Write($"{Fixture.Corpus}/abs.json", Fixture.Cases(("ABS-001", "observed", null, null)));

        Assert.Single(Read(repo, commit).Open);
        Assert.Empty(Corpus.Open(new DirectoryTree(repo.Root), new Report()));
    }
}
