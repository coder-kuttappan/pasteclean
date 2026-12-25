# Malayalam PDF repair

Many Malayalam PDFs, Kerala PSC notices and bulletins above all, print fine
but copy out wrong. PasteClean rebuilds two kinds when a PDF is dropped (see
"BROKEN MALAYALAM TEXT" in `index.html`):

- **Meera as LibreOffice saves it.** The PDF's text map gives each glyph the
  letters of the first syllable it was drawn in, so ക copies out as കേ
  everywhere and the e and ee signs land before their letter. Each glyph is
  named by its outline instead, looked up in `lib/malayalam-meera-shapes.js`,
  and the signs drawn before a letter are put after it. This only happens when
  the PDF's own text doesn't already read right.
- **Old ML-TT fonts** (ML-Revathi, ML-Indulekha, ML-Karthika and the like, in
  PageMaker files such as the PSC Bulletin). The PDF stores Latin keystrokes,
  turned into Malayalam by `lib/malayalam-mltt.js`. ML1- fonts are these
  fonts' English companions and are left alone.

Other Malayalam fonts are left exactly as the PDF gives them, and the note
under the box says so when their text looks broken.

## The Meera shape table

See `MEERA.md` for where each part comes from. To rebuild it:

```sh
npm install --no-save opentype.js@2
git clone https://gitlab.com/smc/fonts/meera.git ../meera
for c in 3d7ff9b dbc52df 8ea4b88; do git -C ../meera show $c:ttf/Meera.ttf > /tmp/Meera-$c.ttf; done
for c in af7b00b 1e0deeb; do git -C ../meera show $c:Meera/Meera.ttf > /tmp/Meera-$c.ttf; done
node tools/malayalam/make-meera-table.mjs /tmp/Meera-{3d7ff9b,dbc52df,8ea4b88,af7b00b,1e0deeb}.ttf
```

To learn the shapes of a Meera build that isn't in SMC's repository from PDFs
(this rewrites `meera-learned.json` and draws the shapes it can't name, for
`meera-seed.json`):

```sh
node tools/malayalam/learn-meera.mjs ../meera-check /tmp/Meera-*.ttf -- path/to/*.pdf
```

## The ML-TT table

See `ML-TT.md`. To redraw the picture it was read from:

```sh
node tools/malayalam/mltt-sheet.mjs ../mltt.png path/to/bulletins/*.pdf
```

## Scoring

```sh
node tools/malayalam/score.mjs list.tsv [outdir]
```

`list.tsv` has one line per PDF: an id, the PDF's path, and a folder with
reference text for some of its pages (`ref_p3.txt`, or OCR output named
`ocr_p3.txt`, the number being the page). Two scores, before and after the
repair: the share of Malayalam letters that differ from the reference (spaces,
Latin, digits and punctuation dropped, chillus written one way), and the share
of the reference's Malayalam words found in the text, order ignored (OCR reads
a magazine page's columns in its own order). `sources.tsv` lists the public
PDFs used. The PDFs and references are not kept here.
