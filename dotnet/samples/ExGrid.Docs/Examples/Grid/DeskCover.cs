namespace ExGrid.Docs.Examples.Grid;

/// <summary>Which days of the week a trader covers the desk, Monday first, and how many trades they booked.</summary>
public sealed record DeskCover(string Name, bool[] Days, int Trades)
{
    /// <summary>The five days, in the order <see cref="Days"/> holds them.</summary>
    public static readonly string[] Week = ["Mon", "Tue", "Wed", "Thu", "Fri"];

    /// <summary>Seven invented traders.</summary>
    public static DeskCover[] Sample() =>
    [
        new("Ishikawa", [true, true, false, true, false], 184),
        new("Novak", [false, true, true, true, true], 97),
        new("Osei", [true, false, true, false, true], 1_240),
        new("Laurent", [true, true, true, false, false], 58),
        new("Sato", [false, false, true, true, true], 312),
        new("Haddad", [true, true, false, false, true], 76),
        new("Lindqvist", [false, true, false, true, true], 421),
    ];
}
