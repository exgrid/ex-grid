Product: ExGrid
Kind: Fixed
Docs: exgrid#a-responsive-box
ADR: 0350

A grid drawn on an element that held a destroyed one keeps its row height, its header height and the room of its bands. React's StrictMode mounts every component twice in development, so there a grid's rows stood at the height of their text, not at `rowHeight`, and its header lay over the Search Box and the Formula Bar.
