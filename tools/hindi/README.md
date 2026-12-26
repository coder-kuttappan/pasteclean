# Hindi PDF repair

Many Hindi PDFs, court orders above all, print fine but copy out as garbage.
PasteClean rebuilds three kinds when a PDF is dropped (see "BROKEN HINDI TEXT"
in `index.html`):

- **Old fonts, Kruti Dev and DevLys.** The PDF stores the Latin keystrokes
  typed for the font. They go through the Kruti Dev converter in
  `lib/legacy-fonts-to-unicode-1.0.0/`.
- **Lohit fonts whose text map is broken** (LibreOffice exports). Each glyph
  is named by its outline instead, looked up in `lib/hindi-lohit-shapes.js`.
- **Aryan2** (Government of India budget papers). The PDF stores pieces of
  letters as Latin-1 characters; `lib/hindi-aryan2.js` rebuilds them. How its
  table was made, with sources and scores: `ARYAN2.md`.

- **Mangal, Arial Unicode MS and Sakal from Microsoft Word.** Word's text map gets a
  few letters wrong, so each glyph is named from the font tables Word embeds
  in the PDF, or for Mangal from `lib/hindi-mangal-glyphs.js`. See
  `MANGAL.md` for how that table was made and how to rebuild it.

Other Hindi fonts are detected and left as they are.

## The shape table

```sh
npm install --no-save opentype.js@2
node tools/hindi/make-table.mjs Lohit-Devanagari.ttf Lohit-Marathi.ttf
```

The fonts come from https://pagure.io/lohit (Debian and Ubuntu ship them as
`fonts-lohit-deva` and `fonts-lohit-deva-marathi`). Each glyph's letters come
from the font's character map and its substitution rules. Court PDFs often use
an older Lohit whose shapes differ a little, so `lohit-seed.json` adds 275
shapes labelled by hand from real PDFs; where both name a shape, the font wins.

## Scoring

```sh
node tools/hindi/score.mjs list.tsv [outdir]
```

`list.tsv` has one line per PDF: an id, the PDF's path, and a folder with
reference text for its first pages (`ref_p1.txt`, `ref_p2.txt`, or OCR output
named `ocr_p1.txt`...). The score is the share of Hindi letters that differ
from the reference (spaces, Latin, digits and punctuation dropped), before and
after the repair. The PDFs and references are not kept here.
