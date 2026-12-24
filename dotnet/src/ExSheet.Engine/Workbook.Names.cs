using ExSheet.Engine.Formulas;

namespace ExSheet.Engine;

/// <summary>The Workbook's Defined Names (ADR-0832), held in Excel's order, by name without regard to case, and never changed in place.</summary>
public sealed partial class Workbook
{
    private IReadOnlyList<NameOf<Sheet>> _names = [];

    /// <summary>The names of <see cref="_names"/> without regard to case, made again when the names are others.</summary>
    private (IReadOnlyList<NameOf<Sheet>> Names, ILookup<string, NameOf<Sheet>> Index)? _nameIndex;

    /// <summary>
    /// The Workbook's Defined Names, by name without regard to case, the Workbook's own before a Sheet's
    /// (ADR-0832). Change them through <see cref="Do(string, SheetEdit)"/>.
    /// </summary>
    public IReadOnlyList<DefinedName> Names => [.. _names.Select(n => new DefinedName(n.Name, n.Scope?.Name, n.RefersTo.Formula!) { IsHidden = n.IsHidden })];

    /// <summary>
    /// The place the Defined Name <paramref name="name"/> stands for as a Formula on the Sheet named
    /// <paramref name="sheet"/> reads it — the Sheet's own name before the Workbook's — or <see langword="null"/>
    /// where no such name is defined, or it stands for anything but one Reference to cells of one Sheet.
    /// </summary>
    /// <param name="name">The name, which may be qualified (<c>Sheet1!Rate</c>).</param>
    /// <param name="sheet">The name of the Sheet it is read from.</param>
    /// <exception cref="ArgumentException">No Sheet of the Workbook has the name.</exception>
    public (Sheet Sheet, CellRange Range)? RangeOfName(string name, string sheet)
    {
        ArgumentNullException.ThrowIfNull(name);
        var from = Named(sheet);
        if (!name.Contains('!', StringComparison.Ordinal) && DefinedNames.WhyNotAName(name) is not null) return null;
        Node? node;
        try
        {
            node = Entry.FromFormula("=" + name).Parsed;
        }
        catch (FormulaSyntaxException)
        {
            return null;
        }
        if (node is not NameNode read || FindName(read.Name, read.SheetName, from)?.RefersTo.Parsed is not ReferenceNode { Reference: { IsThreeD: false, Spilled: false } reference }) return null;
        if (reference.SheetName is null || Find(reference.SheetName) is not { } target) return null;
        return (target, new CellRange(new CellAddress(reference.Row1, reference.Column1), new CellAddress(reference.Row2, reference.Column2)));
    }

    /// <summary>The names a Formula on <paramref name="sheet"/> reads unqualified, those hidden left out: each that Sheet's own or the Workbook's.</summary>
    internal IEnumerable<string> NamesOffered(Sheet sheet) =>
        _names.Where(n => !n.IsHidden && ReferenceEquals(FindName(n.Name, null, sheet), n)).Select(n => n.Name);

    /// <summary>The names held; the same list while none changes.</summary>
    internal IReadOnlyList<NameOf<Sheet>> HeldNames => _names;

    /// <summary>What a name reads on <paramref name="from"/>: that Sheet's own, else the Workbook's; qualified, the named Sheet's own, else the Workbook's.</summary>
    internal NameOf<Sheet>? FindName(string name, string? qualifier, Sheet? from)
    {
        if (_names.Count == 0) return null;
        if (_nameIndex is not { } held || !ReferenceEquals(held.Names, _names)) _nameIndex = held = (_names, IndexOf(_names));
        return FindAmong(held.Index, name, qualifier, from);
    }

    private NameOf<Sheet>? FindAmong(ILookup<string, NameOf<Sheet>> index, string name, string? qualifier, Sheet? from)
    {
        var scope = qualifier is null ? from : Find(qualifier);
        if (qualifier is not null && scope is null) return null;
        var same = index[name];
        return same.FirstOrDefault(n => n.Scope is not null && n.Scope == scope) ?? same.FirstOrDefault(n => n.Scope is null);
    }

    private static ILookup<string, NameOf<Sheet>> IndexOf(IReadOnlyList<NameOf<Sheet>> names) => names.ToLookup(n => n.Name, StringComparer.OrdinalIgnoreCase);

    /// <summary>Holds <paramref name="names"/> without reading any Formula again, for an operation that then does.</summary>
    internal void HoldNames(IReadOnlyList<NameOf<Sheet>> names)
    {
        if (ReferenceEquals(names, _names)) return;
        _names = names;
        // A rule's Formula may read one.
        ForgetLooks();
    }

    /// <summary>The names with their Formulas' References mapped, as every Formula's are; the same list when nothing changes.</summary>
    internal IReadOnlyList<NameOf<Sheet>> MapNames(Func<Reference, Reference?> map, Func<string, string?>? requalify = null)
    {
        var mapped = _names.Select(n => ReferenceRewriter.Rewrite(n.RefersTo, map, requalify) is var refersTo && ReferenceEquals(refersTo, n.RefersTo) ? n : n with { RefersTo = refersTo }).ToList();
        return mapped.Where((n, i) => !ReferenceEquals(n, _names[i])).Any() ? mapped : _names;
    }

    /// <summary>Holds <paramref name="names"/>, and computes every Formula that reads a name again: what it changed on <paramref name="initiator"/>.</summary>
    internal SheetChange SetNames(Sheet initiator, IReadOnlyList<NameOf<Sheet>> names)
    {
        if (ReferenceEquals(names, _names)) return SheetChange.None;
        HoldNames(names);
        var readers = new HashSet<SheetCell>(_sheets.SelectMany(sheet => sheet.RebindNames()));
        return readers.Count == 0 ? SheetChange.None : initiator.RecalculateCells(readers);
    }

    /// <summary>The names with <paramref name="name"/> standing for <paramref name="refersTo"/> in <paramref name="scope"/>, replacing one of the same name there; or without it (<see langword="null"/>).</summary>
    internal IReadOnlyList<NameOf<Sheet>> NamesWith(string name, Sheet? scope, Entry? refersTo)
    {
        var others = _names.Where(n => n.Scope != scope || !string.Equals(n.Name, name, StringComparison.OrdinalIgnoreCase));
        return refersTo is null ? [.. others] : InOrder(others.Append(new NameOf<Sheet>(name, scope, refersTo)));
    }

    private List<NameOf<Sheet>> InOrder(IEnumerable<NameOf<Sheet>> names) =>
        [.. names.OrderBy(n => n.Name, StringComparer.OrdinalIgnoreCase).ThenBy(n => n.Scope is null ? -1 : _sheets.IndexOf(n.Scope))];

    /// <summary>
    /// Why <paramref name="name"/> cannot stand for <paramref name="refersTo"/> in <paramref name="scope"/>, or
    /// <see langword="null"/> when it can: it is no name a workbook can define, a Linked Table has it, a Reference in
    /// it is relative, or it reads itself, however far round.
    /// </summary>
    internal string? WhyNotAName(string name, Sheet? scope, Entry refersTo) =>
        DefinedNames.WhyNotAName(name)
        ?? (Tables.ContainsKey(name) ? $"'{name}' is a Linked Table's name." : null)
        ?? DefinedNames.WhyNotStoodFor(name, refersTo)
        ?? (ReadsItself(NamesWith(name, scope, refersTo), name, scope) ? $"'{name}' would stand for itself." : null);

    /// <summary>Why the name cannot be deleted: the Workbook's of the same name, read in its place, would stand for itself.</summary>
    internal string? WhyNotWithout(string name, Sheet? scope) =>
        scope is not null && ReadsItself(NamesWith(name, scope, null), name, null)
            ? $"Without the Sheet's own '{name}', the Workbook's would stand for itself." : null;

    /// <summary>Whether <paramref name="name"/> in <paramref name="scope"/> reads itself, however far round, were the names to stand as <paramref name="names"/>.</summary>
    private bool ReadsItself(IReadOnlyList<NameOf<Sheet>> names, string name, Sheet? scope)
    {
        if (names.FirstOrDefault(n => n.Scope == scope && string.Equals(n.Name, name, StringComparison.OrdinalIgnoreCase)) is not { } own) return false;
        var index = IndexOf(names);
        return DefinedNames.ReadsItself(own, (read, qualifier, from) => FindAmong(index, read, qualifier, from));
    }

    /// <summary><paramref name="refersTo"/> as a name defined from <paramref name="sheet"/> stands for it: every Reference that names no Sheet names that one, as Excel writes it.</summary>
    internal static Entry Qualified(Entry refersTo, Sheet sheet) =>
        ReferenceRewriter.Rewrite(sheet.InOwnName(refersTo), r => r.SheetName is null ? r with { SheetName = sheet.Name } : r, q => q);

    /// <summary>Holds the names a document records; <see cref="SheetDocument"/> has judged them together.</summary>
    internal void OpenNames(IReadOnlyList<DefinedName> names) =>
        _names = InOrder(names.Select(n => new NameOf<Sheet>(n.Name, n.Sheet is null ? null : Named(n.Sheet), Entry.FromFormula(n.RefersTo)) { IsHidden = n.IsHidden }));

    /// <summary>
    /// The names once <paramref name="source"/> is copied as <paramref name="copy"/>, as Excel's copy has them: the copy has
    /// its own of each name the source has, and of each of the Workbook's that names the source's cells.
    /// </summary>
    private IReadOnlyList<NameOf<Sheet>> NamesCopied(Sheet source, Sheet copy)
    {
        var copied = new List<NameOf<Sheet>>();
        foreach (var held in _names)
        {
            if (held.Scope is not null && held.Scope != source) continue;
            var refersTo = ReferenceRewriter.Rewrite(held.RefersTo,
                r => !r.IsThreeD && Sheet.Names(r.SheetName, source.Name) ? r with { SheetName = copy.Name } : r, q => Sheet.Names(q, source.Name) ? copy.Name : q);
            if (held.Scope is null && (ReferenceEquals(refersTo, held.RefersTo)
                || _names.Any(n => n.Scope == source && string.Equals(n.Name, held.Name, StringComparison.OrdinalIgnoreCase)))) continue;
            copied.Add(held with { Scope = copy, RefersTo = refersTo });
        }
        return copied.Count == 0 ? _names : InOrder(_names.Concat(copied));
    }
}
