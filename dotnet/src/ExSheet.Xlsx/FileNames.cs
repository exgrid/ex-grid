using System.Globalization;
using ExGrid.Data.Xlsx;
using ExSheet.Engine;

namespace ExSheet.Xlsx;

/// <summary>One of a file's defined names, judged.</summary>
/// <param name="File">The name as the file holds it.</param>
/// <param name="Sheet">The Sheet it is local to; null for one of the workbook.</param>
/// <param name="Entry">What it stands for, as the engine reads it; null where it does not.</param>
internal sealed record FileName(XlsxDefinedName File, string? Sheet, Entry? Entry)
{
    /// <summary>Why it is not carried, as a clause that follows its name; null while it is.</summary>
    public string? WhyNot { get; set; }
}

/// <summary>
/// A workbook's defined names (ADR-0330 §4, ADR-0832): each carried as a Defined Name of the Workbook or of its Sheet, or
/// left out with the reason, which a Formula that reads it is refused with.
/// </summary>
internal sealed class FileNames
{
    private readonly Dictionary<string, List<FileName>> byName = new(StringComparer.OrdinalIgnoreCase);
    private readonly List<FileName> all = [];
    private readonly FileTables tables;

    /// <summary>Judges the names.</summary>
    /// <param name="names">The file's defined names.</param>
    /// <param name="sheets">Its sheets, which a name's local sheet counts.</param>
    /// <param name="opened">Whether a sheet is one the Workbook holds.</param>
    /// <param name="tables">Its Excel Tables, which a name can read.</param>
    public FileNames(IReadOnlyList<XlsxDefinedName> names, IReadOnlyList<XlsxSheetInfo> sheets, Func<XlsxSheetInfo, bool> opened, FileTables tables)
    {
        this.tables = tables;
        foreach (var file in names)
        {
            var own = file.LocalSheet is { } local && local >= 0 && local < sheets.Count ? sheets[local] : null;
            var judged = file.LocalSheet is not null && (own is null || !opened(own))
                ? new FileName(file, own?.Name, null) { WhyNot = "it is of a sheet that is not opened" }
                : Read(file, own?.Name);
            if (judged.WhyNot is null && Named(file.Name).Any(n => n.WhyNot is null && SameScope(n.Sheet, judged.Sheet)))
                judged.WhyNot = "the file defines it twice";
            if (byName.TryGetValue(file.Name, out var same)) same.Add(judged);
            else byName.Add(file.Name, [judged]);
            all.Add(judged);
        }
        JudgeTogether();
    }

    /// <summary>The names carried, as the Workbook Document records them.</summary>
    public IReadOnlyList<DefinedName> Carried =>
        [.. all.Where(n => n.WhyNot is null).Select(n => new DefinedName(n.File.Name, n.Sheet, n.Entry!.Formula!) { IsHidden = n.File.Hidden })];

    /// <summary>Why the file's name at <paramref name="index"/> is not carried, as a clause; null where it is.</summary>
    public string? WhyNotCarried(int index) => all[index].WhyNot;

    /// <summary>Whether the file defines a name so, whatever it is of.</summary>
    public bool Defines(string name) => byName.ContainsKey(name);

    /// <summary>
    /// What a Formula that reads the names its Entry leaves unbound, or calls one, meets: the first it cannot read, or null and the
    /// functions it and those names call that the engine does not declare and no name is, which answer <c>#NAME?</c> in its cell.
    /// </summary>
    /// <param name="formula">The Formula.</param>
    /// <param name="sheet">The Sheet it stands on.</param>
    /// <param name="functions">The functions it and the names it reads call that neither the engine nor a name of the file declares.</param>
    public FileName? Refused(Entry formula, string sheet, out IReadOnlyList<string> functions)
    {
        var found = new List<string>();
        functions = found;
        Note(formula);
        var seen = new HashSet<FileName>(ReferenceEqualityComparer.Instance);
        var queue = new Stack<FileName>(Reads(formula, sheet));
        while (queue.TryPop(out var next))
        {
            if (!seen.Add(next)) continue;
            if (next.WhyNot is not null || next.Entry is null) return next;
            Note(next.Entry);
            foreach (var read in Reads(next.Entry, next.Sheet)) queue.Push(read);
        }
        return null;

        void Note(Entry entry) => found.AddRange(entry.UndeclaredFunctions.Where(f => !Defines(f) && !found.Contains(f, StringComparer.OrdinalIgnoreCase)));
    }

    private static bool SameScope(string? a, string? b) => string.Equals(a, b, StringComparison.OrdinalIgnoreCase);

    /// <summary>What a name read from <paramref name="sheet"/> stands for, as the engine reads it: that Sheet's own before the workbook's, or that of the Sheet written before it.</summary>
    public Entry? StandsFor(string name, string? sheetName, string sheet)
    {
        var same = Named(name);
        return (same.FirstOrDefault(n => n.Sheet is not null && SameScope(n.Sheet, sheetName ?? sheet)) ?? same.FirstOrDefault(n => n.Sheet is null))?.Entry;
    }

    private IReadOnlyList<FileName> Named(string name) => byName.TryGetValue(name, out var same) ? same : [];

    /// <summary>The definitions a Formula on <paramref name="sheet"/> may read: its Sheet's own before the workbook's, and any Sheet's where it names one.</summary>
    private IEnumerable<FileName> Reads(Entry formula, string? sheet)
    {
        foreach (var name in formula.UnboundNames.Concat(formula.UndeclaredFunctions))
        {
            var same = Named(name);
            var own = same.Where(n => n.Sheet is not null && SameScope(n.Sheet, sheet)).ToList();
            var read = formula.Formula!.Contains("!" + name, StringComparison.OrdinalIgnoreCase) ? same
                : own.Count > 0 ? own
                : same.Where(n => n.Sheet is null);
            foreach (var each in read) yield return each;
        }
    }

    /// <summary>Leaves out the names that read one left out, or themselves, or an Excel Table left out.</summary>
    private void JudgeTogether()
    {
        foreach (var name in all)
        {
            if (name is { WhyNot: null, Entry: { } entry } && tables.RefusedIn(entry, new FormulaPlace(name.Sheet, null, entry.Formula)) is { } table)
                name.WhyNot = $"it reads the Excel Table '{table.Name}', which is not carried";
        }
        var settled = new HashSet<FileName>(ReferenceEqualityComparer.Instance);
        var open = all.Where(n => n.WhyNot is null).ToList();
        while (open.FindIndex(n => Reads(n.Entry!, n.Sheet).All(settled.Contains)) is >= 0 and var at)
        {
            settled.Add(open[at]);
            open.RemoveAt(at);
        }
        foreach (var name in open) name.WhyNot = "it reads a name that is not carried, or itself";
    }

    /// <summary>What a name's text reads as: several ranges with commas between them, which a Formula takes in parentheses, are given them (ADR-0834).</summary>
    private static Entry? Parsed(string text)
    {
        try
        {
            return Entry.Parse(text, CultureInfo.InvariantCulture);
        }
        catch (FormulaSyntaxException) when (text.Contains(',', StringComparison.Ordinal))
        {
            return Entry.Parse($"=({text[1..]})", CultureInfo.InvariantCulture);
        }
    }

    /// <summary>What a name of the file stands for, and why it is not carried, judged by itself.</summary>
    private static FileName Read(XlsxDefinedName file, string? sheet)
    {
        FileName Not(string why) => new(file, sheet, null) { WhyNot = why };
        if (DefinedName.WhyNotAName(file.Name) is not null) return Not("it is not one ExSheet defines");
        var text = StoredFormula.Read(file.Text, out var problem);
        switch (problem)
        {
            case StoredFormulaProblem.OtherWorkbook:
                return Not("it stands for a place in another workbook, which ExSheet cannot reach");
            case StoredFormulaProblem.SpillRange:
                return Not("it reads a Spill Range in a form the engine does not read");
        }
        Entry? entry;
        try
        {
            entry = Parsed(text);
        }
        catch (FormulaSyntaxException e)
        {
            return Not($"the engine cannot read what it stands for: {(e.Message.EndsWith('.') ? e.Message[..^1] : e.Message)}");
        }
        return entry is null || DefinedName.WhyNotStoodFor(file.Name, entry) is not null
            ? Not("it stands for a relative Reference, which names other cells in each cell that reads it")
            : new FileName(file, sheet, entry.WithTable(null));
    }
}
