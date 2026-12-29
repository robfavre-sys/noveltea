# NovelTea: design and build plan

## Context

General word processors put clutter in front of novelists and lack tools for the craft. NovelTea is a single-user, fully offline Windows app for drafting and editing novels. The requirements document and mockup are the spec. This plan records how it will be built and how the gaps in the spec are filled.

The repo holds only a README and seven SVGs in `assets/`, so this is a new build.

**Must not happen:** lost writing, any network traffic, notes or comments leaking into an export, or interface clutter the spec didn't ask for.

## Decisions you made

| Topic | Choice | Considered and not chosen |
|---|---|---|
| Foundation | Electron | Tauri (small, but layout depends on Windows' browser engine); WPF (native, but far more custom editor work) |
| Page count | Fixed manuscript page: 65 characters x 25 lines, chapters start new pages | Flat 250 or 300 words per page |
| Delete chapter | Right-click card, confirm if it has text, Ctrl-Z restores | X on card; only when empty |
| Chapters toggle | F1 or the panel button | Ctrl tap |

## Calls I made where the spec is silent (please check these)

**Files and versions**
- A project is one `.noveltea` file. Saved versions live inside it, so they travel with it.
- The File menu gets one extra item, **Versions**, to retrieve them. Restoring one first saves the current state as a version.
- Auto-save runs every 30 seconds when something changed, and also on close, on losing focus and before switching projects. Ctrl-S saves immediately.
- The app reopens the last project. On first launch it creates "Untitled" in `Documents\NovelTea`. New asks for a name and location. Clicking the project name renames it.

**Chapters**
- In Named mode, a chapter without a name shows its number.
- Prologue and Epilogue stay fixed at the start and end. Unchecking one sets its text aside in the project file; checking it again brings the text back.
- The panel sits in the left margin and stays open until collapsed.

**Editing mode**
- Chapter notes and the Notes panel remain editable.
- Comments are added and edited only in Editing mode, but remain visible in Writing mode so you can revise from them.

**Goals**
- Word goals count net words added since the goal was set. Time goals count down continuously.
- The goal bar follows the mockup's position. "Goal achieved!" stays until clicked.

**Import and export**
- Import: .docx, .doc, .odt, .rtf, .txt, .md, .html, .epub. PDF is excluded because its paragraphs can't be recovered reliably. Old .doc files import as text without formatting.
- Chapters are detected from headings, then page breaks, then lines such as "Chapter One" or "Prologue". Text that matches nothing is kept, never dropped.
- Export: .docx, .doc, .html, .pdf, .txt, .epub. EPUB covers Kindle through Send to Kindle.
- The .doc export is rich text with a .doc extension, which Word opens normally.
- PDF and print match NovelTea's pages exactly. Word may paginate .docx differently.
- "First x chapters" includes the Prologue without counting it.

**Interface**
- The formatting panel uses words, not icons: Bold, Italic, Underline, Center, Undo, Redo, Cut, Copy, Paste, Find.
- The Epunda Slab license ships with the app, and a **Credits** item at the end of the menu shows it.
- Not included: smart quotes, automatic em dashes, and other autocorrect.

**Icons**
- No placeholders are needed. `menu.svg` is rotated for expand/collapse and the goal arrows.
- Every SVG has a thin black square around its edge, apparently a leftover export frame. The app uses copies with it removed; your originals stay untouched.
- The logo becomes the app and `.noveltea` file icon.

**Known limits**
- The installer is unsigned, so Windows SmartScreen will warn on first install.
- With custom window buttons, hovering over maximize won't show Windows 11 snap layouts. Win+arrow snapping still works.

## Technical approach

Electron, TypeScript, React for the interface, ProseMirror for the editor, electron-vite, electron-builder (per-user NSIS installer), Vitest and Playwright.

### Page layout (the hardest part, built first)
- `layoutChapter()` is a pure function. It wraps text to 65 characters with a 5-character first-line indent and groups lines into 25-line pages. Chapter titles use 4 lines.
- The editor draws those exact line breaks in whatever font is selected. Lines and pages are therefore identical in every font, size and mode, and the page simply grows or shrinks around them.
- Breaks are ProseMirror decorations, never part of the text. Only changed paragraphs are re-wrapped.
- Page breaks show the page number, a horizontal line, then the next page number.
- Home, End, Page Up and Page Down use these computed lines and pages.
- **Early check:** a 120,000-word manuscript must type without visible lag (target under 50 ms per keystroke) and the caret must behave at line ends. If it doesn't, render off-screen chapters lazily, using their known heights. If that also fails, I'll stop and come back to you.

### Document model
- One ProseMirror document: `doc > chapter+ > paragraph+`. Each chapter has an id, kind, title and notes.
- Marks: bold, italic, underline, and comment anchors. Comment text is stored separately.
- Chapter add, move, rename and delete are ordinary edits, so undo covers them. Undo is capped at 20. Notes and comments don't use undo steps.

### Files
- `.noveltea` is a zip: `project.json` (text, notes, comments, settings, mode, ignored words, last word goal) plus `versions/*.json`, with a format version number.
- Saves write a temporary file and then swap it in, with retries if OneDrive or antivirus locks it. The previous good copy goes to app data and is offered if a file won't open. Failed saves show a visible message.
- Theme and last project are app settings, not project settings.

### Offline and privacy
- All network requests are blocked at the session level, with a strict content security policy, sandboxing and context isolation.
- Chromium's spell checker is off because it can download dictionaries. A bundled US English dictionary (`nspell`, `dictionary-en`) runs in a background worker instead. The word being typed isn't flagged.

### Exports
- Exporters receive a separate `Manuscript` type containing only titles and formatted text. Notes and comments aren't in it, so they can't leak.

### Structure
```
src/main/       window, menus' file actions, storage, import/, export/, print
src/preload/    typed bridge
src/shared/     layout, word count, project types, manuscript type
src/renderer/   editor/, panels/, header/, dialogs/, spellcheck worker, themes
tests/unit, tests/e2e
```

## Build order

Work happens on a `build-noveltea` branch, with tests written before each piece and a commit per step. Nothing is pushed.

1. Save this design to `docs/superpowers/specs/2026-12-29-noveltea-design.md`, then write the detailed task plan with superpowers:writing-plans.
2. Scaffold the app: frameless window, header, cleaned icons, network blocking.
3. Layout function and editor, including the 120,000-word check.
4. Project files: auto-save, New, Open, Versions, recovery, single project at a time.
5. Formatting, undo limit, keyboard navigation, formatting panel, find and replace.
6. Chapters panel: cards, notes, drag, double-click insert, New chapter, right-click delete, titles, Prologue and Epilogue.
7. Writing and Editing modes, comments, Notes panel.
8. Spell check.
9. Goals and confetti.
10. Themes, fonts, sizes, project settings.
11. Import, then export and print.
12. Installer, file association, app icon, README.

## Verification

- **Unit tests:** wrapping and pagination edge cases, word count, chapter detection, file round trips, interrupted saves, each importer and exporter.
- **Leak test:** put marker phrases in notes and comments, export every format, and confirm none appear.
- **End-to-end tests (Playwright driving the real app):** every shortcut, mode restriction, panel and goal; restore a version; reopen after a forced kill; confirm identical page counts across all fonts and sizes.
- **Offline test:** confirm that attempted network requests are blocked.
- **Speed:** independent test groups run in parallel, with separate temporary project folders and a limited number of app windows. No checks are skipped to save time.
- **By eye:** compare screenshots with the mockup in all three themes. Open .docx and .doc exports in the installed copy of Word and compare PDF pages with the app.
- **Installer:** build it, then ask before installing on your machine. Test launch, double-clicking a `.noveltea` file, and uninstall leaving projects intact.
- **Yours to try:** import a copy of one of your own drafts and check its chapter breaks. Tests use generated text, not your files.
