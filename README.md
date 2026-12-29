# NovelTea

A Windows application for drafting and editing novels. Everything stays on your computer: the app makes no network connections.

## Install

Run `dist/NovelTea-Setup-1.0.0.exe`. The installer is not signed, so Windows SmartScreen may ask for confirmation (More info, then Run anyway).

Projects are `.noveltea` files, kept in `Documents\NovelTea` unless you choose another place.

## Keys

| Key | Action |
|---|---|
| F1, F2, F3 | Chapters, Notes, Formatting |
| F4 | Set a session goal |
| Ctrl-B, Ctrl-I, Ctrl-U | Bold, italic, underline |
| Ctrl-Z, Ctrl-Y | Undo, redo |
| Ctrl-F | Find and replace |
| Ctrl-S | Save now |

## Pages

A page is 25 lines of 65 characters, the standard manuscript page. Chapter titles take 4 lines and each chapter starts a new page. Font and text size never change the count.

## Development

Requires Node.js.

    npm install
    npm start              build and run
    npm test               type check, unit tests, end-to-end tests
    npm run installer      build dist/NovelTea-Setup-<version>.exe

Artwork lives in `assets/`. After changing it, run `npm run assets` to refresh the app's copies.

- `src/shared` holds the page layout, word count and manuscript logic
- `src/main` holds files, import, export and printing
- `src/renderer` holds the editor and interface

The interface font is [Epunda Slab](https://fonts.google.com/specimen/Epunda+Slab), used under the SIL Open Font License.
