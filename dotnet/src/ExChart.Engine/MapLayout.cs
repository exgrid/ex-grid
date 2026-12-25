namespace ExChart.Engine;

/// <summary>
/// Where a map stands on the chart (ADR-0961): what it shows and on which projection, the regions and the ground around them, a disc or a dot at each name, and the names
/// that have room.
/// </summary>
internal static class MapLayout
{
    // How long a stretch of an edge is drawn straight, in degrees.
    private const double Straight = 2;

    // How far a corner lies from the last one drawn, in pixels, to be drawn itself.
    private const double LeastStep = 0.5;

    // A region of fewer square pixels than this has a dot.
    private const double LeastSeen = 16;

    // How far a dot is from its middle to its rim, in lines of text.
    private const double DotRadius = 0.2;

    /// <summary>What a map is laid out from: its series, those of them that are shown, and the box all of it has.</summary>
    public sealed record Room(ChartAxis Axis, MapDrawing Drawing, IReadOnlyList<ChartSeries> All, IReadOnlyList<ChartSeries> Visible, Box Box, ChartMetrics Metrics);

    // A name before it is known whether it is written.
    private sealed record Unnamed(int Position, EquatableList<MapPoint> Points, DrawnShape? Region, int? Band, bool Missing, PlacedMapDisc? Disc, NodePlace Middle)
    {
        public double Area => Region?.Area ?? 0;
    }

    /// <summary>Places the map, and says what it leaves out.</summary>
    public static (PlacedMap Map, List<string> Notes) Place(Room room)
    {
        var (axis, drawing, all, visible, box, metrics) = room;
        var lh = metrics.LineHeight;
        var names = Maps.NamesOf(axis, drawing);
        var amounts = all.Where(s => s.Kind == SeriesKind.Amount).ToList();
        var inset = Math.Min(Math.Min(box.Width / 4, box.Height / 4),
            amounts.Count > 0 ? PointScales.MaxRadius(lh) + 1 : names.Exists(n => n.Outline is not null) || names.TrueForAll(n => n.Place is null) ? 2 : 2 * lh);
        var onMap = Fitted(drawing, names, box, inset);
        var (level, amount) = (visible.FirstOrDefault(s => s.Kind == SeriesKind.Level), visible.FirstOrDefault(s => s.Kind == SeriesKind.Amount));
        var colour = level is null ? null : Maps.ColourOf(drawing, level);
        var run = colour is null ? default : PointScales.Run(colour);
        var levels = level is null ? null : Maps.ReadingsOf(axis, level);
        var sizes = amount is null ? null : Maps.ReadingsOf(axis, amount);
        var largest = amounts.SelectMany(s => s.Points).Select(p => p.Y?.ToDouble() ?? 0).Append(0).Max();

        var shown = visible.Count == 0 ? [] : names;
        var named = shown.Select(n => n.Outline).OfType<MapOutline>().ToHashSet(ReferenceEqualityComparer.Instance);
        var ground = drawing.Outlines.Where(o => !named.Contains(o)).Select(o => ShapeOf(o.Rings, onMap, box)?.Shape).OfType<MapShape>().ToEquatableList();
        var outside = new List<int>();
        var placed = new List<Unnamed>();
        foreach (var (position, outline, place) in shown)
        {
            if (outline is null && place is null)
                continue;
            var region = outline is null ? null : ShapeOf(outline.Rings, onMap, box);
            var inside = outline is null ? null : region is null ? LostIn(outline.Rings, onMap, box) : MiddleOf(region, box);
            var spot = place is null ? inside : OnChart(place.Longitude, place.Latitude, onMap, box);
            if (spot is null)
                outside.Add(position);
            if ((spot ?? inside) is not { } middle)
                continue;
            var value = levels?[position].Value;
            int? band = colour is null || value is not { } read ? null : PointScales.Band(colour, run, read.ToDouble());
            var seen = region is not null && region.Area >= LeastSeen;
            var disc = spot is { } at ? DiscAt(at, level, amount, band, seen, sizes?[position].Value?.ToDouble(), largest, lh) : null;
            var points = new[] { (Series: level, Readings: levels), (Series: amount, Readings: sizes) }
                .Where(s => s.Readings?[position].Point is not null).Select(s => new MapPoint(s.Series!.Id, s.Readings![position].Point!.Value)).ToEquatableList();
            placed.Add(new(position, points, region, band, level is not null && value is null, disc, middle));
        }
        var texts = Written(axis, placed, box, lh, metrics.EffectiveTextWidth);
        var notes = Maps.Notes(axis, names, outside).Concat(Maps.MissingNotes(axis, visible, placed.Select(n => n.Position).ToHashSet())).ToList();
        var unwritten = placed.Where((n, i) => texts[i] is null && (n.Disc is not null || n.Region is not null)).Count();
        if (unwritten > 0)
            notes.Add($"{(unwritten == 1 ? "1 name has" : $"{unwritten} names have")} no room on the map: point at {(unwritten == 1 ? "it" : "one")} to read it.");
        return (new PlacedMap(box, ground, placed.Select((n, i) => new PlacedMapName(n.Position, n.Points, n.Region?.Shape, n.Area, n.Band, n.Missing, n.Disc, n.Middle, texts[i])).ToEquatableList(),
            drawing.Centre is not null), notes);
    }

    // The disc of an Amount, in the Level's colour where no region shows it; or where there is none a dot of that colour.
    private static PlacedMapDisc? DiscAt(NodePlace spot, ChartSeries? level, ChartSeries? amount, int? band, bool seen, double? size, double largest, double lh)
    {
        var coloured = level is not null && !seen;
        PlacedMapDisc Disc(ChartSeries s, double radius) => new(s.Id, spot.X, spot.Y, radius, coloured ? band : null, coloured && band is null);
        return amount is not null && size is { } own ? Disc(amount, Math.Max(0.75, PointScales.MaxRadius(lh) * PointScales.Share(largest, own))) : coloured ? Disc(level!, DotRadius * lh) : null;
    }

    // ---- What it shows ----

    // A map on the chart: its projection, moved and scaled to its place, and where a position stands, in CSS pixels.
    private sealed record OnMap(Projection Projection, Func<double, double, NodePlace> At);

    // The projection that shows what is asked for, scaled alike both ways into the box. The globe is shown with every outline there is.
    private static OnMap Fitted(MapDrawing drawing, List<Maps.Name> names, Box box, double inset)
    {
        var named = names.Where(n => n.Outline is not null).SelectMany(n => MainRings(n.Outline!.Rings)).ToList();
        var places = names.Select(n => n.Place).OfType<MapPlace>().Select(p => (IReadOnlyList<double>)[p.Longitude, p.Latitude]).ToList();
        var asked = drawing.Extent is { } extent ? [Rim(extent)] : named.Count + places.Count > 0 ? [.. named, .. places] : drawing.Outlines.SelectMany(o => MainRings(o.Rings)).ToList();
        var projection = ProjectionOf(asked, drawing.Extent);
        var rings = drawing.Extent is null && projection.Middle is null ? drawing.Outlines.SelectMany(o => o.Rings).Concat(places).ToList() : asked;
        var (left, top, right, bottom) = (double.PositiveInfinity, double.PositiveInfinity, double.NegativeInfinity, double.NegativeInfinity);
        foreach (var ring in rings)
            EachStep(ring, (longitude, latitude, _) =>
            {
                var (x, y) = projection.At(longitude, latitude);
                (left, top, right, bottom) = (Math.Min(left, x), Math.Min(top, y), Math.Max(right, x), Math.Max(bottom, y));
            });
        var (wide, high) = (right - left, bottom - top);
        // One place alone has a tenth of the globe's radius around it.
        var scale = wide > 0 || high > 0
            ? Math.Min(wide > 0 ? (box.Width - 2 * inset) / wide : double.PositiveInfinity, high > 0 ? (box.Height - 2 * inset) / high : double.PositiveInfinity)
            : Math.Min(box.Width, box.Height) / 0.1;
        var (originX, originY) = rings.Count == 0 ? (0, 0) : (box.X + box.Width / 2 - scale * (left + right) / 2, box.Y + box.Height / 2 - scale * (top + bottom) / 2);
        return new(projection, (longitude, latitude) =>
        {
            var (x, y) = projection.At(longitude, latitude);
            return new(originX + scale * x, originY + scale * y);
        });
    }

    private static IReadOnlyList<double> Rim(MapExtent extent)
    {
        var (west, south, _, north) = extent;
        var end = EndOf(extent);
        return [west, south, end, south, end, north, west, north];
    }

    private static double EndOf(MapExtent extent) => extent.West > extent.East ? extent.East + 360 : extent.East;

    // About the middle of what is shown where all of it is within sixty degrees of there, and the whole globe otherwise.
    private static Projection ProjectionOf(IReadOnlyList<IReadOnlyList<double>> rings, MapExtent? extent)
    {
        if (rings.Count == 0)
            return Projections.EqualEarth;
        var boxes = rings.Select(BoxOf).ToList();
        var (west, east) = extent is null ? SpanOf(boxes) : (extent.West, EndOf(extent));
        var middle = ((west + east) / 2, (boxes.Min(b => b.South) + boxes.Max(b => b.North)) / 2);
        // Over the 180th meridian the globe, which is cut there, is not drawn whole.
        return extent is { } own && own.West > own.East || rings.All(ring => Positions(ring).All(p => Projections.Nearness(middle, p.Longitude, p.Latitude) >= 0.5))
            ? Projections.Azimuthal(middle) : Projections.EqualEarth;
    }

    private static IEnumerable<(double Longitude, double Latitude)> Positions(IReadOnlyList<double> ring)
    {
        for (var i = 0; i < ring.Count; i += 2)
            yield return (ring[i], ring[i + 1]);
    }

    private static MapExtent BoxOf(IReadOnlyList<double> ring)
    {
        var (west, south, east, north) = (double.PositiveInfinity, double.PositiveInfinity, double.NegativeInfinity, double.NegativeInfinity);
        for (var i = 0; i < ring.Count; i += 2)
            (west, south, east, north) = (Math.Min(west, ring[i]), Math.Min(south, ring[i + 1]), Math.Max(east, ring[i]), Math.Max(north, ring[i + 1]));
        return new(west, south, east, north);
    }

    // The shortest way around the globe that holds them all: all but the widest gap between them.
    private static (double West, double East) SpanOf(List<MapExtent> boxes)
    {
        var own = boxes.OrderBy(b => b.West).ToList();
        var reach = own[0].East;
        var (gap, from) = (0.0, own[0].West);
        foreach (var (west, _, east, _) in own)
        {
            if (west - reach > gap)
                (gap, from) = (west - reach, west);
            reach = Math.Max(reach, east);
        }
        return own[0].West + 360 - reach >= gap ? (own[0].West, reach) : (from, from + 360 - gap);
    }

    // The rings of a region that a map of it shows: the largest, and those a quarter as large or a quarter of its width away.
    private static IEnumerable<IReadOnlyList<double>> MainRings(IReadOnlyList<IReadOnlyList<double>> rings)
    {
        var all = rings.Select(ring => (Ring: ring, Share: Math.Abs(MapOutlines.TurnOf(ring)), Box: BoxOf(ring))).ToList();
        var largest = all.MaxBy(r => r.Share);
        var (west, south, east, north) = largest.Box;
        var narrow = Math.Cos((south + north) / 2 * Math.PI / 180);
        var (wide, high) = ((east - west) * narrow, north - south);
        var reach = Math.Sqrt(wide * wide + high * high) / 4;
        return all.Where(r =>
        {
            var across = new[] { -360.0, 0, 360 }.Min(turn => Math.Max(0, Math.Max(r.Box.West + turn - east, west - r.Box.East - turn))) * narrow;
            var down = Math.Max(0, Math.Max(r.Box.South - north, south - r.Box.North));
            return r.Share >= largest.Share / 4 || Math.Sqrt(across * across + down * down) <= reach;
        }).Select(r => r.Ring);
    }

    // ---- Outlines on the chart ----

    // The positions along a ring, those of its long edges among them: an edge is straight in degrees, and a curve on the map. The last argument says whether what follows a position
    // runs along the end of the globe.
    private static void EachStep(IReadOnlyList<double> ring, Action<double, double, bool> visit)
    {
        for (var i = 0; i < ring.Count; i += 2)
        {
            var next = i + 2 < ring.Count ? i + 2 : 0;
            var (fromX, fromY, toX, toY) = (ring[i], ring[i + 1], ring[next], ring[next + 1]);
            var cut = Math.Abs(fromX) >= 180 && fromX == toX || Math.Abs(fromY) >= 90 && fromY == toY;
            var steps = Math.Max(1, (int)Math.Ceiling(Math.Max(Math.Abs(toX - fromX), Math.Abs(toY - fromY)) / Straight));
            for (var step = 0; step < steps; step++)
                visit(fromX + (toX - fromX) * step / steps, fromY + (toY - fromY) * step / steps, cut);
        }
    }

    // An outline as it lies on the map, and the square pixels in the largest of its rings.
    private sealed record DrawnShape(MapShape Shape, double Area);

    // An outline as it lies on the map, or null where none of it does.
    private static DrawnShape? ShapeOf(IReadOnlyList<IReadOnlyList<double>> rings, OnMap onMap, Box box)
    {
        var drawn = new List<(EquatableList<double> Ring, double Area)>();
        var borders = new List<EquatableList<double>>();
        var isCut = false;
        foreach (var ring in rings)
        {
            var far = onMap.Projection.Middle is { } middle ? Behind(middle, ring) : 0;
            if (far == 1)
                continue;
            var (line, parts, cut) = LineOf(ring, onMap.At);
            if (line.Count < 6)
                continue;
            var area = AreaOf(line);
            // A ring around the point opposite the middle has the rest of the globe within it, as the plane shows it.
            var turned = far > 0 && Math.Sign(area) == Math.Sign(MapOutlines.TurnOf(ring));
            if (!turned && !Meets(line, box))
                continue;
            drawn.Add((line.ToEquatableList(), Math.Abs(area)));
            if (turned)
                drawn.Add((new([box.X, box.Y, box.X + box.Width, box.Y, box.X + box.Width, box.Y + box.Height, box.X, box.Y + box.Height]), box.Width * box.Height));
            isCut |= cut || turned;
            borders.AddRange(cut ? parts : [new([.. line, line[0], line[1]])]);
        }
        // The largest first, where a region's middle is.
        return drawn.OrderByDescending(d => d.Area).ToList() is [var first, ..] inOrder
            ? new(new(inOrder.Select(d => d.Ring).ToEquatableList(), isCut ? borders.ToEquatableList() : null), first.Area) : null;
    }

    // The share of a ring's positions on the far half of the globe.
    private static double Behind((double Longitude, double Latitude) middle, IReadOnlyList<double> ring) =>
        2.0 * Positions(ring).Count(p => Projections.Nearness(middle, p.Longitude, p.Latitude) < 0) / ring.Count;

    // A ring in pixels without the corners that lie on the one before, and what of it is a border.
    private static (List<double> Line, List<EquatableList<double>> Parts, bool Cut) LineOf(IReadOnlyList<double> ring, Func<double, double, NodePlace> at)
    {
        var line = new List<double>();
        var parts = new List<List<double>> { new() };
        var (isCut, endsCut, lastX, lastY) = (false, false, double.PositiveInfinity, double.PositiveInfinity);
        EachStep(ring, (longitude, latitude, cut) =>
        {
            var (x, y) = at(longitude, latitude);
            if (Math.Abs(x - lastX) >= LeastStep || Math.Abs(y - lastY) >= LeastStep)
            {
                line.AddRange([x, y]);
                parts[^1].AddRange([x, y]);
                (lastX, lastY) = (x, y);
            }
            endsCut = cut;
            isCut |= cut;
            if (cut && parts[^1].Count > 0)
                parts.Add([]);
        });
        if (!endsCut && line.Count > 0)
            parts[^1].AddRange([line[0], line[1]]);
        return (line, parts.Where(p => p.Count > 2).Select(p => p.ToEquatableList()).ToList(), isCut);
    }

    // The square pixels in a ring, below zero where it runs the other way.
    private static double AreaOf(List<double> line)
    {
        double twice = 0;
        var (x, y) = (line[^2], line[^1]);
        for (var i = 0; i < line.Count; i += 2)
        {
            twice += x * line[i + 1] - line[i] * y;
            (x, y) = (line[i], line[i + 1]);
        }
        return twice / 2;
    }

    private static Box BoundsOf(IReadOnlyList<double> line)
    {
        var (west, south, east, north) = BoxOf(line);
        return new(west, south, east - west, north - south);
    }

    private static bool Meets(IReadOnlyList<double> line, Box box)
    {
        var own = BoundsOf(line);
        return own.X < box.X + box.Width && own.X + own.Width > box.X && own.Y < box.Y + box.Height && own.Y + own.Height > box.Y;
    }

    // Whether a place is in a shape's rings.
    private static bool IsInShape(IReadOnlyList<EquatableList<double>> rings, double x, double y)
    {
        var isInside = false;
        foreach (var ring in rings)
        {
            var (ax, ay) = (ring[^2], ring[^1]);
            for (var i = 0; i < ring.Count; i += 2)
            {
                var (bx, by) = (ring[i], ring[i + 1]);
                if (ay > y != by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax)
                    isInside = !isInside;
                (ax, ay) = (bx, by);
            }
        }
        return isInside;
    }

    // ---- The middle of a region ----

    // How far a place in the region is from its borders and from the edges of the map, below zero outside.
    private static double DepthAt(IReadOnlyList<EquatableList<double>> rings, Box box, double x, double y)
    {
        var nearest = double.PositiveInfinity;
        var isInside = false;
        foreach (var ring in rings)
        {
            var (ax, ay) = (ring[^2], ring[^1]);
            for (var i = 0; i < ring.Count; i += 2)
            {
                var (bx, by) = (ring[i], ring[i + 1]);
                var (dx, dy) = (bx - ax, by - ay);
                var along = dx * dx + dy * dy;
                var t = along == 0 ? 0 : Math.Max(0, Math.Min(1, ((x - ax) * dx + (y - ay) * dy) / along));
                var (ox, oy) = (x - ax - t * dx, y - ay - t * dy);
                nearest = Math.Min(nearest, ox * ox + oy * oy);
                if (ay > y != by > y && x < dx * (y - ay) / dy + ax)
                    isInside = !isInside;
                (ax, ay) = (bx, by);
            }
        }
        var away = Math.Sqrt(nearest);
        return new[] { isInside ? away : -away, x - box.X, box.X + box.Width - x, y - box.Y, box.Y + box.Height - y }.Min();
    }

    // The middle of the largest of a region's rings that the map shows some of. What lies in that one is a hole, and an island beside it is no part of its middle.
    private static NodePlace? MiddleOf(DrawnShape drawn, Box box) =>
        drawn.Shape.Rings.Select(ring =>
        {
            var bounds = BoundsOf(ring);
            return DeepestIn(drawn.Shape.Rings.Where(r => ReferenceEquals(r, ring) || Meets(r, bounds)).ToList(), bounds, box);
        }).FirstOrDefault(own => own is not null);

    // The place about farthest from every border, within the `bounds` of one of a region's rings and as far as the map shows it; null where it shows none of it. Squares that may hold a
    // better one are quartered until none can hold one better by a tenth of how wide it is.
    private static NodePlace? DeepestIn(IReadOnlyList<EquatableList<double>> rings, Box bounds, Box box)
    {
        var (left, top) = (Math.Max(bounds.X, box.X), Math.Max(bounds.Y, box.Y));
        var (width, height) = (Math.Min(bounds.X + bounds.Width, box.X + box.Width) - left, Math.Min(bounds.Y + bounds.Height, box.Y + box.Height) - top);
        if (width <= 0 || height <= 0)
            return null;
        var size = Math.Max(Math.Min(width, height), Math.Max(width, height) / 16);
        var (across, down) = ((int)Math.Ceiling(width / size - 1e-9), (int)Math.Ceiling(height / size - 1e-9));
        var half = size / 2;
        var squares = Enumerable.Range(0, across * down).Select(i => new NodePlace(left + i % across * size + half, top + i / across * size + half)).ToList();
        var best = new NodePlace(left + width / 2, top + height / 2);
        var depth = DepthAt(rings, box, best.X, best.Y);
        var enough = Math.Max(0.5, Math.Min(width, height) / 20);
        while (squares.Count > 0)
        {
            var depths = squares.ConvertAll(s => DepthAt(rings, box, s.X, s.Y));
            foreach (var (i, own) in depths.Index())
                // By more than the last digits, which two engines need not have alike.
                if (own > depth + 1e-6)
                    (best, depth) = (squares[i], own);
            var quarter = half / 2;
            var reach = half * Math.Sqrt(2);
            squares = squares.Where((_, i) => depths[i] + reach > depth + enough).SelectMany(s => new NodePlace[]
            {
                new(s.X - quarter, s.Y - quarter), new(s.X + quarter, s.Y - quarter), new(s.X - quarter, s.Y + quarter), new(s.X + quarter, s.Y + quarter),
            }).ToList();
            half = quarter;
        }
        return depth > 0 ? best : null;
    }

    // Where a region stands that is less than a pixel.
    private static NodePlace? LostIn(IReadOnlyList<IReadOnlyList<double>> rings, OnMap onMap, Box box)
    {
        var (west, south, east, north) = BoxOf(rings.MaxBy(ring => Math.Abs(MapOutlines.TurnOf(ring)))!);
        return OnChart((west + east) / 2, (south + north) / 2, onMap, box);
    }

    // Where a position stands on the chart, or null where the map does not show it.
    private static NodePlace? OnChart(double longitude, double latitude, OnMap onMap, Box box) =>
        (onMap.Projection.Middle is not { } middle || Projections.Nearness(middle, longitude, latitude) >= 0)
            && onMap.At(longitude, latitude) is var own && own.X >= box.X && own.X <= box.X + box.Width && own.Y >= box.Y && own.Y <= box.Y + box.Height ? own : null;

    // ---- Names ----

    // How far a name begins from the rim of its disc, in lines of text; it is no nearer to any other, whose it could be then.
    private const double Beside = 0.25;

    // Where a region's name is tried from its middle, in widths of it and in lines of text.
    private static readonly (double Across, double Down)[] Nudges = new[] { 0, -0.5, 0.5, -1, 1 }.SelectMany(down => new[] { 0, -0.2, 0.2 }.Select(across => (across, down))).ToArray();

    // The names that have room: a region's in its middle where it fits there whole, the largest first; then beside its disc, the largest first.
    private static NodeText?[] Written(ChartAxis axis, List<Unnamed> names, Box box, double lh, Func<string, double> textWidth)
    {
        var taken = new NodeLayout.Taken(lh);
        var texts = new NodeText?[names.Count];
        foreach (var disc in names.Select(n => n.Disc).OfType<PlacedMapDisc>())
            taken.Add(new(disc.X - disc.Radius, disc.Y - disc.Radius, 2 * disc.Radius, 2 * disc.Radius));
        void Write(int i, IEnumerable<NodeText> ways, Func<Box, bool> fits)
        {
            foreach (var way in ways)
            {
                var room = NodeLayout.RoomOf(way, textWidth(way.Text), lh);
                if (!NodeLayout.IsWithin(room, box) || !taken.IsFree(room) || !fits(room))
                    continue;
                taken.Add(room);
                texts[i] = way;
                return;
            }
        }
        foreach (var (i, name) in names.Index().Where(n => n.Item.Disc is null).OrderByDescending(n => n.Item.Area))
        {
            var text = axis.LabelName(name.Position);
            var width = textWidth(text);
            // A little to a side where its middle, which is where a circle has the most room, has too little for a line of text.
            Write(i, Nudges.Select(n => new NodeText(text, name.Middle.X + n.Across * width, name.Middle.Y + n.Down * lh, LabelAnchor.Middle, NodeSays.Name)), room =>
                name.Region is { Shape.Rings: var rings } && IsInShape(rings, room.X + room.Width / 2, room.Y + room.Height / 2) && !rings.Any(ring => EntersRoom(ring, room)));
        }
        // A region's name is not written in another region of the chart, which would be read by it; one too small to be seen has its dot, and its name beside it, as a place has.
        var seen = names.Index().Where(n => n.Item.Area >= LeastSeen).ToList();
        foreach (var (i, name) in names.Index().Where(n => n.Item.Disc is not null).OrderByDescending(n => n.Item.Disc!.Radius))
        {
            var (x, y, radius) = (name.Disc!.X, name.Disc.Y, name.Disc.Radius);
            var (text, off) = (axis.LabelName(name.Position), radius + Beside * lh);
            Write(i,
            [
                new(text, x + off, y, LabelAnchor.Start, NodeSays.Name), new(text, x - off, y, LabelAnchor.End, NodeSays.Name),
                new(text, x, y + radius + 0.6 * lh, LabelAnchor.Middle, NodeSays.Name), new(text, x, y - radius - 0.6 * lh, LabelAnchor.Middle, NodeSays.Name),
            ], room => names.Index().All(other => other.Index == i || other.Item.Disc is not { } disc || GapTo(disc, room) >= Beside * lh)
                && (name.Area < LeastSeen || !seen.Any(other => other.Index != i && IsInShape(other.Item.Region!.Shape.Rings, room.X + room.Width / 2, room.Y + room.Height / 2))));
        }
        return texts;
    }

    // How far the rim of a disc is from a name.
    private static double GapTo(PlacedMapDisc disc, Box room)
    {
        var (dx, dy) = (Math.Max(Math.Max(room.X - disc.X, 0), disc.X - room.X - room.Width), Math.Max(Math.Max(room.Y - disc.Y, 0), disc.Y - room.Y - room.Height));
        return Math.Sqrt(dx * dx + dy * dy) - disc.Radius;
    }

    private static bool EntersRoom(EquatableList<double> ring, Box room)
    {
        var from = new NodePlace(ring[^2], ring[^1]);
        for (var i = 0; i < ring.Count; i += 2)
        {
            var to = new NodePlace(ring[i], ring[i + 1]);
            if (NodeLayout.Crosses(from, to, room))
                return true;
            from = to;
        }
        return false;
    }
}
