# Data the samples share

`countries.geojson` holds the outlines of 177 countries, each under its English name, as GeoJSON in degrees with two decimals. It is
[Natural Earth](https://www.naturalearthdata.com/)'s 1:110m "Admin 0 – Countries", version 4.1.0, which is in the public domain, taken from the npm package
[`world-atlas`](https://www.npmjs.com/package/world-atlas) 2.0.2 (ISC). Natural Earth draws borders
[as they are controlled, and not as they are claimed](https://www.naturalearthdata.com/about/disputed-boundaries-policy/).

It is a sample's. No package ships it: whose borders a map draws is the Consumer's to choose (ADR-0961).

`make_files.py` writes the data files the Docs Site's [File formats](https://ex-grid.com/data/files) page opens, 24 invented trades in each,
as pandas and Polars write them. They are in the site's own static files (`dotnet/samples/ExGrid.Docs/wwwroot/files`).
