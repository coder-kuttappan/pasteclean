# ML-TT: how the table was made

ML-TT is the old 8-bit layout of Malayalam fonts such as ML-Revathi,
ML-Indulekha, ML-Karthika, ML-Kaumudi and NCL-Rakhi, used with PageMaker for the
Kerala PSC Bulletin (2014 to 2023 in `sources.tsv`). The PDFs store one
character per glyph, so the text copies out as Latin letters and symbols:
"Xn-cp-h\¥]p-cw-" is തിരുവനന്തപുരം. `lib/malayalam-mltt.js` turns these
characters back into Unicode Malayalam.

## How the layout works

Each character is a whole letter, a conjunct (∂ is ന്ന, ° is ക്ക), a vowel
sign, a chillu (≥ is ൻ) or punctuation. The e and ee signs (s, t) and the ra
sign ({) are written before the letter they follow, as they are drawn, and are
moved after it. Two e signs make ai. ഐ is the e sign before എ, ഓ is ഒ with the
aa sign, ഈ is ഇ with the au length mark. The font draws "-" as nothing: it
only spaces the letters. ML1- fonts are the English companions of these fonts
and aren't converted; ML-NILA03 (a NewLipi font) uses another layout and
isn't either.

The PDFs give the same glyph different codes from file to file (Acrobat
Distiller renumbers the symbols), but the same character in their text maps,
so the table is keyed by that character.

## Where the table comes from

1. Seven public PSC Bulletins were downloaded from keralapsc.gov.in on
   24 December 2026 (P15, P16 and P20 to P24 in `sources.tsv`). The PDFs are
   not in the repository.
2. Each character in them was drawn with the font embedded in the same PDF,
   the way the PDF draws it. `mltt-sheet.mjs` makes this picture.
3. The letters each character stands for were read from the pictures by eye.
   Only the mapping (characters to Unicode letters) is in the table. No font
   file was downloaded on its own, and nothing from the embedded fonts
   (outlines, glyph numbers or metrics) is kept. The existing open tables
   (GPL, or of unclear origin) were not used.

## How well it works

Pages 3 to 5 of each bulletin, against Tesseract OCR (Malayalam and English,
300 dpi). The bulletins are laid out in two or three columns, and OCR reads
across them in its own order, so the letter score overstates the damage; the
share of OCR's words found in the text, order ignored, is the better measure.

| File | Year | OCR words | Found before | Found after | Letters wrong after |
|---|---|---|---|---|---|
| P15 | 2019 | 2,321 | 0% | 93% | 19% |
| P16 | 2017 | 2,816 | 0% | 87% | 18% |
| P20 | 2020 | 994 | 0% | 92% | 71% (columns) |
| P21 | 2017 | 2,616 | 0% | 88% | 19% |
| P22 | 2021 | 3,863 | 0% | 94% | 9% |
| P24 | 2017 | 2,194 | 0% | 89% | 31% |

HELDOUT

Most words that aren't found are OCR's mistakes (it reads റാങ്ക് as റാങ്ക
and തീയതി as തിയതി); the rebuilt text reads them right.

## Known gaps

- A few words are split where the PDF puts a gap inside them.
- DBI-Kerala and other fonts with too few characters in these files to check
  aren't converted.
