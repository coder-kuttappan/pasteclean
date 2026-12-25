# Aryan2: how the table was made

Aryan2 is an old 8-bit Hindi font in Government of India budget papers
(indiabudget.gov.in, 2012-13 to 2026-27, made with PageMaker and Acrobat
Distiller). Its PDFs store each piece of a letter as a Latin-1 character, so
the text copies out as "ºÉ®BÉEÉ®" for सरकार. Aryan3 (headings) uses the same
codes. `lib/hindi-aryan2.js` turns these characters back into Unicode Hindi.

## How the font works

Most consonants are drawn as a left half plus a stem, `É`: `º` is the left half
of स, `ºÉ` is स. A half on its own is the half letter (स्). The same stem with a
mark above it is a vowel sign: `ÉÊ` is the short i (drawn before its letters,
like Kruti Dev), `ÉÒ` the long i, `Éä` the o sign. A hook `E` after व makes क
and after प makes फ. The reph (`Ç`) is written after its syllable. A few marks
can sit between a letter's stem and its hook (`BÉäE` for के), so they're moved
after the hook first.

## Where the table comes from

1. 15 public budget PDFs were downloaded from www.indiabudget.gov.in on
   24 December 2026 (`aryan2-sources.tsv` lists each link and what it was used
   for). The PDFs are not in the repository.
2. Each Aryan2 character in them was drawn on its own using the font subset
   embedded in that PDF, the same way the PDF draws it, and the commonest words
   were drawn whole. `aryan2-sheet.mjs` makes these pictures.
3. The letter each character stands for was read from the pictures by eye.
   Only the mapping (characters to Unicode letters) is in the table. No font
   file was downloaded on its own, and nothing from the embedded fonts (glyph
   outlines, glyph numbers or metrics) is kept.

To redraw the pictures:

```sh
node tools/hindi/aryan2-sheet.mjs ../aryan2-check path/to/*.pdf
```

`characters.png` shows each character with its code; `words.png` shows the
commonest words as the PDF draws them next to the rebuilt Unicode.

## How well it works

Pages 1 and 2 of the 12 files with enough Hindi, against Tesseract OCR (Hindi
and English) of the same pages at 200 dpi, with `tools/hindi/score.mjs`:

| | Files | Result |
|---|---|---|
| Hindi letters that differ from OCR, one-column pages | 8 | 0.8-4.1% (OCR itself is wrong a few percent) |
| Same, two-column statements | 4 | 15-75%, because OCR reads across both columns; the text itself reads correctly (checked by eye) |
| OCR's Hindi words found in the rebuilt text, order ignored | 12 | 97.7% (11,586 words) |

Before the repair, none of the Hindi in these files was readable.

## Known gaps

- The font draws the visarga and the colon alike, with either of two codes.
  Between letters it becomes a visarga (दुःख); at the end of a word only a
  list of common words gets one (क्रमशः, पुनः, सामान्यतः...), and every other
  word keeps a colon, which looks the same.
- Where the PDF splits a word into two runs with a gap, the hook can land in
  the wrong word (3 of about 26,000 words in the sample).
- A few private-use characters in 8 words (bullets or symbols in the CID
  versions of the font) are left as they are.
