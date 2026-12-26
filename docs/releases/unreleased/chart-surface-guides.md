Product: ExChart
Kind: Added
Docs: exchart/surface#a-surface
ADR: 0969

The point read on a 3D surface is tied to its axes: thin lines go from it to the floor and the walls, and the grid's two lines through it stand out. "Front", "Side" and "Above" turn a surface squarely to the viewer, and `SeenFrom` says where it is first looked at from.
