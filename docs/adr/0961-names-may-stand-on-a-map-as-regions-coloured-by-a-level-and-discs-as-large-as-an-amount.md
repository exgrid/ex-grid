# The names of an axis may stand on a map: a Level colours its region, and an Amount is a disc as large as its value

*2026-12-25, item 39 of the list Akira asked for on 2026-12-24 ("support in principle everything the competitors' charts do"): "maps coloured by region, and circles at places".
Decided inside that request, for the user to change.*

## Context

Exposure by country, a rate by state, sales by office. AG Charts draws it as `map-shape` and `map-marker` series, Highcharts sells it as a product of its own, and ECharts and Kendo have it built in. All of them take the outlines from the Consumer, most of them as
GeoJSON ([RFC 7946](https://www.rfc-editor.org/rfc/rfc7946)).

What maps commonly get quietly wrong:

- **the projection enlarges what is far from the equator**: on Mercator's, Greenland is as large as Africa, which is fourteen times its size, and a colour is read by how much of it there is;
- **a sum is spread over an area as a colour**, so a large country looks like a large number whatever its number is;
- **a name that matches no outline is dropped**, with a line in the browser's console at the best: "USA" beside "United States of America", and the largest exposure is not on the map;
- **a region that has no value looks like one nobody asked about**, or like one whose value is the lowest;
- **a small region cannot be seen**: Luxembourg and Singapore, where the money is, are a pixel;
- **the outlines take a side**: whose a disputed border is, is not for a chart component to say.

## Decisions

### `map` on the chart stands its names on a map

`map: { outlines, places }` on the Chart Definition, over an axis of names. It is a way to draw series and no kind of one, as a gauge and a polar chart are
([ADR-0960](0960-the-names-of-an-axis-may-stand-around-a-middle-and-their-values-are-read-outward-on-one-scale.md)): the table, the CSV, the Row Keys, the click and what the chart answers are those of the same series along an axis.

- **`outlines`** are the regions: each a name, and rings of longitudes and latitudes in degrees.
- **`places`** are points: each a name, a longitude and a latitude.

An axis name stands where the outline or the place **of exactly that name** is. An outline without a name is ground on every map, as a lake shore or a neighbour nobody asks about is. A chart of neither draws nothing, and its Notes say that none of its names is on it: a
Board reads a Chart Spec before its tables hold a row, and a page whose table is empty today is not one that is wrong.

**The package ships no outlines**, and the family holds no data. Which borders are drawn is the Consumer's to choose, and so is their licence and how fine they are. `mapOutlines(geoJson, 'name')`, in C# `MapOutlines.FromGeoJson`, reads a FeatureCollection of Polygons and
MultiPolygons, taking the name from the property it is told; it refuses, by the feature, what is something else, has no such property, or is not in degrees, as a file in metres is.

### The kind says what is drawn

- **A Level is a colour.** Its region is filled on one scale of nine bands, the heat map's ([ADR-0906](0906-a-heat-map-is-a-chart-whose-series-are-read-by-colour-on-one-scale-with-a-row-for-each.md)), with a colour bar beside the map and `centre` where the colours are to diverge
  from a value. A rate, a price or a rating is as true of a small region as of a large one. At a place, which has no area, it is a dot of that colour.
- **An Amount is a disc whose area is its value**, with a size key beside the map as an Observation's size has ([ADR-0320](0320-an-observations-colour-and-size-may-be-read-from-a-column-each-with-a-key-that-says-what-it-is.md)).
  It stands at the place of its name, or else in the middle of its region. A sum is read from the size of the disc and not from the size of the country.

A chart has one of each at the most: the region's colour is its Level, and the disc on it its Amount. At a place that has both, the disc takes the colour. A disc has no size below zero: **a negative Amount is refused** by its name, and the refusal says to draw a Level
with a `centre`.

A series that is a sum and is declared a Level is coloured as asked: the kind is the Consumer's word on what the numbers are ([ADR-0253](0253-every-series-declares-its-series-kind-and-its-drawing-follows.md)).

### Areas are true

**A map is drawn on an equal-area projection, always**, and nothing chooses another:

- where what it shows lies within sixty degrees of its middle, the **azimuthal equal-area** projection (Lambert's) about that middle, which is what the statistical atlases of Europe and of the United States are drawn on;
- and otherwise **Equal Earth** (Šavrič, Patterson and Jenny, International Journal of Geographical Information Science 33(3), 2019), the whole globe about the meridian of Greenwich, with every outline there is.

A straight edge between two positions of a GeoJSON file is straight in degrees, as RFC 7946 says, and is drawn as the curve it is on the map.

**An outline over the 180th meridian is cut there**, whether its file did so, as RFC 7946 asks, or not: many go on past 180, or from 179 to -179, which is two degrees and not 358. So an edge of more than half a turn is taken the shorter way around, but along a pole, where every
longitude is one place. The cut is no border and none is drawn on it.

### It shows what the chart names, and the rest as ground

The map is as large as **the regions and the places the chart has names for**, of every series and whether it is hidden or not. Of a region it takes the largest outline, and those of its others that are a quarter as large or stand near it: French Guiana does not make a map of
Europe one of half the world. `extent: { west, south, east, north }` says it instead, in degrees; where `west` is more than `east` it goes over the 180th meridian, for 120 degrees at the most.

**Every other outline is ground**: drawn pale, without a name, as far as it lies within the map. It answers no pointer.

### The outlines are read once, and cross once

A map of the world is some ten thousand positions, and the figures on it change every day while it does not. **What `mapOutlines` answers is checked once**, however many charts are drawn on it, and projected again only where the map has moved. A Blazor chart sends the outlines to the
browser beside the first definition that stands on them and **not again** for the next one whose outlines say the same, whether or not they are the same list; the browser keeps them through a chart on no map, and through one that was refused.

### What has no value, no room or no place is told

- **A region whose name the chart has and whose value is missing is hatched**, apart from ground and from every colour, and the Notes name it.
- **A region has a border darker than the page**, and ground has none but the page's own colour: a value about the middle of a diverging scale is nearly white, and looks like the sea.
- **A name that has neither an outline nor a place is named in the Notes and in the answer to a model**, with how many there are. Nothing is matched by likeness: a wrong match is a figure on the wrong country.
- **A region too small to be seen has a dot of its colour in its middle.**
- Names an `extent` leaves outside the map are named too.

### Names stand where there is room

A region's name is written within it where it fits there whole, and a disc's or a dot's beside it, clear of every other. **A region's name is not written in another region of the chart**, which would be read by it, **nor any name as near to another's disc as
to its own**: Austria's, over its disc, stood just under Czechia's, whose own name had no room. What has no room is left out whole and counted in the Notes; the pointer reads it.

### The pointer, the keys and the click

The pointer reads **the region it is in, or the disc or dot it is on or nearly on**, with the name's value in every series. Ground and sea read nothing. A click chooses the name's points. **An arrow key goes to the nearest name in its direction**, by where the middles stand;
Home, End, Page Up and Page Down go through the names in the axis' order, so that each is reached. A drag chooses nothing, and a Board's `sync` refuses such a chart, as with every chart that stands along no axis.

### The Chart Spec and `draw_board`

```json
{ "axis": { "values": "labels" },
  "map": { "outlines": { "data": "countries", "name": "country", "shape": "outline" }, "centre": 0 },
  "series": [{ "id": "change", "name": "Change", "kind": "level", "data": "exposure", "x": "country", "y": "change" }] }
```

**The outlines are a table the Consumer hands in**, a row a region: a column of names, and one of text that holds the region's GeoJSON geometry. A model joins it by name as it joins limits ([ADR-0909](0909-an-amount-may-be-read-against-a-target-of-its-own-at-each-position.md)), and **writes
no coordinate of a border and is shown none**: `describe_data` cuts a text after forty characters. `"places": { "data", "name", "longitude", "latitude" }` reads places from columns, often of the series' own rows. `"extent": [west, south, east, north]` is written, as an axis'
range is.

Where the place of a name is given by the series' own rows, one name may stand in many of them, as long as they agree on where it is.

The answer to the model says how many names stand on the map, **which do not**, the run of the colours, and the highest and the lowest names with their values. Where a name is not on the map it adds up to eight names the map has and the chart does not, so a model that joined on the
wrong column, or wrote "USA" for "United States of America", is shown what the other table says. A Board's answer says it too, and how many names have no room at the width the Board is drawn at.

## What it refuses

By name, where the chart is defined: a kind that is neither, two Levels or two Amounts, positions that are no names or stand in groups, a second panel, the right axis, a Stack, an Amount below zero, a target, an Interval, a Forecast Part, Point Labels, an interpolation, a
value held between points, segments, a colour or a size read from a column, a sampler, an axis that runs down, opens, has a Navigator or a Crosshair, an axis break, an Event Mark, a Reference Line; two outlines or two places of one name, a ring of fewer than three positions,
a longitude more than a turn away or a latitude past 90, an outline of more than half the globe; and an extent of more than 120 degrees over the 180th meridian. A Chart Spec whose `map` names neither table is refused, for there it is a slip.

A chart whose names all miss is **not** refused: the data behind a page changes, and one filter would take the page down. It draws the ground, and the Notes say that none of its names is on it.

## Rejected

- **Mercator**, or a choice of projection. A web map of streets needs it, so that a corner is a right angle at every zoom. A map of values is read by its areas.
- **Outlines in the package**, or fetched by it. See above: a border is a claim, a file of them is a hundred kilobytes and more, and a component that fetches is one a bank's network refuses.
- **Names matched by likeness, or by a built-in list of countries.** The Consumer's table has the column the data is keyed by.
- **An Amount as a colour with a warning.** The kind already says which it is.
- **Discs read by their diameter**: twice the value would be four times the ink.
- **A region drawn as a hexagon or a square of one size**: a heat map of names says the same without pretending to be a map.

## Later

Zooming in on a map; lines between places, for routes and flows; an inset for what lies far off, as Alaska does; a map about another meridian, as one of the Pacific; TopoJSON, which names each border once; an Amount split into slices at its place; the value written with the name; a
name to show that is not the one matched.
