# Plan: the Hindi and Malayalam PDF repair as a library

Done on 26 December 2026: the code is in https://github.com/coder-kuttappan/indic-pdf-repair, whose README has the API as built (`openRepair` must come before `getDocument`, unlike the example below). What follows is the plan as written. It covers what PasteClean does today (`main`
at 317ffbd, plus PR #24).

## What it takes in and gives back

The repair works on a PDF that PDF.js has opened. Glyph positions, font names
and embedded font files are all it needs, so the library takes PDF.js objects
rather than parsing PDFs itself. PDF.js stays a peer dependency, so a user
brings their own copy and version.

- **In:** the PDF's bytes (for Mangal's embedded tables), the PDF.js module, and
  each page as PDF.js gives it.
- **Out:** for each page, text items like PDF.js's (`str`, position, size, font),
  with broken Hindi and Malayalam rebuilt; the items as the PDF gave them; and a
  report of what was rebuilt, which fonts were left alone and why (the notes
  PasteClean shows today).

Browser (any bundler, or a plain `<script type="module">`):

```js
import * as pdfjs from 'pdfjs-dist';
import { openRepair } from 'indic-pdf-repair';

const bytes = new Uint8Array(await file.arrayBuffer());
const doc = await pdfjs.getDocument({ data: bytes, fontExtraProperties: true }).promise;
const repair = openRepair(pdfjs, bytes);           // one per file: it remembers fonts across pages
const page = await doc.getPage(1);
const { items, original, found } = await repair.page(page);
console.log(items.map(i => i.str).join(' '));      // rebuilt text
console.log(found.left);                           // e.g. ['Kokila'], fonts it could not rebuild
```

Node (same API, plus a helper that returns plain text per page):

```js
import { readFile } from 'node:fs/promises';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { repairText } from 'indic-pdf-repair';

const pages = await repairText(pdfjs, new Uint8Array(await readFile('order.pdf')));
for (const p of pages) console.log(p.number, p.text, p.found);
```

`fontExtraProperties: true` is required: it keeps each font's file and tells
composite from simple fonts (PR #24 depends on the second).

## What moves out of `index.html`, what stays

Moves into the package (about 800 lines from the BROKEN HINDI TEXT and BROKEN
MALAYALAM TEXT sections, plus seven table files):

- `hindiReader`, `malayalamReader` and their helpers: `hindiPageGlyphs`,
  `hindiFontShapes`, `hindiShapeHash`, `hindiShapeWord`, `hindiWordLetters`,
  `hindiTidy`, `pdfFontStreams`, `malayalamShapeWord` and the font-name and hint
  patterns.
- The tables: `lib/hindi-lohit-shapes.js`, `hindi-mangal.js`,
  `hindi-mangal-glyphs.js`, `hindi-aryan2.js`, `malayalam-meera-shapes.js`,
  `malayalam-mltt.js`, and the vendored `legacy-fonts-to-unicode-1.0.0/krutidev.js`.
- The table-building scripts and provenance notes in `tools/hindi/` and
  `tools/malayalam/`, with the source lists.
- The tests built from invented text (`hindi-pdf`, `hindi-mangal`,
  `malayalam-pdf`), rewritten to call the package directly instead of through the
  page, plus one test through the page.

Stays in PasteClean: `readPdfPages` (it calls the package once per page), the
layout code (`pdfToText`, tables, columns), the notes and the "Show the PDF's
own text" button. The notes would be built from the package's `found` report.

**One copy for the site and the extension.** The page loads no code from other
sites, so the site keeps a vendored copy of the built package, like
`lib/pdfjs-6.5.438/`: `lib/indic-pdf-repair-<version>/`, unmodified, updated by
a script that copies it from the package repository. Tables keep loading only
when a PDF needs them, through dynamic `import()` relative to the package's own
file. The extension doesn't read PDFs today; if it starts to,
`tools/extension/build.mjs` copies the same vendored folder, as it already does
for `marked` and `turndown`. Nothing is edited in two places.

## Licences

| File | What it is | Licence today | Publishing |
|---|---|---|---|
| reader code | written here | MIT (repo) | fine |
| `krutidev.js` | from legacy-fonts-to-unicode | MIT, with NOTICE | fine; keep LICENSE and NOTICE |
| `hindi-aryan2.js` | code table read from public budget PDFs | MIT | fine; no font data |
| `malayalam-mltt.js` | code table read from public PSC PDFs | repo MIT | fine; no font data |
| `hindi-lohit-shapes.js` | outline hashes from the Lohit fonts | from OFL 1.1 fonts | **decision**: ship under OFL 1.1 with Lohit's notice, or argue hashes aren't font software |
| `malayalam-meera-shapes.js` | outline hashes from Meera, plus shapes learned from PDFs | from OFL 1.1 (or GPL 3+ with font exception) | **decision**: as for Lohit |
| `hindi-mangal-glyphs.js` | Mangal glyph numbers and letters, learned from the tables Word embeds in 30 public PDFs; no outlines | repo MIT | **decision**: Mangal is Microsoft's font. The table holds no font data, only which number stands for which letter; to be settled before it goes on npm |
| `hindi-mangal.js` | reads the tables embedded in the dropped PDF | written here | fine |
| test fonts | stand-ins of boxes; `Meera-test.ttf` cut from Meera; `Lohit-Marathi.ttf` | OFL for the Meera and Lohit ones | fine in the repo; leave them out of the npm package |

Nothing else stops publishing: no PDFs are in the repo, and every table has a
script and a source list that rebuild it.

## Names (npm, checked Dec 26 2026)

All three are free on npm:

1. `indic-pdf-repair`: says what it does; room for Kannada and Bengali later.
2. `lipifix`: short and memorable ("lipi" is script); `lipi` itself is taken by
   an unrelated package.
3. `akshara-fix`: friendly, but says less.

Suggested: `indic-pdf-repair`, or `@coder-kuttappan/indic-pdf-repair` to keep it
under the account's scope.

## Order of work

1. Start from `main` with PR #24 merged, so the package has the fixed reader.
2. New repository `coder-kuttappan/indic-pdf-repair` (MIT, plus OFL notices),
   with the code moved as-is and the tests moved over. One API change: readers
   take a PDF.js page and return `{ items, original, found }`.
3. PasteClean vendors the first build and switches `readPdfPages` to it; the
   page's own tests must pass unchanged. Then delete the old sections.
4. A README with a before-and-after demo that points to PasteClean, plus the
   provenance notes.
5. Before publishing, benchmark on a held-out list of PDFs that were never used
   for fixes, and compare with other tools. Files used for fixing are no longer a
   fair test.
6. Publish 0.1.0 on npm.
7. Later: the gaps this test found (Kokila from Word; Mangal printed through
   Acrobat Distiller; Walkman-Chanakya; Kruti Dev under hidden font names;
   FML-TT; Rachana; MANDARAM; text drawn turned 90°).

## Open decisions

- The package name, and whether it sits under the `@coder-kuttappan` scope.
- Lohit and Meera shape tables: ship under OFL 1.1 with notices (suggested), or leave them out of the first release.
- Mangal glyph table: publish it, or keep Mangal repair in PasteClean only until
  that is settled.
- A separate repository (suggested) or a folder inside PasteClean.
- Whether the Node helper `repairText` belongs in 0.1.0 or waits.
