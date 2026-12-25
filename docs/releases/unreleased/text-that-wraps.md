Product: ExGrid
Kind: Added
Docs: exgrid/appearance#text-that-wraps
ADR: 0872

A text column may declare `wrap` (`Wrap` in C#): its text stands on as many lines as it takes in the column's width, `maxLines` bounding them, and over `GridSource.from` each row is as tall as its text, at a million rows as at ten. English breaks at words and Japanese between characters, by the widths of the font the grid paints in. A row the user made taller or lower keeps that height until it is fitted again.
