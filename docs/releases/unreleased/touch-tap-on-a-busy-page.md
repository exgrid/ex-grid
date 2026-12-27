Product: ExGrid
Kind: Fixed
Docs: exgrid/selection#selecting-by-touch
ADR: 0700

On a page that was busy for longer than a long press takes, a tap or a swipe on the rows opened the Selection's actions menu, as if the finger had been held. A gesture is now judged by when the finger made it, not by when the page heard of it. The Search Box and the Filter Row wait in the same way for typing to rest, so a busy page asks its source once.
