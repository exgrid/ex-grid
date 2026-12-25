namespace ExChart.Engine;

/// <summary>The ribbons of a chord diagram (ADR-0953): from a stretch of the ring to an arrow on another, straight in and out of the ring.</summary>
internal static class Ribbons
{
    // How far in a side is drawn whose ends stand this share of the ring apart or more, as a share of the radius: a curve through the middle.
    private const double WholeBend = 2.0 / 3;
    private const double BendShare = 0.2;

    // The arrow's length at most, as a share of the way between the middles of the two stretches, which keeps that of a short ribbon short.
    private const double HeadOfWay = 0.35;

    // A turn within the first.
    private static double Within(double turn) => turn - Math.Floor(turn);

    /// <summary>A ribbon between two stretches of a ring. A side whose ends stand far apart goes by the ring's middle, and one whose ends are near less far in.</summary>
    public static FlowRibbon Between(double radius, double head, RingStretch leaves, RingStretch arrives)
    {
        var apart = Within((arrives.From + arrives.To - leaves.From - leaves.To) / 2);
        // Both sides are taken the same way round, the shorter one between the middles.
        var onward = apart <= 0.5;
        var arrow = Math.Min(head, HeadOfWay * 2 * radius * Math.Sin(Math.PI * apart));
        // As far in as the arrow's foot at least, where the side begins: one that went less far would come back out before it went across.
        double Bend(double from, double to) => Math.Min(radius - arrow, radius * (1 - WholeBend * Math.Min(1, Within(onward ? to - from : from - to) / BendShare)));
        return new(leaves, arrives, radius, arrow, Bend(leaves.To, arrives.From), Bend(leaves.From, arrives.To));
    }

    /// <summary>The middle of a ribbon, half way along it.</summary>
    public static (double X, double Y) MiddleOf(PartCentre centre, FlowRibbon ribbon)
    {
        var (leaves, arrives, radius, head, bendOut, bendBack) = ribbon;
        (double X, double Y) At(double away, double turn) => (centre.X + away * Math.Sin(2 * Math.PI * turn), centre.Y - away * Math.Cos(2 * Math.PI * turn));
        // Half way along a curve from one place by two others to the last.
        static (double X, double Y) HalfWay((double X, double Y) a, (double X, double Y) b, (double X, double Y) c, (double X, double Y) d) => ((a.X + 3 * b.X + 3 * c.X + d.X) / 8, (a.Y + 3 * b.Y + 3 * c.Y + d.Y) / 8);
        var going = HalfWay(At(radius, leaves.To), At(bendOut, leaves.To), At(bendOut, arrives.From), At(radius - head, arrives.From));
        var back = HalfWay(At(radius - head, arrives.To), At(bendBack, arrives.To), At(bendBack, leaves.From), At(radius, leaves.From));
        return ((going.X + back.X) / 2, (going.Y + back.Y) / 2);
    }
}
