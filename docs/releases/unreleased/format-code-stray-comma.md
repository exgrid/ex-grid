Product: ExGrid
Kind: Behaviour
Docs: exgrid/columns#columns-built-at-run-time
ADR: 0342

A format code with a comma that neither groups digits nor follows the last of them, such as `,0` or `0.0,0`, is refused, naming the comma, where it was dropped without a word. Write the comma in quotes to show it as text.
