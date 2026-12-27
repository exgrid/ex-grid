# @ex-grid/create

The Starter for React: one command writes a Vite application for React and TypeScript with an
[ExGrid](https://ex-grid.com/) on its first page, set up as
[Installation for React](https://ex-grid.com/getting-started/react) says.

```sh
npm create @ex-grid@latest my-app
cd my-app
npm install
npm run dev
```

For the grid drawn with a design system's own controls, name its Wrapper. The application is then set up with that
design system's provider and stylesheets too:

```sh
npm create @ex-grid@latest my-app -- --chrome mantine
npm create @ex-grid@latest my-app -- --chrome mui
```

`@latest` takes the latest version without a suffix. `npm create @ex-grid@next` takes the newest version, a prerelease or a stable one.

## What it writes

- An application on the family at exactly this Starter's version, and on the versions of React, Vite, TypeScript and
  the design system that version was built and checked with. They are written exactly, not as ranges: the application
  you get is the one that was built and opened in a browser before this Starter was published. Move them up as you
  would in any application.
- One page: 1,000 invented trades in an ExGrid, with sorting, filtering, selection and copy as the grid gives them.
- Nothing else. The Starter asks no question, runs no install and starts no repository, so a script and a person
  get the same files from the same line.

It refuses, and writes nothing, when the directory exists and holds something, when the directory's name could not be
a package's name, and when an option is not one it knows.

## Requirements

Node 22.24, 24.24 or 26.15, or later within those lines. Chrome, Edge, Firefox 153 or later, and Safari 26 or later on a Mac are the browsers the family supports.

## License

[MIT](https://github.com/exgrid/ex-grid/blob/main/LICENSE).
