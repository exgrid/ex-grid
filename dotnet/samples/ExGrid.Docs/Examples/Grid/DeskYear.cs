namespace ExGrid.Docs.Examples.Grid;

/// <summary>One desk's year: what it made or lost in each month, in thousands, null where there is no figure.</summary>
public sealed record DeskYear(string Desk, double?[] Months)
{
    public static readonly string[] MonthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

    /// <summary>The figures the desk has, the missing ones left out.</summary>
    public IEnumerable<double> Figures => Months.OfType<double>();

    /// <summary>Invented. Emerging markets has no figure for April.</summary>
    public static DeskYear[] Sample() =>
    [
        new("Rates", [680, 1010, 1420, 1940, 800, 550, 350, 520, 660, 250, 730, 220]),
        new("Credit", [650, 330, 510, 630, 530, 360, 230, 80, 740, 770, 1130, 890]),
        new("FX", [390, 90, 90, -430, 340, 690, 1050, 1200, 280, -720, 130, 300]),
        new("Equities", [50, -200, 860, 2010, 1600, 650, 1270, 1720, 360, 1070, 220, 510]),
        new("Commodities", [390, 280, -590, 10, -670, 140, -870, -580, -440, -500, -40, 190]),
        new("Emerging markets", [720, 520, 670, null, 390, 520, 760, 890, 120, -380, -410, -380]),
        new("Funding", [410, 210, 270, 370, 320, 210, 200, 300, 360, 320, 340, 430]),
        new("Volatility", [-190, 760, -110, 760, -300, 430, 170, -610, -240, 110, 280, 150]),
    ];
}
